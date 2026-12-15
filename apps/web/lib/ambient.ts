/**
 * The ambient layer's switch (Task 034h, plan D9).
 *
 * Ambient motion is continuous motion nobody asked for, so it runs only
 * when all of these hold: the page is visible, the element is on screen,
 * the device doesn't ask for reduced motion, and Pause motion is off.
 * Otherwise it stops. The state is written to data-ambient on the element
 * ("running" or "stopped"), and CSS runs or pauses the animation from it.
 */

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
  const reduced = env.matchMedia("(prefers-reduced-motion: reduce)");
  let onscreen = false;

  function update() {
    const running =
      onscreen &&
      !document.hidden &&
      !reduced.matches &&
      env.root.dataset.motion !== "paused";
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
