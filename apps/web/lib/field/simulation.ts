/**
 * Magnetic Field simulation (Task 034g, plan D7 and D12).
 *
 * Ported by copy from experiment/magnetic-field at 722c201
 * (experiments/magnetic-field/field/simulation.ts). Only the owner-approved
 * "Common Ground" preset is kept; the lab's other presets and its tuning
 * controls stay in the experiment. The physics is unchanged.
 *
 * Each picked person is a lobe that springs towards a target position;
 * at most six lobes are drawn (complexity 6), and the field only ever
 * shows who is picked. It never says anything about shared free time.
 */

/** Distinct positive ids, sorted, so the same people give the same field. */
export function selection(ids: Iterable<number>): number[] {
  return [...new Set(ids)]
    .filter((id) => Number.isInteger(id) && id > 0)
    .sort((a, b) => a - b);
}

export const width = 600;
export const height = 330;
export const lobeBudget = 8;
const centerX = width / 2;
const centerY = height / 2;
const maxStep = 1000 / 120;
const maxElapsed = 1000 / 30;

export type Point = { x: number; y: number };
export type Tuning = {
  stiffness: number;
  damping: number;
  mass: number;
  attraction: number;
  speed: number;
  bridge: number;
  cursor: number;
  complexity: number;
  entryDistance: number;
  exitDistance: number;
  directionalStretch: number;
};

/** The owner-approved Common Ground tuning. Do not change without approval. */
export const COMMON_GROUND: Readonly<Tuning> = Object.freeze({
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

type Target = Point & { id: number; radius: number; angle: number };
export type Lobe = Point & {
  id: number;
  target: Target;
  vx: number;
  vy: number;
  radius: number;
  radialVelocity: number;
  stretch: number;
  angle: number;
  pointerX: number;
  pointerY: number;
  phase: "entering" | "retained" | "exiting";
};

const configurations: readonly (readonly (readonly [
  number,
  number,
  number,
])[])[] = [
  [],
  [[0, 0, 65]],
  [
    [-51, 7, 63],
    [51, -7, 60],
  ],
  [
    [-53, 21, 59],
    [4, -41, 59],
    [53, 19, 57],
  ],
  [
    [-82, 11, 57],
    [-28, -25, 58],
    [28, 26, 56],
    [84, -15, 52],
  ],
  [
    [-81, 10, 54],
    [-42, -41, 52],
    [22, -37, 52],
    [80, 0, 53],
    [28, 37, 51],
  ],
  [
    [-88, 12, 51],
    [-60, -33, 49],
    [-8, -56, 48],
    [60, -31, 53],
    [79, 17, 51],
    [7, 42, 56],
  ],
];
const ten = [
  [-102, 11, 54],
  [-56, -34, 47],
  [-1, -41, 55],
  [53, -17, 49],
  [91, 16, 47],
  [22, 35, 56],
];
const twenty = [
  [-101, -8, 51],
  [-62, 30, 53],
  [-43, -35, 52],
  [14, -40, 53],
  [77, -24, 50],
  [68, 28, 52],
];

function targets(ids: number[], complexity: number): Target[] {
  const count = Math.min(ids.length, complexity);
  const crowd = Math.max(0, Math.min(1, (ids.length - 6) / 4));
  const full = Math.max(0, Math.min(1, (ids.length - 10) / 10));
  return ids.slice(0, count).map((id, index) => {
    const [x, y, radius] = configurations[count][index];
    const crowded = count === 6 ? ten[index] : [x, y, radius];
    const dense = count === 6 ? twenty[index] : [x, y, radius];
    const hash = ids
      .slice(count)
      .reduce((value, next, i) => value + (index + 2) * (i + 1) * next, 0);
    const bias = ids.length > count ? ((hash % 9) - 4) * 0.4 : 0;
    return {
      id,
      x:
        centerX + x + (crowded[0] - x) * crowd + (dense[0] - crowded[0]) * full,
      y:
        centerY +
        y +
        (crowded[1] - y) * crowd +
        (dense[1] - crowded[1]) * full +
        bias,
      radius:
        (radius +
          (crowded[2] - radius) * crowd +
          (dense[2] - crowded[2]) * full) *
        0.98,
      angle: -0.16 + (index % 3) * 0.08,
    };
  });
}

function edge(target: Target, departing: boolean, multiplier: number): Point {
  const dx = target.x - centerX;
  const dy = target.y - centerY;
  const angle =
    Math.hypot(dx, dy) > 8
      ? Math.atan2(dy, dx)
      : target.id % 2 === 0
        ? 0.1
        : -0.17;
  return {
    x: Math.max(
      72,
      Math.min(
        width - 72,
        target.x + Math.cos(angle) * (departing ? 110 : 132) * multiplier,
      ),
    ),
    y: Math.max(
      56,
      Math.min(
        height - 56,
        target.y + Math.sin(angle) * (departing ? 66 : 79) * multiplier,
      ),
    ),
  };
}

function makeLobe(
  target: Target,
  resting: boolean,
  entryDistance: number,
): Lobe {
  const point = resting ? target : edge(target, false, entryDistance);
  return {
    x: point.x,
    y: point.y,
    target,
    id: target.id,
    vx: 0,
    vy: 0,
    radius: resting ? target.radius : target.radius * 0.59,
    radialVelocity: 0,
    stretch: 1,
    angle: target.angle,
    pointerX: 0,
    pointerY: 0,
    phase: resting ? "retained" : "entering",
  };
}

function close(value: number, target: number, tolerance = 0.035) {
  return Math.abs(value - target) <= tolerance;
}

export class Simulation {
  ids: number[];
  tuning: Tuning;
  lobes: Lobe[] = [];
  pointer: Point | null = null;
  private targets: Target[] = [];

  constructor(ids: number[], tuning: Tuning) {
    this.ids = selection(ids);
    this.tuning = tuning;
    this.snap();
  }

  setSelection(ids: number[]) {
    this.ids = selection(ids);
    this.targets = targets(this.ids, this.tuning.complexity);
    for (const lobe of this.lobes) {
      const target = this.targets.find(({ id }) => id === lobe.id);
      if (target) {
        lobe.target = target;
        if (lobe.phase === "exiting") lobe.phase = "entering";
      } else if (lobe.phase !== "exiting") {
        lobe.target = {
          ...lobe.target,
          ...edge(lobe.target, true, this.tuning.exitDistance),
          radius: 0,
        };
        lobe.phase = "exiting";
      }
    }
    this.addPending();
  }

  snap(ids = this.ids) {
    this.ids = selection(ids);
    this.pointer = null;
    this.targets = targets(this.ids, this.tuning.complexity);
    this.lobes = this.targets.map((target) =>
      makeLobe(target, true, this.tuning.entryDistance),
    );
  }

  private addPending() {
    for (const target of this.targets) {
      if (this.lobes.length >= lobeBudget) break;
      if (!this.lobes.some(({ id }) => id === target.id))
        this.lobes.push(makeLobe(target, false, this.tuning.entryDistance));
    }
  }

  advance(elapsed: number) {
    let remaining =
      Math.min(Math.max(elapsed, 0), maxElapsed) * this.tuning.speed;
    while (remaining > 0) {
      const step = Math.min(remaining, maxStep);
      for (const lobe of this.lobes) this.advanceLobe(lobe, step / 1000);
      remaining -= step;
    }
    this.lobes = this.lobes.filter(
      (lobe) => lobe.phase !== "exiting" || lobe.radius > 0.8,
    );
    this.addPending();
    return this.lobes.every(
      (lobe) => lobe.phase === "retained" && this.atRest(lobe),
    );
  }

  private pointerOffset(lobe: Lobe) {
    if (!this.pointer || lobe.phase === "exiting") return { x: 0, y: 0 };
    const dx = this.pointer.x - lobe.target.x;
    const dy = this.pointer.y - lobe.target.y;
    const distance = Math.hypot(dx, dy);
    const falloff = Math.max(0, 1 - distance / 150);
    const strength =
      this.tuning.cursor * width * falloff * Math.min(1, distance / 24);
    return {
      x: (dx / (distance || 1)) * strength,
      y: (dy / (distance || 1)) * strength,
    };
  }

  private advanceLobe(lobe: Lobe, dt: number) {
    const { stiffness, damping, mass, attraction } = this.tuning;
    const offset = this.pointerOffset(lobe);
    const pointerEase = 1 - Math.exp(-dt * 18);
    lobe.pointerX += (offset.x - lobe.pointerX) * pointerEase;
    lobe.pointerY += (offset.y - lobe.pointerY) * pointerEase;

    const dx = lobe.target.x + lobe.pointerX - lobe.x;
    const dy = lobe.target.y + lobe.pointerY - lobe.y;
    const distance = Math.hypot(dx, dy);
    const pull = 1 + (attraction - 1) * Math.min(1, distance / 105);
    lobe.vx += ((stiffness * pull * dx - damping * lobe.vx) / mass) * dt;
    lobe.vy += ((stiffness * pull * dy - damping * lobe.vy) / mass) * dt;
    lobe.x += lobe.vx * dt;
    lobe.y += lobe.vy * dt;
    lobe.radialVelocity +=
      ((stiffness * (lobe.target.radius - lobe.radius) -
        damping * lobe.radialVelocity) /
        mass) *
      dt;
    lobe.radius = Math.max(0, lobe.radius + lobe.radialVelocity * dt);

    const speed = Math.hypot(lobe.vx, lobe.vy);
    const angle = speed > 16 ? Math.atan2(lobe.vy, lobe.vx) : lobe.target.angle;
    const difference = angle - lobe.angle;
    lobe.angle +=
      Math.atan2(Math.sin(2 * difference), Math.cos(2 * difference)) *
      0.5 *
      (1 - Math.exp(-dt * 25));
    const stretch =
      1 +
      Math.min(
        0.5,
        (speed / 970) * this.tuning.directionalStretch +
          Math.hypot(lobe.pointerX, lobe.pointerY) / 150,
      );
    lobe.stretch += (stretch - lobe.stretch) * (1 - Math.exp(-dt * 23));

    if (lobe.phase !== "exiting" && this.atRest(lobe)) {
      lobe.phase = "retained";
      lobe.x = lobe.target.x + offset.x;
      lobe.y = lobe.target.y + offset.y;
      lobe.vx = lobe.vy = lobe.radialVelocity = 0;
      lobe.radius = lobe.target.radius;
      lobe.pointerX = offset.x;
      lobe.pointerY = offset.y;
      lobe.stretch = 1 + Math.min(0.5, Math.hypot(offset.x, offset.y) / 150);
    }
  }

  private atRest(lobe: Lobe) {
    const offset = this.pointerOffset(lobe);
    return (
      close(lobe.x, lobe.target.x + offset.x, 0.25) &&
      close(lobe.y, lobe.target.y + offset.y, 0.25) &&
      close(lobe.vx, 0, 2) &&
      close(lobe.vy, 0, 2) &&
      close(lobe.radius, lobe.target.radius, 0.15) &&
      close(lobe.radialVelocity, 0, 1.5) &&
      close(lobe.pointerX, offset.x, 0.12) &&
      close(lobe.pointerY, offset.y, 0.12) &&
      close(
        lobe.stretch,
        1 + Math.min(0.5, Math.hypot(offset.x, offset.y) / 150),
        0.012,
      )
    );
  }
}
