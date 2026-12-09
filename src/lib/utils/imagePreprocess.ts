/**
 * Browser-side image helpers for card scanning.
 * - cropping the camera frame to the card guide
 * - straightening a card photographed at an angle (4 corners -> rectangle)
 * - producing clean grayscale copies for OCR
 */

import {
  estimateSkewAngle,
  flattenLighting,
  invert,
  lightingEvenness,
  meanBrightness,
  rgbaToGray,
  stretchContrast,
  type GrayImage,
} from "./ocrImageFilters";

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/** Card corners in order: top-left, top-right, bottom-right, bottom-left */
export type Quad = [Point, Point, Point, Point];

/** Ideal width for OCR - Tesseract reads best around 1200-1800 px wide */
export const OCR_TARGET_WIDTH = 1600;

/** Largest OCR image (when small text is enlarged) */
export const OCR_MAX_WIDTH = 3200;

/** Max width of the colour image kept for preview / upload */
const PREVIEW_MAX_WIDTH = 2000;

function createCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas is not supported on this device.");
  return { canvas, ctx };
}

/**
 * Draw a region of any image source onto a new canvas, resized to `targetWidth`.
 */
export function cropToCanvas(
  source: CanvasImageSource,
  crop: CropRect,
  targetWidth: number = PREVIEW_MAX_WIDTH,
): HTMLCanvasElement {
  const scale = Math.min(targetWidth / crop.width, 3);
  const { canvas, ctx } = createCanvas(crop.width * scale, crop.height * scale);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(
    source,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  return canvas;
}

/**
 * Map the on-screen card guide (inside a container showing the video with
 * `object-fit: cover`) to pixel coordinates of the real video frame.
 */
export function guideRectToVideoCrop(
  video: HTMLVideoElement,
  container: DOMRect,
  guide: DOMRect,
): CropRect {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const scale = Math.max(container.width / vw, container.height / vh);
  const offsetX = (container.width - vw * scale) / 2;
  const offsetY = (container.height - vh * scale) / 2;

  const x = (guide.left - container.left - offsetX) / scale;
  const y = (guide.top - container.top - offsetY) / scale;
  const width = guide.width / scale;
  const height = guide.height / scale;

  // Clamp inside the video frame
  const cx = Math.max(0, x);
  const cy = Math.max(0, y);
  return {
    x: cx,
    y: cy,
    width: Math.min(vw - cx, width),
    height: Math.min(vh - cy, height),
  };
}

/** Load an uploaded file as a bitmap (respects EXIF orientation) */
export async function fileToBitmap(file: File): Promise<ImageBitmap> {
  return createImageBitmap(file, { imageOrientation: "from-image" });
}

/** Read any image source as a grayscale array, resized to `width` */
export function sourceToGray(source: CanvasImageSource, srcWidth: number, srcHeight: number, width: number): GrayImage {
  const scale = width / srcWidth;
  const { canvas, ctx } = createCanvas(width, srcHeight * scale);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return rgbaToGray(data, canvas.width, canvas.height);
}

/* ---------------------------------------------------------------------------
 * Straightening (perspective correction)
 * ------------------------------------------------------------------------- */

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Homography that maps the unit square corners (0,0) (1,0) (1,1) (0,1)
 * onto the quad. Returns [a,b,c,d,e,f,g,h] for
 * x = (a u + b v + c) / (g u + h v + 1), y = (d u + e v + f) / (g u + h v + 1)
 */
function squareToQuad([p0, p1, p2, p3]: Quad) {
  const dx1 = p1.x - p2.x;
  const dx2 = p3.x - p2.x;
  const dy1 = p1.y - p2.y;
  const dy2 = p3.y - p2.y;
  const sx = p0.x - p1.x + p2.x - p3.x;
  const sy = p0.y - p1.y + p2.y - p3.y;
  const det = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (sx * dy2 - dx2 * sy) / det;
  const h = (dx1 * sy - sx * dy1) / det;
  return [
    p1.x - p0.x + g * p1.x,
    p3.x - p0.x + h * p3.x,
    p0.x,
    p1.y - p0.y + g * p1.y,
    p3.y - p0.y + h * p3.y,
    p0.y,
    g,
    h,
  ];
}

/**
 * Cut the card out of a photo using its 4 corners and flatten it into a
 * straight rectangle (fixes cards photographed at an angle).
 */
export function warpQuadToCanvas(
  source: HTMLCanvasElement,
  quad: Quad,
  maxWidth: number = PREVIEW_MAX_WIDTH,
): HTMLCanvasElement {
  const [tl, tr, br, bl] = quad;
  let outW = Math.max(distance(tl, tr), distance(bl, br));
  let outH = Math.max(distance(tl, bl), distance(tr, br));
  const scale = Math.min(maxWidth / outW, 3);
  outW = Math.round(outW * scale);
  outH = Math.round(outH * scale);

  const srcCtx = source.getContext("2d", { willReadFrequently: true });
  if (!srcCtx) throw new Error("Canvas is not supported on this device.");
  const src = srcCtx.getImageData(0, 0, source.width, source.height);
  const sw = source.width;
  const sh = source.height;
  const sp = src.data;

  const { canvas, ctx } = createCanvas(outW, outH);
  const out = ctx.createImageData(outW, outH);
  const op = out.data;
  const [a, b, c, d, e, f, g, h] = squareToQuad(quad);

  for (let y = 0; y < outH; y++) {
    const v = (y + 0.5) / outH;
    for (let x = 0; x < outW; x++) {
      const u = (x + 0.5) / outW;
      const w = g * u + h * v + 1;
      const sx = (a * u + b * v + c) / w - 0.5;
      const sy = (d * u + e * v + f) / w - 0.5;
      // bilinear sample
      const x0 = Math.max(0, Math.min(sw - 1, Math.floor(sx)));
      const y0 = Math.max(0, Math.min(sh - 1, Math.floor(sy)));
      const x1 = Math.min(sw - 1, x0 + 1);
      const y1 = Math.min(sh - 1, y0 + 1);
      const tx = Math.max(0, Math.min(1, sx - x0));
      const ty = Math.max(0, Math.min(1, sy - y0));
      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;
      const o = (y * outW + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const top = sp[i00 + ch] * (1 - tx) + sp[i10 + ch] * tx;
        const bottom = sp[i01 + ch] * (1 - tx) + sp[i11 + ch] * tx;
        op[o + ch] = top * (1 - ty) + bottom * ty;
      }
      op[o + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  return canvas;
}

/* ---------------------------------------------------------------------------
 * OCR versions of a card photo
 * ------------------------------------------------------------------------- */

export type OcrImageStyle =
  /** grayscale + contrast (best for clean, evenly lit cards) */
  | "plain"
  /** shadows and uneven light removed first */
  | "flattened";

/**
 * Is this a dark card (light text on a dark background)?
 * Judged on the middle of the image - that is the card itself, even when
 * some table or shadow is left around the edges.
 */
function isDarkCard(gray: GrayImage) {
  const { data, width, height } = gray;
  let sum = 0;
  let count = 0;
  for (let y = Math.floor(height * 0.2); y < height * 0.8; y += 2) {
    for (let x = Math.floor(width * 0.2); x < width * 0.8; x += 2) {
      sum += data[y * width + x];
      count++;
    }
  }
  return count ? sum / count < 110 : meanBrightness(gray) < 110;
}

/**
 * Build an OCR-ready grayscale copy of a card photo.
 * Dark cards (light text) are inverted so the text is always dark on light;
 * `flip` reverses that choice (used as a last try when nothing was found).
 * `width` lets the caller enlarge small text.
 */
export function prepareForOcr(
  colour: HTMLCanvasElement,
  style: OcrImageStyle = "plain",
  width: number = OCR_TARGET_WIDTH,
  flip = false,
  /** text angle from measureTextAngle - the image is turned back by this much */
  angle = 0,
): HTMLCanvasElement {
  const targetWidth = Math.min(width, colour.width * 3, OCR_MAX_WIDTH);
  const gray = sourceToGray(colour, colour.width, colour.height, targetWidth);

  if (isDarkCard(gray) !== flip) invert(gray);
  if (style === "flattened") flattenLighting(gray);
  stretchContrast(gray, style === "flattened" ? 0.01 : 0.02, 0.98);

  const { canvas, ctx } = createCanvas(gray.width, gray.height);
  const image = ctx.createImageData(gray.width, gray.height);
  for (let i = 0, o = 0; i < gray.data.length; i++, o += 4) {
    const v = gray.data[i];
    image.data[o] = v;
    image.data[o + 1] = v;
    image.data[o + 2] = v;
    image.data[o + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return Math.abs(angle) >= MIN_STRAIGHTEN_ANGLE ? rotateCanvas(canvas, -angle) : canvas;
}

/** Text tilted less than this (degrees) is read as it is */
const MIN_STRAIGHTEN_ANGLE = 0.8;

/** Turn a canvas by `degrees` (clockwise), growing it so no corner is cut; new area is white */
function rotateCanvas(source: HTMLCanvasElement, degrees: number) {
  const radians = (degrees * Math.PI) / 180;
  const sin = Math.abs(Math.sin(radians));
  const cos = Math.abs(Math.cos(radians));
  const { canvas, ctx } = createCanvas(
    source.width * cos + source.height * sin,
    source.width * sin + source.height * cos,
  );
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(radians);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return canvas;
}

/**
 * Angle of the text on the card (degrees), measured on a small, cleaned-up
 * copy. Cards photographed slightly turned are straightened before reading.
 */
export function measureTextAngle(colour: HTMLCanvasElement): number {
  const gray = sourceToGray(colour, colour.width, colour.height, Math.min(500, colour.width));
  if (isDarkCard(gray)) invert(gray);
  flattenLighting(gray);
  stretchContrast(gray, 0.01, 0.98);
  return estimateSkewAngle(gray);
}

/** How evenly the card is lit (1 = even, lower = shadows), measured on a small copy */
export function measureLighting(colour: HTMLCanvasElement): number {
  const gray = sourceToGray(colour, colour.width, colour.height, Math.min(400, colour.width));
  if (isDarkCard(gray)) invert(gray);
  return lightingEvenness(gray);
}

/** Canvas -> Blob (WebP where the browser supports it, else JPEG) */
export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (webp) => {
        if (webp && webp.type === "image/webp") return resolve(webp);
        canvas.toBlob(
          (jpeg) => (jpeg ? resolve(jpeg) : reject(new Error("Could not encode image."))),
          "image/jpeg",
          0.9,
        );
      },
      "image/webp",
      0.9,
    );
  });
}
