import { describe, expect, it } from "vitest";
import type { TimetableClass } from "@/lib/timetable";
import {
  boardDays,
  boardHours,
  hourText,
  monthDays,
  monthTitle,
  placeClass,
  readMonth,
  readTab,
  shiftMonth,
  subjectHue,
  weekdayOf,
} from "./timetable-board";

function lesson(overrides: Partial<TimetableClass> = {}): TimetableClass {
  return {
    id: "c1",
    weekday: 1,
    start: "09:00",
    end: "10:00",
    subject: "Physics",
    classroom: null,
    ...overrides,
  };
}

describe("readTab", () => {
  it("opens the week unless Changes or Exams is asked for", () => {
    expect(readTab(undefined)).toBe("week");
    expect(readTab("changes")).toBe("changes");
    expect(readTab("exams")).toBe("exams");
    expect(readTab("settings")).toBe("week");
  });
});

describe("boardHours", () => {
  it("shows 08:00 to 18:00 for an ordinary day", () => {
    expect(boardHours([])).toEqual([8, 18]);
    expect(boardHours([lesson()])).toEqual([8, 18]);
  });

  it("widens to whole hours so an early or late class fits", () => {
    expect(
      boardHours([
        lesson({ start: "07:30", end: "08:20" }),
        lesson({ start: "18:10", end: "19:05" }),
      ]),
    ).toEqual([7, 20]);
  });

  it("reaches midnight for a class that ends at 24:00", () => {
    expect(boardHours([lesson({ start: "22:00", end: "24:00" })])).toEqual([
      8, 24,
    ]);
  });
});

describe("boardDays", () => {
  it("shows Monday to Saturday, and Sunday only when a class meets then", () => {
    expect(boardDays([lesson()])).toEqual([1, 2, 3, 4, 5, 6]);
    expect(boardDays([lesson({ weekday: 7 })])).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});

describe("placeClass", () => {
  it("places a class by its share of the board's hours", () => {
    // 10 hours shown; 09:00-10:30 starts 1 hour in and lasts 1.5 hours.
    expect(placeClass({ start: "09:00", end: "10:30" }, [8, 18])).toEqual({
      top: 10,
      height: 15,
    });
  });

  it("never gives a class a negative height", () => {
    expect(placeClass({ start: "11:00", end: "10:00" }, [8, 18]).height).toBe(
      0,
    );
  });
});

describe("subjectHue", () => {
  it("gives a subject the same colour every time, whatever its case", () => {
    expect(subjectHue("Physics")).toBe(subjectHue(" physics "));
    expect(["blue", "lavender", "coral", "sage", "sand"]).toContain(
      subjectHue("Data Structures"),
    );
  });
});

describe("hourText", () => {
  it("writes an hour as HH:00", () => {
    expect(hourText(8)).toBe("08:00");
    expect(hourText(14)).toBe("14:00");
  });
});

describe("months", () => {
  it("reads only a real YYYY-MM month", () => {
    expect(readMonth("2026-12", "2026-01")).toBe("2026-12");
    expect(readMonth("2026-13", "2026-01")).toBe("2026-01");
    expect(readMonth("../x", "2026-01")).toBe("2026-01");
    expect(readMonth(undefined, "2026-01")).toBe("2026-01");
  });

  it("steps across a year", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
  });

  it("names a weekday with Monday as 1", () => {
    expect(weekdayOf("2026-12-21")).toBe(1);
    expect(weekdayOf("2026-12-27")).toBe(7);
  });

  it("titles a month in words", () => {
    expect(monthTitle("2026-12")).toBe("December 2026");
  });

  it("lays out a month from Monday with its holidays and cancellations", () => {
    const { lead, days } = monthDays(
      "2026-12",
      [
        {
          id: "h1",
          first_day: "2026-12-24",
          last_day: "2026-12-26",
          label: null,
        },
      ],
      [
        { class_id: "c1", date: "2026-12-02" },
        { class_id: "c2", date: "2026-12-02" },
      ],
    );
    // 1 December 2026 is a Tuesday: one blank cell for Monday.
    expect(lead).toBe(1);
    expect(days).toHaveLength(31);
    expect(days[1]).toMatchObject({ date: "2026-12-02", cancelled: 2 });
    expect(days[23].holiday?.id).toBe("h1");
    expect(days[25].holiday?.id).toBe("h1");
    expect(days[26].holiday).toBeNull();
  });

  it("knows February in a leap year", () => {
    expect(monthDays("2028-02", [], []).days).toHaveLength(29);
  });
});
