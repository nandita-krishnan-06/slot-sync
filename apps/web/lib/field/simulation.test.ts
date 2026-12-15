import { describe, expect, it } from "vitest";
import {
  COMMON_GROUND,
  height,
  lobeBudget,
  selection,
  Simulation,
  type Tuning,
  width,
} from "./simulation";

// Ported from experiment/magnetic-field at 722c201 (field/simulation.test.ts).
// The lab's Sculptural and Magnetic presets aren't in production, so these
// run with the approved Common Ground preset, and the stress test with a
// deliberately harsher tuning.

const fixtureCounts = [0, 1, 2, 3, 4, 5, 6, 10, 20] as const;
const fixture = (count: number) =>
  Array.from({ length: count }, (_, index) => index + 1);
const presets = { "Common Ground": COMMON_GROUND };

function settle(simulation: Simulation) {
  for (let frame = 0; frame < 240; frame++)
    if (simulation.advance(1000 / 60)) return;
  throw new Error("The field did not settle");
}

describe("approved preset", () => {
  it("is exactly the owner-approved Common Ground configuration", () => {
    expect(COMMON_GROUND).toEqual({
      stiffness: 130,
      damping: 14,
      mass: 1.65,
      attraction: 0.8,
      speed: 0.7,
      bridge: 0.42,
      cursor: 0.03,
      complexity: 6,
      entryDistance: 1.55,
      exitDistance: 1.65,
      directionalStretch: 1.3,
    });
    expect(Object.isFrozen(COMMON_GROUND)).toBe(true);
  });
});

describe("shared motion", () => {
  it("builds deterministic fixtures and normalizes identities", () => {
    expect(selection([2, 1, 2, 40, 3, 0, -1, 1.5])).toEqual([1, 2, 3, 40]);
    for (const count of fixtureCounts) {
      const ids = fixture(count);
      expect(new Set(ids).size).toBe(count);
      const first = new Simulation(ids, COMMON_GROUND);
      const second = new Simulation([...ids].reverse(), COMMON_GROUND);
      expect(first.lobes).toEqual(second.lobes);
    }
  });

  it("uses distinct settled targets without losing aggregate identities", () => {
    const signatures = new Set<string>();
    for (const count of fixtureCounts) {
      const sim = new Simulation(fixture(count), COMMON_GROUND);
      signatures.add(
        JSON.stringify(sim.lobes.map(({ x, y, radius }) => [x, y, radius])),
      );
      expect(sim.lobes).toHaveLength(Math.min(count, 6));
      expect(sim.ids).toHaveLength(count);
    }
    expect(signatures.size).toBe(fixtureCounts.length);
  });

  it("stretches moving forms with one shared state and reverses without restarting", () => {
    const sim = new Simulation(fixture(1), COMMON_GROUND);
    sim.setSelection(fixture(2));
    for (let i = 0; i < 5; i++) sim.advance(16);
    const incoming = sim.lobes.find(({ id }) => id === 2)!;
    expect(incoming.stretch).toBeGreaterThan(1.12);
    const snapshot = () => [
      incoming.x,
      incoming.y,
      incoming.vx,
      incoming.vy,
      incoming.radius,
      incoming.stretch,
    ];
    const beforeExit = snapshot();
    sim.setSelection(fixture(1));
    expect(snapshot()).toEqual(beforeExit);
    expect(incoming.phase).toBe("exiting");
    sim.advance(16);
    const beforeReturn = snapshot();
    sim.setSelection(fixture(2));
    expect(sim.lobes.find(({ id }) => id === 2)).toBe(incoming);
    expect(snapshot()).toEqual(beforeReturn);
    settle(sim);
    expect(incoming.phase).toBe("retained");
    expect(incoming.x).toBe(incoming.target.x);
  });

  it("keeps extreme bursts and elapsed times finite and bounded", () => {
    const stress: Tuning = {
      ...COMMON_GROUND,
      stiffness: 280,
      mass: 0.65,
      damping: 12,
      speed: 1.35,
      attraction: 1.4,
    };
    const sim = new Simulation([], stress);
    for (let step = 0; step < 65; step++) {
      sim.setSelection(step % 2 ? fixture(6) : fixture(20).slice(14));
      sim.advance(step % 3 ? 1000 / 60 : 800);
      expect(sim.lobes.length).toBeLessThanOrEqual(lobeBudget);
      for (const lobe of sim.lobes) {
        expect(
          [
            lobe.x,
            lobe.y,
            lobe.vx,
            lobe.vy,
            lobe.radius,
            lobe.stretch,
            lobe.angle,
          ].every(Number.isFinite),
        ).toBe(true);
        expect(lobe.x).toBeGreaterThan(0);
        expect(lobe.x).toBeLessThan(width);
        expect(lobe.y).toBeGreaterThan(0);
        expect(lobe.y).toBeLessThan(height);
        expect(lobe.radius).toBeGreaterThanOrEqual(0);
      }
    }
    sim.setSelection(fixture(20));
    settle(sim);
    expect(sim.ids).toHaveLength(20);
    expect(sim.lobes).toHaveLength(6);
    sim.setSelection([]);
    settle(sim);
    expect(sim.lobes).toEqual([]);
  });

  it("extends entry and exit from the same Common Ground spring without disturbing retargeting", () => {
    const tune = presets["Common Ground"];
    const baseline = new Simulation(fixture(1), {
      ...tune,
      entryDistance: 1,
      exitDistance: 1,
      directionalStretch: 1,
    });
    const refined = new Simulation(fixture(1), tune);
    for (const sim of [baseline, refined]) sim.setSelection(fixture(2));
    const original = baseline.lobes[1];
    const incoming = refined.lobes[1];
    const distance = (lobe: typeof incoming) =>
      Math.hypot(lobe.x - lobe.target.x, lobe.y - lobe.target.y);
    expect(distance(incoming)).toBeGreaterThan(distance(original));
    expect(incoming.x).toBe(width - 72);
    for (const sim of [baseline, refined]) settle(sim);
    expect(incoming.x).toBe(original.x);
    expect(incoming.y).toBe(original.y);
    for (const sim of [baseline, refined]) sim.setSelection(fixture(1));
    expect(distance(incoming)).toBeGreaterThan(distance(original));
    expect(distance(incoming) / distance(original)).toBeLessThanOrEqual(
      tune.exitDistance,
    );
    refined.advance(100);
    const position = [
      incoming.x,
      incoming.y,
      incoming.vx,
      incoming.vy,
      incoming.stretch,
    ];
    refined.setSelection(fixture(2));
    expect(refined.lobes[1]).toBe(incoming);
    expect([
      incoming.x,
      incoming.y,
      incoming.vx,
      incoming.vy,
      incoming.stretch,
    ]).toEqual(position);
    settle(refined);
  });

  it("keeps extended ellipses inside the field on fixture changes and reversals", () => {
    const sim = new Simulation([], {
      ...presets["Common Ground"],
      entryDistance: 1.55,
      exitDistance: 1.65,
      directionalStretch: 1.3,
    });
    for (const count of [1, 2, 3, 4, 5, 6, 10, 20, 3, 6, 0, 4, 0]) {
      sim.setSelection(fixture(count));
      for (let step = 0; step < (count % 2 ? 4 : 80); step++) {
        sim.advance(16.67);
        expect(sim.lobes.length).toBeLessThanOrEqual(lobeBudget);
        for (const lobe of sim.lobes) {
          const rx = lobe.radius * lobe.stretch;
          const ry = lobe.radius / lobe.stretch;
          const cos = Math.cos(lobe.angle);
          const sin = Math.sin(lobe.angle);
          const dx = Math.hypot(rx * cos, ry * sin);
          const dy = Math.hypot(rx * sin, ry * cos);
          expect(lobe.x - dx).toBeGreaterThanOrEqual(0);
          expect(lobe.x + dx).toBeLessThanOrEqual(width);
          expect(lobe.y - dy).toBeGreaterThanOrEqual(0);
          expect(lobe.y + dy).toBeLessThanOrEqual(height);
        }
      }
    }
    settle(sim);
  });
  it("returns the pointer force to zero without changing selection", () => {
    const sim = new Simulation(fixture(1), COMMON_GROUND);
    const lobe = sim.lobes[0];
    sim.pointer = { x: 350, y: 165 };
    settle(sim);
    expect(lobe.x - lobe.target.x).toBeGreaterThan(4);
    expect(lobe.x - lobe.target.x).toBeLessThanOrEqual(
      width * COMMON_GROUND.cursor,
    );
    sim.pointer = null;
    settle(sim);
    expect(lobe.x).toBe(lobe.target.x);
    expect(sim.ids).toEqual([1]);
  });
});
