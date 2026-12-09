import type { CropRect, Point, Quad } from "./imagePreprocess";

/**
 * Rough guess of where the card is in a photo. Works well for a card on a
 * plain table; the user can always adjust the corners.
 *
 * Method: shrink the photo, take the border colour as "background", mark
 * pixels that clearly differ, then take the area that holds most of them.
 */

const SAMPLE_WIDTH = 240;

interface CardMask {
  w: number;
  h: number;
  scale: number;
  marked: Uint8Array;
  /** trimmed bounds of the marked pixels, in sample pixels */
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

function buildMask(source: HTMLCanvasElement): CardMask | null {
  const scale = SAMPLE_WIDTH / source.width;
  const w = SAMPLE_WIDTH;
  const h = Math.max(1, Math.round(source.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  // Background colour along each photo edge (smoothed). Inside the photo the
  // background is blended from the 4 edges, so a shadow falling across the
  // table and the card is followed instead of being mistaken for "not card".
  const edge = (count: number, at: (i: number) => number) => {
    const raw = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const o = at(i);
      raw[i * 3] = data[o];
      raw[i * 3 + 1] = data[o + 1];
      raw[i * 3 + 2] = data[o + 2];
    }
    const smooth = new Float32Array(count * 3);
    const radius = 6;
    for (let i = 0; i < count; i++) {
      for (let ch = 0; ch < 3; ch++) {
        let sum = 0;
        let n = 0;
        for (let k = Math.max(0, i - radius); k <= Math.min(count - 1, i + radius); k++) {
          sum += raw[k * 3 + ch];
          n++;
        }
        smooth[i * 3 + ch] = sum / n;
      }
    }
    return smooth;
  };
  const top = edge(w, (x) => x * 4);
  const bottom = edge(w, (x) => ((h - 1) * w + x) * 4);
  const left = edge(h, (y) => y * w * 4);
  const right = edge(h, (y) => (y * w + w - 1) * 4);

  // Mark "different from background" pixels, counted per column and per row
  const marked = new Uint8Array(w * h);
  const columns = new Uint32Array(w);
  const rows = new Uint32Array(h);
  let total = 0;
  for (let y = 0; y < h; y++) {
    const ty = h > 1 ? y / (h - 1) : 0;
    for (let x = 0; x < w; x++) {
      const tx = w > 1 ? x / (w - 1) : 0;
      const o = (y * w + x) * 4;
      let diff = 0;
      let background = 0;
      for (let ch = 0; ch < 3; ch++) {
        const across = left[y * 3 + ch] * (1 - tx) + right[y * 3 + ch] * tx;
        const down = top[x * 3 + ch] * (1 - ty) + bottom[x * 3 + ch] * ty;
        const expected = (across + down) / 2;
        background += expected;
        diff += Math.abs(data[o + ch] - expected);
      }
      // in shadowed (darker) areas every difference is smaller, so the bar is lower there
      const threshold = Math.min(90, Math.max(40, background * 0.3));
      if (diff > threshold) {
        marked[y * w + x] = 1;
        columns[x]++;
        rows[y]++;
        total++;
      }
    }
  }
  if (total < w * h * 0.05) return null;

  // Trim 1% of the marked pixels from each side (ignores small specks)
  const range = (counts: Uint32Array) => {
    const cut = total * 0.01;
    let start = 0;
    let end = counts.length - 1;
    for (let sum = 0; start < counts.length && sum + counts[start] < cut; start++) sum += counts[start];
    for (let sum = 0; end > 0 && sum + counts[end] < cut; end--) sum += counts[end];
    return [start, end] as const;
  };
  const [x0, x1] = range(columns);
  const [y0, y1] = range(rows);

  const boxArea = (x1 - x0) * (y1 - y0);
  // Not a believable card: too small, or basically the whole photo
  if (boxArea < w * h * 0.12 || boxArea > w * h * 0.95) return null;

  return { w, h, scale, marked, x0, x1, y0, y1 };
}

function fallbackRect(source: HTMLCanvasElement): CropRect {
  return {
    x: source.width * 0.08,
    y: source.height * 0.08,
    width: source.width * 0.84,
    height: source.height * 0.84,
  };
}

/** Straight box around the card (used for the camera's auto-straighten check) */
export function detectCardBounds(source: HTMLCanvasElement): CropRect {
  const mask = buildMask(source);
  if (!mask) return fallbackRect(source);
  const { scale, x0, x1, y0, y1 } = mask;
  const pad = 4; // margin (in sample pixels, ~2%) so card edges are never cut
  return {
    x: Math.max(0, (x0 - pad) / scale),
    y: Math.max(0, (y0 - pad) / scale),
    width: Math.min(source.width, (x1 - x0 + pad * 2) / scale),
    height: Math.min(source.height, (y1 - y0 + pad * 2) / scale),
  };
}

function rectToQuad(rect: CropRect): Quad {
  return [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.width, y: rect.y },
    { x: rect.x + rect.width, y: rect.y + rect.height },
    { x: rect.x, y: rect.y + rect.height },
  ];
}

function polygonArea(points: Point[]) {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) / 2;
}

export interface CornerResult {
  quad: Quad;
  /** true when 4 real corners were found (not just a fallback box) */
  confident: boolean;
}

/**
 * The card's 4 corners, also when it is tilted or shot at an angle.
 * Corners = the marked pixels furthest towards each corner direction.
 */
export function detectCardCorners(source: HTMLCanvasElement): CornerResult {
  const mask = buildMask(source);
  if (!mask) return { quad: rectToQuad(fallbackRect(source)), confident: false };
  const { w, scale, marked, x0, x1, y0, y1 } = mask;

  // Only pixels inside the trimmed area count (drops specks far away)
  let tl = { x: x0, y: y0, s: Infinity };
  let br = { x: x1, y: y1, s: -Infinity };
  let tr = { x: x1, y: y0, s: -Infinity };
  let bl = { x: x0, y: y1, s: Infinity };
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!marked[y * w + x]) continue;
      const sum = x + y;
      const diff = x - y;
      if (sum < tl.s) tl = { x, y, s: sum };
      if (sum > br.s) br = { x, y, s: sum };
      if (diff > tr.s) tr = { x, y, s: diff };
      if (diff < bl.s) bl = { x, y, s: diff };
    }
  }

  const toSource = (p: { x: number; y: number }, dx: number, dy: number): Point => ({
    x: Math.min(source.width, Math.max(0, (p.x + dx) / scale)),
    y: Math.min(source.height, Math.max(0, (p.y + dy) / scale)),
  });
  // half a sample pixel outwards so the card edge is kept
  const quad: Quad = [toSource(tl, -0.5, -0.5), toSource(tr, 1.5, -0.5), toSource(br, 1.5, 1.5), toSource(bl, -0.5, 1.5)];

  // Sanity checks - otherwise (odd shapes, part of the card in deep shadow)
  // the safe straight box is used instead:
  // 1. the 4 corners must cover most of the marked box
  const boxArea = ((x1 - x0 + 1) * (y1 - y0 + 1)) / (scale * scale);
  const area = polygonArea(quad);
  // 2. a card seen at an angle is still roughly a rectangle: opposite edges
  //    of similar length, corners not too sharp or too wide
  if (area < boxArea * 0.6 || !looksRectangular(quad)) {
    return { quad: rectToQuad(detectCardBounds(source)), confident: false };
  }
  return { quad, confident: true };
}

function looksRectangular(quad: Quad) {
  const length = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  const [tl, tr, br, bl] = quad;
  const ratio = (a: number, b: number) => Math.min(a, b) / Math.max(a, b, 1e-6);
  if (ratio(length(tl, tr), length(bl, br)) < 0.7) return false;
  if (ratio(length(tl, bl), length(tr, br)) < 0.7) return false;
  for (let i = 0; i < 4; i++) {
    const p = quad[i];
    const prev = quad[(i + 3) % 4];
    const next = quad[(i + 1) % 4];
    const a = Math.atan2(prev.y - p.y, prev.x - p.x);
    const b = Math.atan2(next.y - p.y, next.x - p.x);
    let angle = Math.abs(a - b) * (180 / Math.PI);
    if (angle > 180) angle = 360 - angle;
    if (angle < 60 || angle > 120) return false;
  }
  return true;
}

/** How much a quad differs from a straight, upright rectangle (0 = not at all) */
export function quadSkew(quad: Quad): number {
  const [tl, tr, br, bl] = quad;
  const top = Math.atan2(tr.y - tl.y, tr.x - tl.x);
  const bottom = Math.atan2(br.y - bl.y, br.x - bl.x);
  const left = Math.atan2(bl.x - tl.x, bl.y - tl.y);
  const right = Math.atan2(br.x - tr.x, br.y - tr.y);
  return Math.max(Math.abs(top), Math.abs(bottom), Math.abs(left), Math.abs(right));
}
