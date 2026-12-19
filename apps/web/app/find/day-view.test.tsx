import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  parseFindQuery,
  type SearchPeople,
  type SearchResult,
} from "@/lib/find";
import { stripDays } from "@/lib/find-days";
import {
  AllTimes,
  DayRibbons,
  DayTimes,
  Explanation,
  whoseTimetables,
} from "./day-view";

afterEach(cleanup);

function result(overrides: Partial<SearchResult> = {}): SearchResult {
  return {
    outcome: "windows",
    unknown_present: false,
    windows: [
      { start: "2027-01-11T04:30:00Z", end: "2027-01-11T05:30:00Z" },
      { start: "2027-01-11T06:30:00Z", end: "2027-01-11T08:30:00Z" },
      { start: "2027-01-13T04:30:00Z", end: "2027-01-13T06:30:00Z" },
    ],
    participants: [
      { username: "asha", display_name: "Asha", me: true },
      { username: "riya", display_name: "Riya", me: false },
    ],
    unknown_participants: [],
    unknown_spans: [],
    searched: { start: "2027-01-11T04:00:00Z", end: "2027-01-14T18:30:00Z" },
    timezone: "Asia/Kolkata",
    minimum_minutes: 30,
    time_filter: [],
    generated_at: "2027-01-10T10:00:00Z",
    lanes_day: "2027-01-11",
    lanes: [
      {
        username: "asha",
        free: [{ start: "2027-01-11T04:00:00Z", end: "2027-01-11T12:30:00Z" }],
        unknown: [],
      },
      {
        username: "riya",
        free: [
          { start: "2027-01-11T04:30:00Z", end: "2027-01-11T05:30:00Z" },
          { start: "2027-01-11T06:30:00Z", end: "2027-01-11T08:30:00Z" },
        ],
        unknown: [
          { start: "2027-01-11T10:30:00Z", end: "2027-01-11T12:30:00Z" },
        ],
      },
    ],
    ...overrides,
  };
}

const people: SearchPeople = {
  me: { username: "asha", display_name: "Asha", me: true },
  timezone: "Asia/Kolkata",
  people: [
    { username: "riya", display_name: "Riya", friend: true, group_ids: [] },
  ],
  groups: [],
};

const query = parseFindQuery({ run: "1", me: "1", with: "riya" });

function times(r = result(), date = "2027-01-11") {
  return render(
    <DayTimes
      result={r}
      days={stripDays(r)}
      date={date}
      today="2027-01-11"
      query={query}
    />,
  );
}

describe("DayTimes", () => {
  it("lists the chosen day's times with who is covered and Share", () => {
    times();
    expect(
      screen.getByRole("heading", {
        name: "Today, Monday 11 Jan: 2 times work",
      }),
    ).toBeTruthy();
    const rows = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(
      rows.map((row) =>
        [".find-row-time", ".find-row-who"]
          .map((part) => row.querySelector(part)?.textContent)
          .join(" | "),
      ),
    ).toEqual([
      "10:00–11:00 | 1 hour, you and Riya",
      "12:00–14:00 | 2 hours, you and Riya",
    ]);
    expect(
      screen.getByRole("button", { name: "Share Mon, 11 Jan, 10:00 to 11:00" }),
    ).toBeTruthy();
  });

  it("points to the next day with a time when this day has none", () => {
    times(result(), "2027-01-12");
    expect(
      screen.getByRole("heading", {
        name: "Tomorrow, Tuesday 12 Jan: no times",
      }),
    ).toBeTruthy();
    const next = screen.getByRole("link", {
      name: "Next day with a time: Wednesday 13 Jan",
    });
    expect(next.getAttribute("href")).toContain("day=2027-01-13");
  });
});

describe("Explanation", () => {
  it("names who has missing timetable time, and links you to yours", () => {
    render(
      <Explanation
        result={result({
          outcome: "insufficient_information",
          unknown_present: true,
          windows: [],
          unknown_participants: ["asha", "riya"],
        })}
      />,
    );
    expect(
      screen.getByText(/Your and Riya's timetables don't cover enough/),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Check your timetable" }),
    ).toBeTruthy();
  });

  it("tells no possible match from plain no match", () => {
    render(
      <Explanation
        result={result({
          outcome: "no_match",
          unknown_present: true,
          windows: [],
        })}
      />,
    );
    expect(screen.getByText(/No time is possible/)).toBeTruthy();
    cleanup();
    render(
      <Explanation result={result({ outcome: "no_match", windows: [] })} />,
    );
    expect(screen.getByText(/No time works/)).toBeTruthy();
  });

  it("says there may be more beside confirmed windows", () => {
    render(
      <Explanation
        result={result({
          outcome: "windows_with_incomplete_coverage",
          unknown_present: true,
          unknown_participants: ["riya"],
        })}
      />,
    );
    expect(
      screen.getByText(/There may be more. Riya's timetable doesn't/),
    ).toBeTruthy();
    expect(
      screen.queryByRole("link", { name: "Check your timetable" }),
    ).toBeNull();
  });
});

describe("AllTimes", () => {
  it("folds every time into a sortable list (FIND-04, AC-18)", () => {
    const { container } = render(<AllTimes result={result()} query={query} />);
    expect(container.querySelector("details")?.open).toBe(false);
    expect(screen.getByText("Show all 3 times as a list")).toBeTruthy();
    const sort = screen.getByRole("navigation", { name: "Sort times" });
    expect(
      within(sort).getByRole("link", { name: "Longest first" }),
    ).toBeTruthy();
    cleanup();
    render(
      <AllTimes result={result()} query={{ ...query, sort: "longest" }} />,
    );
    const items = screen.getAllByRole("listitem");
    expect(items[0].textContent).toContain("12:00 to 14:00");
    const earliest = screen.getByRole("link", { name: "Earliest first" });
    expect(earliest.getAttribute("href")).not.toContain("sort=");
  });

  it("shows nothing without times", () => {
    const { container } = render(
      <AllTimes result={result({ windows: [] })} query={query} />,
    );
    expect(container.innerHTML).toBe("");
  });
});

describe("DayRibbons", () => {
  it("draws a ribbon per person and the shared times, hidden from screen readers", () => {
    const { container } = render(
      <DayRibbons result={result()} data={people} date="2027-01-11" />,
    );
    const picture = container.querySelector(".find-ribbons-grid");
    expect(picture?.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelectorAll(".find-lane")).toHaveLength(2);
    expect(
      [...container.querySelectorAll(".find-all-window")].map(
        (w) => w.textContent,
      ),
    ).toEqual(["10:00", "12:00–14:00"]); // a short window shows its start
    expect(container.querySelectorAll(".find-unknown")).toHaveLength(1);
    expect(screen.getByText(/Striped means not known yet/)).toBeTruthy();
  });
});

describe("whoseTimetables", () => {
  it("handles one, you, and several people", () => {
    expect(whoseTimetables(["Riya"])).toBe("Riya's timetable doesn't");
    expect(whoseTimetables(["you"])).toBe("Your timetable doesn't");
    expect(whoseTimetables(["you", "Riya", "Omar"])).toBe(
      "Your, Riya's and Omar's timetables don't",
    );
  });
});
