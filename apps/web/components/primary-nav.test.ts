import { describe, expect, it } from "vitest";
import { activeDestination, DESTINATIONS } from "@/components/primary-nav";

describe("primary navigation", () => {
  it("lists the four destinations in NAV-01 order", () => {
    expect(DESTINATIONS.map((d) => d.label)).toEqual([
      "Home",
      "Timetable",
      "Find a Slot",
      "People",
    ]);
  });

  it.each([
    ["/home", "/home"],
    ["/timetable", "/timetable"],
    ["/timetable/exams", "/timetable"],
    ["/find", "/find"],
    ["/people", "/people"],
    ["/people/ravi_k", "/people"],
    ["/groups", "/people"],
    ["/groups/0b5f9a1e-3c2d-4e8f-9a7b-1c2d3e4f5a6b", "/people"],
    ["/notifications", null],
    ["/profile", null],
    ["/settings/privacy", null],
    ["/homework", null],
    ["/peoples", null],
  ])("marks %s as %s", (path, expected) => {
    expect(activeDestination(path)).toBe(expected);
  });
});
