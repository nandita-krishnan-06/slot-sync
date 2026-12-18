import { describe, expect, it } from "vitest";
import { DEGREES, DEPARTMENTS, suggest } from "./study-options";

describe("suggest", () => {
  it("shows every option when nothing is typed", () => {
    expect(suggest(DEGREES, "  ")).toEqual([...DEGREES]);
  });

  it("ignores dots and spaces in degrees", () => {
    expect(suggest(DEGREES, "btech")[0]).toBe("B.Tech");
    expect(suggest(DEGREES, "B Sc")[0]).toBe("B.Sc");
    expect(suggest(DEGREES, "mba")).toEqual(["MBA"]);
  });

  it("finds departments by short forms and word starts", () => {
    expect(suggest(DEPARTMENTS, "cse")[0]).toBe(
      "Computer Science and Engineering",
    );
    expect(suggest(DEPARTMENTS, "ece")[0]).toBe(
      "Electronics and Communication Engineering",
    );
    expect(suggest(DEPARTMENTS, "mech")).toEqual(["Mechanical Engineering"]);
    expect(suggest(DEPARTMENTS, "comp sci")).toEqual([
      "Computer Science and Engineering",
    ]);
  });

  it("returns nothing for text that matches no option", () => {
    expect(suggest(DEPARTMENTS, "zzz")).toEqual([]);
  });
});
