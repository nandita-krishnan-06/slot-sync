/**
 * Where the in-browser reader's files live on our own site (Task 038,
 * decision D2). scripts/ocr-assets.mjs puts them there at build time;
 * a test checks these versions match what that script writes.
 */
export const MODEL_VERSION = "3.10.1";
export const ORT_VERSION = "1.31.1";

export const MODEL_URLS = {
  det: `/ocr/${MODEL_VERSION}/det.tar`,
  rec: `/ocr/${MODEL_VERSION}/rec.tar`,
} as const;

export const ORT_URLS = {
  mjs: `/ocr/ort-${ORT_VERSION}/ort-wasm-simd-threaded.mjs`,
  wasm: `/ocr/ort-${ORT_VERSION}/ort-wasm-simd-threaded.wasm`,
} as const;

/** Approximate unpacked sizes, only for the download progress bar. */
export const MODEL_BYTES = 31_300_000;

/** What a student downloads the first time, rounded, for the size note (D5). */
export const FIRST_DOWNLOAD_MB = 34;
