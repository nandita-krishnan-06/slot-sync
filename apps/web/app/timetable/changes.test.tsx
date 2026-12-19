import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TimetableClass } from "@/lib/timetable";
import { describeCancellations } from "./changes";

vi.mock("./changes-actions", () => ({
  addHolidayAction: vi.fn(),
  cancelClassAction: vi.fn(),
  deleteHolidayAction: vi.fn(),
  restoreClassAction: vi.fn(),
}));

const { ChangesView, DaySheetBody } = await import("./month");

const SEMESTER = "0b6a3f7e-8f6c-4d8e-9a51-6f0e6b1f2c3d";
const PHYSICS: TimetableClass = {
  id: "1c7b4a8f-9a7d-4e9f-8b62-7a1f7c2a3d4e",
  weekday: 1,
  start: "09:00",
  end: "10:00",
  subject: "Physics",
  classroom: "LT1",
};
const MATHS: TimetableClass = {
  id: "2d8c5b9a-0b8e-4fa0-9c73-8b2a8d3b4e5f",
  weekday: 3,
  start: "11:00",
  end: "12:00",
  subject: "Maths",
  classroom: null,
};
const FEST = {
  id: "h1",
  first_day: "2027-01-26",
  last_day: "2027-01-27",
  label: "Fest",
};

afterEach(cleanup);

describe("schedule changes", () => {
  it("orders cancellations by date and keeps ones for removed classes", () => {
    const listed = describeCancellations(
      [
        { class_id: MATHS.id, date: "2027-01-13" },
        { class_id: "gone", date: "2027-01-04" },
        { class_id: PHYSICS.id, date: "2027-01-11" },
      ],
      [PHYSICS, MATHS],
    );
    expect(listed.map((c) => c.date)).toEqual([
      "2027-01-04",
      "2027-01-11",
      "2027-01-13",
    ]);
    expect(listed[0].klass).toBeNull();
    expect(listed[1].klass?.subject).toBe("Physics");
  });
});

describe("the Changes month (Task 037d)", () => {
  it("marks each day in words and links it to its sheet", () => {
    render(
      <ChangesView
        month="2027-01"
        today="2027-01-11"
        semesterId={SEMESTER}
        classes={[MATHS, PHYSICS]}
        cancellations={[{ class_id: PHYSICS.id, date: "2027-01-11" }]}
        holidays={[FEST]}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "January 2027" }),
    ).not.toBeNull();
    const today = screen.getByRole("link", {
      name: "Mon, 11 Jan 2027, today, 1 class not happening",
    });
    expect(today.getAttribute("aria-current")).toBe("date");
    expect(today.getAttribute("href")).toBe(
      "/timetable?tab=changes&month=2027-01&sheet=day&date=2027-01-11",
    );
    expect(
      screen.getByRole("link", { name: "Tue, 26 Jan 2027, holiday: Fest" }),
    ).not.toBeNull();
    expect(
      screen.getByRole("link", { name: "Next month" }).getAttribute("href"),
    ).toBe("/timetable?tab=changes&month=2027-02");
  });

  it("lists what is coming up with undo buttons", () => {
    render(
      <ChangesView
        month="2027-01"
        today="2027-01-11"
        semesterId={SEMESTER}
        classes={[MATHS, PHYSICS]}
        cancellations={[
          { class_id: PHYSICS.id, date: "2027-01-04" },
          { class_id: PHYSICS.id, date: "2027-01-18" },
        ]}
        holidays={[FEST]}
      />,
    );
    const cancelled = screen.getByTestId("cancellations");
    expect(within(cancelled).getAllByRole("listitem")).toHaveLength(1);
    expect(cancelled.textContent).toContain("Physics not happening");
    expect(
      within(cancelled).getByRole("button", {
        name: "Restore class on Mon, 18 Jan 2027",
      }),
    ).not.toBeNull();
    expect(screen.getByTestId("holidays").textContent).toContain("Fest");
    expect(
      screen.getByRole("button", {
        name: "Remove holiday from Tue, 26 Jan 2027",
      }),
    ).not.toBeNull();
  });

  it("explains empty and failed states", () => {
    const { rerender } = render(
      <ChangesView
        month="2027-01"
        today="2027-01-11"
        semesterId={SEMESTER}
        classes={[]}
        cancellations={[]}
        holidays={[]}
      />,
    );
    expect(
      screen.getByText(/Nothing changes in the weeks ahead/),
    ).not.toBeNull();
    rerender(
      <ChangesView
        month="2027-01"
        today="2027-01-11"
        semesterId={SEMESTER}
        classes={[]}
        cancellations={null}
        holidays={[]}
      />,
    );
    expect(screen.getByRole("alert").textContent).toContain(
      "We couldn't load your changes.",
    );
  });
});

describe("the day sheet (Task 037d)", () => {
  it("offers only the classes that meet on that weekday", () => {
    render(
      <DaySheetBody
        date="2027-01-11"
        semesterId={SEMESTER}
        classes={[MATHS, PHYSICS]}
        cancellations={[]}
        holiday={null}
      />,
    );
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(1);
    expect(radios[0].closest("label")?.textContent).toContain("Physics");
    expect(
      screen.getByRole("button", { name: "Mark as not happening" }),
    ).not.toBeNull();
    expect(screen.getByRole("button", { name: "Add holiday" })).not.toBeNull();
  });

  it("lets you restore a cancelled class and remove a holiday", () => {
    render(
      <DaySheetBody
        date="2027-01-11"
        semesterId={SEMESTER}
        classes={[PHYSICS]}
        cancellations={[{ class_id: PHYSICS.id, date: "2027-01-11" }]}
        holiday={{ ...FEST, first_day: "2027-01-11", last_day: "2027-01-11" }}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Restore class on Mon, 11 Jan 2027" }),
    ).not.toBeNull();
    expect(
      screen.queryByRole("button", { name: "Mark as not happening" }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "Remove holiday" }),
    ).not.toBeNull();
  });

  it("says so when no class meets that day", () => {
    render(
      <DaySheetBody
        date="2027-01-12"
        semesterId={SEMESTER}
        classes={[PHYSICS]}
        cancellations={[]}
        holiday={null}
      />,
    );
    expect(screen.getByText("No classes on Tuesdays.")).not.toBeNull();
  });
});
