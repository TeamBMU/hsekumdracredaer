/**
 * Pure pixel filters used to prepare card photos for OCR and to judge photo
 * quality. They work on plain arrays (no DOM), so they run anywhere.
 */

export interface GrayImage {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** RGBA pixels -> one brightness value per pixel */
export function rgbaToGray(rgba: Uint8ClampedArray, width: number, height: number): GrayImage {
  const data = new Uint8ClampedArray(width * height);
  for (let i = 0, o = 0; i < data.length; i++, o += 4) {
    data[i] = (rgba[o] * 77 + rgba[o + 1] * 150 + rgba[o + 2] * 29) >> 8;
  }
  return { data, width, height };
}

export function meanBrightness(image: GrayImage): number {
  let sum = 0;
  for (let i = 0; i < image.data.length; i++) sum += image.data[i];
  return image.data.length ? sum / image.data.length : 0;
}

export function invert(image: GrayImage): GrayImage {
  for (let i = 0; i < image.data.length; i++) image.data[i] = 255 - image.data[i];
  return image;
}

/** Stretch brightness so the darkest `lowPct` and brightest `highPct` pixels become black / white */
export function stretchContrast(image: GrayImage, lowPct = 0.02, highPct = 0.98): GrayImage {
  const { data } = image;
  const histogram = new Uint32Array(256);
  for (let i = 0; i < data.length; i++) histogram[data[i]]++;
  const lowCount = data.length * lowPct;
  const highCount = data.length * highPct;
  let low = 0;
  let high = 255;
  let running = 0;
  for (let v = 0; v < 256; v++) {
    running += histogram[v];
    if (running <= lowCount) low = v;
    if (running <= highCount) high = v;
  }
  const range = Math.max(1, high - low);
  for (let i = 0; i < data.length; i++) data[i] = ((data[i] - low) * 255) / range;
  return image;
}

/**
 * Remove shadows and uneven light. The "paper brightness" is estimated per
 * area (brightest pixels of each block, smoothed) and every pixel is divided
 * by it, so a card half in shadow ends up evenly white with dark text.
 * Expects dark text on a light background (invert dark cards first).
 */
interface PaperGrid {
  grid: Float32Array;
  gw: number;
  gh: number;
  block: number;
}

/** Brightest value per block = local paper colour (text strokes are thinner than a block) */
function paperGrid(image: GrayImage): PaperGrid {
  const { data, width, height } = image;
  const block = Math.max(12, Math.round(Math.min(width, height) / 30));
  const gw = Math.ceil(width / block);
  const gh = Math.ceil(height / block);
  const grid = new Float32Array(gw * gh);
  for (let y = 0; y < height; y++) {
    const gy = Math.floor(y / block) * gw;
    for (let x = 0; x < width; x++) {
      const g = gy + Math.floor(x / block);
      const v = data[y * width + x];
      if (v > grid[g]) grid[g] = v;
    }
  }
  return { grid, gw, gh, block };
}

/**
 * How evenly lit the card is: darkest paper area / brightest paper area
 * (1 = perfectly even, 0.4 = a strong shadow across part of the card).
 */
export function lightingEvenness(image: GrayImage): number {
  const { grid } = paperGrid(image);
  const sorted = Array.from(grid).sort((a, b) => a - b);
  const dark = sorted[Math.floor(sorted.length * 0.1)];
  const bright = sorted[Math.floor(sorted.length * 0.9)];
  return bright ? dark / bright : 1;
}

export function flattenLighting(image: GrayImage): GrayImage {
  const { data, width, height } = image;
  const paper = paperGrid(image);
  const { gw, gh, block } = paper;
  let grid = paper.grid;

  // smooth the block grid (3 passes of a 3x3 average)
  for (let pass = 0; pass < 3; pass++) {
    const next = new Float32Array(gw * gh);
    for (let gy = 0; gy < gh; gy++) {
      for (let gx = 0; gx < gw; gx++) {
        let sum = 0;
        let count = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = gy + dy;
          if (yy < 0 || yy >= gh) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = gx + dx;
            if (xx < 0 || xx >= gw) continue;
            sum += grid[yy * gw + xx];
            count++;
          }
        }
        next[gy * gw + gx] = sum / count;
      }
    }
    grid = next;
  }

  // divide each pixel by the (bilinearly interpolated) paper colour
  for (let y = 0; y < height; y++) {
    const fy = Math.min(gh - 1, Math.max(0, (y + 0.5) / block - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(gh - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = Math.min(gw - 1, Math.max(0, (x + 0.5) / block - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(gw - 1, x0 + 1);
      const tx = fx - x0;
      const top = grid[y0 * gw + x0] * (1 - tx) + grid[y0 * gw + x1] * tx;
      const bottom = grid[y1 * gw + x0] * (1 - tx) + grid[y1 * gw + x1] * tx;
      const paper = Math.max(24, top * (1 - ty) + bottom * ty);
      const i = y * width + x;
      data[i] = (data[i] * 255) / paper;
    }
  }
  return image;
}

/**
 * Angle of the text lines in degrees (positive = text rising to the right
 * is rotated clockwise). Expects dark text on a light background.
 *
 * Method: for each candidate angle, project the dark pixels onto rows. When
 * the angle matches the text, each text line lands in a few rows (sharp
 * peaks), which gives the highest "peakiness" score.
 */
export function estimateSkewAngle(image: GrayImage, maxAngle = 20): number {
  const { data, width, height } = image;
  const xs: number[] = [];
  const ys: number[] = [];
  // Dark pixels with light paper just above or below = edges of letters.
  // Big dark areas (photos, coloured panels, table) only count at their rim.
  const reach = 3;
  for (let y = reach; y < height - reach; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      if (data[i] < 110 && (data[i - reach * width] > 170 || data[i + reach * width] > 170)) {
        xs.push(x - width / 2);
        ys.push(y - height / 2);
      }
    }
  }
  if (xs.length < 50) return 0;

  const size = Math.ceil(Math.hypot(width, height)) + 2;
  const offset = size / 2;
  const score = (degrees: number) => {
    const radians = (degrees * Math.PI) / 180;
    const sin = Math.sin(radians);
    const cos = Math.cos(radians);
    const rows = new Float32Array(size);
    for (let i = 0; i < xs.length; i++) {
      const row = Math.round(ys[i] * cos - xs[i] * sin + offset);
      if (row >= 0 && row < size) rows[row]++;
    }
    let total = 0;
    for (let r = 0; r < size; r++) total += rows[r] * rows[r];
    return total;
  };

  // coarse search, then refine around the best angle
  let best = 0;
  let bestScore = score(0);
  for (let degrees = -maxAngle; degrees <= maxAngle; degrees += 1) {
    const s = score(degrees);
    if (s > bestScore) {
      bestScore = s;
      best = degrees;
    }
  }
  const coarse = best;
  for (let degrees = coarse - 1; degrees <= coarse + 1; degrees += 0.2) {
    const s = score(degrees);
    if (s > bestScore) {
      bestScore = s;
      best = degrees;
    }
  }
  return Math.round(best * 10) / 10;
}

/**
 * Sharpness score = variance of the Laplacian (edge strength).
 * Blurry photos have soft edges and score low.
 */
export function sharpness(image: GrayImage): number {
  const { data, width, height } = image;
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const lap = data[i - width] + data[i + width] + data[i - 1] + data[i + 1] - 4 * data[i];
      sum += lap;
      sumSq += lap * lap;
      n++;
    }
  }
  if (!n) return 0;
  const mean = sum / n;
  return sumSq / n - mean * mean;
}

/** Brightness below which `pct` of the pixels fall (0.5 = median) */
export function percentile(image: GrayImage, pct: number): number {
  const histogram = new Uint32Array(256);
  for (let i = 0; i < image.data.length; i++) histogram[image.data[i]]++;
  const target = image.data.length * pct;
  let running = 0;
  for (let v = 0; v < 256; v++) {
    running += histogram[v];
    if (running >= target) return v;
  }
  return 255;
}

/**
 * Glare = a small, blown-out (pure white) patch on a card that is not white
 * itself. Returns the share of the image covered by the brightest such patch
 * (0 = no glare).
 * - plain white cards are all "white": skipped when the paper is near white
 * - a big bright area (half the card lit, half in shadow) is lighting, not glare
 */
export function glareRatio(rgba: Uint8ClampedArray, gray: GrayImage): number {
  if (percentile(gray, 0.5) >= 215) return 0;
  const { width, height } = gray;
  const cells = 8;
  const cw = Math.ceil(width / cells);
  const ch = Math.ceil(height / cells);
  const clippedPerCell = new Uint32Array(cells * cells);
  let clipped = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (rgba[o] >= 250 && rgba[o + 1] >= 250 && rgba[o + 2] >= 250) {
        clipped++;
        clippedPerCell[Math.floor(y / ch) * cells + Math.floor(x / cw)]++;
      }
    }
  }
  const total = width * height;
  const share = total ? clipped / total : 0;
  // glare is concentrated: most clipped pixels in a few cells, and not a huge area
  const busiest = [...clippedPerCell].sort((a, b) => b - a).slice(0, 4).reduce((a, b) => a + b, 0);
  if (share > 0.25 || !clipped || busiest / clipped < 0.6) return 0;
  return share;
}

/** Average brightness change between two same-size frames (0 = identical) */
export function frameDifference(a: GrayImage, b: GrayImage): number {
  if (a.data.length !== b.data.length || !a.data.length) return 255;
  let diff = 0;
  for (let i = 0; i < a.data.length; i++) diff += Math.abs(a.data[i] - b.data[i]);
  return diff / a.data.length;
}
