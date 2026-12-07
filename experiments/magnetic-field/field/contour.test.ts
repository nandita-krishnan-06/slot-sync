import { describe, expect, it } from "vitest";
import { createContour } from "./contour";
import { fixture, fixtureCounts } from "./fixtures";
import { height, presets, Simulation, width } from "./simulation";

const loops = (path: string) => path.match(/M/g)?.length ?? 0;

describe("procedural contours", () => {
  it("joins and splits actual moving ellipses", () => {
    const sim = new Simulation(fixture(2), presets.Sculptural);
    const draw = createContour();
    const [left, right] = sim.lobes;
    left.x = 237;
    right.x = 363;
    left.y = right.y = 165;
    expect(loops(draw(sim.lobes, 0.5))).toBe(1);
    left.x = 211;
    right.x = 389;
    const split = draw(sim.lobes, 0.5);
    expect(loops(split)).toBe(2);
    expect(split.match(/Z/g)).toHaveLength(2);
    expect(draw([], 0.5)).toBe("");
  });

  it("stays finite and bounded for every fixture and several release frames", () => {
    const draw = createContour();
    for (const count of fixtureCounts) {
      const sim = new Simulation(fixture(count), presets.Magnetic);
      const rest = draw(sim.lobes, 0.5);
      expect(loops(rest)).toBe(count ? 1 : 0);
      sim.setSelection(fixture(count ? count - 1 : 4));
      for (let step = 0; step < 38; step++) {
        sim.advance(16);
        const path = draw(sim.lobes, 0.5);
        expect(path).not.toMatch(/NaN|Infinity|undefined/);
        expect(loops(path)).toBeLessThanOrEqual(sim.lobes.length);
        const numbers = [...path.matchAll(/([0-9.]+) ([0-9.]+)/g)];
        expect(
          numbers.every(
            ([, x, y]) => Number(x) <= width && Number(y) <= height,
          ),
        ).toBe(true);
      }
    }
  });
});
