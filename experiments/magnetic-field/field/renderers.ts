import { createContour } from "./contour";
import {
  defaultMaterial,
  lobeColor,
  substrateColor,
  substrateOpacity,
  type MaterialSettings,
  type Theme,
} from "./materials";
import { createSeams } from "./seams";
import { type Lobe, lobeBudget } from "./simulation";

export type Renderer = "metaballs" | "contour";
const namespace = "http://www.w3.org/2000/svg";

function value(number: number) {
  return number.toFixed(2);
}

function attr(element: SVGElement, name: string, next: string) {
  if (element.getAttribute(name) !== next) element.setAttribute(name, next);
}

export function mountRenderers(svg: SVGSVGElement) {
  const layer = svg.querySelector<SVGGElement>("[data-metaballs]")!;
  const matrix = svg.querySelector<SVGFEColorMatrixElement>("feColorMatrix")!;
  const path = svg.querySelector<SVGPathElement>("[data-contour]")!;
  const monoA = svg.querySelector<SVGUseElement>("[data-mono-a]")!;
  const monoB = svg.querySelector<SVGUseElement>("[data-mono-b]")!;
  const colorLayer = svg.querySelector<SVGGElement>("[data-colour-layer]")!;
  const overlap = svg.querySelector<SVGGElement>("[data-overlap]")!;
  const seams = svg.querySelector<SVGGElement>("[data-seams]")!;
  const mask = "url(#" + svg.querySelector("mask")!.id + ")";
  const clip = "url(#" + svg.querySelector("clipPath")!.id + ")";
  const underpaint = svg.querySelector<SVGRectElement>("[data-underpaint]")!;
  const ellipses = Array.from({ length: lobeBudget }, (_, index) => {
    const element = document.createElementNS(namespace, "ellipse");
    element.id = layer.id + "-" + index;
    layer.append(element);
    return element;
  });
  const washes = ellipses.map(() =>
    overlap.appendChild(document.createElementNS(namespace, "use")),
  );
  const regions = ellipses.map(() => {
    const region = seams.appendChild(
      document.createElementNS(namespace, "path"),
    );
    region.setAttribute("stroke-width", "0.9");
    region.setAttribute("stroke-linejoin", "round");
    return region;
  });
  const order: number[] = [];
  const contours = createContour();
  let currentBridge: number | undefined;

  function drawEllipses(lobes: readonly Lobe[]) {
    for (let index = 0; index < ellipses.length; index++) {
      const ellipse = ellipses[index];
      const lobe = lobes[index];
      ellipse.style.display = lobe ? "" : "none";
      if (!lobe) continue;
      const x = value(lobe.x);
      const y = value(lobe.y);
      ellipse.setAttribute("cx", x);
      ellipse.setAttribute("cy", y);
      ellipse.setAttribute("rx", value(lobe.radius * lobe.stretch));
      ellipse.setAttribute("ry", value(lobe.radius / lobe.stretch));
      ellipse.setAttribute(
        "transform",
        "rotate(" +
          value((lobe.angle * 180) / Math.PI) +
          " " +
          x +
          " " +
          y +
          ")",
      );
    }
  }

  function paintOverlap(
    lobes: readonly Lobe[],
    settings: MaterialSettings,
    theme: Theme,
  ) {
    attr(underpaint, "fill", substrateColor(theme));
    attr(underpaint, "opacity", String(substrateOpacity(settings)));
    order.length = 0;
    for (let index = 0; index < lobes.length; index++) order.push(index);
    order.sort((a, b) => lobes[a].id - lobes[b].id);
    for (let i = 0; i < washes.length; i++) {
      const wash = washes[i];
      const index = order[i];
      wash.style.display = index === undefined ? "none" : "";
      if (index === undefined) continue;
      const color = lobeColor(lobes[index].id, theme);
      attr(wash, "href", "#" + ellipses[index].id);
      attr(wash, "fill", color);
      attr(wash, "stroke", color);
      attr(wash, "stroke-width", "8");
      attr(wash, "opacity", String(settings.opacity));
    }
  }

  function paintSeams(
    lobes: readonly Lobe[],
    settings: MaterialSettings,
    theme: Theme,
  ) {
    attr(
      underpaint,
      "fill",
      lobes.length ? lobeColor(lobes[0].id, theme) : substrateColor(theme),
    );
    attr(underpaint, "opacity", "1");
    const outlines = createSeams(lobes, settings.curvature);
    for (let i = 0; i < regions.length; i++) {
      attr(regions[i], "d", outlines[i] ?? "");
      if (!outlines[i]) continue;
      const color = lobeColor(lobes[i].id, theme);
      attr(regions[i], "fill", color);
      attr(regions[i], "stroke", color);
    }
  }

  return {
    draw(
      renderer: Renderer,
      lobes: readonly Lobe[],
      bridge: number,
      settings = defaultMaterial,
      theme: Theme = "light",
    ) {
      const metaballs = renderer === "metaballs";
      const mono = settings.material === "monochrome";
      monoA.style.display = mono && metaballs ? "" : "none";
      monoB.style.display = mono && !metaballs ? "" : "none";
      colorLayer.style.display = mono ? "none" : "";
      if (metaballs && currentBridge !== bridge) {
        currentBridge = bridge;
        // Blur spreads the alpha. The steep slope keeps the edge sharp at its midpoint.
        const threshold = 0.46 + (bridge - 0.5) * 0.55;
        const intercept = 0.5 - 20 * threshold;
        matrix.setAttribute(
          "values",
          "1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 " + value(intercept),
        );
      }
      if (metaballs || settings.material === "overlap") drawEllipses(lobes);
      if (!metaballs) path.setAttribute("d", contours(lobes, bridge));
      if (mono) return;

      attr(colorLayer, "mask", metaballs ? mask : "none");
      attr(colorLayer, "clip-path", metaballs ? "none" : clip);
      overlap.style.display = settings.material === "overlap" ? "" : "none";
      seams.style.display = settings.material === "seams" ? "" : "none";
      if (settings.material === "overlap") paintOverlap(lobes, settings, theme);
      else paintSeams(lobes, settings, theme);
    },
    dispose() {
      [...ellipses, ...washes, ...regions].forEach((element) =>
        element.remove(),
      );
      path.removeAttribute("d");
    },
  };
}
