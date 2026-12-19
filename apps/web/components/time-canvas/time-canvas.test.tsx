import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DayItem, MyDay } from "@/lib/exams";
import type { FreeFriend } from "@/lib/free-now";
import { MAX_FRIEND_LANES, TimeCanvas } from "./time-canvas";

// The ambient layer watches these browser APIs; jsdom has neither.
beforeEach(() => {
  vi.stubGlobal(
    "matchMedia",
    () =>
      ({
        matches: false,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const NOW = Date.parse("2027-01-11T04:45:00Z"); // 10:15 in Kolkata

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
    items: [item()],
    ...overrides,
  };
}

const friend = (username: string, name = username): FreeFriend => ({
  username,
  display_name: name,
  free_until: "2027-01-11T06:00:00Z",
  reason: "busy",
});

function draw(props: Partial<Parameters<typeof TimeCanvas>[0]> = {}) {
  return render(
    <TimeCanvas
      day={day()}
      nowMs={NOW}
      free={[]}
      stale={false}
      checkedAt="10:14"
      {...props}
    />,
  );
}

describe("TimeCanvas", () => {
  it("is a picture of the lists: the drawing is hidden from assistive technology", () => {
    draw({ free: [friend("asha", "Asha Rao")] });
    expect(screen.getByRole("heading", { name: "Your day" })).toBeTruthy();
    expect(
      screen
        .getByTestId("tc-you")
        .closest("[aria-hidden]")
        ?.getAttribute("aria-hidden"),
    ).toBe("true");
  });

  it("places the current time and the class on the axis", () => {
    draw();
    // Axis 08:00-20:00: 10:15 sits 135 of 720 minutes in.
    expect(screen.getByTestId("tc-now").style.getPropertyValue("--a")).toBe(
      "18.75%",
    );
    const physics = screen
      .getByTestId("tc-you")
      .querySelector('[data-kind="class"]');
    expect(physics?.getAttribute("data-start")).toBe("540");
    expect(physics?.getAttribute("data-end")).toBe("600");
    expect(physics?.textContent).toContain("Physics");
  });

  it("names the gap you're in now and engraves only that gap", () => {
    draw();
    const current = screen.getByTestId("tc-you").querySelector(".tc-current");
    expect(screen.getAllByTestId("tc-engraving")).toHaveLength(1);
    expect(current?.querySelector('[data-testid="tc-engraving"]')).toBeTruthy();
    expect(current?.textContent).toContain("Free");
    expect(current?.textContent).toContain("Free now");
  });

  it("says Unknown in words, with no Free, when the timetable isn't confirmed", () => {
    draw({ day: day({ semester_ready: false }) });
    const lane = screen.getByTestId("tc-you");
    expect(lane.querySelector('[data-kind="free"]')).toBeNull();
    expect(lane.querySelector('[data-kind="unknown"]')?.textContent).toContain(
      "Unknown",
    );
    expect(
      screen.getByText(/Unknown \(timetable not confirmed\)/),
    ).toBeTruthy();
  });

  it("draws only the friends Free Right Now says are free", () => {
    draw({ free: [friend("asha", "Asha Rao")] });
    const lanes = screen.getAllByTestId("tc-friend");
    expect(lanes).toHaveLength(1);
    const mark = lanes[0].querySelector(".tc-friend");
    expect(mark?.getAttribute("data-start")).toBe("615");
    expect(mark?.getAttribute("data-end")).toBe("690");
    expect(mark?.textContent).toContain("until 11:30");
    expect(mark?.hasAttribute("data-stale")).toBe(false);
  });

  it("labels stale friends in words, not only by style", () => {
    draw({ free: [friend("asha")], stale: true });
    const mark = screen.getByTestId("tc-friend").querySelector(".tc-friend");
    expect(mark?.getAttribute("data-stale")).toBe("true");
    expect(mark?.textContent).toContain("Last checked 10:14");
    expect(screen.getByText("Friend free, not refreshed")).toBeTruthy();
  });

  it("caps friend lanes and points to the list for the rest", () => {
    const many = Array.from({ length: MAX_FRIEND_LANES + 2 }, (_, i) =>
      friend(`f${i}`),
    );
    draw({ free: many });
    expect(screen.getAllByTestId("tc-friend")).toHaveLength(MAX_FRIEND_LANES);
    expect(
      screen.getByText("2 more free friends are in the list below."),
    ).toBeTruthy();
  });

  it("draws no current time or friends on a day that isn't today", () => {
    draw({ day: day({ date: "2027-01-12" }), free: [friend("asha")] });
    expect(screen.queryByTestId("tc-now")).toBeNull();
    expect(screen.queryByTestId("tc-friend")).toBeNull();
  });

  it("draws no current time when the time isn't known", () => {
    draw({ nowMs: null });
    expect(screen.queryByTestId("tc-now")).toBeNull();
    expect(
      screen.getByTestId("tc-you").querySelector(".tc-current"),
    ).toBeNull();
  });
});
