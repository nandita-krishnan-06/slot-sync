/**
 * Contrast of the Time Canvas fills (Task 034f). Each mark mixes a palette
 * hue into the raised surface with color-mix() in sRGB; text drawn on it
 * must still meet WCAG 2.2 AA (4.5:1) in both themes. Reads the real CSS.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) =>
  readFileSync(join(import.meta.dirname, path), "utf8");
const globals = read("../../app/globals.css");
const canvas = read("./time-canvas.css");

function tokens(selector: string): Record<string, string> {
  const start = globals.indexOf(selector);
  const body = globals.slice(
    globals.indexOf("{", start) + 1,
    globals.indexOf("}", start),
  );
  return Object.fromEntries(
    [...body.matchAll(/--cg-([\w-]+):\s*(#[0-9a-f]{6});/gi)].map(([, n, v]) => [
      n,
      v,
    ]),
  );
}

const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
function luminance(c: number[]): number {
  const [r, g, b] = c.map((v) =>
    v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: number[], b: number[]): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const fills = [
  ...canvas.matchAll(
    /\.(tc-[\w-]+)\s*\{\s*background:\s*color-mix\(in srgb, var\(--cg-([\w-]+)\) (\d+)%, var\(--cg-([\w-]+)\)\);/g,
  ),
].map(([, cls, hue, pct, base]) => ({ cls, hue, p: Number(pct) / 100, base }));

describe("Time Canvas fills", () => {
  it("finds the fills in the stylesheet", () => {
    expect(fills.map((f) => f.cls).sort()).toEqual(
      ["tc-busy_block", "tc-class", "tc-exam", "tc-free"].sort(),
    );
  });

  for (const theme of ["light", "dark"] as const) {
    const t = tokens(`[data-theme="${theme}"] {`);
    for (const { cls, hue, p, base } of fills) {
      it(`${cls} keeps ink at AA in ${theme}`, () => {
        const a = rgb(t[hue]);
        const b = rgb(t[base]);
        const bg = a.map((v, i) => v * p + b[i] * (1 - p));
        expect(contrast(rgb(t.ink), bg)).toBeGreaterThanOrEqual(4.5);
      });
    }
    // Friend lanes and faces (Task 037c) are the person's own hue with
    // dark ink in both themes.
    it(`dark ink stays AA on every person hue in ${theme}`, () => {
      for (const hue of ["blue", "coral", "lavender", "sand", "sage"])
        expect(contrast(rgb("#293345"), rgb(t[hue]))).toBeGreaterThanOrEqual(
          4.5,
        );
    });
    it(`quiet text stays AA on the Unknown hatch in ${theme}`, () => {
      for (const bg of ["sheet", "line", "raised"])
        expect(
          contrast(rgb(t["ink-quiet"]), rgb(t[bg])),
        ).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe("Time Canvas now label", () => {
  it("keeps its white clock text AA on the coral pill", () => {
    const rule = canvas.slice(canvas.indexOf(".tc-now > b {"));
    const fill = /background:\s*(#[0-9a-f]{6});/i.exec(
      rule.slice(0, rule.indexOf("}")),
    )![1];
    expect(contrast(rgb(fill), rgb("#ffffff"))).toBeGreaterThanOrEqual(4.5);
  });
});
