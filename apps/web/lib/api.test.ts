import { describe, expect, it, vi } from "vitest";
import { fetchMe } from "./api";

const API = "http://127.0.0.1:8000";
const ME = {
  id: "0b6a3f7e-8f6c-4d8e-9a51-6f0e6b1f2c3d",
  created_at: "2026-12-08T10:00:00Z",
};

function respond(status: number, body: unknown) {
  return vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
}

describe("fetchMe", () => {
  it("sends the token as a Bearer header without caching", async () => {
    const fetchImpl = respond(200, ME);
    const result = await fetchMe(API, "token-123", fetchImpl);

    expect(result).toEqual({
      ok: true,
      me: { id: ME.id, createdAt: ME.created_at },
    });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe("http://127.0.0.1:8000/api/v1/me");
    expect(init.headers.Authorization).toBe("Bearer token-123");
    expect(init.cache).toBe("no-store");
  });

  it("reports 401 as unauthorized", async () => {
    expect(
      await fetchMe(API, "t", respond(401, { detail: "Not authenticated" })),
    ).toEqual({
      ok: false,
      reason: "unauthorized",
    });
  });

  it.each([
    ["server error", respond(500, {})],
    ["malformed body", respond(200, { id: "not-a-uuid", created_at: "x" })],
    [
      "network failure",
      vi.fn().mockRejectedValue(new TypeError("fetch failed")),
    ],
  ])("reports %s as unavailable", async (_name, fetchImpl) => {
    expect(await fetchMe(API, "t", fetchImpl)).toEqual({
      ok: false,
      reason: "unavailable",
    });
  });
});
