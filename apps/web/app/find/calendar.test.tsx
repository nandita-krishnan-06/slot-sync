import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { parseFindQuery, type SearchResult } from "@/lib/find";
import { Results } from "./results";

afterEach(cleanup);

const RESULT: SearchResult = {
  outcome: "windows_with_incomplete_coverage",
  unknown_present: true,
  windows: [
    // Mon 11 Jan 10:00 to 11:00 and 23:45 to Tue 00:30, Kolkata.
    { start: "2027-01-11T04:30:00Z", end: "2027-01-11T05:30:00Z" },
    { start: "2027-01-11T18:15:00Z", end: "2027-01-11T19:00:00Z" },
  ],
  participants: [{ username: "asha", display_name: "Asha", me: true }],
  unknown_participants: ["asha"],
  unknown_spans: [
    { start: "2027-01-11T06:30:00Z", end: "2027-01-11T07:30:00Z" },
  ],
  searched: { start: "2027-01-10T18:30:00Z", end: "2027-01-12T18:30:00Z" },
  timezone: "Asia/Kolkata",
  minimum_minutes: 30,
  time_filter: [],
  generated_at: "2027-01-10T10:00:00Z",
};

const calendar = parseFindQuery({ run: "1", me: "1", view: "calendar" });

describe("Calendar", () => {
  it("shows the same windows as the list, linked to them (AC-18)", () => {
    render(<Results result={RESULT} query={calendar} />);
    const grid = screen.getByRole("region", { name: "Calendar" });
    const pieces = within(grid).getAllByRole("link");
    // The overnight window is a piece on each day, both linked to it.
    expect(pieces.map((a) => a.getAttribute("aria-label"))).toEqual([
      "Everyone free Mon, 11 Jan, 10:00 to 11:00, 1 hour",
      "Everyone free Mon, 11 Jan, 23:45 to Tue, 12 Jan, 00:30, 45 min",
      "Everyone free Mon, 11 Jan, 23:45 to Tue, 12 Jan, 00:30, 45 min",
    ]);
    const listIds = Array.from(document.querySelectorAll("ol > li[id]")).map(
      (li) => `#${li.id}`,
    );
    expect(new Set(pieces.map((a) => a.getAttribute("href")))).toEqual(
      new Set(listIds),
    );
    expect(pieces.map((a) => a.textContent)).toEqual([
      "10:00–11:00",
      "23:45–24:00",
      "00:00–00:30",
    ]);
  });

  it("marks incomplete time in words, and labels each day", () => {
    render(<Results result={RESULT} query={calendar} />);
    const grid = screen.getByRole("region", { name: "Calendar" });
    expect(within(grid).getByText("Incomplete")).toBeTruthy();
    expect(
      within(grid).getByText(/someone's timetable is missing/),
    ).toBeTruthy();
    expect(
      within(grid)
        .getAllByRole("heading", { level: 4 })
        .map((h) => h.textContent),
    ).toEqual(["Mon, 11 Jan", "Tue, 12 Jan"]);
  });

  it("pages longer ranges by week", () => {
    const long = {
      ...RESULT,
      searched: { start: "2027-01-10T18:30:00Z", end: "2027-01-20T18:30:00Z" },
    };
    render(<Results result={long} query={{ ...calendar, week: 1 }} />);
    expect(
      screen.getByRole("heading", { name: "Calendar, week 2 of 2" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Previous week" }).getAttribute("href"),
    ).not.toContain("week=");
    expect(screen.queryByRole("link", { name: "Next week" })).toBeNull();
  });

  it("is not shown in the list view", () => {
    render(<Results result={RESULT} query={{ ...calendar, view: "list" }} />);
    expect(screen.queryByRole("region", { name: /Calendar/ })).toBeNull();
    expect(
      screen
        .getByRole("link", { name: "List and calendar" })
        .getAttribute("href"),
    ).toContain("view=calendar");
  });
});
