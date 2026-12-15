import { describe, expect, it } from "vitest";
import { DEFAULT_MOTION, motionPaused, parseMotion } from "./motion";

describe("parseMotion", () => {
  it("keeps the two choices and defaults anything else to on", () => {
    expect(parseMotion("paused")).toBe("paused");
    expect(parseMotion("on")).toBe("on");
    expect(parseMotion("off")).toBe(DEFAULT_MOTION);
    expect(parseMotion(undefined)).toBe("on");
  });

  it("reads the choice from data-motion", () => {
    const root = document.createElement("html");
    expect(motionPaused(root)).toBe(false);
    root.dataset.motion = "paused";
    expect(motionPaused(root)).toBe(true);
  });
});
