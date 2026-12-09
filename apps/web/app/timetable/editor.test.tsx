import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ saveClassesAction: vi.fn() }));
vi.mock("./actions", () => actions);
vi.mock("next/link", () => ({
  default: ({
    children,
    href,
  }: {
    children: React.ReactNode;
    href: string;
  }) => <a href={href}>{children}</a>,
}));

import { TimetableEditor } from "./editor";

const SEMESTER = "0b6a3f7e-8f6c-4d8e-9a51-6f0e6b1f2c3d";
const CLASS_ID = "1b6a3f7e-8f6c-4d8e-9a51-6f0e6b1f2c3d";
const SAVED = [
  {
    id: CLASS_ID,
    weekday: 1,
    start: "10:00",
    end: "11:00",
    subject: "Physics",
    classroom: "A-101",
  },
];

const addForm = () =>
  within(screen.getByRole("region", { name: "Add a class" }));

function type(label: string, value: string) {
  fireEvent.change(addForm().getByLabelText(label), { target: { value } });
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("TimetableEditor", () => {
  it("adds one class per chosen day", () => {
    render(
      <TimetableEditor semesterId={SEMESTER} baseVersion={3} classes={[]} />,
    );
    fireEvent.click(addForm().getByLabelText("Tuesday"));
    fireEvent.click(addForm().getByLabelText("Thursday"));
    type("Starts", "09:00");
    type("Ends", "10:00");
    type("Subject", "Maths");
    fireEvent.click(screen.getByRole("button", { name: "Add class" }));
    expect(screen.getAllByTestId("editor-row")).toHaveLength(2);
    expect(screen.getByTestId("editor-summary").textContent).toContain(
      "2 classes",
    );
  });

  it("explains what is missing before adding", () => {
    render(
      <TimetableEditor semesterId={SEMESTER} baseVersion={0} classes={[]} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Add class" }));
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Choose at least one day.");
    expect(alert.textContent).toContain("Enter a subject.");
  });

  it("flags overlaps and does not send them", () => {
    render(
      <TimetableEditor semesterId={SEMESTER} baseVersion={1} classes={SAVED} />,
    );
    fireEvent.click(addForm().getByLabelText("Monday"));
    type("Starts", "10:30");
    type("Ends", "11:30");
    type("Subject", "Lab");
    fireEvent.click(screen.getByRole("button", { name: "Add class" }));
    expect(screen.getByTestId("editor-summary").textContent).toContain(
      "1 overlap to fix",
    );
    const rows = screen.getAllByTestId("editor-row");
    expect(
      within(rows[0]).getByText(/Overlaps with Monday 10:30–11:30 Lab/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(actions.saveClassesAction).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain(
      "Nothing has been saved yet",
    );
  });

  it("saves the whole week with ids, version and confirm flag", async () => {
    actions.saveClassesAction.mockResolvedValue({
      ok: false,
      error: "Try again.",
    });
    render(
      <TimetableEditor semesterId={SEMESTER} baseVersion={4} classes={SAVED} />,
    );
    fireEvent.change(screen.getByLabelText("Subject for class 1"), {
      target: { value: "Physics II" },
    });
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Save and confirm complete" }),
      );
    });
    expect(actions.saveClassesAction).toHaveBeenCalledWith({
      semester: SEMESTER,
      base_version: 4,
      confirm: true,
      classes: [
        {
          id: CLASS_ID,
          weekday: 1,
          start: "10:00",
          end: "11:00",
          subject: "Physics II",
          classroom: "A-101",
        },
      ],
    });
    // A failed save keeps the edits and shows why.
    expect(screen.getByRole("alert").textContent).toContain("Try again.");
    expect(
      (screen.getByLabelText("Subject for class 1") as HTMLInputElement).value,
    ).toBe("Physics II");
  });

  it("removes a class", () => {
    render(
      <TimetableEditor semesterId={SEMESTER} baseVersion={1} classes={SAVED} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove class 1" }));
    expect(screen.queryAllByTestId("editor-row")).toHaveLength(0);
    expect(
      screen.getByText(/save and\s+confirm an empty timetable/),
    ).toBeTruthy();
  });
});
