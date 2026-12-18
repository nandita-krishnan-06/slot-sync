import { describe, expect, it } from "vitest";
import type { SearchResult } from "./find";
import {
  addDays,
  chosenDay,
  dayPicture,
  dayTitle,
  localDate,
  soonest,
  startOfDay,
  stripDays,
  timeRange,
  windowsOn,
} from "./find-days";

// Kolkata is UTC+05:30: 04:30Z is 10:00 there.
const RESULT: SearchResult = {
  outcome: "windows",
  unknown_present: false,
  windows: [
    { start: "2027-01-11T04:30:00Z", end: "2027-01-11T05:30:00Z" }, // Mon 10-11
    { start: "2027-01-11T08:30:00Z", end: "2027-01-11T11:30:00Z" }, // Mon 14-17
    { start: "2027-01-13T18:00:00Z", end: "2027-01-13T19:30:00Z" }, // Wed 23:30-01:00
  ],
  participants: [
    { username: "asha", display_name: "Asha", me: true },
    { username: "riya", display_name: "Riya Sen", me: false },
  ],
  unknown_participants: [],
  unknown_spans: [],
  // Mon 11 Jan 09:47 to the end of Thu 14 Jan, in Kolkata.
  searched: { start: "2027-01-11T04:17:00Z", end: "2027-01-14T18:30:00Z" },
  timezone: "Asia/Kolkata",
  minimum_minutes: 60,
  time_filter: [],
  generated_at: "2027-01-11T04:17:00Z",
  lanes_day: "2027-01-11",
  lanes: [
    {
      username: "asha",
      free: [
        { start: "2027-01-11T04:17:00Z", end: "2027-01-11T05:30:00Z" }, // to 11:00
        { start: "2027-01-11T06:00:00Z", end: "2027-01-11T06:30:00Z" }, // 11:30-12:00
        { start: "2027-01-11T08:30:00Z", end: "2027-01-11T12:30:00Z" }, // 14-18
      ],
      unknown: [],
    },
    {
      username: "riya",
      free: [
        { start: "2027-01-11T04:30:00Z", end: "2027-01-11T07:00:00Z" }, // 10-12:30
        { start: "2027-01-11T08:30:00Z", end: "2027-01-11T11:30:00Z" }, // 14-17
      ],
      unknown: [
        { start: "2027-01-11T11:30:00Z", end: "2027-01-11T18:30:00Z" }, // 17-24
      ],
    },
  ],
};

describe("dates in the display zone", () => {
  it("finds the local date and local midnight, across a zone change (AC-36)", () => {
    expect(localDate("2027-01-13T18:45:00Z", "Asia/Kolkata")).toBe(
      "2027-01-14",
    );
    expect(startOfDay("2027-01-14", "Asia/Kolkata")).toBe(
      Date.parse("2027-01-13T18:30:00Z"),
    );
    // New York springs forward on 14 March 2027: midnight is still EST.
    expect(startOfDay("2027-03-14", "America/New_York")).toBe(
      Date.parse("2027-03-14T05:00:00Z"),
    );
    expect(startOfDay("2027-03-15", "America/New_York")).toBe(
      Date.parse("2027-03-15T04:00:00Z"),
    );
    expect(addDays("2027-01-31", 1)).toBe("2027-02-01");
  });
});

describe("stripDays", () => {
  it("lists every searched day with its times, months and spoken labels", () => {
    const days = stripDays(RESULT);
    expect(days.map((d) => [d.date, d.short, d.count, d.minutes])).toEqual([
      ["2027-01-11", "Today", 2, 240],
      ["2027-01-12", "Tmrw", 0, 0],
      ["2027-01-13", "Wed", 1, 90],
      ["2027-01-14", "Thu", 0, 0],
    ]);
    expect(days[0].month).toBe("January");
    expect(days[1].month).toBeNull();
    expect(days[0].label).toBe("Today 11 Jan, 2 times");
    expect(days[1].label).toBe("Tomorrow 12 Jan, no times");
    expect(days[2].label).toBe("Wednesday 13 Jan, 1 time");
  });

  it("picks the asked-for day only when it was searched", () => {
    const days = stripDays(RESULT);
    expect(chosenDay(days, "2027-01-13")).toBe("2027-01-13");
    expect(chosenDay(days, "2027-02-01")).toBe("2027-01-11");
    expect(chosenDay(days, null)).toBe("2027-01-11");
  });
});

describe("the chosen day", () => {
  it("lists a window crossing midnight once, on the day it starts (AC-36)", () => {
    expect(windowsOn(RESULT, "2027-01-13")).toHaveLength(1);
    expect(windowsOn(RESULT, "2027-01-14")).toHaveLength(0);
    expect(timeRange(RESULT.windows[2], "Asia/Kolkata")).toBe(
      "23:30–01:00 next day",
    );
    expect(timeRange(RESULT.windows[0], "Asia/Kolkata")).toBe("10:00–11:00");
  });

  it("titles days relative to today", () => {
    expect(dayTitle("2027-01-11", "2027-01-11")).toBe("Today, Monday 11 Jan");
    expect(dayTitle("2027-01-12", "2027-01-11")).toBe(
      "Tomorrow, Tuesday 12 Jan",
    );
    expect(dayTitle("2027-01-13", "2027-01-11")).toBe("Wednesday 13 Jan");
  });

  it("finds the soonest time", () => {
    expect(soonest(RESULT)?.date).toBe("2027-01-11");
    expect(soonest({ ...RESULT, windows: [] })).toBeNull();
  });
});

describe("dayPicture", () => {
  it("places ribbons on 08:00 to 22:00, with free, unknown and windows", () => {
    const picture = dayPicture(RESULT, "2027-01-11", RESULT.lanes);
    expect([picture.from, picture.to]).toEqual([8 * 60, 22 * 60]);
    expect(picture.hours.map((h) => h.label)).toEqual([
      "08:00",
      "10:00",
      "12:00",
      "14:00",
      "16:00",
      "18:00",
      "20:00",
      "22:00",
    ]);
    const span = 14 * 60;
    const riya = picture.lanes[1];
    expect(riya.free[0].left).toBeCloseTo((120 / span) * 100);
    expect(riya.free[0].width).toBeCloseTo((150 / span) * 100);
    // Unknown from 17:00 is cut at 22:00.
    expect(riya.unknown[0].width).toBeCloseTo((300 / span) * 100);
    expect(picture.windows.map((w) => w.label)).toEqual([
      "10:00–11:00",
      "14:00–17:00",
    ]);
  });

  it("marks shared time shorter than asked for, but not with a filter", () => {
    const picture = dayPicture(RESULT, "2027-01-11", RESULT.lanes);
    // Both are free 11:30 to 12:00: 30 minutes, under the hour asked for.
    expect(picture.tooShort).toHaveLength(1);
    expect(picture.tooShort[0].left).toBeCloseTo((210 / (14 * 60)) * 100);
    const filtered = dayPicture(
      { ...RESULT, time_filter: [{ start: "09:00", end: "18:00" }] },
      "2027-01-11",
      RESULT.lanes,
    );
    expect(filtered.tooShort).toEqual([]);
  });

  it("stretches the hours to whole hours covering a late window", () => {
    const picture = dayPicture(RESULT, "2027-01-13", []);
    expect([picture.from, picture.to]).toEqual([8 * 60, 24 * 60]);
    expect(picture.windows[0].label).toBe("23:30–24:00");
  });
});
