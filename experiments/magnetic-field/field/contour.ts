import { height, type Lobe, type Point, width } from "./simulation";

const columns = 100;
const rows = 55;
const spacing = width / columns;
const stride = columns + 1;

// Corners are top-left, top-right, bottom-right, bottom-left.
const pairs: readonly (readonly number[])[] = [
  [],
  [3, 0],
  [0, 1],
  [3, 1],
  [1, 2],
  [],
  [0, 2],
  [3, 2],
  [2, 3],
  [0, 2],
  [],
  [1, 2],
  [3, 1],
  [0, 1],
  [3, 0],
  [],
];

function addInfluence(field: Float32Array, lobe: Lobe) {
  if (lobe.radius < 1) return;
  const rx = lobe.radius * lobe.stretch;
  const ry = lobe.radius / lobe.stretch;
  const extent = 1.33 * rx;
  const cos = Math.cos(lobe.angle);
  const sin = Math.sin(lobe.angle);
  const x0 = Math.max(1, Math.floor((lobe.x - extent) / spacing));
  const x1 = Math.min(columns - 1, Math.ceil((lobe.x + extent) / spacing));
  const y0 = Math.max(1, Math.floor((lobe.y - extent) / spacing));
  const y1 = Math.min(rows - 1, Math.ceil((lobe.y + extent) / spacing));
  for (let y = y0; y <= y1; y++) {
    const dy = y * spacing - lobe.y;
    for (let x = x0; x <= x1; x++) {
      const dx = x * spacing - lobe.x;
      const u = (dx * cos + dy * sin) / rx;
      const v = (dy * cos - dx * sin) / ry;
      const band = Math.max(
        0,
        Math.min(1, (1.33 - Math.sqrt(u * u + v * v)) / 0.66),
      );
      field[y * stride + x] += band * band * (3 - 2 * band);
    }
  }
}

const midpoint = (a: Point, b: Point) => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});
const coords = (point: Point) => point.x.toFixed(1) + " " + point.y.toFixed(1);

function smoothPath(points: Point[]) {
  let path = "M" + coords(midpoint(points.at(-1)!, points[0]));
  for (let i = 0; i < points.length; i++) {
    path +=
      "Q" +
      coords(points[i]) +
      " " +
      coords(midpoint(points[i], points[(i + 1) % points.length]));
  }
  return path + "Z";
}

export const contourThreshold = (bridge: number) => 0.5 + (bridge - 0.5) * 0.6;

export function createContour() {
  const field = new Float32Array(stride * (rows + 1));

  return (lobes: readonly Lobe[], bridge: number) => {
    if (!lobes.length) return "";
    field.fill(0);
    for (const lobe of lobes) addInfluence(field, lobe);
    const threshold = contourThreshold(bridge);
    const points = new Map<number, Point>();
    const links = new Map<number, number[]>();

    function edge(x: number, y: number, horizontal: boolean) {
      const start = y * stride + x;
      const id = start * 2 + Number(horizontal);
      if (!points.has(id)) {
        const end = start + (horizontal ? 1 : stride);
        const t = (threshold - field[start]) / (field[end] - field[start]);
        points.set(id, {
          x: (x + (horizontal ? t : 0)) * spacing,
          y: (y + (horizontal ? 0 : t)) * spacing,
        });
      }
      return id;
    }

    function connect(a: number, b: number) {
      const from = links.get(a);
      const to = links.get(b);
      if (from) from.push(b);
      else links.set(a, [b]);
      if (to) to.push(a);
      else links.set(b, [a]);
    }

    for (let y = 0; y < rows && y * spacing < height; y++) {
      for (let x = 0; x < columns; x++) {
        const i = y * stride + x;
        const tl = field[i] - threshold;
        const tr = field[i + 1] - threshold;
        const bl = field[i + stride] - threshold;
        const br = field[i + stride + 1] - threshold;
        const mask =
          Number(tl >= 0) |
          (Number(tr >= 0) * 2) |
          (Number(br >= 0) * 4) |
          (Number(bl >= 0) * 8);
        if (mask === 0 || mask === 15) continue;
        let segments = pairs[mask];
        if (mask === 5 || mask === 10) {
          // The bilinear saddle determines which diagonal is connected.
          segments = tl * br >= tr * bl ? [0, 1, 2, 3] : [3, 0, 1, 2];
        }
        const nodes = [
          () => edge(x, y, true),
          () => edge(x + 1, y, false),
          () => edge(x, y + 1, true),
          () => edge(x, y, false),
        ];
        for (let j = 0; j < segments.length; j += 2)
          connect(nodes[segments[j]](), nodes[segments[j + 1]]());
      }
    }

    let path = "";
    const visited = new Set<number>();
    for (const start of links.keys()) {
      if (visited.has(start)) continue;
      const loop: Point[] = [];
      let current = start;
      let previous = -1;
      while (!visited.has(current)) {
        visited.add(current);
        loop.push(points.get(current)!);
        const next = links
          .get(current)!
          .find((candidate) => candidate !== previous);
        if (next === undefined) break;
        previous = current;
        current = next;
      }
      if (current === start && loop.length >= 4) path += smoothPath(loop);
    }
    return path;
  };
}
