import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mountField, type FieldEnvironment } from "./controller";

/**
 * The Field does work only while something moves (plan D9, 034g "done
 * when"): it stops when settled, while hidden or offscreen, and when
 * disposed; under reduced motion it jumps to the settled shape.
 */

const NS = "http://www.w3.org/2000/svg";

function stage(): SVGSVGElement {
  const svg = document.createElementNS(NS, "svg");
  svg.innerHTML =
    '<defs><filter><feColorMatrix values=""/></filter><g data-metaballs="" id="b"/></defs>' +
    '<rect data-underpaint=""/><g data-overlap=""/>';
  document.body.append(svg);
  return svg;
}

function fakes(reduced = false) {
  const frames = new Map<number, FrameRequestCallback>();
  let next = 0;
  let now = 0;
  let observerCallback: IntersectionObserverCallback | null = null;
  let disconnected = false;
  const query = (matches: boolean) =>
    ({
      matches,
      addEventListener: () => {},
      removeEventListener: () => {},
    }) as unknown as MediaQueryList;
  class Observer {
    constructor(callback: IntersectionObserverCallback) {
      observerCallback = callback;
    }
    observe() {}
    disconnect() {
      disconnected = true;
    }
  }
  const env: FieldEnvironment = {
    matchMedia: (q) => query(q.includes("reduced-motion") ? reduced : true),
    requestAnimationFrame: (callback) => {
      frames.set(++next, callback);
      return next;
    },
    cancelAnimationFrame: (id) => {
      frames.delete(id);
    },
    now: () => now,
    IntersectionObserver: Observer as unknown as typeof IntersectionObserver,
  };
  return {
    env,
    frames,
    /** Runs one queued frame 16 ms later. */
    tick() {
      now += 16;
      const [id, callback] = [...frames][0];
      frames.delete(id);
      callback(now);
    },
    runToRest(limit = 600) {
      for (let i = 0; i < limit && frames.size; i++) this.tick();
    },
    intersect(isIntersecting: boolean) {
      observerCallback!(
        [{ isIntersecting } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    },
    get disconnected() {
      return disconnected;
    },
  };
}

let hidden = false;
beforeEach(() => {
  hidden = false;
  Object.defineProperty(document, "hidden", {
    configurable: true,
    get: () => hidden,
  });
});
afterEach(() => {
  document.body.innerHTML = "";
});

describe("mountField", () => {
  it("draws the picked people at rest without running a loop", () => {
    const f = fakes();
    const svg = stage();
    mountField(svg, [1, 2, 3], "light", "system", f.env);
    expect(svg.dataset.lobes).toBe("3");
    expect(svg.dataset.active).toBe("false");
    expect(f.frames.size).toBe(0);
  });

  it("animates after a change and stops by itself once settled", () => {
    const f = fakes();
    const svg = stage();
    const field = mountField(svg, [1], "light", "system", f.env);
    field.select([1, 2]);
    expect(svg.dataset.active).toBe("true");
    f.runToRest();
    expect(f.frames.size).toBe(0);
    expect(svg.dataset.active).toBe("false");
    expect(svg.dataset.lobes).toBe("2");
  });

  it("stops while the page is hidden and settles straight away", () => {
    const f = fakes();
    const svg = stage();
    const field = mountField(svg, [1], "light", "system", f.env);
    field.select([1, 2, 3]);
    expect(f.frames.size).toBe(1);
    hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(f.frames.size).toBe(0);
    field.select([1]);
    expect(f.frames.size).toBe(0);
    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(svg.dataset.lobes).toBe("1");
  });

  it("stops while offscreen", () => {
    const f = fakes();
    const svg = stage();
    const field = mountField(svg, [1], "light", "system", f.env);
    field.select([1, 2]);
    f.intersect(false);
    expect(f.frames.size).toBe(0);
    field.select([1, 2, 3]);
    expect(f.frames.size).toBe(0);
    f.intersect(true);
    expect(svg.dataset.lobes).toBe("3");
  });

  it("jumps to the settled shape under reduced motion", () => {
    const f = fakes(true);
    const svg = stage();
    const field = mountField(svg, [1], "light", "system", f.env);
    field.select([1, 2, 3, 4]);
    expect(f.frames.size).toBe(0);
    expect(svg.dataset.lobes).toBe("4");
    expect(svg.dataset.active).toBe("false");
  });

  it("moves under reduced motion once Motion is on", () => {
    const f = fakes(true);
    const svg = stage();
    const field = mountField(svg, [1], "light", "on", f.env);
    field.select([1, 2]);
    expect(f.frames.size).toBe(1);
  });

  it("jumps to the settled shape while Motion is off", () => {
    const f = fakes();
    const svg = stage();
    const field = mountField(svg, [1], "light", "system", f.env);
    field.select([1, 2]);
    expect(f.frames.size).toBe(1);
    field.setMotion("off");
    expect(f.frames.size).toBe(0);
    field.select([1, 2, 3]);
    expect(f.frames.size).toBe(0);
    expect(svg.dataset.lobes).toBe("3");
    field.setMotion("system");
    field.select([1]);
    expect(f.frames.size).toBe(1);
  });

  it("cancels its frame and removes what it drew when disposed", () => {
    const f = fakes();
    const svg = stage();
    const field = mountField(svg, [1], "light", "system", f.env);
    field.select([1, 2]);
    field.dispose();
    expect(f.frames.size).toBe(0);
    expect(f.disconnected).toBe(true);
    expect(svg.querySelectorAll("ellipse, use")).toHaveLength(0);
  });

  it("never draws more than six people, however many are picked", () => {
    const f = fakes();
    const svg = stage();
    const field = mountField(svg, [], "dark", "system", f.env);
    field.select(Array.from({ length: 20 }, (_, i) => i + 1));
    f.runToRest();
    expect(svg.dataset.lobes).toBe("6");
  });
});
