import { glareRatio, percentile, rgbaToGray, sharpness, type GrayImage } from "./ocrImageFilters";

/**
 * Photo quality checks: is the card sharp, bright enough, free of glare?
 * Used live in the camera (hints + auto-capture) and on the final photo.
 */

export type QualityIssue = "blurry" | "dark" | "glare";

export interface QualityReport {
  /** edge strength, corrected for contrast (so dim photos aren't called blurry) */
  sharpness: number;
  /** brightness of the brightest parts (99.5th percentile): low = photo too dark */
  brightness: number;
  glare: number;
  issue: QualityIssue | null;
  /** small grayscale copy, used to tell if the camera is held still */
  gray: GrayImage;
}

/** Width the checks run at - thresholds below are tuned for this size */
export const QUALITY_SAMPLE_WIDTH = 480;

/**
 * Below this sharpness score the text edges are too soft to read well.
 * Measured on test cards: sharp 3800-10000, slightly soft 90-630,
 * clearly blurred 5-70. Only clearly blurred photos are flagged.
 */
export const MIN_SHARPNESS = 150;
/**
 * Even dark card designs have some light text; if even the brightest bits
 * are this dim, the photo is too dark (measured: dim photos 35-82, fine 120+)
 */
const MIN_BRIGHTNESS = 100;
/** More than this share of blown-out white pixels = reflection on the card */
const MAX_GLARE = 0.06;

let sampleCanvas: HTMLCanvasElement | null = null;

/** Check an image (video frame region, canvas…) at a small fixed size */
export function checkQuality(
  source: CanvasImageSource,
  region: { x: number; y: number; width: number; height: number },
): QualityReport {
  const width = QUALITY_SAMPLE_WIDTH;
  const height = Math.max(1, Math.round((region.height / region.width) * width));
  sampleCanvas ??= document.createElement("canvas");
  sampleCanvas.width = width;
  sampleCanvas.height = height;
  const ctx = sampleCanvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas is not supported on this device.");
  ctx.drawImage(source, region.x, region.y, region.width, region.height, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);

  const gray = rgbaToGray(data, width, height);
  const low = percentile(gray, 0.02);
  const high = percentile(gray, 0.98);
  const contrast = Math.max(0.1, (high - low) / 255);
  const report = {
    sharpness: sharpness(gray) / (contrast * contrast),
    // brightest 0.5%: on a dark card design that is the light text
    brightness: percentile(gray, 0.995),
    glare: glareRatio(data, gray),
    gray,
  };
  let issue: QualityIssue | null = null;
  if (report.brightness < MIN_BRIGHTNESS) issue = "dark";
  else if (report.glare > MAX_GLARE) issue = "glare";
  else if (report.sharpness < MIN_SHARPNESS) issue = "blurry";
  return { ...report, issue };
}

/**
 * Plain-language warning for the review screen, or null if the photo is fine.
 * (Glare is only hinted live in the camera - on a finished photo it can't be
 * told apart from bright lighting reliably enough to warn about.)
 */
export function photoWarning(canvas: HTMLCanvasElement): string | null {
  const { issue } = checkQuality(canvas, { x: 0, y: 0, width: canvas.width, height: canvas.height });
  if (issue === "blurry") return "The photo looks blurry, so some details may be wrong. Scan again for better results.";
  if (issue === "dark") return "The photo is quite dark, so some details may be wrong. Try again with more light or the flash.";
  return null;
}
