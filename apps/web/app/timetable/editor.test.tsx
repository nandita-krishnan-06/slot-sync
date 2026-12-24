import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  saveClassesAction: vi.fn(),
  extractTextAction: vi.fn(),
}));
vi.mock("./actions", () => actions);
const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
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

/** Opens the class whose block on the week shows `text`. */
function openClass(text: string | RegExp) {
  const block = screen
    .getAllByTestId("editor-row")
    .find((row) =>
      typeof text === "string"
        ? row.textContent?.includes(text)
        : text.test(row.textContent ?? ""),
    );
  if (!block) throw new Error(`No class block shows ${text}`);
  fireEvent.click(block);
}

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
    expect(rows[0].textContent).toContain("Overlaps another class");
    openClass("Physics");
    expect(
      within(screen.getByRole("dialog")).getByText(
        /Overlaps with Monday 10:30–11:30 Lab/,
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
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
    openClass("Physics");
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
    expect(screen.getAllByTestId("editor-row")[0].textContent).toContain(
      "Physics II",
    );
  });

  it("removes a class", () => {
    render(
      <TimetableEditor semesterId={SEMESTER} baseVersion={1} classes={SAVED} />,
    );
    openClass("Physics");
    fireEvent.click(screen.getByRole("button", { name: "Remove class 1" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryAllByTestId("editor-row")).toHaveLength(0);
    expect(
      screen.getByText(/save and\s+confirm an empty timetable/),
    ).toBeTruthy();
  });

  describe("import", () => {
    const PROPOSAL = {
      ok: true,
      proposal: {
        layout: "list",
        words_read: 12,
        classes: [
          {
            weekday: 2,
            start: "09:00",
            end: "09:50",
            subject: "Chemistry",
            classroom: "B-210",
            flags: [],
          },
          {
            weekday: 2,
            start: "13:00",
            end: "14:00",
            subject: null,
            classroom: null,
            flags: ["time_inferred", "subject_missing", "classroom_missing"],
          },
        ],
      },
    };

    const panel = () =>
      within(
        screen.getByRole("region", {
          name: "Import from an image or pasted text",
        }),
      );

    async function readPasted(text = "Tue 9:00-9:50 Chemistry") {
      fireEvent.change(panel().getByLabelText("Or paste your timetable"), {
        target: { value: text },
      });
      await act(async () => {
        fireEvent.click(panel().getByRole("button", { name: "Read text" }));
      });
    }

    // Task 035b: a host too small for image reading offers pasted text only.
    it("offers pasted text only when image reading is switched off", async () => {
      actions.extractTextAction.mockResolvedValue(PROPOSAL);
      render(
        <TimetableEditor
          semesterId={SEMESTER}
          baseVersion={1}
          classes={[]}
          imageImport={false}
        />,
      );
      const region = within(
        screen.getByRole("region", { name: "Import from pasted text" }),
      );
      expect(region.queryByRole("button", { name: "Read image" })).toBeNull();
      expect(region.getByTestId("image-import-off")).toBeTruthy();
      fireEvent.change(region.getByLabelText("Paste your timetable"), {
        target: { value: "Tue 9:00-9:50 Chemistry" },
      });
      await act(async () => {
        fireEvent.click(region.getByRole("button", { name: "Read text" }));
      });
      expect(actions.extractTextAction).toHaveBeenCalled();
    });

    // AC-25 (INPUT-01): flagged rows are highlighted and block saving until
    // the student marks them "Looks right".
    it("adds proposed classes as unsaved rows that must be checked", async () => {
      actions.extractTextAction.mockResolvedValue(PROPOSAL);
      render(
        <TimetableEditor
          semesterId={SEMESTER}
          baseVersion={2}
          classes={SAVED}
        />,
      );
      await readPasted();
      expect(actions.extractTextAction).toHaveBeenCalledWith({
        semester: SEMESTER,
        text: "Tue 9:00-9:50 Chemistry",
      });
      expect(screen.getByTestId("import-status").textContent).toContain(
        "Found 2 classes. 1 needs checking",
      );
      // Nothing changes until the person chooses.
      expect(screen.getAllByTestId("editor-row")).toHaveLength(1);
      fireEvent.click(panel().getByRole("button", { name: "Add to my week" }));
      expect(screen.getAllByTestId("editor-row")).toHaveLength(3);
      expect(screen.getByTestId("import-note").textContent).toContain(
        "Nothing is saved yet",
      );
      expect(screen.getByTestId("editor-summary").textContent).toContain(
        "1 imported class to check",
      );
      // The week marks the guess; its dialog explains it.
      const block = screen
        .getAllByTestId("editor-row")
        .find((row) => row.textContent?.includes("13:00"))!;
      expect(block.getAttribute("data-state")).toBe("problem");
      expect(
        screen.getByRole("region", { name: "Tuesday" }).textContent,
      ).toContain("1 to check");
      openClass("13:00");
      const check = screen.getByTestId("import-check");
      expect(check.textContent).toContain("The time was guessed");
      expect(check.textContent).not.toContain("No classroom was found");
      fireEvent.click(screen.getByRole("button", { name: "Close" }));

      // Saving is refused until each flagged class is checked.
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(actions.saveClassesAction).not.toHaveBeenCalled();
      expect(screen.getByRole("alert").textContent).toContain("Looks right");

      // One press accepts every guess on Tuesday (decision 127).
      fireEvent.click(
        screen.getByRole("button", { name: "All look right on Tuesday" }),
      );
      expect(screen.queryByText("1 to check")).toBeNull();
      openClass("13:00");
      expect(screen.queryByTestId("import-check")).toBeNull();
      // The missing subject is still an ordinary problem to fix.
      expect(screen.getByTestId("editor-summary").textContent).toContain(
        "1 class needs attention",
      );
    });

    it("replaces the week when asked", async () => {
      actions.extractTextAction.mockResolvedValue(PROPOSAL);
      render(
        <TimetableEditor
          semesterId={SEMESTER}
          baseVersion={2}
          classes={SAVED}
        />,
      );
      await readPasted();
      fireEvent.click(panel().getByRole("button", { name: "Replace my week" }));
      const rows = screen.getAllByTestId("editor-row");
      expect(rows).toHaveLength(2);
      openClass("Chemistry");
      expect(
        (screen.getByLabelText("Subject for class 1") as HTMLInputElement)
          .value,
      ).toBe("Chemistry");
    });

    it("says when nothing was recognised", async () => {
      actions.extractTextAction.mockResolvedValue({
        ok: true,
        proposal: { layout: "not_recognised", words_read: 3, classes: [] },
      });
      render(
        <TimetableEditor semesterId={SEMESTER} baseVersion={0} classes={[]} />,
      );
      await readPasted("hello");
      expect(screen.getByTestId("import-status").textContent).toContain(
        "couldn't recognise a timetable",
      );
      expect(panel().queryByRole("button", { name: /Use these/ })).toBeNull();
    });

    it("explains failures, including the rate limit", async () => {
      actions.extractTextAction.mockResolvedValue({
        ok: false,
        code: "rate_limited",
        retryAfter: 600,
      });
      render(
        <TimetableEditor semesterId={SEMESTER} baseVersion={0} classes={[]} />,
      );
      await readPasted();
      expect(screen.getByRole("alert").textContent).toBe(
        "You've reached the import limit for now. Try again in 10 minutes.",
      );
    });

    it("checks the image before sending it", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch");
      render(
        <TimetableEditor semesterId={SEMESTER} baseVersion={0} classes={[]} />,
      );
      const input = panel().getByLabelText(/Photo or screenshot/);
      const heic = new File(["x"], "IMG_0001.HEIC", { type: "image/heic" });
      fireEvent.change(input, { target: { files: [heic] } });
      await act(async () => {
        fireEvent.click(panel().getByRole("button", { name: "Read image" }));
      });
      expect(screen.getByRole("alert").textContent).toContain("HEIC");
      expect(fetchSpy).not.toHaveBeenCalled();
      fetchSpy.mockRestore();
    });

    it("sends the image to the app's own route and shows the proposal", async () => {
      const fetchSpy = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValue(Response.json(PROPOSAL));
      render(
        <TimetableEditor semesterId={SEMESTER} baseVersion={0} classes={[]} />,
      );
      const png = new File([new Uint8Array([0x89, 0x50])], "week.png", {
        type: "image/png",
      });
      fireEvent.change(panel().getByLabelText(/Photo or screenshot/), {
        target: { files: [png] },
      });
      await act(async () => {
        fireEvent.click(panel().getByRole("button", { name: "Read image" }));
      });
      expect(fetchSpy).toHaveBeenCalledWith(
        `/timetable/semesters/${SEMESTER}/extract`,
        expect.objectContaining({ method: "POST", body: png }),
      );
      fireEvent.click(
        panel().getByRole("button", { name: "Use these classes" }),
      );
      expect(screen.getAllByTestId("editor-row")).toHaveLength(2);
      fetchSpy.mockRestore();
    });
  });
});
