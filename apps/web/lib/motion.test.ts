import { describe, expect, it } from "vitest";
import {
  DEFAULT_MOTION,
  motionAllowed,
  motionChoice,
  parseMotion,
} from "./motion";

describe("parseMotion", () => {
  it("keeps the three choices and defaults anything else to Match device", () => {
    expect(parseMotion("system")).toBe("system");
    expect(parseMotion("on")).toBe("on");
    expect(parseMotion("off")).toBe("off");
    expect(parseMotion("sideways")).toBe(DEFAULT_MOTION);
    expect(parseMotion(undefined)).toBe("system");
  });

  it("reads the old Pause button's cookie as off", () => {
    expect(parseMotion("paused")).toBe("off");
  });

  it("reads the choice from data-motion", () => {
    const root = document.createElement("html");
    expect(motionChoice(root)).toBe("system");
    root.dataset.motion = "off";
    expect(motionChoice(root)).toBe("off");
  });
});

describe("motionAllowed", () => {
  it("follows the device only for Match device", () => {
    expect(motionAllowed("system", false)).toBe(true);
    expect(motionAllowed("system", true)).toBe(false);
  });

  it("lets On override a device that asks for reduced motion", () => {
    expect(motionAllowed("on", true)).toBe(true);
  });

  it("keeps Off still whatever the device says", () => {
    expect(motionAllowed("off", false)).toBe(false);
  });
});
