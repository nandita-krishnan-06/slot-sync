import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseFindQuery, type SearchPeople } from "@/lib/find";
import type { StripDay } from "@/lib/find-days";
import { FindControls } from "./controls";
import { FindLive } from "./live";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
}));
// WebGL is not available in jsdom; the field's wrapper is enough here.
vi.mock("next/dynamic", () => ({
  default: () =>
    function MetaBalls() {
      return <canvas data-testid="metaballs" />;
    },
}));

const data: SearchPeople = {
  me: { username: "asha", display_name: "Asha Rao", me: true },
  timezone: "Asia/Kolkata",
  people: [
    {
      username: "meera",
      display_name: "Meera Das",
      friend: true,
      group_ids: ["g1"],
    },
    {
      username: "rohan",
      display_name: "Rohan Iyer",
      friend: true,
      group_ids: ["g1"],
    },
    {
      username: "kabir",
      display_name: "Kabir Shah",
      friend: false,
      group_ids: ["g2"],
    },
  ],
  groups: [
    { id: "g1", name: "Physics lab", members: ["meera", "rohan"] },
    { id: "g2", name: "Hostel B", members: ["kabir"] },
    { id: "g3", name: "Debate", members: ["meera"] },
    { id: "g4", name: "Badminton", members: ["kabir", "rohan"] },
    { id: "g5", name: "Empty", members: [] },
  ],
};

const days: StripDay[] = [
  {
    date: "2027-01-11",
    short: "Today",
    n: 11,
    month: "January",
    count: 2,
    minutes: 120,
    label: "Today 11 Jan, 2 times",
  },
  {
    date: "2027-01-12",
    short: "Tmrw",
    n: 12,
    month: null,
    count: 0,
    minutes: 0,
    label: "Tomorrow 12 Jan, no times",
  },
];

function show(params: Record<string, string | string[]> = {}) {
  return render(
    <FindLive>
      <FindControls
        data={data}
        query={parseFindQuery(params)}
        days={days}
        day="2027-01-11"
        zoneNames={["Asia/Kolkata", "Europe/London"]}
        timezone="Asia/Kolkata"
        unavailable={[]}
      />
    </FindLive>,
  );
}

function lastSearch(): URLSearchParams {
  const href = replace.mock.calls.at(-1)?.[0] as string;
  return new URL(href, "http://x").searchParams;
}

beforeEach(() => {
  vi.useFakeTimers();
  replace.mockClear();
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("FindControls", () => {
  it("shows everyone as avatars you tick, you first, ticked by default", () => {
    show();
    const you = screen.getByRole("checkbox", { name: "You (Asha Rao)" });
    expect((you as HTMLInputElement).checked).toBe(true);
    const meera = screen.getByRole("checkbox", {
      name: "Meera Das, @meera, friend, Physics lab",
    });
    expect((meera as HTMLInputElement).checked).toBe(false);
    expect(screen.getAllByText("1 person picked").length).toBeGreaterThan(0);
  });

  it("searches on its own 400 ms after the last tap (plan D2)", () => {
    show();
    fireEvent.click(screen.getByRole("checkbox", { name: /^Meera Das/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /^Rohan Iyer/ }));
    act(() => vi.advanceTimersByTime(399));
    expect(replace).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(replace).toHaveBeenCalledTimes(1);
    const search = lastSearch();
    expect(search.getAll("with")).toEqual(["meera", "rohan"]);
    expect(search.get("me")).toBe("1");
    expect(search.get("run")).toBe("1");
    expect(screen.getAllByText("3 people picked").length).toBeGreaterThan(0);
  });

  it("lets you deselect yourself (requirement 5)", () => {
    show({ with: "meera" });
    fireEvent.click(screen.getByRole("checkbox", { name: "You (Asha Rao)" }));
    act(() => vi.runAllTimers());
    expect(lastSearch().get("me")).toBe("0");
  });

  it("shows three groups, then the rest behind +N, and undoes a group pick", () => {
    show();
    expect(
      screen.getByRole("button", { name: "Pick everyone in Physics lab (2)" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "+2 more groups" })).toBeTruthy();
    // The rest wait in the popover until +N opens it.
    expect(
      screen.getByRole("button", {
        name: "Pick everyone in Badminton (2)",
        hidden: true,
      }),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Pick everyone in Physics lab (2)" }),
    );
    expect(screen.getByText(/Added everyone in Physics lab/)).toBeTruthy();
    act(() => vi.runAllTimers());
    expect(lastSearch().getAll("with")).toEqual(["meera", "rohan"]);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    act(() => vi.runAllTimers());
    expect(lastSearch().getAll("with")).toEqual([]);
    expect(
      (
        screen.getByRole("button", {
          name: "Pick everyone in Empty (0)",
          hidden: true,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it("starts a fresh search on today to the end of next month, the whole day (AC-18)", () => {
    show();
    const range = (name: string) =>
      screen.getByRole("radio", { name }) as HTMLInputElement;
    expect(range("Today to the end of next month").checked).toBe(true);
    for (const other of ["Today", "Tomorrow", "Next 7 days", "Choose dates"]) {
      expect(range(other).checked).toBe(false);
    }
    expect((screen.getByLabelText("Between") as HTMLInputElement).value).toBe(
      "",
    );
    expect((screen.getByLabelText("And") as HTMLInputElement).value).toBe("");
    expect(range("1 hour").checked).toBe(true);
    expect(range("30 minutes").checked).toBe(false);
  });

  it("changes the day at once and keeps it in the address", () => {
    show({ with: "meera" });
    fireEvent.click(
      screen.getByRole("radio", { name: "Tomorrow 12 Jan, no times" }),
    );
    act(() => vi.advanceTimersByTime(0));
    expect(lastSearch().get("day")).toBe("2027-01-12");
    expect(lastSearch().getAll("with")).toEqual(["meera"]);
  });

  it("picks a length with one tap, or exact minutes in More options", () => {
    show();
    fireEvent.click(screen.getByRole("radio", { name: "2 hours" }));
    act(() => vi.runAllTimers());
    expect(lastSearch().get("min")).toBe("120");
    const minutes = screen.getByRole("spinbutton", {
      name: /exactly this many minutes/,
    });
    fireEvent.change(minutes, { target: { value: "45" } });
    act(() => vi.runAllTimers());
    expect(lastSearch().get("min")).toBe("45");
    expect(
      (screen.getByRole("radio", { name: "2 hours" }) as HTMLInputElement)
        .checked,
    ).toBe(false);
  });

  it("keeps picked people you can no longer search with until you untick them", () => {
    show({ run: "1", me: "1", with: ["meera", "ghost_user"] });
    const ghost = screen.getByRole("checkbox", { name: /@ghost_user/ });
    expect((ghost as HTMLInputElement).checked).toBe(true);
    fireEvent.click(ghost);
    act(() => vi.runAllTimers());
    expect(lastSearch().getAll("with")).toEqual(["meera"]);
  });

  it("draws the bubbles hidden from assistive technology, still without motion", () => {
    const { container } = show({ with: "meera" });
    const field = container.querySelector(".find-field");
    expect(field?.getAttribute("aria-hidden")).toBe("true");
    expect(field?.textContent).toContain("2 people picked");
  });

  it("keeps a plain submit for browsers without JavaScript", () => {
    const { container } = show();
    const form = container.querySelector("form");
    expect(form?.getAttribute("method")).toBe("get");
    expect(form?.getAttribute("action")).toBe("/find");
  });
});
