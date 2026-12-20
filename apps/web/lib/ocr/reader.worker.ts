/**
 * Reads the text in a timetable image on the student's own device (Task
 * 038c), so it works while server-side image reading is off (D6). Runs in
 * a worker so the page stays responsive; cancelling terminates it.
 *
 * Uses PaddleOCR's browser library (D1) with the same models as the
 * server, loaded from our own site (D2). Nothing leaves the device here:
 * the panel sends the words and a shrunk copy to our API afterwards (D4).
 */
import cvModule from "@techstark/opencv-js";
import { MODEL_BYTES, MODEL_URLS, ORT_URLS } from "./assets";
import {
  MAX_SHRUNK_BYTES,
  shrunkSize,
  toWords,
  type ReaderMessage,
  type ReaderRequest,
} from "./protocol";

// The app's TypeScript setup uses the DOM library; these are the only
// worker globals used here.
const scope = self as unknown as {
  postMessage: (message: ReaderMessage) => void;
  onmessage: ((event: MessageEvent<ReaderRequest>) => void) | null;
};

type Mat = { delete: () => void };
type OpenCv = { matFromImageData: (data: ImageData) => Mat };

type Reader = {
  predict: (image: Mat) => Promise<
    {
      image: { width: number; height: number };
      items: { text: string; score: number; poly: number[][] }[];
    }[]
  >;
};

let reader: Promise<Reader> | null = null;

/**
 * The library turns other inputs into an OpenCV image through a DOM
 * canvas, which workers lack, so hand it an OpenCV image directly. It is
 * the same OpenCV instance the library has just started.
 */
async function toMat(bitmap: ImageBitmap): Promise<Mat> {
  // Imported statically: OpenCV's module object has a `then` method, so
  // awaiting a dynamic import() of it never settles.
  const cv = (
    cvModule instanceof Promise ? await cvModule : cvModule
  ) as OpenCv;
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("no 2d context");
  ctx.drawImage(bitmap, 0, 0);
  return cv.matFromImageData(
    ctx.getImageData(0, 0, bitmap.width, bitmap.height),
  );
}
const send = (message: ReaderMessage) => scope.postMessage(message);

/** fetch that reports how much of the models has arrived. */
function countingFetch(): typeof fetch {
  let loaded = 0;
  return async (input, init) => {
    const response = await fetch(input, init);
    if (!response.body) return response;
    const counted = response.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          loaded += chunk.byteLength;
          send({
            type: "step",
            step: "downloading",
            loaded,
            total: MODEL_BYTES,
          });
          controller.enqueue(chunk);
        },
      }),
    );
    return new Response(counted, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  };
}

function start(threads: number): Promise<Reader> {
  reader ??= (async () => {
    const { PaddleOCR } = await import("@paddleocr/paddleocr-js");
    send({ type: "step", step: "downloading", loaded: 0, total: MODEL_BYTES });
    return (await PaddleOCR.create({
      fetch: countingFetch(),
      textDetectionModelName: "slotsync_det",
      textDetectionModelAsset: { url: MODEL_URLS.det },
      textRecognitionModelName: "slotsync_rec",
      textRecognitionModelAsset: { url: MODEL_URLS.rec },
      textRecognitionBatchSize: 8,
      ortOptions: {
        backend: "wasm",
        // An object, so ONNX Runtime loads these exact files (the type
        // only lists a folder string, which it also accepts).
        wasmPaths: ORT_URLS as unknown as string,
        numThreads: threads,
      },
    })) as unknown as Reader;
  })();
  reader.catch(() => {
    reader = null;
  });
  return reader;
}

/** A shrunk grayscale JPEG copy of the image, at most MAX_SHRUNK_BYTES. */
async function shrink(bitmap: ImageBitmap): Promise<Blob> {
  for (const [side, quality] of [
    [2400, 0.85],
    [1800, 0.8],
    [1400, 0.75],
  ] as const) {
    const { width, height } = shrunkSize(bitmap.width, bitmap.height, side);
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("no 2d context");
    ctx.drawImage(bitmap, 0, 0, width, height);
    const pixels = ctx.getImageData(0, 0, width, height);
    const d = pixels.data;
    for (let i = 0; i < d.length; i += 4) {
      const y = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
      d[i] = d[i + 1] = d[i + 2] = y;
    }
    ctx.putImageData(pixels, 0, 0);
    const blob = await canvas.convertToBlob({ type: "image/jpeg", quality });
    if (blob.size <= MAX_SHRUNK_BYTES) return blob;
  }
  throw new Error("image too detailed to send");
}

scope.onmessage = async (event: MessageEvent<ReaderRequest>) => {
  const { image, threads } = event.data;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(image);
  } catch {
    send({ type: "failed", reason: "unreadable" });
    return;
  }
  if (typeof OffscreenCanvas === "undefined") {
    send({ type: "failed", reason: "unsupported" });
    return;
  }
  try {
    send({ type: "step", step: "starting" });
    const ocr = await start(threads);
    send({ type: "step", step: "reading" });
    const shrunk = shrink(bitmap);
    const mat = await toMat(bitmap);
    let result;
    try {
      [result] = await ocr.predict(mat);
    } finally {
      mat.delete();
    }
    const { width, height } = result.image;
    send({
      type: "done",
      words: toWords(result.items, width, height),
      width,
      height,
      image: await shrunk,
    });
  } catch {
    send({ type: "failed", reason: "error" });
  } finally {
    bitmap.close();
  }
};
