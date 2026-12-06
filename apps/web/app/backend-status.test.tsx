import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BackendStatus } from "./backend-status";

const fetchMock = vi.fn<typeof fetch>();

function renderStatus() {
  render(<BackendStatus />);

  return {
    button: screen.getByRole("button", {
      name: "Check backend connection",
    }),
    status: screen.getByRole("status"),
  };
}

describe("BackendStatus", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("waits for the user to check the connection", () => {
    const { button, status } = renderStatus();

    expect(status.textContent).toBe("Connection has not been checked yet.");
    expect(button).toHaveProperty("disabled", false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows loading and ignores repeat clicks until the request succeeds", async () => {
    const { promise, resolve } = Promise.withResolvers<Response>();
    fetchMock.mockReturnValueOnce(promise);
    const { button, status } = renderStatus();

    fireEvent.click(button);
    fireEvent.click(button);

    expect(status.textContent).toBe("Checking backend connection…");
    expect(button).toHaveProperty("disabled", true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/v1\/health$/),
      expect.objectContaining({ credentials: "omit" }),
    );

    resolve(Response.json({ status: "ok" }));

    await screen.findByText("Connected to the backend.");
    expect(button).toHaveProperty("disabled", false);
  });

  it.each([
    {
      response: new Response(null, { status: 503 }),
      message: "Backend returned HTTP 503.",
    },
    {
      response: new Response("not JSON"),
      message: "Backend returned invalid JSON.",
    },
    {
      response: Response.json({ healthy: true }),
      message: "Backend returned an unexpected response.",
    },
  ])("handles $message", async ({ response, message }) => {
    fetchMock.mockResolvedValueOnce(response);
    const { button } = renderStatus();

    fireEvent.click(button);

    await screen.findByText(`${message} Try again.`);
    expect(button).toHaveProperty("disabled", false);
  });

  it("aborts a timed-out request and re-enables the button", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementationOnce(
      (_url, options) =>
        new Promise((_resolve, reject) => {
          const signal = options?.signal;
          signal?.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          });
        }),
    );
    const { button, status } = renderStatus();

    fireEvent.click(button);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });

    expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(status.textContent).toBe("Backend request timed out. Try again.");
    expect(button).toHaveProperty("disabled", false);
  });

  it("reports a network failure and succeeds on retry", async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(Response.json({ status: "ok" }));
    const { button } = renderStatus();

    fireEvent.click(button);
    await screen.findByText(
      "Could not reach the backend. Check that it is running and try again.",
    );
    expect(button).toHaveProperty("disabled", false);

    fireEvent.click(button);
    await screen.findByText("Connected to the backend.");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("aborts the active request and clears its timeout on unmount in Strict Mode", async () => {
    vi.useFakeTimers();
    const { promise, reject } = Promise.withResolvers<Response>();
    fetchMock.mockImplementationOnce((_url, options) => {
      const signal = options?.signal;
      signal?.addEventListener("abort", () => reject(signal.reason), {
        once: true,
      });
      return promise;
    });
    const { unmount } = render(
      <StrictMode>
        <BackendStatus />
      </StrictMode>,
    );
    const timersBeforeRequest = vi.getTimerCount();

    fireEvent.click(
      screen.getByRole("button", { name: "Check backend connection" }),
    );
    const signal = fetchMock.mock.calls[0][1]?.signal;
    expect(signal?.aborted).toBe(false);
    expect(vi.getTimerCount()).toBe(timersBeforeRequest + 1);

    unmount();
    expect(signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(timersBeforeRequest);
    await act(async () => {
      await expect(promise).rejects.toHaveProperty("name", "AbortError");
    });
  });
});
