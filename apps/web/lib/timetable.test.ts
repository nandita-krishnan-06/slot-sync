import { describe, expect, it } from "vitest";
import {
  classesOn,
  findOverlaps,
  normalizeSemesterId,
  parseMyTimetable,
  parsePersonTimetable,
  displayClasses,
  readinessOf,
  rowProblems,
  toClassInputs,
  toMinutes,
  weekdayIn,
  type DraftClass,
  type Semester,
} from "./timetable";

const ID = "0b6a3f7e-8f6c-4d8e-9a51-6f0e6b1f2c3d";

function row(overrides: Partial<DraftClass> = {}): DraftClass {
  return {
    key: "k",
    id: null,
    weekday: 1,
    start: "10:00",
    end: "11:00",
    subject: "Physics",
    classroom: "",
    ...overrides,
  };
}

const SEMESTER: Semester = {
  id: ID,
  number: "1-1",
  year: 1,
  term: 1,
  timezone: "Asia/Kolkata",
  status: "active",
  started_at: "2027-01-04T03:30:00Z",
  ended_at: null,
  revision: 1,
  version: 2,
  confirmed_revision: 1,
  confirmed_at: "2027-01-04T04:00:00Z",
  ready: true,
};

describe("toMinutes", () => {
  it.each([
    ["00:00", 0],
    ["09:30", 570],
    ["23:59", 1439],
    ["24:00", 1440],
  ])("%s is %i minutes", (text, minutes) => {
    expect(toMinutes(text)).toBe(minutes);
  });
  it.each(["9:30", "24:01", "12:60", "", "noon"])("rejects %j", (text) => {
    expect(toMinutes(text)).toBeNull();
  });
});

describe("findOverlaps", () => {
  it("lets touching classes be and flags every overlapping pair", () => {
    const rows = [
      row({ start: "09:00", end: "10:00" }),
      row({ start: "10:00", end: "11:00" }), // touches 0
      row({ start: "10:30", end: "11:30" }), // overlaps 1
      row({ weekday: 2, start: "10:30", end: "11:30" }), // other day
      row({ start: "09:00", end: "10:00" }), // duplicate of 0
    ];
    expect(findOverlaps(rows)).toEqual([
      [0, 4],
      [1, 2],
    ]);
  });
  it("skips rows whose times are not filled in yet", () => {
    expect(findOverlaps([row(), row({ start: "" })])).toEqual([]);
  });
});

describe("rowProblems", () => {
  it("accepts a complete row", () => {
    expect(rowProblems(row())).toEqual([]);
  });
  it("explains each problem", () => {
    expect(rowProblems(row({ start: "11:00", end: "10:00" }))).toContain(
      "A class must end after it starts, on the same day.",
    );
    expect(rowProblems(row({ subject: "  " }))).toContain("Enter a subject.");
    expect(rowProblems(row({ start: "" }))).toContain("Enter a start time.");
    expect(rowProblems(row({ classroom: "x".repeat(61) }))).toHaveLength(1);
  });
});

describe("toClassInputs", () => {
  it("keeps ids, trims text and sends empty classrooms as null", () => {
    expect(
      toClassInputs([
        row({ id: ID, subject: " Physics ", classroom: " " }),
        row({ weekday: 3, classroom: "A-1" }),
      ]),
    ).toEqual([
      {
        id: ID,
        weekday: 1,
        start: "10:00",
        end: "11:00",
        subject: "Physics",
        classroom: null,
      },
      {
        weekday: 3,
        start: "10:00",
        end: "11:00",
        subject: "Physics",
        classroom: "A-1",
      },
    ]);
  });
});

describe("weekdayIn", () => {
  it("uses the semester's zone, not the reader's", () => {
    // Monday 20:00 UTC is Tuesday 01:30 in India.
    const instant = new Date("2027-01-11T20:00:00Z");
    expect(weekdayIn("UTC", instant)).toBe(1);
    expect(weekdayIn("Asia/Kolkata", instant)).toBe(2);
  });
});

describe("classesOn", () => {
  it("returns one day's classes earliest first", () => {
    const classes = [
      {
        id: "b",
        weekday: 1,
        start: "11:00",
        end: "12:00",
        subject: "B",
        classroom: null,
      },
      {
        id: "c",
        weekday: 2,
        start: "09:00",
        end: "10:00",
        subject: "C",
        classroom: null,
      },
      {
        id: "a",
        weekday: 1,
        start: "09:00",
        end: "10:00",
        subject: "A",
        classroom: null,
      },
    ];
    expect(classesOn(classes, 1).map((c) => c.id)).toEqual(["a", "b"]);
  });
});

describe("readinessOf", () => {
  it("describes each state", () => {
    expect(readinessOf(null)).toBe("none");
    expect(readinessOf(SEMESTER)).toBe("confirmed");
    expect(readinessOf({ ...SEMESTER, ready: false })).toBe("not_confirmed");
    expect(readinessOf({ ...SEMESTER, status: "ended" })).toBe("ended");
  });
});

describe("parseMyTimetable", () => {
  it("accepts no semester and a well-formed one", () => {
    expect(parseMyTimetable({ semester: null, classes: [] })).toEqual({
      semester: null,
      classes: [],
    });
    const body = {
      semester: SEMESTER,
      classes: [
        {
          id: ID,
          weekday: 1,
          start: "09:00",
          end: "10:00",
          subject: "P",
          classroom: null,
        },
      ],
    };
    expect(parseMyTimetable(body)).toEqual(body);
  });
  it("rejects malformed responses", () => {
    expect(parseMyTimetable(null)).toBeNull();
    expect(parseMyTimetable({ semester: { id: "x" }, classes: [] })).toBeNull();
    expect(
      parseMyTimetable({
        semester: null,
        classes: [
          {
            id: ID,
            weekday: 9,
            start: "09:00",
            end: "10:00",
            subject: "P",
            classroom: null,
          },
        ],
      }),
    ).toBeNull();
  });
});

describe("normalizeSemesterId", () => {
  it("accepts only UUIDs", () => {
    expect(normalizeSemesterId(` ${ID.toUpperCase()} `)).toBe(ID);
    expect(normalizeSemesterId("../me")).toBeNull();
    expect(normalizeSemesterId(1)).toBeNull();
  });
});

describe("parsePersonTimetable and displayClasses", () => {
  it("draws availability-only classes as Busy with nothing else", () => {
    const body = {
      visibility: "availability",
      semester: { timezone: "Asia/Kolkata", ready: true },
      classes: [{ weekday: 2, start: "09:00", end: "10:00" }],
    };
    const parsed = parsePersonTimetable(body);
    expect(parsed).not.toBeNull();
    expect(displayClasses(parsed!)).toEqual([
      {
        id: "0",
        weekday: 2,
        start: "09:00",
        end: "10:00",
        subject: "Busy",
        classroom: null,
      },
    ]);
  });
  it("keeps subjects and classrooms at full visibility", () => {
    const parsed = parsePersonTimetable({
      visibility: "full",
      semester: { number: "2-1", timezone: "UTC", ready: false },
      classes: [
        {
          weekday: 1,
          start: "09:00",
          end: "10:00",
          subject: "P",
          classroom: "R",
        },
      ],
    });
    expect(displayClasses(parsed!)[0]).toMatchObject({
      subject: "P",
      classroom: "R",
    });
  });
  it("rejects malformed responses", () => {
    expect(
      parsePersonTimetable({
        visibility: "secret",
        semester: null,
        classes: [],
      }),
    ).toBeNull();
    expect(
      parsePersonTimetable({
        visibility: "full",
        semester: null,
        classes: [{ weekday: 1, start: "09:00", end: "10:00" }],
      }),
    ).toBeNull();
  });
});
