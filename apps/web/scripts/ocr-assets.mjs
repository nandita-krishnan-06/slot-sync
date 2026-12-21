#!/usr/bin/env node
/**
 * Packs the text-reading models for in-browser image import (Task 038a).
 *
 * The browser reader (@paddleocr/paddleocr-js) loads each model as a tar
 * holding inference.onnx and inference.yml. We use the very same models as
 * the API's server-side reader: PP-OCRv6 small detection and recognition,
 * shipped inside the rapidocr wheel that services/api/uv.lock pins. So:
 *
 *   1. download that exact wheel from PyPI and check its SHA-256,
 *   2. take the two .onnx files out of it,
 *   3. pack each with its committed inference.yml (apps/web/ocr/) into
 *      public/ocr/<version>/{det,rec}.tar, served by our own site.
 *
 * It also copies ONNX Runtime Web's WebAssembly engine (the installed
 * onnxruntime-web version) to public/ocr/ort-<version>/, so the reader
 * loads it from our site too, and bundles the reader worker
 * (lib/ocr/reader.worker.ts) with esbuild into public/ocr/reader.js
 * (Task 038c). Next's own bundler can't take the reader library: OpenCV's
 * build reaches for Node's fs, and the library's optional worker mode
 * points at files it can't resolve.
 *
 * No model files live in git, and no third-party model host is contacted
 * by students' browsers (plan decision D2). Runs before `next build`.
 * The download is cached in node_modules/.cache, so repeat builds are fast.
 */
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");

// Must match services/api/uv.lock (checked by services/api tests).
export const WHEEL = {
  version: "3.10.1",
  url: "https://files.pythonhosted.org/packages/95/6b/9867b4316ef83931a631470c9a79145a4f1206866085363b012b7bf58c75/rapidocr-3.10.1-py3-none-any.whl",
  sha256: "2ee479ab844a802aaffb22b8dd3ae05b5a5f73094578cfdd533c16bf8431a31d",
};

export const MODELS = [
  {
    name: "det",
    onnx: "rapidocr/models/PP-OCRv6_det_small.onnx",
    yml: "ocr/det-inference.yml",
  },
  {
    name: "rec",
    onnx: "rapidocr/models/PP-OCRv6_rec_small.onnx",
    yml: "ocr/rec-inference.yml",
  },
];

export const OUT_DIR = join(WEB, "public", "ocr", WHEEL.version);

const ORT_PACKAGE = join(WEB, "node_modules", "onnxruntime-web");
export const ORT_VERSION = JSON.parse(
  readFileSync(join(ORT_PACKAGE, "package.json"), "utf8"),
).version;
export const ORT_DIR = join(WEB, "public", "ocr", `ort-${ORT_VERSION}`);
// The plain threaded build: the wasm backend without WebGPU or JSPI.
export const ORT_FILES = [
  "ort-wasm-simd-threaded.mjs",
  "ort-wasm-simd-threaded.wasm",
];

function copyOrt() {
  mkdirSync(ORT_DIR, { recursive: true });
  for (const file of ORT_FILES)
    copyFileSync(join(ORT_PACKAGE, "dist", file), join(ORT_DIR, file));
  console.log(`ocr assets: onnxruntime-web ${ORT_VERSION} engine copied`);
}
const CACHE = join(WEB, "node_modules", ".cache", "slotsync-ocr");

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function wheelBytes() {
  const cached = join(CACHE, `rapidocr-${WHEEL.version}.whl`);
  if (existsSync(cached)) {
    const bytes = readFileSync(cached);
    if (sha256(bytes) === WHEEL.sha256) return bytes;
  }
  const response = await fetch(WHEEL.url);
  if (!response.ok)
    throw new Error(`wheel download failed: ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const got = sha256(bytes);
  if (got !== WHEEL.sha256)
    throw new Error(
      `wheel hash mismatch: expected ${WHEEL.sha256}, got ${got}`,
    );
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(cached, bytes);
  return bytes;
}

/** Reads named members of a zip (a wheel) using its central directory. */
export function unzip(zip, names) {
  const wanted = new Set(names);
  const found = new Map();
  // End of central directory record: last 22+ bytes, signature 0x06054b50.
  let end = zip.length - 22;
  while (end >= 0 && zip.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a zip file");
  const count = zip.readUInt16LE(end + 10);
  let at = zip.readUInt32LE(end + 16);
  for (let i = 0; i < count; i++) {
    if (zip.readUInt32LE(at) !== 0x02014b50) throw new Error("bad zip entry");
    const method = zip.readUInt16LE(at + 10);
    const size = zip.readUInt32LE(at + 20);
    const nameLength = zip.readUInt16LE(at + 28);
    const extra = zip.readUInt16LE(at + 30);
    const comment = zip.readUInt16LE(at + 32);
    const local = zip.readUInt32LE(at + 42);
    const name = zip.toString("utf8", at + 46, at + 46 + nameLength);
    if (wanted.has(name)) {
      const start =
        local +
        30 +
        zip.readUInt16LE(local + 26) +
        zip.readUInt16LE(local + 28);
      const data = zip.subarray(start, start + size);
      if (method === 0) found.set(name, Buffer.from(data));
      else if (method === 8) found.set(name, inflateRawSync(data));
      else throw new Error(`unsupported zip method ${method} for ${name}`);
    }
    at += 46 + nameLength + extra + comment;
  }
  for (const name of wanted)
    if (!found.has(name)) throw new Error(`${name} not in wheel`);
  return found;
}

/** A minimal ustar archive of regular files. */
export function tar(files) {
  const blocks = [];
  for (const [name, data] of files) {
    const header = Buffer.alloc(512);
    header.write(name, 0, 100, "utf8");
    header.write("0000644\0", 100);
    header.write("0000000\0", 108);
    header.write("0000000\0", 116);
    header.write(data.length.toString(8).padStart(11, "0") + "\0", 124);
    header.write("00000000000\0", 136); // mtime 0: same bytes every build
    header.write("        ", 148); // checksum placeholder
    header.write("0", 156);
    header.write("ustar\0", 257);
    header.write("00", 263);
    let sum = 0;
    for (const byte of header) sum += byte;
    header.write(sum.toString(8).padStart(6, "0") + "\0 ", 148);
    blocks.push(header, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  blocks.push(Buffer.alloc(1024));
  return Buffer.concat(blocks);
}

export const READER_OUT = join(WEB, "public", "ocr", "reader.js");

async function bundleReader() {
  const { build } = await import("esbuild");
  await build({
    entryPoints: [join(WEB, "lib", "ocr", "reader.worker.ts")],
    outfile: READER_OUT,
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    minify: true,
    legalComments: "linked",
    logLevel: "warning",
    // OpenCV only touches these when it runs under Node.
    external: ["fs", "path", "crypto"],
    // The wasm-only ONNX Runtime, loading its engine from ORT_DIR.
    alias: { "onnxruntime-web": "onnxruntime-web/wasm" },
    conditions: ["onnxruntime-web-use-extern-wasm"],
  });
  console.log("ocr assets: reader worker bundled");
}

async function main() {
  copyOrt();
  await bundleReader();
  const outputs = MODELS.map((m) => join(OUT_DIR, `${m.name}.tar`));
  const stamp = join(OUT_DIR, "SOURCE");
  // Rebuild when the wheel or either committed inference.yml changes.
  const expected = [
    WHEEL.url,
    WHEEL.sha256,
    ...MODELS.map((m) => `${m.yml} ${sha256(readFileSync(join(WEB, m.yml)))}`),
    "",
  ].join("\n");
  if (
    outputs.every((p) => existsSync(p)) &&
    existsSync(stamp) &&
    readFileSync(stamp, "utf8") === expected
  ) {
    console.log(`ocr assets: up to date in public/ocr/${WHEEL.version}`);
    return;
  }
  const members = unzip(
    await wheelBytes(),
    MODELS.map((m) => m.onnx),
  );
  mkdirSync(OUT_DIR, { recursive: true });
  for (const [i, model] of MODELS.entries()) {
    const archive = tar([
      ["inference.onnx", members.get(model.onnx)],
      ["inference.yml", readFileSync(join(WEB, model.yml))],
    ]);
    writeFileSync(outputs[i], archive);
    console.log(
      `ocr assets: ${model.name}.tar ${(archive.length / 1e6).toFixed(1)} MB`,
    );
  }
  writeFileSync(stamp, expected);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`ocr assets: ${error.message}`);
    process.exit(1);
  });
}
