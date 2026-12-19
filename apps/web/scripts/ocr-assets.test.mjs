import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { tar, unzip } from "./ocr-assets.mjs";

describe("ocr asset packing", () => {
  it("writes a tar that the system tar reads back", () => {
    const dir = mkdtempSync(join(tmpdir(), "ocr-"));
    const onnx = Buffer.from("model bytes ".repeat(100));
    const yml = Buffer.from("Global:\n  model_name: x\n");
    writeFileSync(
      join(dir, "m.tar"),
      tar([
        ["inference.onnx", onnx],
        ["inference.yml", yml],
      ]),
    );
    const listing = execFileSync("tar", ["tf", join(dir, "m.tar")], {
      encoding: "utf8",
    });
    expect(listing.trim().split("\n")).toEqual([
      "inference.onnx",
      "inference.yml",
    ]);
    execFileSync("tar", ["xf", join(dir, "m.tar"), "-C", dir]);
    expect(readFileSync(join(dir, "inference.onnx"))).toEqual(onnx);
  });

  it("reads stored and deflated members out of a zip", () => {
    const dir = mkdtempSync(join(tmpdir(), "zip-"));
    writeFileSync(join(dir, "a.txt"), "hello ".repeat(50));
    writeFileSync(join(dir, "b.txt"), "x");
    execFileSync("python3", [
      "-c",
      `
import zipfile
with zipfile.ZipFile("${join(dir, "w.zip")}", "w") as z:
    z.write("${join(dir, "a.txt")}", "pkg/a.txt", compress_type=zipfile.ZIP_DEFLATED)
    z.write("${join(dir, "b.txt")}", "pkg/b.txt", compress_type=zipfile.ZIP_STORED)
`,
    ]);
    const found = unzip(readFileSync(join(dir, "w.zip")), [
      "pkg/a.txt",
      "pkg/b.txt",
    ]);
    expect(found.get("pkg/a.txt").toString()).toBe("hello ".repeat(50));
    expect(found.get("pkg/b.txt").toString()).toBe("x");
    expect(() => unzip(readFileSync(join(dir, "w.zip")), ["missing"])).toThrow(
      /not in wheel/,
    );
  });
});
