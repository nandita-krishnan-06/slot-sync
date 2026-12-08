import { describe, it, expect } from "vitest";
import { bookFor, initialQuery, resultFor, validateEntry } from "./model";
describe("fixture search", () => {
  const book = bookFor("complete"),
    ids = [1, 2, 4, 5];
  it("returns the exclusive endpoint for the exact request", () => {
    expect(
      resultFor([20, 1, 1], ids, "complete", book, initialQuery, 745).span,
    ).toEqual([745, 810]);
    expect(
      resultFor(
        [20, 1],
        ids,
        "complete",
        book,
        { ...initialQuery, minimum: 90 },
        745,
      ).message,
    ).toMatch(/No match/);
  });
  it("does not reuse a result outside its request or coverage", () => {
    for (const patch of [
      { period: "Week" },
      { window: "Morning" },
      { end: "2026-12-08" },
    ])
      expect(
        resultFor(
          [20],
          ids,
          "complete",
          book,
          { ...initialQuery, ...patch },
          745,
        ).span,
      ).toBeUndefined();
    expect(
      resultFor([20], ids, "complete", book, initialQuery, 840).span,
    ).toBeUndefined();
    expect(
      resultFor([20, 1], [2], "revoked", book, initialQuery, 745).message,
    ).toMatch(/Access lost/);
    expect(
      resultFor([20, 5], ids, "complete", book, initialQuery, 745).message,
    ).toMatch(/Unknown/);
    expect(
      resultFor([20], ids, "stale", book, initialQuery, 745).message,
    ).toMatch(/Unavailable/);
    expect(
      resultFor(
        [20],
        ids,
        "complete",
        { ...book, confirmed: false },
        initialQuery,
        745,
      ).span,
    ).toBeUndefined();
  });
  it("allows adjacent classes and detects intersecting weekdays", () => {
    const e = book.entries[0];
    expect(
      validateEntry({ ...e, id: 99, start: e.end, end: e.end + 10 }, [e]),
    ).toBe("");
    expect(validateEntry({ ...e, id: 99 }, [e])).toMatch(/overlap/);
    expect(validateEntry({ ...e, id: 99, weekday: 6 }, [e])).toBe("");
  });
});
