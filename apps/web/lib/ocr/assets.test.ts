import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MODEL_VERSION, ORT_VERSION } from "./assets";
import { ORT_FILES, WHEEL } from "../../scripts/ocr-assets.mjs";

describe("reader asset paths", () => {
  it("match what scripts/ocr-assets.mjs writes", () => {
    expect(MODEL_VERSION).toBe(WHEEL.version);
    const installed = JSON.parse(
      readFileSync(
        join(__dirname, "../../node_modules/onnxruntime-web/package.json"),
        "utf8",
      ),
    ).version;
    expect(ORT_VERSION).toBe(installed);
    expect(ORT_FILES).toEqual([
      "ort-wasm-simd-threaded.mjs",
      "ort-wasm-simd-threaded.wasm",
    ]);
  });
});
