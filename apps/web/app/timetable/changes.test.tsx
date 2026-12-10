import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TimetableClass } from "@/lib/timetable";

vi.mock("./changes-actions", () => ({
  addHolidayAction: vi.fn(),
  cancelClassAction: vi.fn(),
  deleteHolidayAction: vi.fn(),
  restoreClassAction: vi.fn(),
}));

const { ScheduleChanges, classOption, describeCancellations } = await import(
  "./changes"
);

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

afterEach(cleanup);

describe("schedule changes", () => {
  it("labels classes with their weekday", () => {
    expect(classOption(PHYSICS)).toBe("Mon 09:00–10:00 Physics · LT1");
  });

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

  it("lists cancellations and holidays with accessible actions", () => {
    render(
      <ScheduleChanges
        semesterId={SEMESTER}
        classes={[MATHS, PHYSICS]}
        cancellations={[{ class_id: PHYSICS.id, date: "2027-01-11" }]}
        holidays={[
          {
            id: "h1",
            first_day: "2027-01-26",
            last_day: "2027-01-27",
            label: "Fest",
          },
        ]}
        today="2027-01-11"
      />,
    );
    const options = within(screen.getByLabelText("Class")).getAllByRole(
      "option",
    );
    expect(options.map((o) => o.textContent)).toEqual([
      "Mon 09:00–10:00 Physics · LT1",
      "Wed 11:00–12:00 Maths",
    ]);
    expect((screen.getByLabelText("Date") as HTMLInputElement).value).toBe(
      "2027-01-11",
    );
    expect(screen.getByTestId("cancellations").textContent).toContain(
      "Mon, 11 Jan 2027: 09:00–10:00 Physics · LT1",
    );
    expect(
      screen.getByRole("button", {
        name: "Restore class on Mon, 11 Jan 2027",
      }),
    ).not.toBeNull();
    expect(screen.getByTestId("holidays").textContent).toContain(
      "Tue, 26 Jan 2027 to Wed, 27 Jan 2027 · Fest",
    );
  });

  it("explains empty and failed states", () => {
    render(
      <ScheduleChanges
        semesterId={SEMESTER}
        classes={[]}
        cancellations={null}
        holidays={[]}
        today="2027-01-11"
      />,
    );
    expect(screen.getByText("Add classes first to cancel one.")).not.toBeNull();
    expect(screen.getByRole("alert").textContent).toContain(
      "We couldn't load your cancelled classes.",
    );
    expect(screen.getByText("No holidays.")).not.toBeNull();
  });
});
