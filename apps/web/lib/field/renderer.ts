/**
 * Draws the Magnetic Field with renderer A, SVG metaballs (Task 034g).
 * Ported from experiment/magnetic-field at 722c201 (field/renderers.ts),
 * keeping only the metaballs path and the Translucent Overlap material.
 *
 * Each lobe is an ellipse in a hidden group. A blur and a steep alpha
 * curve turn those ellipses into one liquid shape, which masks a colour
 * layer: a bridge underpaint and one translucent wash per person.
 */
import {
  LAYER_OPACITY,
  SUBSTRATE_OPACITY,
  lobeColor,
  substrateColor,
  type Theme,
} from "./materials";
import { type Lobe, lobeBudget } from "./simulation";

const namespace = "http://www.w3.org/2000/svg";

function value(number: number) {
  return number.toFixed(2);
}

function attr(element: SVGElement, name: string, next: string) {
  if (element.getAttribute(name) !== next) element.setAttribute(name, next);
}

/** The feColorMatrix row that sets the liquid edge for a bridge value. */
export function thresholdMatrix(bridge: number): string {
  // Blur spreads the alpha. The steep slope keeps the edge sharp at its midpoint.
  const threshold = 0.46 + (bridge - 0.5) * 0.55;
  const intercept = 0.5 - 20 * threshold;
  return "1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 " + value(intercept);
}

export function mountRenderer(svg: SVGSVGElement) {
  const layer = svg.querySelector<SVGGElement>("[data-metaballs]")!;
  const matrix = svg.querySelector<SVGFEColorMatrixElement>("feColorMatrix")!;
  const underpaint = svg.querySelector<SVGRectElement>("[data-underpaint]")!;
  const overlap = svg.querySelector<SVGGElement>("[data-overlap]")!;
  const ellipses = Array.from({ length: lobeBudget }, (_, index) => {
    const element = document.createElementNS(namespace, "ellipse");
    element.id = layer.id + "-" + index;
    layer.append(element);
    return element;
  });
  const washes = ellipses.map(() =>
    overlap.appendChild(document.createElementNS(namespace, "use")),
  );
  const order: number[] = [];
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

  function paintOverlap(lobes: readonly Lobe[], theme: Theme) {
    attr(underpaint, "fill", substrateColor(theme));
    attr(underpaint, "opacity", String(SUBSTRATE_OPACITY));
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
      attr(wash, "opacity", String(LAYER_OPACITY));
    }
  }

  return {
    draw(lobes: readonly Lobe[], bridge: number, theme: Theme) {
      if (currentBridge !== bridge) {
        currentBridge = bridge;
        matrix.setAttribute("values", thresholdMatrix(bridge));
      }
      drawEllipses(lobes);
      paintOverlap(lobes, theme);
    },
    dispose() {
      [...ellipses, ...washes].forEach((element) => element.remove());
    },
  };
}
