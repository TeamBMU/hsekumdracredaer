/**
 * Reads text with PaddleOCR (PP-OCRv5 mobile models) in a background worker,
 * so the page stays smooth. Nothing leaves the phone: only the engine and the
 * two model files are downloaded, from our own site.
 */
import * as ort from "onnxruntime-web/wasm";
import type { OcrFiles, OcrReply, OcrRequest, OcrResult } from "./ocrMessages";
import { detectionInput, findTextBoxes, type Pixels } from "./ocrTextDetection";
import { layOutText } from "./ocrTextLayout";
import { STRIP_HEIGHT, decodeText, recognitionInput } from "./ocrTextRecognition";

interface Engine {
  detection: ort.InferenceSession;
  recognition: ort.InferenceSession;
}

const reply = (message: OcrReply) => (self as unknown as Worker).postMessage(message);

let engine: Promise<Engine> | null = null;

async function loadEngine(files: OcrFiles): Promise<Engine> {
  ort.env.wasm.numThreads = 1; // more threads would need headers that block Supabase images
  ort.env.wasm.wasmPaths = { wasm: files.engine };
  ort.env.logLevel = "error";
  const fetchModel = async (url: string) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Could not download the reading model (${response.status})`);
    return response.arrayBuffer();
  };
  const [detectionModel, recognitionModel] = await Promise.all([
    fetchModel(files.detection),
    fetchModel(files.recognition),
  ]);
  const options: ort.InferenceSession.SessionOptions = { executionProviders: ["wasm"] };
  const detection = await ort.InferenceSession.create(detectionModel, options);
  const recognition = await ort.InferenceSession.create(recognitionModel, options);
  return { detection, recognition };
}

async function run(session: ort.InferenceSession, input: Float32Array, height: number, width: number) {
  const tensor = new ort.Tensor("float32", input, [1, 3, height, width]);
  const results = await session.run({ [session.inputNames[0]]: tensor });
  const output = results[session.outputNames[0]];
  return { data: output.data as Float32Array, dims: output.dims };
}

async function readText(
  { detection, recognition }: Engine,
  photo: Pixels,
  small: Pixels,
  onProgress: (value: number) => void,
): Promise<OcrResult> {
  const map = await run(detection, detectionInput(small), small.height, small.width);
  const [mapHeight, mapWidth] = map.dims.slice(-2);
  const boxes = findTextBoxes(map.data, mapWidth, mapHeight, photo.width / mapWidth, photo.height / mapHeight);
  onProgress(0.3);

  const items: { box: (typeof boxes)[number]; text: string }[] = [];
  const words: OcrResult["words"] = [];
  for (const [index, box] of boxes.entries()) {
    const strip = recognitionInput(photo, box);
    const scores = await run(recognition, strip.input, STRIP_HEIGHT, strip.width);
    const line = decodeText(scores.data, scores.dims[1], scores.dims[2]);
    items.push({ box, text: line.text });
    words.push(...line.words);
    onProgress(0.3 + (0.7 * (index + 1)) / boxes.length);
  }

  const letters = words.reduce((sum, word) => sum + word.text.length, 0);
  const total = words.reduce((sum, word) => sum + word.text.length * word.confidence, 0);
  return { text: layOutText(items), words, confidence: letters ? total / letters : 0 };
}

self.onmessage = async ({ data }: MessageEvent<OcrRequest>) => {
  if (data.type === "load") {
    engine = loadEngine(data.files);
    engine.then(
      () => reply({ type: "ready" }),
      (error) => reply({ type: "failed", message: String(error) }),
    );
    return;
  }
  const { id } = data;
  try {
    if (!engine) throw new Error("The reader is not loaded");
    const result = await readText(
      await engine,
      { data: data.pixels, width: data.width, height: data.height },
      { data: data.small, width: data.smallWidth, height: data.smallHeight },
      (value) => reply({ type: "progress", id, value }),
    );
    reply({ type: "done", id, result });
  } catch (error) {
    reply({ type: "failed", id, message: String(error) });
  }
};
