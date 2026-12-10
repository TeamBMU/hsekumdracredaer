/** Messages between the page and the background reading worker (ocrWorker.ts) */

export interface OcrWord {
  text: string;
  /** 0-100 */
  confidence: number;
}

export interface OcrResult {
  text: string;
  /** 0-100, average over the letters */
  confidence: number;
  words: OcrWord[];
}

/** Where the worker downloads its files from (all on our own site) */
export interface OcrFiles {
  engine: string;
  detection: string;
  recognition: string;
}

export type OcrRequest =
  | { type: "load"; files: OcrFiles }
  | { type: "read"; id: number; pixels: Uint8ClampedArray; width: number; height: number; small: Uint8ClampedArray; smallWidth: number; smallHeight: number };

export type OcrReply =
  | { type: "ready" }
  | { type: "failed"; id?: number; message: string }
  | { type: "progress"; id: number; value: number }
  | { type: "done"; id: number; result: OcrResult };
