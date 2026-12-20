import { describe, expect, it } from "vitest";
import { HUES, initials, personHue } from "./find-colors";

describe("personHue", () => {
  it("gives a person the same colour on every visit", () => {
    expect(personHue("meera_das")).toBe(personHue("meera_das"));
    expect(HUES).toContain(personHue("ravi"));
  });

  it("spreads different people over the colours", () => {
    const seen = new Set(
      ["asha", "ravi", "meera", "kabir", "dev", "priya", "tara"].map(personHue),
    );
    expect(seen.size).toBeGreaterThan(2);
  });
});

describe("initials", () => {
  it("takes the first and last words", () => {
    expect(initials("Meera Das")).toBe("MD");
    expect(initials("rohan")).toBe("RO");
  });
});
