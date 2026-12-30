import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

import { NotificationsLink, REFRESH_MS } from "./notifications-link";

const count = (n: number) =>
  Promise.resolve(new Response(JSON.stringify({ count: n }), { status: 200 }));

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => state,
  });
  document.dispatchEvent(new Event("visibilitychange"));
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe("NotificationsLink", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setVisibility("visible");
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("shows the server's count in text and in its name", () => {
    render(<NotificationsLink initial={3} fetchImpl={vi.fn()} />);
    const link = screen.getByRole("link", { name: "Notifications, 3 unread" });
    expect(link.getAttribute("href")).toBe("/notifications");
    expect(screen.getByTestId("unread-count").textContent).toBe("3");
  });

  it("follows a new count from the server, such as after marking read", () => {
    const fetchImpl = vi.fn();
    const { rerender } = render(
      <NotificationsLink initial={2} fetchImpl={fetchImpl} />,
    );
    rerender(<NotificationsLink initial={0} fetchImpl={fetchImpl} />);
    expect(
      screen.getByRole("link", { name: "Notifications, none unread" }),
    ).toBeTruthy();
    // A count that could not be loaded keeps the one shown.
    rerender(<NotificationsLink initial={null} fetchImpl={fetchImpl} />);
    expect(
      screen.getByRole("link", { name: "Notifications, none unread" }),
    ).toBeTruthy();
  });

  it("shows no badge at zero, or when the count could not be loaded", () => {
    render(<NotificationsLink initial={null} fetchImpl={vi.fn()} />);
    expect(
      screen.getByRole("link", { name: "Notifications, none unread" }),
    ).toBeTruthy();
    expect(screen.queryByTestId("unread-count")).toBeNull();
  });

  it("refreshes every two minutes while visible and pauses while hidden", async () => {
    const fetchImpl = vi.fn(() => count(5));
    render(<NotificationsLink initial={1} fetchImpl={fetchImpl} />);
    await advance(REFRESH_MS - 1000);
    expect(fetchImpl).not.toHaveBeenCalled();
    await advance(1000);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("unread-count").textContent).toBe("5");

    act(() => setVisibility("hidden"));
    await advance(REFRESH_MS * 3);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("refreshes once on return to the tab", async () => {
    const fetchImpl = vi.fn(() => count(0));
    render(<NotificationsLink initial={2} fetchImpl={fetchImpl} />);
    act(() => setVisibility("hidden"));
    await act(async () => {
      setVisibility("visible");
      await Promise.resolve();
    });
    await advance(0);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("unread-count")).toBeNull();
  });

  it("keeps the last count when a refresh fails", async () => {
    const fetchImpl = vi.fn(() => Promise.reject(new TypeError("offline")));
    render(<NotificationsLink initial={4} fetchImpl={fetchImpl} />);
    await advance(REFRESH_MS);
    expect(screen.getByTestId("unread-count").textContent).toBe("4");
  });
});
