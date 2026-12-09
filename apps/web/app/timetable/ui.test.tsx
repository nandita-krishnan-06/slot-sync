import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
    ...rest
  }: {
    children: React.ReactNode;
    href: string;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { Readiness, readDay, readView, TimetableViews } from "./ui";

const CLASSES = [
  {
    id: "a",
    weekday: 1,
    start: "09:00",
    end: "10:00",
    subject: "Physics",
    classroom: "A-101",
  },
  {
    id: "b",
    weekday: 1,
    start: "10:00",
    end: "11:30",
    subject: "Maths",
    classroom: null,
  },
  {
    id: "c",
    weekday: 3,
    start: "14:00",
    end: "15:00",
    subject: "Lab",
    classroom: null,
  },
];

afterEach(cleanup);

describe("TimetableViews", () => {
  it("shows every day in the grid, in time order, as lists", () => {
    render(
      <TimetableViews
        classes={CLASSES}
        view="grid"
        day={1}
        basePath="/timetable"
      />,
    );
    const grid = screen.getByTestId("week-grid");
    const monday = within(grid).getByRole("region", { name: "Monday" });
    const items = within(monday).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual([
      "09:00–10:00PhysicsA-101",
      "10:00–11:30Maths",
    ]);
    // Placed by time: Maths starts 60 minutes below the 09:00 top.
    expect(items[1].style.top).toBe("60px");
    expect(items[1].style.height).toBe("90px");
    expect(
      within(grid).getByRole("region", { name: "Tuesday" }).textContent,
    ).toContain("No classes");
    expect(screen.queryByTestId("day-agenda")).toBeNull();
  });

  it("shows one day in the agenda with links to the others", () => {
    render(
      <TimetableViews
        classes={CLASSES}
        view="agenda"
        day={3}
        basePath="/timetable"
      />,
    );
    const agenda = screen.getByTestId("day-agenda");
    expect(
      within(agenda).getByRole("heading", { name: "Wednesday" }),
    ).toBeTruthy();
    expect(agenda.textContent).toContain("14:00–15:00");
    const current = within(agenda).getByRole("link", { name: "Wed" });
    expect(current.getAttribute("aria-current")).toBe("page");
    expect(
      within(agenda).getByRole("link", { name: "Mon" }).getAttribute("href"),
    ).toBe("/timetable?view=agenda&day=1");
    expect(screen.queryByTestId("week-grid")).toBeNull();
  });

  it("renders both by default, each shown at its screen size", () => {
    render(
      <TimetableViews classes={[]} view="auto" day={1} basePath="/timetable" />,
    );
    expect(screen.getByTestId("week-grid").className).toContain(
      "hidden md:block",
    );
    expect(screen.getByTestId("day-agenda").className).toContain("md:hidden");
  });
});

describe("Readiness", () => {
  const base = {
    id: "x",
    number: "1-1",
    year: 1,
    term: 1,
    timezone: "Asia/Kolkata",
    status: "active" as const,
    started_at: "2027-01-04T03:30:00Z",
    ended_at: null,
    revision: 2,
    version: 3,
    confirmed_revision: 1,
    confirmed_at: "2027-01-04T04:00:00Z",
    ready: false,
  };
  it("says in words whether the timetable is confirmed", () => {
    render(<Readiness semester={base} />);
    expect(screen.getByTestId("readiness").textContent).toContain(
      "Not confirmed yet.",
    );
    cleanup();
    render(
      <Readiness semester={{ ...base, ready: true, confirmed_revision: 2 }} />,
    );
    expect(screen.getByTestId("readiness").textContent).toContain(
      "Confirmed complete on 4 Jan 2027",
    );
  });
});

describe("URL parsing", () => {
  it("accepts only known views and days", () => {
    expect(readView("grid")).toBe("grid");
    expect(readView("table")).toBe("auto");
    expect(readDay("7", 1)).toBe(7);
    expect(readDay("8", 2)).toBe(2);
    expect(readDay(undefined, 3)).toBe(3);
  });
});
