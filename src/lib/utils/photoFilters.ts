/**
 * Photo filters and brightness / contrast for the scan edit screen.
 * Everything runs in the browser, on the cropped card photo.
 */

export type PhotoFilter = "original" | "autoColor" | "lightText" | "grayscale" | "whiteboard";

export const PHOTO_FILTERS: { id: PhotoFilter; label: string }[] = [
  { id: "original", label: "Original color" },
  { id: "autoColor", label: "Auto-color" },
  { id: "lightText", label: "Light text" },
  { id: "grayscale", label: "Grayscale" },
  { id: "whiteboard", label: "Whiteboard" },
];

/** Both go from -100 to 100; 0 = no change */
export interface PhotoAdjust {
  brightness: number;
  contrast: number;
}

/**
 * How the card in a photo is lit. Positions are 0-1, so it can be measured once
 * on a small copy and used for the thumbnails, the preview and the full photo.
 */
export interface PhotoLight {
  /** Light on the white paper; null = no light paper found (dark or strongly coloured card) */
  paper: { surface: number[]; low: number; high: number; tint: number[] } | null;
  /** Typical brightness of each small area */
  areas: Float32Array;
  columns: number;
  rows: number;
  /** Brightness that should become pure black / pure white */
  black: number;
  white: number;
}

/** The photo is measured in this many areas across */
const COLUMNS = 32;
/** Pixels per area, in each direction */
const AREA_SIZE = 10;
/** Less of the card than this is light paper: don't whiten it */
const MIN_PAPER_SHARE = 0.2;

const luminance = (r: number, g: number, b: number) => r * 0.299 + g * 0.587 + b * 0.114;
const limit = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/* ---------------------------------------------------------------------------
 * Measuring the light
 * ------------------------------------------------------------------------- */

interface Area {
  x: number;
  y: number;
  light: number;
  rgb: number[];
}

/** Terms of a smooth curved surface at a position (0-1) */
const terms = (x: number, y: number) => [1, x, y, x * x, x * y, y * y];
const surfaceAt = (surface: number[], x: number, y: number) =>
  surface[0] + surface[1] * x + surface[2] * y + surface[3] * x * x + surface[4] * x * y + surface[5] * y * y;

/** The smooth surface that best follows the brightness of the given areas */
function fitSurface(areas: Area[]): number[] {
  const size = 6;
  const m = Array.from({ length: size }, () => new Array<number>(size + 1).fill(0));
  for (const area of areas) {
    const t = terms(area.x, area.y);
    for (let i = 0; i < size; i++) {
      for (let j = 0; j < size; j++) m[i][j] += t[i] * t[j];
      m[i][size] += t[i] * area.light;
    }
  }
  // Prefer a flat surface where there is little to go by (the curved terms most)
  for (let i = 1; i < size; i++) m[i][i] += areas.length * (i < 3 ? 0.002 : 0.01);

  for (let i = 0; i < size; i++) {
    let pivot = i;
    for (let row = i + 1; row < size; row++) if (Math.abs(m[row][i]) > Math.abs(m[pivot][i])) pivot = row;
    [m[i], m[pivot]] = [m[pivot], m[i]];
    for (let row = 0; row < size; row++) {
      if (row === i) continue;
      const factor = m[row][i] / (m[i][i] || 1e-9);
      for (let col = i; col <= size; col++) m[row][col] -= factor * m[i][col];
    }
  }
  return m.map((row, i) => row[size] / (row[i] || 1e-9));
}

/**
 * Find the white paper: start with the brightest areas, then keep adding areas
 * that fit the same smooth light. Coloured panels and logos don't fit, so they
 * are left out (and keep their colour).
 */
function findPaper(areas: Area[]): PhotoLight["paper"] {
  const bright = areas.map((a) => a.light).sort((a, b) => a - b)[Math.floor(areas.length * 0.95)];
  if (bright < 60) return null;

  const colourful = ({ rgb }: Area) => (Math.max(...rgb) - Math.min(...rgb)) / Math.max(1, ...rgb);
  let members = areas.filter((a) => a.light >= bright * 0.85 && colourful(a) <= 0.5);
  if (members.length < 6) return null;

  let surface: number[] = [];
  let tint = [1, 1, 1];
  for (let round = 0; round < 10; round++) {
    surface = fitSurface(members);
    tint = [0, 1, 2].map((c) => members.reduce((sum, a) => sum + a.rgb[c] / a.light, 0) / members.length);
    const next = areas.filter((a) => {
      if (a.light < bright * 0.3) return false;
      const fit = a.light / Math.max(1, surfaceAt(surface, a.x, a.y));
      return fit > 0.85 && fit < 1.15 && a.rgb.every((v, c) => Math.abs(v / a.light - tint[c]) < 0.2);
    });
    if (next.length < 6) break;
    members = next;
  }
  if (members.length < areas.length * MIN_PAPER_SHARE) return null;

  const low = Math.min(...members.map((a) => a.light));
  const high = Math.max(...members.map((a) => a.light));
  return { surface, low, high, tint };
}

/** Measure how the card is lit (works on a small copy, so it is fast) */
export function measurePhotoLight(photo: HTMLCanvasElement): PhotoLight {
  const columns = COLUMNS;
  const rows = Math.max(4, Math.round((COLUMNS * photo.height) / photo.width));
  const width = columns * AREA_SIZE;
  const height = rows * AREA_SIZE;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas is not supported on this device.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(photo, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);

  // The fairly bright pixels of each area = its background (not the letters on it)
  const areas: Area[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const pixels: number[][] = [];
      for (let y = row * AREA_SIZE; y < (row + 1) * AREA_SIZE; y++) {
        for (let x = col * AREA_SIZE; x < (col + 1) * AREA_SIZE; x++) {
          const o = (y * width + x) * 4;
          pixels.push([data[o], data[o + 1], data[o + 2]]);
        }
      }
      pixels.sort((a, b) => luminance(a[0], a[1], a[2]) - luminance(b[0], b[1], b[2]));
      const typical = pixels.slice(Math.floor(pixels.length * 0.65), Math.floor(pixels.length * 0.8));
      const rgb = [0, 1, 2].map((c) => typical.reduce((sum, p) => sum + p[c], 0) / typical.length);
      areas.push({
        x: (col + 0.5) / columns,
        y: (row + 0.5) / rows,
        light: Math.max(1, luminance(rgb[0], rgb[1], rgb[2])),
        rgb,
      });
    }
  }

  const paper = findPaper(areas);

  // Darkest and brightest parts, as a share of the paper's brightness
  const levels: number[] = [];
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const o = (y * width + x) * 4;
      const value = luminance(data[o], data[o + 1], data[o + 2]);
      const full = paper ? limit(surfaceAt(paper.surface, x / width, y / height), paper.low, paper.high) : 255;
      levels.push(value / full);
    }
  }
  levels.sort((a, b) => a - b);
  const black = Math.min(0.3, levels[Math.floor(levels.length * 0.005)]);
  const white = paper ? 0.92 : Math.max(black + 0.3, levels[Math.floor(levels.length * 0.995)]);

  return { paper, areas: Float32Array.from(areas, (a) => a.light), columns, rows, black, white };
}

/* ---------------------------------------------------------------------------
 * Filters
 * ------------------------------------------------------------------------- */

/** Brightness of the area around a position, blended between areas */
function areaLight({ areas, columns, rows }: PhotoLight, u: number, v: number) {
  const fx = limit(u * columns - 0.5, 0, columns - 1);
  const fy = limit(v * rows - 0.5, 0, rows - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(columns - 1, x0 + 1);
  const y1 = Math.min(rows - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;
  const top = areas[y0 * columns + x0] * (1 - tx) + areas[y0 * columns + x1] * tx;
  const bottom = areas[y1 * columns + x0] * (1 - tx) + areas[y1 * columns + x1] * tx;
  return top * (1 - ty) + bottom * ty;
}

/** Apply a filter; returns new pixels (the photo itself is not changed) */
export function applyPhotoFilter(photo: HTMLCanvasElement, filter: PhotoFilter, light: PhotoLight): ImageData {
  const ctx = photo.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas is not supported on this device.");
  const { width, height } = photo;
  const image = ctx.getImageData(0, 0, width, height);
  if (filter === "original") return image;

  const { data } = image;
  const { paper } = light;
  // darkest part -> black, but gently, so dark colours (navy, purple) don't turn black
  const black = light.black * (filter === "lightText" && paper ? 1 : 0.6);
  const white = filter === "whiteboard" ? black + (light.white - black) * 0.94 : light.white;
  // how vivid the colours become
  const colour = { autoColor: 1.15, lightText: 1.4, grayscale: 0, whiteboard: 1.35 }[filter];
  // over 1 = middle tones darker (faint text on paper); under 1 = lighter (faint text on a dark card)
  const tone = { autoColor: 1, lightText: paper ? 1.9 : 0.6, grayscale: 1, whiteboard: paper ? 1.3 : 0.85 }[filter];
  const toneTable = new Float32Array(256);
  for (let i = 0; i < 256; i++) toneTable[i] = 255 * (i / 255) ** tone;

  const range = white - black;
  for (let y = 0, o = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    for (let x = 0; x < width; x++, o += 4) {
      const u = (x + 0.5) / width;
      let r: number;
      let g: number;
      let b: number;
      if (paper) {
        // light card: the paper becomes white everywhere
        let full = limit(surfaceAt(paper.surface, u, v), paper.low, paper.high);
        // whiteboard also removes hard shadows, by following each small area
        if (filter === "whiteboard") full = limit(areaLight(light, u, v), full * 0.85, full);
        r = toneTable[Math.round(limit((data[o] / (full * paper.tint[0]) - black) / range, 0, 1) * 255)];
        g = toneTable[Math.round(limit((data[o + 1] / (full * paper.tint[1]) - black) / range, 0, 1) * 255)];
        b = toneTable[Math.round(limit((data[o + 2] / (full * paper.tint[2]) - black) / range, 0, 1) * 255)];
      } else {
        // dark or coloured card: only stronger contrast, so its colour stays the same
        const before = Math.max(1, luminance(data[o], data[o + 1], data[o + 2]));
        const gain = toneTable[Math.round(limit((before / 255 - black) / range, 0, 1) * 255)] / before;
        r = data[o] * gain;
        g = data[o + 1] * gain;
        b = data[o + 2] * gain;
      }
      const gray = luminance(r, g, b);
      data[o] = gray + (r - gray) * colour;
      data[o + 1] = gray + (g - gray) * colour;
      data[o + 2] = gray + (b - gray) * colour;
    }
  }
  return image;
}

/** Brightness and contrast; returns new pixels */
export function adjustPhoto(image: ImageData, { brightness, contrast }: PhotoAdjust): ImageData {
  const factor = contrast >= 0 ? 1 + contrast / 100 : 1 + (contrast / 100) * 0.7;
  const table = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) table[i] = (i - 128) * factor + 128 + brightness;

  const out = new ImageData(image.width, image.height);
  for (let o = 0; o < image.data.length; o += 4) {
    out.data[o] = table[image.data[o]];
    out.data[o + 1] = table[image.data[o + 1]];
    out.data[o + 2] = table[image.data[o + 2]];
    out.data[o + 3] = image.data[o + 3];
  }
  return out;
}

/** The finished full-size photo: filter, then brightness and contrast */
export function finishPhoto(
  photo: HTMLCanvasElement,
  filter: PhotoFilter,
  adjust: PhotoAdjust,
  light: PhotoLight,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = photo.width;
  canvas.height = photo.height;
  canvas
    .getContext("2d", { willReadFrequently: true })
    ?.putImageData(adjustPhoto(applyPhotoFilter(photo, filter, light), adjust), 0, 0);
  return canvas;
}
