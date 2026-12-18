// AC-26: the ambient layer stops when hidden, offscreen, with Motion off,
// or under reduced motion unless Motion is on (Task 034h, Task 037a D4).
import { beforeEach, describe, expect, it } from "vitest";
import { watchAmbient, type AmbientEnvironment } from "./ambient";

let hidden = false;
beforeEach(() => {
  hidden = false;
  Object.defineProperty(document, "hidden", {
    configurable: true,
    get: () => hidden,
  });
});

function setup({ reduced = false } = {}) {
  let intersect: IntersectionObserverCallback = () => {};
  let mutate: MutationCallback = () => {};
  const root = document.createElement("html");
  const env: AmbientEnvironment = {
    root,
    matchMedia: () =>
      ({
        matches: reduced,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
    IntersectionObserver: class {
      constructor(callback: IntersectionObserverCallback) {
        intersect = callback;
      }
      observe() {}
      disconnect() {}
    } as unknown as typeof IntersectionObserver,
    MutationObserver: class {
      constructor(callback: MutationCallback) {
        mutate = callback;
      }
      observe() {}
      disconnect() {}
    } as unknown as typeof MutationObserver,
  };
  const element = document.createElement("div");
  const stop = watchAmbient(element, env);
  return {
    element,
    root,
    stop,
    show(isIntersecting = true) {
      intersect(
        [{ isIntersecting } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    },
    choose(motion: "system" | "on" | "off") {
      root.dataset.motion = motion;
      mutate([], {} as MutationObserver);
    },
  };
}

describe("watchAmbient", () => {
  it("runs only once on screen", () => {
    const a = setup();
    expect(a.element.dataset.ambient).toBe("stopped");
    a.show();
    expect(a.element.dataset.ambient).toBe("running");
    a.show(false);
    expect(a.element.dataset.ambient).toBe("stopped");
  });

  it("stops while the page is hidden and resumes when it returns", () => {
    const a = setup();
    a.show();
    hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(a.element.dataset.ambient).toBe("stopped");
    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(a.element.dataset.ambient).toBe("running");
  });

  it("stops while Motion is off", () => {
    const a = setup();
    a.show();
    a.choose("off");
    expect(a.element.dataset.ambient).toBe("stopped");
    a.choose("system");
    expect(a.element.dataset.ambient).toBe("running");
  });

  it("stays still under reduced motion when matching the device", () => {
    const a = setup({ reduced: true });
    a.show();
    expect(a.element.dataset.ambient).toBe("stopped");
  });

  it("runs under reduced motion once Motion is on", () => {
    const a = setup({ reduced: true });
    a.show();
    a.choose("on");
    expect(a.element.dataset.ambient).toBe("running");
  });

  it("stops for good when unmounted", () => {
    const a = setup();
    a.show();
    a.stop();
    expect(a.element.dataset.ambient).toBe("stopped");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(a.element.dataset.ambient).toBe("stopped");
  });
});
