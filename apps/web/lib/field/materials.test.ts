import { expect, it } from "vitest";
import { LAYER_OPACITY, lobeColor, substrateColor } from "./materials";
import { thresholdMatrix } from "./renderer";
import { COMMON_GROUND, Simulation } from "./simulation";

// Ported in part from experiment/magnetic-field at 722c201
// (field/materials.test.ts); the seams and specimen checks stay in the lab.

it("keeps identity swatches stable through reorder, removal and reselection", () => {
  const sim = new Simulation([1, 2, 3], COMMON_GROUND);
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

it("uses the approved Translucent Overlap at 85% and the bridge underpaint", () => {
  expect(LAYER_OPACITY).toBe(0.85);
  expect(substrateColor("light")).toBe("#A99ABB");
  expect(substrateColor("dark")).toBe("#7886AF");
});

it("sets the liquid edge from the approved bridge threshold", () => {
  // threshold = 0.46 + (0.42 - 0.5) * 0.55 = 0.416; intercept = 0.5 - 8.32
  expect(thresholdMatrix(COMMON_GROUND.bridge)).toBe(
    "1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -7.82",
  );
});
