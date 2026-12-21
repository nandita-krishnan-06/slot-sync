import { describe, expect, it } from "vitest";
import { CAPTION_MS, CAPTIONS, STEP_NAMES, captionFor } from "./captions";

describe("reading captions", () => {
  it("rotate while the step runs and wrap around", () => {
    const list = CAPTIONS.reading;
    expect(captionFor("reading", 0, true)).toBe(list[0]);
    expect(captionFor("reading", CAPTION_MS + 1, true)).toBe(list[1]);
    expect(captionFor("reading", CAPTION_MS * list.length, true)).toBe(list[0]);
  });

  it("stay on the first caption when motion is off", () => {
    expect(captionFor("downloading", CAPTION_MS * 3, false)).toBe(
      CAPTIONS.downloading[0],
    );
  });

  it("keep to the house voice: no emoji or exclamation marks", () => {
    const all = [
      ...Object.values(CAPTIONS).flat(),
      ...Object.values(STEP_NAMES),
    ];
    for (const text of all) {
      expect(text).not.toMatch(/!|\p{Extended_Pictographic}/u);
      expect(text.length).toBeLessThanOrEqual(60);
    }
  });
});
