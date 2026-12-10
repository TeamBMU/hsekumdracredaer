import type { OcrFiles, OcrReply, OcrRequest, OcrResult, OcrWord } from "@/lib/ocr/ocrMessages";
import { detectionInputSize } from "@/lib/ocr/ocrTextDetection";

export type { OcrResult, OcrWord };

/**
 * PaddleOCR, running in the browser. The engine and its two models are
 * downloaded from our own site when first needed, kept by the browser's
 * cache, and reused for every scan.
 */

export type OcrProgressHandler = (progress: number) => void;

interface Job {
  resolve: (result: OcrResult) => void;
  reject: (error: Error) => void;
  onProgress?: OcrProgressHandler;
}

let readerPromise: Promise<Worker> | null = null;
let nextJob = 1;
const jobs = new Map<number, Job>();

function ocrFiles(): OcrFiles {
  const absolute = (url: URL) => new URL(url.href, window.location.href).href;
  return {
    engine: absolute(new URL("onnxruntime-web/ort-wasm-simd-threaded.wasm", import.meta.url)),
    detection: absolute(new URL("../ocr/models/pp-ocrv5-text-detection.onnx", import.meta.url)),
    recognition: absolute(new URL("../ocr/models/pp-ocrv5-english-recognition.onnx", import.meta.url)),
  };
}

const send = (worker: Worker, message: OcrRequest, transfer: Transferable[] = []) =>
  worker.postMessage(message, transfer);

function getReader(): Promise<Worker> {
  readerPromise ??= new Promise<Worker>((resolve, reject) => {
    const worker = new Worker(new URL("../ocr/ocrWorker.ts", import.meta.url), { type: "module" });

    /** The worker is broken: fail whatever is waiting, and start fresh next time */
    const giveUp = (message: string) => {
      const error = new Error(message);
      readerPromise = null;
      worker.terminate();
      reject(error);
      jobs.forEach((job) => job.reject(error));
      jobs.clear();
    };

    worker.onerror = (event) => giveUp(event.message || "The card reader could not start");
    worker.onmessage = ({ data }: MessageEvent<OcrReply>) => {
      if (data.type === "ready") return resolve(worker);
      if (data.id === undefined) return giveUp(data.type === "failed" ? data.message : "Unexpected reply");
      const job = jobs.get(data.id);
      if (data.type === "progress") return job?.onProgress?.(data.value);
      jobs.delete(data.id);
      if (data.type === "done") job?.resolve(data.result);
      else job?.reject(new Error(data.message));
    };
    send(worker, { type: "load", files: ocrFiles() });
  });
  return readerPromise;
}

/** Start loading the OCR engine in the background (e.g. when the camera opens) */
export function warmUpOcr(): void {
  getReader().catch(() => {
    /* surfaced again on the real scan */
  });
}

function pixelsOf(source: HTMLCanvasElement, width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas is not supported on this device.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, width, height);
  return ctx.getImageData(0, 0, width, height).data;
}

/** Read all text (with per-word confidence) from a card image */
export async function readCardText(image: HTMLCanvasElement, onProgress?: OcrProgressHandler): Promise<OcrResult> {
  const worker = await getReader();
  const size = detectionInputSize({ width: image.width, height: image.height });
  const pixels = pixelsOf(image, image.width, image.height);
  const small = pixelsOf(image, size.width, size.height);
  return new Promise((resolve, reject) => {
    const id = nextJob++;
    jobs.set(id, { resolve, reject, onProgress });
    send(
      worker,
      { type: "read", id, pixels, width: image.width, height: image.height, small, smallWidth: size.width, smallHeight: size.height },
      [pixels.buffer, small.buffer],
    );
  });
}
