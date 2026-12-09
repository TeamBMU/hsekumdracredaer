import type { CardDraft, CardDraftField, CardFieldNotes } from "@/types/card";
import { detectCardCorners, quadSkew } from "./cardDetect";
import { lowConfidenceNotes } from "./cardFieldChecks";
import { mergeBackSide, parseCard } from "./cardTextParser";
import {
  OCR_MAX_WIDTH,
  OCR_TARGET_WIDTH,
  measureLighting,
  measureTextAngle,
  prepareForOcr,
  warpQuadToCanvas,
  type OcrImageStyle,
} from "./imagePreprocess";
import { readCardText, type OcrResult, type OcrWord } from "./ocrReader";

/**
 * The full "photo -> filled-in fields" pipeline:
 * 1. measure the text angle and the lighting; straighten a turned card
 * 2. read the card normally
 * 3. if the reading was unsure or the light uneven: read again with shadows
 *    removed (and small text enlarged), then with "find text anywhere"
 *    layout if still unsure, then with light/dark swapped if nothing was found
 * 4. keep the best reading, fill gaps from the others
 * 5. flag fields that were hard to read or guessed
 */

export type ScanProgressHandler = (percent: number, label: string) => void;

/** Page confidence (0-100) at which one reading is trusted without a second one */
const CONFIDENT_READING = 88;
/** Below this, also try the "text anywhere" layout */
const UNSURE_READING = 70;
/** Darkest / brightest paper area below this = a shadow across the card */
const EVEN_LIGHTING = 0.75;
/** Reading score (≈ confidently read letters) that means "basically nothing found" */
const NEARLY_NOTHING = 25;
/** Word height (px) below which text is enlarged for a second reading */
const SMALL_TEXT_HEIGHT = 22;
const TARGET_TEXT_HEIGHT = 30;

interface Reading extends OcrResult {
  style: OcrImageStyle;
  width: number;
}

/** Roughly "how many letters were read confidently" - used to pick the best reading */
function readingScore(result: OcrResult) {
  return result.words.reduce((sum, word) => {
    const letters = word.text.replace(/[^a-z0-9@.]/gi, "").length;
    return sum + letters * (word.confidence / 100) ** 2;
  }, 0);
}

function medianWordHeight(words: OcrWord[]) {
  const heights = words
    .filter((word) => word.confidence >= 60 && word.text.replace(/[^a-z0-9]/gi, "").length >= 3)
    .map((word) => word.height)
    .sort((a, b) => a - b);
  return heights.length ? heights[Math.floor(heights.length / 2)] : 0;
}

/** Read a card photo, re-reading in other ways when the first result is unsure */
export async function readCardImage(
  colour: HTMLCanvasElement,
  onProgress?: ScanProgressHandler,
): Promise<Reading[]> {
  const readings: Reading[] = [];
  const read = async (
    style: OcrImageStyle,
    width: number,
    layout: "auto" | "sparse",
    from: number,
    to: number,
    label: string,
    flip = false,
  ) => {
    onProgress?.(from, label);
    const result = await readCardText(prepareForOcr(colour, style, width, flip, angle), {
      layout,
      onProgress: (value, status) => {
        if (status === "recognizing text") onProgress?.(Math.round(from + value * (to - from)), label);
      },
    });
    // nothing read = nothing to be confident about (Tesseract reports high
    // confidence for an empty page)
    const confidence = result.text.trim() ? result.confidence : 0;
    const reading = { ...result, confidence, style, width };
    readings.push(reading);
    return reading;
  };

  // Cards photographed slightly turned are straightened before reading
  const angle = measureTextAngle(colour);
  // A shadow across the card: the first reading can be confident about the lit
  // part and simply miss the dark part, so always read the shadow-free version too
  const unevenLight = measureLighting(colour) < EVEN_LIGHTING;

  const first = await read("plain", OCR_TARGET_WIDTH, "auto", 0, 55, "Reading the card");

  const textHeight = medianWordHeight(first.words);
  const width =
    textHeight && textHeight < SMALL_TEXT_HEIGHT
      ? Math.min(OCR_MAX_WIDTH, Math.round((OCR_TARGET_WIDTH * TARGET_TEXT_HEIGHT) / textHeight))
      : OCR_TARGET_WIDTH;

  if (unevenLight || first.confidence < CONFIDENT_READING || width !== OCR_TARGET_WIDTH) {
    await read("flattened", width, "auto", 55, 85, "Double-checking hard-to-read parts");
    const best = [...readings].sort((a, b) => readingScore(b) - readingScore(a))[0];
    if (best.confidence < UNSURE_READING) {
      await read(best.style, best.width, "sparse", 85, 99, "Looking for text in other places");
    }
  }

  // Almost nothing found: maybe light text was taken for dark (or the other
  // way round) - one more try with light and dark swapped
  if (Math.max(...readings.map(readingScore)) < NEARLY_NOTHING) {
    await read("flattened", width, "auto", 90, 99, "Trying once more", true);
  }

  onProgress?.(100, "Done");
  return readings.sort((a, b) => readingScore(b) - readingScore(a));
}

const FILLABLE: CardDraftField[] = ["name", "designation", "company", "phone", "email", "website", "address", "city"];

export interface ScanResult {
  draft: CardDraft;
  notes: CardFieldNotes;
}

/** Front of the card: best reading, gaps filled from the other readings */
export async function scanCardFront(colour: HTMLCanvasElement, onProgress?: ScanProgressHandler): Promise<ScanResult> {
  const [best, ...others] = await readCardImage(colour, onProgress);
  const parsed = parseCard(best.text);
  const draft = parsed.draft;
  const notes: CardFieldNotes = { ...lowConfidenceNotes(draft, best.words), ...parsed.notes };

  for (const other of others) {
    const extra = parseCard(other.text);
    const extraChecks = lowConfidenceNotes(extra.draft, other.words);
    for (const field of FILLABLE) {
      if (!draft[field] && extra.draft[field]) {
        (draft as Record<CardDraftField, string | null>)[field] = extra.draft[field];
        const note = extra.notes[field] ?? extraChecks[field];
        if (note) notes[field] = note;
      }
    }
  }
  return { draft, notes };
}

/** Back of the card: fills only what the front didn't have */
export async function scanCardBack(
  colour: HTMLCanvasElement,
  front: CardDraft,
  onProgress?: ScanProgressHandler,
): Promise<ScanResult & { text: string }> {
  const [best] = await readCardImage(colour, onProgress);
  const merged = mergeBackSide(front, best.text);
  const checks = lowConfidenceNotes(merged.draft, best.words);
  const notes: CardFieldNotes = {};
  for (const field of Object.keys(merged.notes) as CardDraftField[]) notes[field] = merged.notes[field];
  for (const field of FILLABLE) {
    if (!front[field] && merged.draft[field] && checks[field]) notes[field] ??= checks[field];
  }
  return { ...merged, notes, text: best.text };
}

/**
 * Camera photos: if the card sits clearly inside the frame at an angle,
 * cut it out and straighten it. Otherwise the photo is used as it is.
 */
export function straightenCard(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const { quad, confident } = detectCardCorners(canvas);
  if (!confident) return canvas;
  const [tl, tr, br, bl] = quad;
  const area =
    Math.abs((tl.x * tr.y - tr.x * tl.y) + (tr.x * br.y - br.x * tr.y) + (br.x * bl.y - bl.x * br.y) + (bl.x * tl.y - tl.x * bl.y)) / 2;
  const share = area / (canvas.width * canvas.height);
  const width = Math.max(Math.hypot(tr.x - tl.x, tr.y - tl.y), Math.hypot(br.x - bl.x, br.y - bl.y));
  const height = Math.max(Math.hypot(bl.x - tl.x, bl.y - tl.y), Math.hypot(br.x - tr.x, br.y - tr.y));
  const ratio = Math.max(width, height) / Math.max(1, Math.min(width, height));

  // Must look like a business card (85x55 mm ~ 1.55-1.8) filling a good part of the photo
  const believable = share > 0.35 && share < 0.97 && ratio > 1.3 && ratio < 2.1;
  const worthIt = quadSkew(quad) > 0.02 || share < 0.85; // tilted, or lots of table around it
  return believable && worthIt ? warpQuadToCanvas(canvas, quad) : canvas;
}
