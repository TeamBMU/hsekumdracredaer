/**
 * "What does it say?" - cuts one text box out of the photo for PaddleOCR's
 * reading model, and turns the model's answer into letters.
 */
import { OCR_CHARACTERS } from "./ocrCharacters";
import type { Pixels, TextBox } from "./ocrTextDetection";

/** The reading model wants every text strip exactly this high... */
export const STRIP_HEIGHT = 48;
/** ...and at least this wide (shorter strips are padded) */
const MIN_STRIP_WIDTH = 320;
const MAX_STRIP_WIDTH = 3200;

export interface ReadWord {
  text: string;
  /** 0-100 */
  confidence: number;
}

export interface ReadLine {
  text: string;
  words: ReadWord[];
}

/** Cut the (possibly tilted) box out of the photo as a straight strip for the model */
export function recognitionInput(image: Pixels, box: TextBox) {
  const textWidth = Math.min(MAX_STRIP_WIDTH, Math.max(8, Math.round((box.width / box.height) * STRIP_HEIGHT)));
  const width = Math.max(MIN_STRIP_WIDTH, textWidth);
  const size = width * STRIP_HEIGHT;
  const out = new Float32Array(size * 3);

  const { data, width: iw, height: ih } = image;
  const cos = Math.cos(box.angle);
  const sin = Math.sin(box.angle);
  const stepX = box.width / textWidth;
  const stepY = box.height / STRIP_HEIGHT;
  // shrinking: average several samples per pixel so thin strokes are not lost
  const n = Math.min(4, Math.max(1, Math.ceil(Math.max(stepX, stepY) - 0.1)));

  for (let y = 0; y < STRIP_HEIGHT; y++) {
    for (let x = 0; x < textWidth; x++) {
      let r = 0, g = 0, b = 0;
      for (let k = 0; k < n * n; k++) {
        const u = (x + ((k % n) + 0.5) / n) * stepX - box.width / 2;
        const v = (y + (Math.floor(k / n) + 0.5) / n) * stepY - box.height / 2;
        const sx = Math.max(0, Math.min(iw - 1, box.cx + u * cos - v * sin - 0.5));
        const sy = Math.max(0, Math.min(ih - 1, box.cy + u * sin + v * cos - 0.5));
        const x0 = Math.floor(sx);
        const y0 = Math.floor(sy);
        const tx = sx - x0;
        const ty = sy - y0;
        const right = x0 + 1 < iw ? 4 : 0;
        const down = y0 + 1 < ih ? iw * 4 : 0;
        const i = (y0 * iw + x0) * 4;
        const w00 = (1 - tx) * (1 - ty);
        const w10 = tx * (1 - ty);
        const w01 = (1 - tx) * ty;
        const w11 = tx * ty;
        r += data[i] * w00 + data[i + right] * w10 + data[i + down] * w01 + data[i + right + down] * w11;
        g += data[i + 1] * w00 + data[i + right + 1] * w10 + data[i + down + 1] * w01 + data[i + right + down + 1] * w11;
        b += data[i + 2] * w00 + data[i + right + 2] * w10 + data[i + down + 2] * w01 + data[i + right + down + 2] * w11;
      }
      const o = y * width + x;
      const unit = n * n * 127.5;
      out[o] = b / unit - 1;
      out[size + o] = g / unit - 1;
      out[size * 2 + o] = r / unit - 1;
    }
  }
  return { input: out, width };
}

/**
 * The model gives, for each small step along the strip, how likely each
 * character is. Class 0 = "nothing new here"; repeats of the same
 * character in neighbouring steps are one letter.
 */
export function decodeText(scores: Float32Array, steps: number, classes: number): ReadLine {
  const words: ReadWord[] = [];
  let word = "";
  let sum = 0;
  let previous = 0;
  const finishWord = () => {
    if (word) words.push({ text: word, confidence: (sum / [...word].length) * 100 });
    word = "";
    sum = 0;
  };

  for (let step = 0; step < steps; step++) {
    const at = step * classes;
    let best = 0;
    for (let c = 1; c < classes; c++) if (scores[at + c] > scores[at + best]) best = c;
    if (best !== 0 && best !== previous) {
      const character = OCR_CHARACTERS[best - 1] ?? "";
      if (character.trim()) {
        word += character;
        sum += scores[at + best];
      } else finishWord();
    }
    previous = best;
  }
  finishWord();
  return { text: words.map((w) => w.text).join(" "), words };
}
