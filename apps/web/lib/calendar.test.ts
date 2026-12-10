import { describe, expect, it } from "vitest";
import {
  dayPieces,
  daysIn,
  localParts,
  nextMidnight,
  piecesByDay,
  weekPages,
} from "./calendar";

const KOLKATA = "Asia/Kolkata";
const NEW_YORK = "America/New_York";

describe("localParts and nextMidnight", () => {
  it("reads local dates and minutes", () => {
    expect(localParts(Date.parse("2027-01-11T04:30:00Z"), KOLKATA)).toEqual({
      date: "2027-01-11",
      minute: 600,
    });
  });

  it("finds midnight on ordinary and daylight-saving days", () => {
    expect(
      new Date(
        nextMidnight(Date.parse("2027-01-11T04:30:00Z"), KOLKATA),
      ).toISOString(),
    ).toBe("2027-01-11T18:30:00.000Z");
    // 14 March 2027 in New York is 23 hours long, 7 November 25 hours.
    expect(
      new Date(
        nextMidnight(Date.parse("2027-03-14T05:00:00Z"), NEW_YORK),
      ).toISOString(),
    ).toBe("2027-03-15T04:00:00.000Z");
    expect(
      new Date(
        nextMidnight(Date.parse("2027-11-07T04:00:00Z"), NEW_YORK),
      ).toISOString(),
    ).toBe("2027-11-08T05:00:00.000Z");
  });
});

describe("dayPieces", () => {
  it("keeps a window inside one day whole", () => {
    const window = {
      start: "2027-01-11T04:30:00Z",
      end: "2027-01-11T05:30:00Z",
    };
    expect(dayPieces(window, KOLKATA)).toEqual([
      { date: "2027-01-11", startMinute: 600, endMinute: 660, window },
    ]);
  });

  it("splits a window crossing midnight into pieces of the same window", () => {
    // AC-36: 23:45 to 00:30 in Kolkata.
    const window = {
      start: "2027-01-11T18:15:00Z",
      end: "2027-01-11T19:00:00Z",
    };
    expect(dayPieces(window, KOLKATA)).toEqual([
      { date: "2027-01-11", startMinute: 1425, endMinute: 1440, window },
      { date: "2027-01-12", startMinute: 0, endMinute: 30, window },
    ]);
  });

  it("draws a free weekend as whole days", () => {
    const window = {
      start: "2027-01-15T18:30:00Z",
      end: "2027-01-17T18:30:00Z",
    };
    expect(
      dayPieces(window, KOLKATA).map((p) => [
        p.date,
        p.startMinute,
        p.endMinute,
      ]),
    ).toEqual([
      ["2027-01-16", 0, 1440],
      ["2027-01-17", 0, 1440],
    ]);
  });

  it("follows the display zone across a daylight-saving change", () => {
    // Midnight to midnight on New York's 23-hour day.
    const window = {
      start: "2027-03-14T05:00:00Z",
      end: "2027-03-15T04:00:00Z",
    };
    expect(dayPieces(window, NEW_YORK)).toEqual([
      { date: "2027-03-14", startMinute: 0, endMinute: 1440, window },
    ]);
  });
});

describe("days and pages", () => {
  it("lists the local days of the range searched", () => {
    const range = {
      start: "2027-01-11T04:47:00Z",
      end: "2027-01-12T18:30:00Z",
    };
    expect(daysIn(range, KOLKATA)).toEqual(["2027-01-11", "2027-01-12"]);
  });

  it("groups pieces by day and pages by week", () => {
    const byDay = piecesByDay(
      [
        { start: "2027-01-11T04:30:00Z", end: "2027-01-11T05:30:00Z" },
        { start: "2027-01-11T18:15:00Z", end: "2027-01-11T19:00:00Z" },
      ],
      KOLKATA,
    );
    expect(byDay.get("2027-01-11")?.length).toBe(2);
    expect(byDay.get("2027-01-12")?.length).toBe(1);
    const days = Array.from({ length: 10 }, (_, i) => `d${i}`);
    expect(weekPages(days).map((p) => p.length)).toEqual([7, 3]);
  });
});
