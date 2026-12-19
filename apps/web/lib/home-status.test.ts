import { describe, expect, it } from "vitest";
import type { DayItem, MyDay } from "@/lib/exams";
import { dateLine, headline } from "./home-status";

function item(overrides: Partial<DayItem> = {}): DayItem {
  return {
    id: "c1",
    kind: "class",
    start: "09:00",
    end: "10:00",
    title: "Physics",
    place: null,
    status: "on",
    ...overrides,
  };
}

function day(overrides: Partial<MyDay> = {}): MyDay {
  return {
    date: "2027-01-11",
    timezone: "Asia/Kolkata",
    semester_ready: true,
    holiday: null,
    exam_period: null,
    items: [
      item(),
      item({ id: "c2", start: "11:00", end: "12:30", title: "Algebra" }),
      item({ id: "c3", start: "12:30", end: "13:00", title: "Lab" }),
      item({ id: "c4", start: "17:30", end: "19:00", title: "Economics" }),
    ],
    ...overrides,
  };
}

// 2027-01-11 in Kolkata (UTC+05:30).
const at = (clock: string) => Date.parse(`2027-01-11T${clock}:00+05:30`);

describe("headline", () => {
  it("says you're free until your next class", () => {
    expect(headline(day(), at("10:15"))).toBe("You're free until 11:00");
    expect(headline(day(), at("14:00"))).toBe("You're free until 17:30");
  });

  it("says what you're in and when a back-to-back stretch ends", () => {
    expect(headline(day(), at("09:30"))).toBe("In Physics until 10:00");
    expect(headline(day(), at("11:30"))).toBe("In Algebra until 13:00");
  });

  it("frees the rest of the day after the last class", () => {
    expect(headline(day(), at("20:00"))).toBe(
      "You're free for the rest of today",
    );
  });

  it("ignores cancelled classes", () => {
    const d = day({ items: [item({ status: "cancelled" })] });
    expect(headline(d, at("09:30"))).toBe("You're free for the rest of today");
  });

  it("never claims free time when the day isn't known", () => {
    const d = day({ semester_ready: false });
    expect(headline(d, at("10:15"))).toBe("Next: Algebra at 11:00");
    expect(headline(d, at("20:00"))).toBe(
      "Nothing else on your timetable today",
    );
    const empty = day({ semester_ready: null, items: [] });
    expect(headline(empty, at("10:00"))).toBeNull();
  });

  it("keeps private commitments private in the wording", () => {
    const d = day({
      items: [item({ kind: "busy_block", title: "Dentist" })],
    });
    expect(headline(d, at("09:30"))).toBe("Busy until 10:00");
  });

  it("names an exam", () => {
    const d = day({ items: [item({ kind: "exam", title: "Maths" })] });
    expect(headline(d, at("09:30"))).toBe("In your Maths exam until 10:00");
  });

  it("says nothing when the day isn't today or wasn't loaded", () => {
    expect(headline(null, at("10:00"))).toBeNull();
    expect(headline(day(), Date.parse("2027-01-12T10:00:00+05:30"))).toBeNull();
  });
});

describe("dateLine", () => {
  it("names the day in the display zone", () => {
    expect(dateLine(Date.parse("2027-01-11T20:00:00Z"), "Asia/Kolkata")).toBe(
      "Tuesday 12 January",
    );
  });
});
