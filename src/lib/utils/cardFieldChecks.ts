import type { CardDraft, CardDraftField, CardFieldNotes } from "@/types/card";
import type { OcrWord } from "./ocrReader";

/** Words read with less confidence than this (0-100) are flagged for checking */
const LOW_CONFIDENCE = 70;

const CHECKED_FIELDS: CardDraftField[] = [
  "name", "designation", "company", "phone", "email", "website", "address",
];

const normalise = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Flag fields whose words the OCR engine was unsure about,
 * so the review form can highlight them.
 */
export function lowConfidenceNotes(draft: CardDraft, words: OcrWord[]): CardFieldNotes {
  // lowest confidence seen for each word
  const confidence = new Map<string, number>();
  for (const word of words) {
    const key = normalise(word.text);
    if (key.length < 2) continue;
    confidence.set(key, Math.min(confidence.get(key) ?? 100, word.confidence));
  }

  const notes: CardFieldNotes = {};
  for (const field of CHECKED_FIELDS) {
    const value = draft[field];
    if (!value) continue;
    const scores = value
      .split(/[\s,]+/)
      .map(normalise)
      .filter((token) => token.length >= 2)
      .map((token) => confidence.get(token))
      .filter((score): score is number => score !== undefined);
    if (scores.length && Math.min(...scores) < LOW_CONFIDENCE) {
      notes[field] = "Some letters were hard to read - please check";
    }
  }
  return notes;
}
