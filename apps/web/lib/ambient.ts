/**
 * The ambient layer's switch (Task 034h, plan D9).
 *
 * Ambient motion is continuous motion nobody asked for, so it runs only
 * when all of these hold: the page is visible, the element is on screen,
 * and the Motion setting allows it (Task 037a, plan D4: Off never moves,
 * On always does, Match device follows the device's reduced-motion
 * setting).
 * Otherwise it stops. The state is written to data-ambient on the element
 * ("running" or "stopped"), and CSS runs or pauses the animation from it.
 */

import { motionAllowed, motionChoice, REDUCED_MOTION_QUERY } from "./motion";

export type AmbientEnvironment = {
  root: HTMLElement;
  matchMedia: (query: string) => MediaQueryList;
  IntersectionObserver: typeof IntersectionObserver;
  MutationObserver: typeof MutationObserver;
};

const browser = (): AmbientEnvironment => ({
  root: document.documentElement,
  matchMedia: (query) => window.matchMedia(query),
  IntersectionObserver: window.IntersectionObserver,
  MutationObserver: window.MutationObserver,
});

export function watchAmbient(
  element: HTMLElement,
  env: AmbientEnvironment = browser(),
) {
  const reduced = env.matchMedia(REDUCED_MOTION_QUERY);
  let onscreen = false;

  function update() {
    const running =
      onscreen &&
      !document.hidden &&
      motionAllowed(motionChoice(env.root), reduced.matches);
    element.dataset.ambient = running ? "running" : "stopped";
  }

  const intersection = new env.IntersectionObserver(([entry]) => {
    onscreen = entry.isIntersecting;
    update();
  });
  const attributes = new env.MutationObserver(update);

  update();
  intersection.observe(element);
  attributes.observe(env.root, {
    attributes: true,
    attributeFilter: ["data-motion"],
  });
  document.addEventListener("visibilitychange", update);
  reduced.addEventListener("change", update);

  return () => {
    intersection.disconnect();
    attributes.disconnect();
    document.removeEventListener("visibilitychange", update);
    reduced.removeEventListener("change", update);
    element.dataset.ambient = "stopped";
  };
}
