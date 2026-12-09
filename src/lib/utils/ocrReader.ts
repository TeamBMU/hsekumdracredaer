import type { Worker } from "tesseract.js";

/**
 * Tesseract.js wrapper. The OCR engine (~10 MB with English data) is loaded
 * only when first needed and then reused for every scan.
 */

export type OcrProgressHandler = (progress: number, status: string) => void;

/** "eng" = English only; "eng+hin" = English + Hindi (bigger download, a bit slower) */
export type OcrLanguages = "eng" | "eng+hin";

export interface OcrWord {
  text: string;
  /** 0-100 */
  confidence: number;
  /** height of the word box in pixels */
  height: number;
}

export interface OcrResult {
  text: string;
  /** 0-100, average over the page */
  confidence: number;
  words: OcrWord[];
}

export interface ReadOptions {
  /** "auto" = normal page layout; "sparse" = find text anywhere, in any order */
  layout?: "auto" | "sparse";
  onProgress?: OcrProgressHandler;
}

let workerPromise: Promise<Worker> | null = null;
let workerLanguages: OcrLanguages = "eng";
let wantedLanguages: OcrLanguages = "eng";
let progressHandler: OcrProgressHandler | null = null;

function getWorker(): Promise<Worker> {
  if (!workerPromise) {
    const languages = wantedLanguages;
    workerPromise = (async () => {
      const { createWorker, PSM } = await import("tesseract.js");
      const worker = await createWorker(languages, undefined, {
        logger: (m) => progressHandler?.(m.progress, m.status),
      });
      await worker.setParameters({
        tessedit_pageseg_mode: PSM.AUTO,
        preserve_interword_spaces: "1",
        user_defined_dpi: "300",
      });
      workerLanguages = languages;
      return worker;
    })().catch((error) => {
      workerPromise = null; // allow a retry
      throw error;
    });
  }
  return workerPromise;
}

/** Choose the card languages. The engine reloads on the next scan if this changed. */
export function setOcrLanguages(languages: OcrLanguages): void {
  wantedLanguages = languages;
  if (workerPromise && workerLanguages !== languages) {
    const old = workerPromise;
    workerPromise = null;
    old.then((worker) => worker.terminate()).catch(() => {});
  }
}

/** Start loading the OCR engine in the background (e.g. when the camera opens) */
export function warmUpOcr(): void {
  getWorker().catch(() => {
    /* surfaced again on the real scan */
  });
}

/** Read all text (with per-word confidence) from a prepared card image */
export async function readCardText(
  image: HTMLCanvasElement,
  { layout = "auto", onProgress }: ReadOptions = {},
): Promise<OcrResult> {
  progressHandler = onProgress ?? null;
  try {
    const worker = await getWorker();
    const { PSM } = await import("tesseract.js");
    await worker.setParameters({
      tessedit_pageseg_mode: layout === "sparse" ? PSM.SPARSE_TEXT : PSM.AUTO,
    });
    // rotateAuto: Tesseract measures the text angle and straightens slightly tilted cards
    const { data } = await worker.recognize(image, { rotateAuto: true }, { text: true, blocks: true });

    const words: OcrWord[] = [];
    for (const block of data.blocks ?? []) {
      for (const paragraph of block.paragraphs) {
        for (const line of paragraph.lines) {
          for (const word of line.words) {
            words.push({
              text: word.text,
              confidence: word.confidence,
              height: word.bbox.y1 - word.bbox.y0,
            });
          }
        }
      }
    }
    return { text: data.text, confidence: data.confidence, words };
  } finally {
    progressHandler = null;
  }
}
