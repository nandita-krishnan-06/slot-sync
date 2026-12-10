import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { parseFindQuery, type SearchResult } from "@/lib/find";
import { Results, whoseTimetables } from "./results";

afterEach(cleanup);

function result(overrides: Partial<SearchResult> = {}): SearchResult {
  return {
    outcome: "windows",
    unknown_present: false,
    windows: [
      { start: "2027-01-11T04:30:00Z", end: "2027-01-11T05:30:00Z" },
      { start: "2027-01-11T06:30:00Z", end: "2027-01-11T08:30:00Z" },
    ],
    participants: [
      { username: "asha", display_name: "Asha", me: true },
      { username: "riya", display_name: "Riya", me: false },
    ],
    unknown_participants: [],
    unknown_spans: [],
    searched: { start: "2027-01-11T04:30:00Z", end: "2027-01-11T08:30:00Z" },
    timezone: "Asia/Kolkata",
    minimum_minutes: 30,
    time_filter: [],
    generated_at: "2027-01-10T10:00:00Z",
    ...overrides,
  };
}

const query = parseFindQuery({ run: "1", me: "1", with: "riya" });

describe("Results", () => {
  it("lists every window with who is covered", () => {
    render(<Results result={result()} query={query} />);
    expect(
      screen.getByRole("heading", { name: "2 times when everyone is free" }),
    ).toBeTruthy();
    expect(screen.getByText(/For you and Riya, at least 30 min/)).toBeTruthy();
    const items = screen.getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual([
      "Mon, 11 Jan, 10:00 to 11:00 (1 hour)",
      "Mon, 11 Jan, 12:00 to 14:00 (2 hours)",
    ]);
  });

  it("sorts longest first when asked, with a link back", () => {
    render(<Results result={result()} query={{ ...query, sort: "longest" }} />);
    expect(screen.getAllByRole("listitem")[0].textContent).toContain("12:00");
    const earliest = screen.getByRole("link", { name: "Earliest first" });
    expect(earliest.getAttribute("href")).not.toContain("sort=");
  });

  it("names who has missing timetable time, and links you to yours", () => {
    render(
      <Results
        result={result({
          outcome: "insufficient_information",
          unknown_present: true,
          windows: [],
          unknown_participants: ["asha", "riya"],
        })}
        query={query}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "No times found" }),
    ).toBeTruthy();
    expect(
      screen.getByText(/Your and Riya's timetables don't cover enough/),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Check your timetable" }),
    ).toBeTruthy();
  });

  it("tells no possible match from plain no match", () => {
    render(
      <Results
        result={result({
          outcome: "no_match",
          unknown_present: true,
          windows: [],
        })}
        query={query}
      />,
    );
    expect(screen.getByText(/No time is possible/)).toBeTruthy();
    cleanup();
    render(
      <Results
        result={result({ outcome: "no_match", windows: [] })}
        query={query}
      />,
    );
    expect(screen.getByText(/No time works/)).toBeTruthy();
  });

  it("says there may be more beside confirmed windows", () => {
    render(
      <Results
        result={result({
          outcome: "windows_with_incomplete_coverage",
          unknown_present: true,
          unknown_participants: ["riya"],
        })}
        query={query}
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

describe("whoseTimetables", () => {
  it("handles one, you, and several people", () => {
    expect(whoseTimetables(["Riya"])).toBe("Riya's timetable doesn't");
    expect(whoseTimetables(["you"])).toBe("Your timetable doesn't");
    expect(whoseTimetables(["you", "Riya", "Omar"])).toBe(
      "Your, Riya's and Omar's timetables don't",
    );
  });
});
