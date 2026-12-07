import { height, width, type Lobe, type Point } from "./simulation";

const panel = [
  { x: -32, y: -32 },
  { x: width + 32, y: -32 },
  { x: width + 32, y: height + 32 },
  { x: -32, y: height + 32 },
];

function clip(points: Point[], nx: number, ny: number, limit: number) {
  const result: Point[] = [];
  let start = points.at(-1)!;
  let a = nx * start.x + ny * start.y - limit;
  for (const end of points) {
    const b = nx * end.x + ny * end.y - limit;
    if (a <= 0 !== b <= 0) {
      const t = a / (a - b);
      result.push({
        x: start.x + (end.x - start.x) * t,
        y: start.y + (end.y - start.y) * t,
      });
    }
    if (b <= 0) result.push(end);
    start = end;
    a = b;
  }
  return result;
}

const position = (x: number, y: number) => x.toFixed(1) + " " + y.toFixed(1);

// All cells share the same warp. Adjacent edges have the same end and midpoint
// samples, keeping the quadratic seams coincident as their sites move.
export function createSeams(lobes: readonly Lobe[], curvature: number) {
  let mass = 0;
  let centerX = 0;
  let centerY = 0;
  const sites = lobes.map(({ x, y, radius, id }) => {
    const weight = radius * radius;
    mass += weight;
    centerX += x * weight;
    centerY += y * weight;
    return { x, y, power: x * x + y * y - 1.4 * weight + id * 0.001 };
  });
  centerX = mass ? centerX / mass : width / 2;
  centerY = mass ? centerY / mass : height / 2;
  const bow = curvature * 22;
  const warp = (x: number, y: number) => ({
    x: x + bow * Math.sin((y - centerY) / 43 + 0.9),
    y: y + bow * 0.72 * Math.sin((x - centerX) / 52 - 0.6),
  });

  return sites.map((site, index) => {
    let points = panel;
    for (let i = 0; i < sites.length && points.length; i++) {
      if (i === index) continue;
      const other = sites[i];
      points = clip(
        points,
        2 * (other.x - site.x),
        2 * (other.y - site.y),
        other.power - site.power,
      );
    }
    if (points.length < 3) return "";

    let p = points[0];
    let a = warp(p.x, p.y);
    let path = "M" + position(a.x, a.y);
    for (let i = 1; i <= points.length; i++) {
      const q = points[i % points.length];
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const segments = Math.max(
        1,
        Math.ceil((Math.hypot(dx, dy) - 0.001) / 60),
      );
      for (let step = 1; step <= segments; step++) {
        const b = warp(
          p.x + (dx * step) / segments,
          p.y + (dy * step) / segments,
        );
        const midpoint = (step - 0.5) / segments;
        const mid = warp(p.x + dx * midpoint, p.y + dy * midpoint);
        path +=
          "Q" +
          position(2 * mid.x - (a.x + b.x) / 2, 2 * mid.y - (a.y + b.y) / 2) +
          " " +
          position(b.x, b.y);
        a = b;
      }
      p = q;
    }
    return path + "Z";
  });
}
