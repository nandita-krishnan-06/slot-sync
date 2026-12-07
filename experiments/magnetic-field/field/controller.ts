import {
  defaultMaterial,
  type MaterialSettings,
  type Theme,
} from "./materials";
import { createFrameLoop } from "./frame-loop";
import { mountRenderers, type Renderer } from "./renderers";
import { height, Simulation, type Tuning, width } from "./simulation";

export function mountField(
  svg: SVGSVGElement,
  initial: number[],
  tuning: Tuning,
  finishReplay: () => void,
) {
  const simulation = new Simulation(initial, tuning);
  const view = mountRenderers(svg);
  const fine = matchMedia("(hover: hover) and (pointer: fine)");
  const preference = matchMedia("(prefers-reduced-motion: reduce)");
  const profile = new URLSearchParams(location.search).has("profile");
  let committed = initial;
  let renderer: Renderer = "metaballs";
  let appearance = defaultMaterial;
  let theme: Theme = "light";
  let previewReduced = false;
  let visible = true;
  let replaying = false;
  let pointer: { x: number; y: number } | null = null;
  let recentBounds: DOMRect | null = null;

  const reduced = () => previewReduced || preference.matches;
  const onscreen = () => visible && !document.hidden;

  function draw() {
    view.draw(
      renderer,
      simulation.lobes,
      simulation.tuning.bridge,
      appearance,
      theme,
    );
    svg.dataset.lobes = String(simulation.lobes.length);
    svg.dataset.occupied = String(simulation.lobes.length > 0);
  }

  const clock = createFrameLoop(
    {
      now: () => performance.now(),
      request: (callback) => requestAnimationFrame(callback),
      cancel: (id) => cancelAnimationFrame(id),
    },
    (elapsed) => {
      const start = profile ? performance.now() : 0;
      simulation.pointer = pointer;
      const settled = simulation.advance(elapsed);
      draw();
      if (profile)
        performance.measure("magnetic-field:update", {
          start,
          end: performance.now(),
        });
      if (settled) endReplay();
      return !settled;
    },
    (active) => {
      svg.dataset.active = String(active);
    },
  );

  function endReplay() {
    if (replaying) {
      replaying = false;
      finishReplay();
    }
  }

  function wake() {
    if (onscreen() && !reduced()) {
      clock.wake();
    } else if (onscreen()) {
      simulation.snap(committed);
      draw();
    }
  }

  function suspendOrDraw() {
    clock.enabled = onscreen() && !reduced();
    endReplay();
    pointer = null;
    recentBounds = null;
    simulation.snap(committed);
    if (onscreen()) draw();
  }

  function move(event: PointerEvent) {
    if (
      !fine.matches ||
      event.pointerType === "touch" ||
      reduced() ||
      replaying ||
      !onscreen()
    )
      return;
    if (!recentBounds) recentBounds = svg.getBoundingClientRect();
    if (!recentBounds.width || !recentBounds.height) return;
    pointer = {
      x: ((event.clientX - recentBounds.left) * width) / recentBounds.width,
      y: ((event.clientY - recentBounds.top) * height) / recentBounds.height,
    };
    wake();
  }

  function release() {
    if (!pointer) return;
    pointer = null;
    recentBounds = null;
    wake();
  }

  function releaseOutside(event: PointerEvent) {
    // WebKit can omit pointerleave after pointercancel. A move elsewhere in
    // the document still releases the field without changing the simulation.
    if (pointer && event.target instanceof Node && !svg.contains(event.target))
      release();
  }

  const intersection = new IntersectionObserver(([entry]) => {
    if (visible === entry.isIntersecting) return;
    visible = entry.isIntersecting;
    suspendOrDraw();
  });

  function refreshBounds() {
    recentBounds = null;
  }

  function changePreference() {
    clock.stop();
    pointer = null;
    simulation.snap(committed);
    suspendOrDraw();
  }

  svg.dataset.active = "false";
  draw();
  intersection.observe(svg);
  document.addEventListener("visibilitychange", suspendOrDraw);
  document.addEventListener("pointermove", releaseOutside, {
    passive: true,
    capture: true,
  });
  svg.addEventListener("pointermove", move, { passive: true });
  svg.addEventListener("pointerleave", release);
  svg.addEventListener("pointercancel", release);
  window.addEventListener("resize", refreshBounds);
  window.addEventListener("scroll", refreshBounds, { passive: true });
  fine.addEventListener("change", release);
  preference.addEventListener("change", changePreference);

  return {
    select(ids: number[]) {
      endReplay();
      committed = ids;
      simulation.setSelection(ids);
      wake();
    },
    chooseRenderer(next: Renderer) {
      endReplay();
      renderer = next;
      if (onscreen()) draw();
    },
    setAppearance(next: MaterialSettings, nextTheme: Theme) {
      appearance = next;
      theme = nextTheme;
      if (onscreen()) draw();
    },
    tune(next: Tuning) {
      endReplay();
      simulation.setTuning(next);
      wake();
    },
    motion(next: boolean) {
      previewReduced = next;
      changePreference();
    },
    replay(source: number[]) {
      if (!onscreen()) return "offscreen";
      if (reduced()) {
        if (onscreen()) draw();
        return "reduced";
      }
      pointer = null;
      simulation.snap(source);
      draw();
      simulation.setSelection(committed);
      replaying = true;
      wake();
      return "playing";
    },
    cancelReplay() {
      if (!replaying) return;
      clock.stop();
      endReplay();
      pointer = null;
      simulation.snap(committed);
      if (onscreen()) draw();
    },
    reset(ids: number[], next: Tuning) {
      clock.stop();
      endReplay();
      pointer = null;
      committed = ids;
      renderer = "metaballs";
      appearance = defaultMaterial;
      theme = "light";
      previewReduced = false;
      clock.enabled = onscreen() && !reduced();
      simulation.setTuning(next);
      simulation.snap(ids);
      if (onscreen()) draw();
    },
    dispose() {
      clock.enabled = false;
      intersection.disconnect();
      document.removeEventListener("visibilitychange", suspendOrDraw);
      document.removeEventListener("pointermove", releaseOutside, true);
      svg.removeEventListener("pointermove", move);
      svg.removeEventListener("pointerleave", release);
      svg.removeEventListener("pointercancel", release);
      window.removeEventListener("resize", refreshBounds);
      window.removeEventListener("scroll", refreshBounds);
      fine.removeEventListener("change", release);
      preference.removeEventListener("change", changePreference);
      view.dispose();
    },
  };
}
