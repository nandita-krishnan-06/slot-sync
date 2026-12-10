import { describe, expect, it, vi } from "vitest";
import {
  addBusyBlock,
  cancelClass,
  daysBetween,
  describeBlock,
  describeDays,
  isoWeekday,
  listBusyBlocks,
  listCancellations,
  listHolidays,
  normalizeDate,
  parseBusyBlock,
  parseHoliday,
  restoreClass,
  splitBlocks,
  todayIn,
  type BusyBlock,
} from "./schedule-changes";

const API = "http://api.test";
const SEMESTER = "0b6a3f7e-8f6c-4d8e-9a51-6f0e6b1f2c3d";
const CLASS = "1c7b4a8f-9a7d-4e9f-8b62-7a1f7c2a3d4e";
const BLOCK_ID = "2d8c5b9a-0b8e-4fa0-9c73-8b2a8d3b4e5f";

function fakeFetch(status: number, body?: unknown) {
  return vi.fn(async () =>
    status === 204
      ? new Response(null, { status })
      : Response.json(body, { status }),
  );
}

function block(overrides: Partial<BusyBlock> = {}): BusyBlock {
  return {
    id: BLOCK_ID,
    start_date: "2027-01-11",
    start: "14:00",
    end_date: "2027-01-11",
    end: "16:00",
    timezone: "Asia/Kolkata",
    starts_at: "2027-01-11T08:30:00Z",
    ends_at: "2027-01-11T10:30:00Z",
    label: "Dentist",
    ...overrides,
  };
}

describe("dates", () => {
  it("accepts real calendar dates only", () => {
    expect(normalizeDate("2027-01-11")).toBe("2027-01-11");
    expect(normalizeDate("2028-02-29")).toBe("2028-02-29");
    expect(normalizeDate("2027-02-29")).toBeNull();
    expect(normalizeDate("2027-1-11")).toBeNull();
    expect(normalizeDate("")).toBeNull();
    expect(normalizeDate(null)).toBeNull();
  });

  it("computes weekdays and day counts", () => {
    expect(isoWeekday("2027-01-11")).toBe(1);
    expect(isoWeekday("2027-01-17")).toBe(7);
    expect(daysBetween("2027-01-11", "2027-01-12")).toBe(1);
    expect(daysBetween("2027-03-27", "2027-03-29")).toBe(2);
  });

  it("reads today in the given zone", () => {
    const now = new Date("2027-01-10T20:00:00Z");
    expect(todayIn("Asia/Kolkata", now)).toBe("2027-01-11");
    expect(todayIn("America/New_York", now)).toBe("2027-01-10");
  });

  it("describes day ranges", () => {
    expect(describeDays("2027-01-11", "2027-01-11")).toBe("Mon, 11 Jan 2027");
    expect(describeDays("2027-01-11", "2027-01-15")).toBe(
      "Mon, 11 Jan 2027 to Fri, 15 Jan 2027",
    );
  });
});

describe("busy blocks", () => {
  it("describes same-day and multi-day blocks", () => {
    expect(describeBlock(block())).toBe("Mon, 11 Jan 2027, 14:00 to 16:00");
    expect(describeBlock(block({ end_date: "2027-01-12", end: "09:00" }))).toBe(
      "Mon, 11 Jan 2027, 14:00 to Tue, 12 Jan 2027, 09:00",
    );
  });

  it("splits upcoming from past, an ongoing block counting as upcoming", () => {
    const now = new Date("2027-01-11T09:00:00Z");
    const ongoing = block();
    const later = block({
      id: "a",
      starts_at: "2027-01-12T08:30:00Z",
      ends_at: "2027-01-12T10:30:00Z",
    });
    const old = block({
      id: "b",
      starts_at: "2027-01-01T08:30:00Z",
      ends_at: "2027-01-01T10:30:00Z",
    });
    const older = block({
      id: "c",
      starts_at: "2026-12-01T08:30:00Z",
      ends_at: "2026-12-01T10:30:00Z",
    });
    const { upcoming, past } = splitBlocks([later, older, ongoing, old], now);
    expect(upcoming.map((b) => b.id)).toEqual([BLOCK_ID, "a"]);
    expect(past.map((b) => b.id)).toEqual(["b", "c"]);
  });

  it("parses the API shape and refuses malformed blocks", () => {
    expect(parseBusyBlock(block())).toEqual(block());
    expect(parseBusyBlock(block({ label: null }))).toEqual(
      block({ label: null }),
    );
    expect(parseBusyBlock({ ...block(), start: "25:00" })).toBeNull();
    expect(parseBusyBlock({ ...block(), id: "nope" })).toBeNull();
    expect(parseBusyBlock({ ...block(), label: 3 })).toBeNull();
  });

  it("lists and adds through the API with the owner's token", async () => {
    const list = fakeFetch(200, [block()]);
    expect(await listBusyBlocks(API, "tok", list)).toEqual({
      ok: true,
      value: [block()],
    });
    const add = fakeFetch(201, block());
    const body = {
      start_date: "2027-01-11",
      start: "14:00",
      end_date: "2027-01-11",
      end: "16:00",
      label: "Dentist",
    };
    expect((await addBusyBlock(API, "tok", body, add)).ok).toBe(true);
    const [url, init] = add.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toBe(`${API}/api/v1/me/busy-blocks`);
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual(body);
  });

  it("passes rejection codes through", async () => {
    const add = fakeFetch(422, { detail: { code: "block_too_long" } });
    expect(
      await addBusyBlock(
        API,
        "tok",
        {
          start_date: "2027-01-11",
          start: "14:00",
          end_date: "2027-01-11",
          end: "13:00",
        },
        add,
      ),
    ).toEqual({
      ok: false,
      reason: "rejected",
      status: 422,
      code: "block_too_long",
    });
  });
});

describe("cancellations and holidays", () => {
  it("cancels and restores by class and date", async () => {
    const put = fakeFetch(204);
    expect(
      await cancelClass(API, "tok", SEMESTER, CLASS, "2027-01-11", put),
    ).toEqual({ ok: true, value: true });
    const [url, init] = put.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toBe(
      `${API}/api/v1/me/semesters/${SEMESTER}/cancellations/${CLASS}/2027-01-11`,
    );
    expect(init.method).toBe("PUT");

    const del = fakeFetch(204);
    expect(
      (await restoreClass(API, "tok", SEMESTER, CLASS, "2027-01-11", del)).ok,
    ).toBe(true);
    expect((del.mock.calls[0] as unknown as [URL, RequestInit])[1].method).toBe(
      "DELETE",
    );
  });

  it("parses lists and refuses malformed entries", async () => {
    const ok = fakeFetch(200, [{ class_id: CLASS, date: "2027-01-11" }]);
    expect(await listCancellations(API, "tok", SEMESTER, ok)).toEqual({
      ok: true,
      value: [{ class_id: CLASS, date: "2027-01-11" }],
    });
    const bad = fakeFetch(200, [{ class_id: CLASS, date: "11/01/2027" }]);
    expect((await listCancellations(API, "tok", SEMESTER, bad)).ok).toBe(false);

    const holiday = {
      id: BLOCK_ID,
      first_day: "2027-01-11",
      last_day: "2027-01-12",
      label: null,
    };
    expect(parseHoliday(holiday)).toEqual(holiday);
    expect(parseHoliday({ ...holiday, last_day: "x" })).toBeNull();
    const holidays = fakeFetch(200, [holiday]);
    expect(await listHolidays(API, "tok", SEMESTER, holidays)).toEqual({
      ok: true,
      value: [holiday],
    });
  });
});
