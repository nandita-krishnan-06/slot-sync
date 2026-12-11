import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FreeFriend, FreeNow as FreeNowData } from "@/lib/free-now";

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

import { FreeNow } from "./free-now";

const MIN = 60_000;
const ZONE = "Asia/Kolkata";
const AT_10 = "2027-01-11T04:30:00Z"; // 10:00 in Kolkata

const farah: FreeFriend = {
  username: "farah",
  display_name: "Farah",
  free_until: "2027-01-11T04:45:00Z", // 10:15
  reason: "busy",
};

function answer(overrides: Partial<FreeNowData> = {}): FreeNowData {
  return {
    observed_at: AT_10,
    friend_count: 2,
    free: [farah],
    next_check_at: "2027-01-11T04:45:00Z",
    ...overrides,
  };
}

const ok = (body: FreeNowData) =>
  Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
const failing = () => Promise.reject(new TypeError("offline"));

let t = 0;
const clock = () => t;

async function advance(ms: number) {
  await act(async () => {
    t += ms;
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => state,
  });
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

function show(initial: FreeNowData | null, fetchImpl: typeof fetch) {
  return render(
    <FreeNow
      initial={initial}
      timeZone={ZONE}
      clock={clock}
      fetchImpl={fetchImpl}
    />,
  );
}

beforeEach(() => {
  t = 0;
  vi.useFakeTimers();
  router.push.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setVisibility("visible");
});

describe("FreeNow", () => {
  it("shows a free friend with free-until and time left (AC-20)", () => {
    show(answer(), vi.fn());
    expect(screen.getByTestId("free-now-summary").textContent).toContain(
      "1 friend is free right now.",
    );
    expect(
      screen.getByRole("link", { name: "Farah" }).getAttribute("href"),
    ).toBe("/people/farah");
    expect(screen.getByText("Free until 10:15 · 15 min left")).toBeTruthy();
    expect(screen.getByText(/checked at 10:00/)).toBeTruthy();
  });

  it("marks a coverage boundary without implying a commitment", () => {
    show(
      answer({
        free: [
          {
            ...farah,
            free_until: "2027-01-11T04:40:00Z",
            reason: "coverage_end",
          },
        ],
      }),
      vi.fn(),
    );
    expect(
      screen.getByText(
        "Free until 10:10 · 10 min left (their timetable doesn't cover the time after that)",
      ),
    ).toBeTruthy();
  });

  it("refreshes at the next change and replaces the list", async () => {
    const fetchImpl = vi.fn(() =>
      ok(
        answer({
          observed_at: "2027-01-11T04:45:02Z",
          free: [],
          next_check_at: null,
        }),
      ),
    ) as unknown as typeof fetch;
    show(answer({ next_check_at: "2027-01-11T04:33:00Z" }), fetchImpl);
    await advance(3 * MIN + 1_999);
    expect(fetchImpl).not.toHaveBeenCalled();
    await advance(1);
    expect(fetchImpl).toHaveBeenCalledWith(
      "/home/free-now",
      expect.objectContaining({ cache: "no-store" }),
    );
    expect(screen.getByTestId("free-now-summary").textContent).toContain(
      "None of your 2 friends is known to be free right now.",
    );
  });

  it("ends a claim at free-until while refresh fails, then recovers (AC-21)", async () => {
    let next: () => Promise<Response> = failing;
    const fetchImpl = vi.fn(() => next()) as unknown as typeof fetch;
    show(answer({ next_check_at: null }), fetchImpl);

    await advance(5 * MIN); // periodic refresh fails
    expect(screen.getByText(/Couldn't refresh/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Farah" })).toBeTruthy();

    await advance(10 * MIN); // 10:15: past free-until, still no success
    expect(screen.queryByRole("link", { name: "Farah" })).toBeNull();

    next = () =>
      ok(
        answer({
          observed_at: "2027-01-11T05:00:00Z",
          free: [{ ...farah, free_until: "2027-01-11T06:00:00Z" }],
        }),
      );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });
    expect(screen.getByText("Free until 11:30 · 1 h left")).toBeTruthy();
    expect(screen.queryByText(/Couldn't refresh/)).toBeNull();
  });

  it("hides everything after 10 minutes without a success", async () => {
    const fetchImpl = vi.fn(failing) as unknown as typeof fetch;
    show(
      answer({ free: [{ ...farah, reason: "horizon" }], next_check_at: null }),
      fetchImpl,
    );
    await advance(9 * MIN);
    expect(screen.getByRole("link", { name: "Farah" })).toBeTruthy();
    await advance(1 * MIN);
    expect(screen.queryByRole("link", { name: "Farah" })).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain(
      "We can't confirm who's free right now. Last checked at 10:00.",
    );
  });

  it("clears a friend at once when an answer leaves them out", async () => {
    const fetchImpl = vi.fn(() =>
      ok(answer({ friend_count: 1, free: [] })),
    ) as unknown as typeof fetch;
    show(answer(), fetchImpl);
    setVisibility("hidden");
    setVisibility("visible"); // return to the tab: look again
    await act(async () => {});
    expect(screen.queryByRole("link", { name: "Farah" })).toBeNull();
  });

  it("ignores an older answer that arrives after a newer one", async () => {
    let releaseOld: (r: Response) => void = () => {};
    const calls: Promise<Response>[] = [
      new Promise((resolve) => {
        releaseOld = resolve;
      }),
      ok(answer({ friend_count: 1, free: [] })),
    ];
    const fetchImpl = vi.fn(() => calls.shift()!) as unknown as typeof fetch;
    show(answer(), fetchImpl);
    setVisibility("visible"); // first request, left hanging
    setVisibility("visible"); // second request answers: Farah is gone
    await act(async () => {});
    expect(screen.queryByRole("link", { name: "Farah" })).toBeNull();
    await act(async () => {
      releaseOld(new Response(JSON.stringify(answer()), { status: 200 }));
    });
    expect(screen.queryByRole("link", { name: "Farah" })).toBeNull();
  });

  it("pauses while hidden", async () => {
    const fetchImpl = vi.fn(() => ok(answer())) as unknown as typeof fetch;
    show(answer({ next_check_at: null }), fetchImpl);
    setVisibility("hidden");
    await advance(20 * MIN);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("sends a signed-out viewer to sign in", async () => {
    const fetchImpl = vi.fn(() =>
      Promise.resolve(new Response("{}", { status: 401 })),
    ) as unknown as typeof fetch;
    show(answer({ next_check_at: null }), fetchImpl);
    await advance(5 * MIN);
    expect(router.push).toHaveBeenCalledWith("/sign-in?next=%2Fhome");
  });

  it("offers a retry when the first check failed, and People with no friends", async () => {
    const fetchImpl = vi.fn(() =>
      ok(answer({ friend_count: 0, free: [], next_check_at: null })),
    ) as unknown as typeof fetch;
    show(null, fetchImpl);
    expect(screen.getByRole("alert").textContent).toContain(
      "We couldn't check who's free right now.",
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });
    expect(screen.getByTestId("free-now-summary").textContent).toContain(
      "Add friends to see who's free right now.",
    );
    expect(
      screen.getByRole("link", { name: "Look for friends to add" }),
    ).toBeTruthy();
  });
});
