/**
 * Contrast gate for the Common Ground tokens (Task 034a, plan D4; AC-26).
 *
 * Reads app/globals.css and checks every foreground and background pair
 * the components are allowed to use against WCAG 2.2 AA: 4.5:1 for text
 * (1.4.3) and 3:1 for control boundaries and focus indicators (1.4.11).
 * A new token pairing should be added here before a component uses it.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(
  join(import.meta.dirname, "../app/globals.css"),
  "utf8",
);

function block(selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  if (start < 0) throw new Error(`missing ${selector}`);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  const tokens: Record<string, string> = {};
  for (const [, name, value] of body.matchAll(
    /--cg-([\w-]+):\s*(#[0-9a-f]{6});/gi,
  )) {
    tokens[name] = value.toLowerCase();
  }
  return tokens;
}

const light = block(`[data-theme="light"] {`);
const dark = block(`[data-theme="dark"] {`);
const systemDark = block(`[data-theme="system"] {`);

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const SURFACES = ["paper", "sheet", "raised"];

// [foreground, backgrounds]
const TEXT: [string, string[]][] = [
  [
    "ink",
    [...SURFACES, "danger-surface", "success-surface", "warning-surface"],
  ],
  ["ink-quiet", SURFACES],
  ["link", SURFACES],
  ["on-accent", ["accent", "accent-hover"]],
  ["danger", ["paper", "raised", "danger-surface"]],
  ["success", ["paper", "raised", "success-surface"]],
  ["warning", ["paper", "raised", "warning-surface"]],
  ["on-rail", ["rail"]],
  ["on-rail-quiet", ["rail"]],
];

const NON_TEXT: [string, string[]][] = [
  ["control", SURFACES],
  ["focus", SURFACES],
  ["accent", SURFACES],
  ["on-rail", ["rail"]],
];

describe.each([
  ["light", light],
  ["dark", dark],
])("%s theme", (_name, tokens) => {
  it.each(TEXT.flatMap(([fg, bgs]) => bgs.map((bg) => [fg, bg])))(
    "text %s on %s is at least 4.5:1",
    (fg, bg) => {
      expect(contrast(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each(NON_TEXT.flatMap(([fg, bgs]) => bgs.map((bg) => [fg, bg])))(
    "boundary %s on %s is at least 3:1",
    (fg, bg) => {
      expect(contrast(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(3);
    },
  );
});

describe("token sets", () => {
  it("define the same names in both themes", () => {
    expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort());
    expect(Object.keys(light).length).toBeGreaterThan(20);
  });

  it("use the dark values when the system theme is dark", () => {
    expect(systemDark).toEqual(dark);
  });

  it("measure contrast the WCAG way", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
  });
});
