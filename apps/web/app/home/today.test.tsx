import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { DayItem, MyDay } from "@/lib/exams";
import { DayNotes, describeItem, Today } from "./today";

afterEach(cleanup);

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

describe("Today", () => {
  it("says each status in words", () => {
    expect(describeItem(item())).toBe("09:00–10:00 Physics · LT1");
    expect(describeItem(item({ status: "cancelled" }))).toBe(
      "09:00–10:00 Physics · LT1 (cancelled)",
    );
    expect(describeItem(item({ status: "replaced_by_exams" }))).toBe(
      "09:00–10:00 Physics · LT1 (set aside for exams)",
    );
    expect(describeItem(item({ kind: "exam", title: "Maths" }))).toBe(
      "09:00–10:00 Exam: Maths · LT1",
    );
    expect(
      describeItem(
        item({ kind: "busy_block", title: null, place: null, start: "18:00" }),
      ),
    ).toBe("18:00–10:00 Private commitment (private)");
  });

  it("shows the weekday, a holiday and an exam-period prompt", () => {
    const today = day({
      holiday: { id: "h", label: "Pongal" },
      exam_period: { id: "p", ready: false },
      items: [item({ status: "holiday" })],
    });
    render(
      <>
        <DayNotes day={today} />
        <Today day={today} />
      </>,
    );
    expect(screen.getByRole("heading").textContent).toBe("Today, Monday");
    expect(screen.getByTestId("today-holiday").textContent).toContain(
      "Holiday: Pongal",
    );
    expect(
      screen.getByRole("link", { name: "Confirm your exams" }),
    ).not.toBeNull();
    expect(screen.getByTestId("today-classes").textContent).toContain(
      "(holiday)",
    );
    expect(
      screen.getByText("Nothing is happening today after all."),
    ).not.toBeNull();
  });

  it("leaves the notes out on an ordinary day", () => {
    const { container } = render(<DayNotes day={day()} />);
    expect(container.textContent).toBe("");
  });

  it("has an empty state", () => {
    render(<Today day={day()} />);
    expect(screen.getByText("Nothing scheduled today.")).not.toBeNull();
  });
});
