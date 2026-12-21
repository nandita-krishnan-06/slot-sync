import { describe, expect, it } from "vitest";
import { MAX_WORD_CHARS, shrunkSize, toWords } from "./protocol";

describe("toWords", () => {
  it("turns tilted four-corner lines into upright boxes", () => {
    const words = toWords(
      [
        {
          text: " Monday ",
          score: 0.98,
          poly: [
            [12, 10],
            [90, 14],
            [89, 31],
            [11, 27],
          ],
        },
      ],
      400,
      150,
    );
    expect(words).toEqual([
      { text: "Monday", box: [11, 10, 90, 31], score: 0.98 },
    ]);
  });

  it("keeps boxes inside the image and drops what the API would refuse", () => {
    const words = toWords(
      [
        {
          text: "edge",
          score: 1.2,
          poly: [
            [-3, -1],
            [410, -1],
            [410, 160],
            [-3, 160],
          ],
        },
        {
          text: "   ",
          score: 0.9,
          poly: [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ],
        },
        { text: "x", score: 0.9, poly: [] },
        {
          text: "nan",
          score: 0.9,
          poly: [
            [NaN, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ],
        },
        {
          text: "y".repeat(300),
          score: Number.NaN,
          poly: [
            [0, 0],
            [5, 0],
            [5, 5],
            [0, 5],
          ],
        },
      ],
      400,
      150,
    );
    expect(words).toEqual([
      { text: "edge", box: [0, 0, 400, 150], score: 1 },
      { text: "y".repeat(MAX_WORD_CHARS), box: [0, 0, 5, 5], score: 0 },
    ]);
  });

  it("sends at most 3000 lines", () => {
    const many = Array.from({ length: 3005 }, (_, i) => ({
      text: `w${i}`,
      score: 0.9,
      poly: [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
    }));
    expect(toWords(many, 10, 10)).toHaveLength(3000);
  });
});

describe("shrunkSize", () => {
  it("keeps the shape with the long side at most 2400", () => {
    expect(shrunkSize(4800, 3000)).toEqual({ width: 2400, height: 1500 });
    expect(shrunkSize(1000, 3600)).toEqual({ width: 667, height: 2400 });
  });

  it("never enlarges a small image", () => {
    expect(shrunkSize(800, 600)).toEqual({ width: 800, height: 600 });
  });
});
