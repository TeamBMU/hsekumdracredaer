import type { CardDraft, CardDraftField, CardFieldNotes } from "@/types/card";
import { CARD_FIELDS } from "@/constants/cardFields";
import { detectCardCorners, quadSkew } from "./cardDetect";
import { lowConfidenceNotes } from "./cardFieldChecks";
import { mergeBackSide, parseCard } from "./cardTextParser";
import {
  prepareForOcr,
  resizeForOcr,
  warpQuadToCanvas,
} from "./imagePreprocess";
import { readCardText, type OcrResult } from "./ocrReader";

/**
 * The full "photo -> filled-in fields" pipeline:
 * 1. read the colour photo (PaddleOCR handles turned cards and dark cards itself)
 * 2. if the reading was unsure: read again with shadows
 *    removed
 * 3. if almost nothing was found: read again with light/dark swapped
 * 4. keep the best reading, fill gaps from the others
 * 5. flag fields that were hard to read or guessed
 */

export type ScanProgressHandler = (percent: number, label: string) => void;

/** Confidence (0-100) at which one reading is trusted without a second one */
const CONFIDENT_READING = 93;
/** Reading score (≈ confidently read letters) that means "basically nothing found" */
const NEARLY_NOTHING = 25;

/** Roughly "how many letters were read confidently" - used to pick the best reading */
function readingScore(result: OcrResult) {
  return result.words.reduce((sum, word) => {
    const letters = word.text.replace(/[^a-z0-9@.]/gi, "").length;
    return sum + letters * (word.confidence / 100) ** 2;
  }, 0);
}

/** Read a card photo, re-reading in other ways when the first result is unsure */
export async function readCardImage(
  colour: HTMLCanvasElement,
  onProgress?: ScanProgressHandler,
): Promise<OcrResult[]> {
  const readings: OcrResult[] = [];
  const read = async (image: HTMLCanvasElement, from: number, to: number, label: string) => {
    onProgress?.(from, label);
    const reading = await readCardText(image, (value) =>
      onProgress?.(Math.round(from + value * (to - from)), label),
    );
    readings.push(reading);
    return reading;
  };

  const first = await read(resizeForOcr(colour), 0, 60, "Reading the card");
  if (first.confidence < CONFIDENT_READING) {
    await read(prepareForOcr(colour), 60, 90, "Double-checking hard-to-read parts");
  }

  // Almost nothing found: one more try with light and dark swapped
  if (Math.max(...readings.map(readingScore)) < NEARLY_NOTHING) {
    await read(prepareForOcr(colour, true), 90, 99, "Trying once more");
  }

  onProgress?.(100, "Done");
  return readings.sort((a, b) => readingScore(b) - readingScore(a));
}

const FILLABLE: CardDraftField[] = CARD_FIELDS.map((field) => field.key);

export interface ScanResult {
  draft: CardDraft;
  notes: CardFieldNotes;
}

/**
 * Keep only the details the app uses. The parser also finds the name, address
 * and so on (it needs them to tell which line is the company), but they are
 * not shown or saved as details.
 */
function keepUsedDetails(draft: CardDraft, notes: CardFieldNotes): ScanResult {
  const kept: CardDraft = { ...draft, name: null, designation: null, address: null, city: null, notes: null };
  const keptNotes: CardFieldNotes = {};
  for (const field of FILLABLE) if (notes[field]) keptNotes[field] = notes[field];
  return { draft: kept, notes: keptNotes };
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
  return keepUsedDetails(draft, notes);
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
  return { ...keepUsedDetails(merged.draft, notes), text: best.text };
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
