import { describe, expect, it } from "vitest";
import type { DayItem, MyDay } from "@/lib/exams";
import type { FreeFriend } from "@/lib/free-now";
import {
  clockText,
  dayIsKnown,
  domainFor,
  friendLanes,
  initialsOf,
  itemSpan,
  minuteOfDay,
  personalMarks,
  place,
  position,
  ticks,
  toMinutes,
} from "./time-canvas";

function item(overrides: Partial<DayItem> = {}): DayItem {
  return {
    id: "c1",
    kind: "class",
    start: "09:00",
    end: "10:00",
    title: "Physics",
    place: "LT1",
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
    items: [],
    ...overrides,
  };
}

describe("axis", () => {
  it("reads and writes clock times", () => {
    expect(toMinutes("09:30")).toBe(570);
    expect(toMinutes("10:15:00")).toBe(615);
    expect(clockText(615)).toBe("10:15");
    expect(clockText(1440)).toBe("24:00");
  });

  it("runs an item that ends at or before its start to midnight", () => {
    expect(itemSpan(item({ start: "22:00", end: "00:00" }))).toEqual([
      1320, 1440,
    ]);
  });

  it("defaults to 08:00-20:00 and widens to whole hours", () => {
    expect(domainFor([], null)).toEqual([480, 1200]);
    expect(domainFor([[455, 500]], null)).toEqual([420, 1200]);
    expect(domainFor([[1000, 1230]], null)).toEqual([480, 1260]);
    expect(domainFor([], 1325)).toEqual([480, 1380]);
    expect(domainFor([[0, 1440]], null)).toEqual([0, 1440]);
  });

  it("maps boundaries exactly onto the axis", () => {
    const domain = [480, 1200] as const;
    expect(position(480, domain)).toBe(0);
    expect(position(1200, domain)).toBe(100);
    expect(position(840, domain)).toBe(50);
    // 10:15 is 135 of 720 minutes in: 18.75%, not rounded.
    expect(position(615, domain)).toBe(18.75);
    expect(place([615, 660], domain)).toEqual([18.75, 25]);
  });

  it("clips spans to the axis and drops spans outside it", () => {
    const domain = [480, 1200] as const;
    expect(place([420, 540], domain)).toEqual([0, (60 / 720) * 100]);
    expect(place([1100, 1300], domain)).toEqual([(620 / 720) * 100, 100]);
    expect(place([300, 480], domain)).toBeNull();
    expect(place([600, 600], domain)).toBeNull();
  });

  it("ticks every whole hour", () => {
    expect(ticks([480, 720])).toEqual([480, 540, 600, 660, 720]);
  });

  it("reads the minute of the day in the day's time zone", () => {
    // 04:45 UTC is 10:15 in Kolkata (UTC+05:30).
    const instant = Date.parse("2027-01-11T04:45:00Z");
    expect(minuteOfDay(instant, "Asia/Kolkata")).toBe(615);
    expect(minuteOfDay(instant, "UTC")).toBe(285);
  });
});

describe("your lane", () => {
  it("fills the gaps between happening items with Free", () => {
    const marks = personalMarks(
      day({
        items: [
          item({ id: "a", start: "09:00", end: "10:00" }),
          item({ id: "b", start: "11:30", end: "12:30" }),
        ],
      }),
      [480, 1200],
      null,
    );
    const free = marks.filter((m) => m.kind === "free").map((m) => m.span);
    expect(free).toEqual([
      [480, 540],
      [600, 690],
      [750, 1200],
    ]);
  });

  it("marks the gap you're in now as current", () => {
    const marks = personalMarks(day({ items: [item()] }), [480, 1200], 615);
    const current = marks.filter((m) => m.kind === "free" && m.current);
    expect(current.map((m) => m.span)).toEqual([[600, 1200]]);
  });

  it("merges overlapping items and leaves no gap between them", () => {
    const marks = personalMarks(
      day({
        items: [
          item({ id: "a", start: "09:00", end: "11:00" }),
          item({ id: "b", kind: "busy_block", start: "10:00", end: "10:30" }),
        ],
      }),
      [480, 1200],
      null,
    );
    const free = marks.filter((m) => m.kind === "free").map((m) => m.span);
    expect(free).toEqual([
      [480, 540],
      [660, 1200],
    ]);
  });

  it("keeps items that aren't happening, labelled in words, and frees their time", () => {
    const marks = personalMarks(
      day({ items: [item({ status: "cancelled" })] }),
      [480, 1200],
      null,
    );
    const physics = marks.find((m) => m.kind === "class");
    expect(physics).toMatchObject({ off: "Cancelled", span: [540, 600] });
    expect(marks.filter((m) => m.kind === "free").map((m) => m.span)).toEqual([
      [480, 1200],
    ]);
  });

  it("says Unknown, never Free, when the timetable isn't confirmed", () => {
    for (const unconfirmed of [
      day({ semester_ready: false, items: [item()] }),
      day({ semester_ready: null }),
      day({ exam_period: { id: "p", ready: false } }),
    ]) {
      expect(dayIsKnown(unconfirmed)).toBe(false);
      const marks = personalMarks(unconfirmed, [480, 1200], 615);
      expect(marks.some((m) => m.kind === "free")).toBe(false);
      expect(marks.filter((m) => m.kind === "unknown").length).toBeGreaterThan(
        0,
      );
      expect(
        marks
          .filter((m) => m.kind === "unknown")
          .every((m) => m.label === "Unknown"),
      ).toBe(true);
    }
    expect(dayIsKnown(day({ exam_period: { id: "p", ready: true } }))).toBe(
      true,
    );
  });

  it("labels private commitments as the owner named them", () => {
    const marks = personalMarks(
      day({
        items: [item({ kind: "busy_block", title: null, place: null })],
      }),
      [480, 1200],
      null,
    );
    expect(marks.find((m) => m.kind === "busy_block")?.label).toBe("Private");
  });
});

describe("friend lanes", () => {
  const tz = "Asia/Kolkata";
  const nowMs = Date.parse("2027-01-11T04:45:00Z"); // 10:15 in Kolkata
  const friend = (overrides: Partial<FreeFriend> = {}): FreeFriend => ({
    username: "asha",
    display_name: "Asha Rao",
    free_until: "2027-01-11T06:00:00Z", // 11:30 in Kolkata
    reason: "busy",
    ...overrides,
  });

  it("runs from now to the friend's own free-until", () => {
    const [lane] = friendLanes([friend()], nowMs, 615, tz, false);
    expect(lane).toMatchObject({
      span: [615, 690],
      until: "until 11:30",
      initials: "AR",
      stale: false,
    });
  });

  it("ends at the edge of today when the window runs past it", () => {
    const later = friendLanes(
      [friend({ free_until: "2027-01-12T03:30:00Z" })],
      nowMs,
      615,
      tz,
      false,
    );
    const horizon = friendLanes(
      [friend({ reason: "horizon", free_until: "2027-01-18T04:45:00Z" })],
      nowMs,
      615,
      tz,
      false,
    );
    for (const [lane] of [later, horizon]) {
      expect(lane.span).toEqual([615, 1440]);
      expect(lane.until).toBe("beyond today");
    }
  });

  it("marks lanes from an answer that couldn't be refreshed as stale", () => {
    const [lane] = friendLanes([friend()], nowMs, 615, tz, true);
    expect(lane.stale).toBe(true);
  });

  it("draws exactly the friends it is given, and no one else", () => {
    expect(friendLanes([], nowMs, 615, tz, false)).toEqual([]);
    const lanes = friendLanes(
      [friend(), friend({ username: "ben", display_name: "Ben" })],
      nowMs,
      615,
      tz,
      false,
    );
    expect(lanes.map((l) => l.username)).toEqual(["asha", "ben"]);
  });

  it("makes initials from at most two words", () => {
    expect(initialsOf("asha  maria rao")).toBe("AM");
    expect(initialsOf("Ben")).toBe("B");
  });
});
