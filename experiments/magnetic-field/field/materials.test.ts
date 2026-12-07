import { expect, it } from "vitest";
import { defaultMaterial, lobeColor, specimens } from "./materials";
import { createSeams } from "./seams";
import { Simulation, presets } from "./simulation";

it("keeps identity swatches stable through reorder, removal and reselection", () => {
  const sim = new Simulation([1, 2, 3], presets["Common Ground"]);
  const coral = lobeColor(1, "light");
  sim.setSelection([3, 2]);
  sim.advance(30);
  sim.setSelection([2, 1]);
  expect(lobeColor(sim.lobes.find(({ id }) => id === 1)!.id, "light")).toBe(
    coral,
  );
  expect(coral).toBe("#EBAA96");
  expect(lobeColor(1, "dark")).toBe("#DFA28F");
  expect(
    new Set(Array.from({ length: 20 }, (_, i) => lobeColor(i + 1, "light")))
      .size,
  ).toBe(5);
});

it("shows a deterministic overlap specimen for the actual compositing settings", () => {
  const settings = { ...defaultMaterial, opacity: 0.64 };
  const actual = specimens("light", settings);
  expect(actual.at(-1)).toEqual({
    name: "Coral + periwinkle",
    color: "#B8B9CD",
  });
  expect(specimens("dark", settings).at(-1)?.color).not.toBe(
    actual.at(-1)?.color,
  );
  expect(
    specimens("light", { ...settings, compositing: "controlled" }).at(-1)
      ?.color,
  ).not.toBe(actual.at(-1)?.color);
});

it("recomputes finite continuous boundary paths through an interrupted departure", () => {
  const sim = new Simulation([1, 2, 3], presets["Common Ground"]);
  const first = createSeams(sim.lobes, 0.55);
  expect(first).toHaveLength(3);
  expect(first.every((path) => /^M.*Q.*Z$/.test(path))).toBe(true);
  sim.setSelection([1, 3]);
  sim.advance(32);
  const departing = createSeams(sim.lobes, 0.55);
  expect(departing).not.toEqual(first);
  sim.setSelection([1, 2, 3]);
  expect(createSeams(sim.lobes, 0.55)).toEqual(departing);
  expect(departing.join("")).not.toMatch(/NaN|Infinity/);
});
