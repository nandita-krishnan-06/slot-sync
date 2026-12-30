import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import {
  AccountUnavailable,
  MAX_RETRIES,
  RETRY_MS,
} from "./account-unavailable";

/** Steps one retry at a time, so React schedules each next timer. */
async function advance(ms: number) {
  for (let left = ms; left > 0; left -= RETRY_MS) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(Math.min(RETRY_MS, left));
    });
  }
}

describe("AccountUnavailable", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    refresh.mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("says the server is waking up instead of showing an error", () => {
    render(<AccountUnavailable href="/home" />);
    expect(screen.getByRole("status").textContent).toMatch(/waking up/);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("reloads the page data every few seconds while waiting", async () => {
    render(<AccountUnavailable href="/home" />);
    expect(refresh).not.toHaveBeenCalled();
    await advance(RETRY_MS);
    expect(refresh).toHaveBeenCalledTimes(1);
    await advance(RETRY_MS * 2);
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it("falls back to the error with a Try again link after the last try", async () => {
    render(<AccountUnavailable href="/groups" linkClassName="x" />);
    await advance(RETRY_MS * MAX_RETRIES);
    expect(refresh).toHaveBeenCalledTimes(MAX_RETRIES);
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toMatch(/could not load your account/);
    const link = screen.getByRole("link", { name: "Try again" });
    expect(link.getAttribute("href")).toBe("/groups");
    expect(link.className).toBe("x");
    await advance(RETRY_MS * 3);
    expect(refresh).toHaveBeenCalledTimes(MAX_RETRIES);
  });
});
