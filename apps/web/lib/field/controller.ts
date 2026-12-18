/**
 * Runs the Magnetic Field in an SVG (Task 034g, plan D7 and D9).
 * Ported from experiment/magnetic-field at 722c201 (field/controller.ts),
 * without the lab's renderer switch, tuning, replay and profiling.
 *
 * Work happens only while something moves: after a change of who is
 * picked, or while a fine pointer leans on the shapes. The loop stops when
 * the field settles, while the page is hidden or the field is offscreen,
 * and when it is disposed. When the Motion setting says still (Off, or
 * Match device on a device that asks for reduced motion; Task 037a, plan
 * D4), the field jumps straight to its settled shape and the pointer has
 * no effect. Motion On moves it even under reduced motion.
 */
import { motionAllowed, REDUCED_MOTION_QUERY, type Motion } from "../motion";
import { createFrameLoop } from "./frame-loop";
import type { Theme } from "./materials";
import { mountRenderer } from "./renderer";
import { COMMON_GROUND, height, Simulation, width } from "./simulation";

export type FieldEnvironment = {
  matchMedia: (query: string) => MediaQueryList;
  requestAnimationFrame: (callback: FrameRequestCallback) => number;
  cancelAnimationFrame: (id: number) => void;
  now: () => number;
  IntersectionObserver: typeof IntersectionObserver;
};

const browser = (): FieldEnvironment => ({
  matchMedia: (query) => window.matchMedia(query),
  requestAnimationFrame: (callback) => window.requestAnimationFrame(callback),
  cancelAnimationFrame: (id) => window.cancelAnimationFrame(id),
  now: () => performance.now(),
  IntersectionObserver: window.IntersectionObserver,
});

export function mountField(
  svg: SVGSVGElement,
  initial: number[],
  initialTheme: Theme,
  initialMotion: Motion = "system",
  env: FieldEnvironment = browser(),
) {
  const simulation = new Simulation(initial, COMMON_GROUND);
  const view = mountRenderer(svg);
  const fine = env.matchMedia("(hover: hover) and (pointer: fine)");
  const preference = env.matchMedia(REDUCED_MOTION_QUERY);
  let committed = initial;
  let theme = initialTheme;
  let visible = true;
  let motion = initialMotion;
  let pointer: { x: number; y: number } | null = null;
  let recentBounds: DOMRect | null = null;

  const reduced = () => !motionAllowed(motion, preference.matches);
  const onscreen = () => visible && !document.hidden;

  function draw() {
    view.draw(simulation.lobes, simulation.tuning.bridge, theme);
    svg.dataset.lobes = String(simulation.lobes.length);
    svg.dataset.occupied = String(simulation.lobes.length > 0);
  }

  const clock = createFrameLoop(
    {
      now: env.now,
      request: env.requestAnimationFrame,
      cancel: env.cancelAnimationFrame,
    },
    (elapsed) => {
      simulation.pointer = pointer;
      const settled = simulation.advance(elapsed);
      draw();
      return !settled;
    },
    (active) => {
      svg.dataset.active = String(active);
    },
  );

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

  const intersection = new env.IntersectionObserver(([entry]) => {
    if (visible === entry.isIntersecting) return;
    visible = entry.isIntersecting;
    suspendOrDraw();
  });

  function refreshBounds() {
    recentBounds = null;
  }

  function changePreference() {
    clock.stop();
    suspendOrDraw();
  }

  svg.dataset.active = "false";
  clock.enabled = !reduced();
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
    /** Who is picked now. Lobes enter and leave with the approved spring. */
    select(ids: number[]) {
      committed = ids;
      simulation.setSelection(ids);
      wake();
    },
    /** The Motion setting: Match device, On or Off (Task 037a, plan D4). */
    setMotion(next: Motion) {
      if (motion === next) return;
      motion = next;
      changePreference();
    },
    setTheme(next: Theme) {
      theme = next;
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
