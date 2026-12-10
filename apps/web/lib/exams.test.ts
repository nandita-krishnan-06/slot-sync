import { describe, expect, it, vi } from "vitest";
import {
  confirmExams,
  describePeriod,
  parseExamTimetable,
  parseMyDay,
  periodsNeedingExams,
  periodTiming,
  saveExams,
  toExamInputs,
  type ExamPeriod,
  type ExamTimetable,
} from "./exams";

const API = "http://api.test";
const SEMESTER = "0b6a3f7e-8f6c-4d8e-9a51-6f0e6b1f2c3d";
const PERIOD = "1c7b4a8f-9a7d-4e9f-8b62-7a1f7c2a3d4e";
const EXAM = "2d8c5b9a-0b8e-4fa0-9c73-8b2a8d3b4e5f";

function period(overrides: Partial<ExamPeriod> = {}): ExamPeriod {
  return {
    id: PERIOD,
    start_date: "2027-03-01",
    start: "00:00",
    end_date: "2027-03-10",
    end: "24:00",
    revision: 2,
    confirmed_revision: null,
    confirmed_at: null,
    version: 3,
    ready: false,
    ...overrides,
  };
}

const EXAM_OUT = {
  id: EXAM,
  date: "2027-03-02",
  start: "10:00",
  end: "13:00",
  subject: "Physics",
  room: "Hall A",
};

function timetable(overrides: Partial<ExamPeriod> = {}): ExamTimetable {
  return { period: period(overrides), exams: [EXAM_OUT] };
}

function fakeFetch(status: number, body?: unknown) {
  return vi.fn(async () => Response.json(body, { status }));
}

describe("exam periods", () => {
  it("parses the API shape and refuses malformed periods", () => {
    expect(parseExamTimetable(timetable())).toEqual(timetable());
    expect(
      parseExamTimetable({ period: period({ start: "9am" }), exams: [] }),
    ).toBeNull();
    expect(
      parseExamTimetable({
        period: period(),
        exams: [{ ...EXAM_OUT, room: 7 }],
      }),
    ).toBeNull();
  });

  it("describes whole days without times and partial days with them", () => {
    expect(describePeriod(period())).toBe(
      "Mon, 1 Mar 2027 to Wed, 10 Mar 2027",
    );
    expect(describePeriod(period({ start: "14:00", end: "12:00" }))).toBe(
      "Mon, 1 Mar 2027 14:00 to Wed, 10 Mar 2027 12:00",
    );
    expect(describePeriod(period({ end_date: "2027-03-01" }))).toBe(
      "Mon, 1 Mar 2027",
    );
  });

  it("tells upcoming, current and past periods apart", () => {
    expect(periodTiming(period(), "2027-02-28")).toBe("upcoming");
    expect(periodTiming(period(), "2027-03-01")).toBe("current");
    expect(periodTiming(period(), "2027-03-10")).toBe("current");
    expect(periodTiming(period(), "2027-03-11")).toBe("past");
    // Ending at 00:00 means the last day has none of the period.
    expect(periodTiming(period({ end: "00:00" }), "2027-03-10")).toBe("past");
  });

  it("prompts only for unconfirmed periods that aren't over", () => {
    const upcoming = timetable();
    const confirmed = timetable({ id: "a", ready: true });
    const past = timetable({
      id: "b",
      start_date: "2027-01-01",
      end_date: "2027-01-05",
    });
    expect(
      periodsNeedingExams([upcoming, confirmed, past], "2027-02-01"),
    ).toEqual([upcoming]);
  });

  it("saves the whole exam list with the shown version", async () => {
    const put = fakeFetch(200, timetable());
    const result = await saveExams(
      API,
      "tok",
      SEMESTER,
      PERIOD,
      { base_version: 3, exams: toExamInputs([EXAM_OUT]), confirm: false },
      put,
    );
    expect(result.ok).toBe(true);
    const [url, init] = put.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toBe(
      `${API}/api/v1/me/semesters/${SEMESTER}/exam-periods/${PERIOD}/exams`,
    );
    expect(init.method).toBe("PUT");
    expect(JSON.parse(String(init.body))).toEqual({
      base_version: 3,
      exams: [EXAM_OUT],
      confirm: false,
    });
  });

  it("passes stale revisions through as a notice code", async () => {
    const post = fakeFetch(409, { detail: { code: "stale_revision" } });
    expect(await confirmExams(API, "tok", SEMESTER, PERIOD, 1, post)).toEqual({
      ok: false,
      reason: "rejected",
      status: 409,
      code: "stale_revision",
    });
  });
});

describe("my day", () => {
  const day = {
    date: "2027-03-02",
    timezone: "Asia/Kolkata",
    semester_ready: true,
    holiday: null,
    exam_period: { id: PERIOD, ready: false },
    items: [
      {
        id: EXAM,
        kind: "class",
        start: "09:00",
        end: "10:00",
        title: "Maths",
        place: null,
        status: "replaced_by_exams",
      },
      {
        id: EXAM,
        kind: "exam",
        start: "10:00",
        end: "13:00",
        title: "Physics",
        place: "Hall A",
        status: "on",
      },
    ],
  };

  it("parses the agenda", () => {
    expect(parseMyDay(day)).toEqual(day);
  });

  it("refuses unknown kinds and statuses", () => {
    expect(
      parseMyDay({ ...day, items: [{ ...day.items[0], kind: "party" }] }),
    ).toBeNull();
    expect(
      parseMyDay({ ...day, items: [{ ...day.items[0], status: "maybe" }] }),
    ).toBeNull();
  });
});
