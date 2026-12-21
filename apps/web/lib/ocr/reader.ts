/**
 * Runs the reader worker for one image (Task 038c). The worker is kept
 * between images so the reader loads once per visit; cancelling
 * terminates it, which stops the work at once.
 */
import type { ReaderMessage, ReaderStep, Word } from "./protocol";

export type ReadResult =
  | { ok: true; words: Word[]; width: number; height: number; image: Blob }
  | { ok: false; reason: "unreadable" | "unsupported" | "error" | "cancelled" };

let worker: Worker | null = null;

/** Whether this browser can run the reader at all. */
export function canReadImages(): boolean {
  return (
    typeof Worker !== "undefined" &&
    typeof WebAssembly === "object" &&
    typeof OffscreenCanvas !== "undefined" &&
    typeof createImageBitmap === "function"
  );
}

/**
 * Threads speed reading 2 to 3 times, but browsers allow them only on
 * cross-origin isolated pages (D3). Leave one core for the page itself.
 */
export function readerThreads(): number {
  if (typeof crossOriginIsolated === "undefined" || !crossOriginIsolated)
    return 1;
  const cores = navigator.hardwareConcurrency || 2;
  return Math.max(1, Math.min(4, cores - 1));
}

export function readImage(
  image: Blob,
  onStep: (step: ReaderStep, progress?: number) => void,
  signal?: AbortSignal,
): Promise<ReadResult> {
  if (!canReadImages())
    return Promise.resolve({ ok: false, reason: "unsupported" });
  return new Promise((resolve) => {
    // Built by scripts/ocr-assets.mjs from ./reader.worker.ts.
    worker ??= new Worker("/ocr/reader.js", {
      type: "module",
      name: "timetable-reader",
    });
    const current = worker;
    const finish = (result: ReadResult) => {
      current.removeEventListener("message", onMessage);
      current.removeEventListener("error", onError);
      signal?.removeEventListener("abort", onAbort);
      resolve(result);
    };
    const stop = () => {
      current.terminate();
      if (worker === current) worker = null;
    };
    const onMessage = (event: MessageEvent<ReaderMessage>) => {
      const m = event.data;
      if (m.type === "step")
        onStep(
          m.step,
          m.total ? Math.min(1, (m.loaded ?? 0) / m.total) : undefined,
        );
      else if (m.type === "done")
        finish({
          ok: true,
          words: m.words,
          width: m.width,
          height: m.height,
          image: m.image,
        });
      else {
        if (m.reason === "error") stop();
        finish({ ok: false, reason: m.reason });
      }
    };
    const onError = () => {
      stop();
      finish({ ok: false, reason: "error" });
    };
    const onAbort = () => {
      stop();
      finish({ ok: false, reason: "cancelled" });
    };
    if (signal?.aborted) return onAbort();
    current.addEventListener("message", onMessage);
    current.addEventListener("error", onError);
    signal?.addEventListener("abort", onAbort);
    current.postMessage({ type: "read", image, threads: readerThreads() });
  });
}
