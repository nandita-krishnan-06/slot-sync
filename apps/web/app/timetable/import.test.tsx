import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// Task 038c: images are read on the device; only words and a small copy
// go to the app's own route. The reader itself is exercised end to end in
// e2e/timetable-import.spec.ts (it needs a real browser).
const reader = vi.hoisted(() => ({
  canReadImages: vi.fn(() => true),
  readImage: vi.fn(),
}));
vi.mock("@/lib/ocr/reader", () => reader);
vi.mock("@/lib/use-motion", () => ({ useMotionAllowed: () => false }));
vi.mock("./actions", () => ({ extractTextAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { ImportPanel } from "./import";

const SEMESTER = "0b6a3f7e-8f6c-4d8e-9a51-6f0e6b1f2c3d";
const PROPOSAL = {
  ok: true,
  proposal: {
    layout: "list",
    words_read: 4,
    classes: [
      {
        weekday: 1,
        start: "09:00",
        end: "09:50",
        subject: "Physics",
        classroom: null,
        flags: [],
      },
    ],
  },
};

globalThis.URL.createObjectURL ??= () => "blob:local";
globalThis.URL.revokeObjectURL ??= () => {};

function pick() {
  const png = new File([new Uint8Array([0x89, 0x50])], "week.png", {
    type: "image/png",
  });
  fireEvent.change(screen.getByLabelText(/Photo or screenshot/), {
    target: { files: [png] },
  });
  return png;
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("ImportPanel reading in the browser", () => {
  it("shows each step, then sends only the words and a small copy", async () => {
    let step: (s: string, p?: number) => void = () => {};
    let done: (r: unknown) => void = () => {};
    reader.readImage.mockImplementation((_file, onStep) => {
      step = onStep;
      return new Promise((resolve) => (done = resolve));
    });
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(Response.json(PROPOSAL));
    const onImport = vi.fn();
    render(
      <ImportPanel
        semesterId={SEMESTER}
        hasRows={false}
        imageImport={false}
        onImport={onImport}
      />,
    );
    expect(screen.getByText(/about 34 MB/)).toBeTruthy();
    const png = pick();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Read image" }));
    });
    expect(reader.readImage.mock.calls[0][0]).toBe(png);
    act(() => step("downloading", 0.42));
    expect(screen.getByTestId("import-status").textContent).toContain(
      "Downloading the reader (first time only)",
    );
    expect(screen.getByText("42% downloaded")).toBeTruthy();
    act(() => step("reading"));
    expect(screen.getByText("Reading your image on this device")).toBeTruthy();

    const copy = new Blob(["hi"], { type: "image/jpeg" });
    await act(async () => {
      done({
        ok: true,
        words: [{ text: "Monday", box: [1, 2, 3, 4], score: 0.9 }],
        width: 400,
        height: 150,
        image: copy,
      });
    });
    await waitFor(() =>
      expect(screen.getByTestId("import-status").textContent).toContain(
        "Found 1 class",
      ),
    );
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe(`/timetable/semesters/${SEMESTER}/extract-words`);
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({
      image: "aGk=",
      width: 400,
      height: 150,
      words: [{ text: "Monday", box: [1, 2, 3, 4], score: 0.9 }],
    });
    expect(screen.getByTestId("import-status").textContent).toContain(
      "Found 1 class",
    );
    fireEvent.click(screen.getByRole("button", { name: "Use these classes" }));
    expect(onImport).toHaveBeenCalledWith(PROPOSAL.proposal.classes, "add");
  });

  it("stops at once on Cancel and sends nothing", async () => {
    reader.readImage.mockImplementation(
      (_file, _onStep, signal: AbortSignal) =>
        new Promise((resolve) =>
          signal.addEventListener("abort", () =>
            resolve({ ok: false, reason: "cancelled" }),
          ),
        ),
    );
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    render(
      <ImportPanel semesterId={SEMESTER} hasRows={false} onImport={vi.fn()} />,
    );
    pick();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Read image" }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    });
    expect(screen.queryByTestId("reading-show")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("explains when the device can't read the image", async () => {
    reader.readImage.mockResolvedValue({ ok: false, reason: "error" });
    render(
      <ImportPanel
        semesterId={SEMESTER}
        hasRows={false}
        imageImport={false}
        onImport={vi.fn()}
      />,
    );
    pick();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Read image" }));
    });
    expect(screen.getByRole("alert").textContent).toContain(
      "couldn't read that image on this device",
    );
  });

  it("falls back to the server where the browser can't read and the server can", async () => {
    reader.canReadImages.mockReturnValue(false);
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(Response.json(PROPOSAL));
    render(
      <ImportPanel semesterId={SEMESTER} hasRows={false} onImport={vi.fn()} />,
    );
    const png = pick();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Read image" }));
    });
    expect(reader.readImage).not.toHaveBeenCalled();
    expect(fetchSpy).toHaveBeenCalledWith(
      `/timetable/semesters/${SEMESTER}/extract`,
      expect.objectContaining({ body: png }),
    );
  });
});
