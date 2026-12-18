import { describe, expect, it, vi } from "vitest";
import {
  deleteAccount,
  getDeletionPreview,
  parseDeletionPreview,
} from "@/lib/account";

const API = "http://127.0.0.1:8000";

function respond(status: number, body?: unknown) {
  return vi.fn().mockResolvedValue(
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
}

const PREVIEW = {
  username: "asha",
  owned_groups: [
    { id: "g1", name: "Just me", heir: null },
    {
      id: "g2",
      name: "Study circle",
      heir: { username: "ravi", display_name: "Ravi Iyer" },
    },
  ],
};

describe("parseDeletionPreview", () => {
  it("keeps groups with and without an heir", () => {
    expect(parseDeletionPreview(PREVIEW)).toEqual(PREVIEW);
  });

  it.each([
    null,
    {},
    { username: "asha" },
    { username: "asha", owned_groups: [{ id: "g1" }] },
    {
      username: "asha",
      owned_groups: [{ id: "g1", name: "x", heir: { username: 1 } }],
    },
  ])("refuses malformed bodies: %j", (body) => {
    expect(parseDeletionPreview(body)).toBeNull();
  });
});

describe("account API calls", () => {
  it("reads the preview", async () => {
    const fetchImpl = respond(200, PREVIEW);
    const result = await getDeletionPreview(API, "tok", fetchImpl);
    expect(result).toEqual({ ok: true, value: PREVIEW });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe(`${API}/api/v1/me/deletion`);
    expect(init.headers.Authorization).toBe("Bearer tok");
  });

  it("sends DELETE with the typed username", async () => {
    const fetchImpl = respond(204);
    const result = await deleteAccount(API, "tok", "asha", fetchImpl);
    expect(result).toEqual({ ok: true, value: true });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe(`${API}/api/v1/me`);
    expect(init.method).toBe("DELETE");
    expect(JSON.parse(init.body)).toEqual({ confirm_username: "asha" });
  });

  it("reports a wrong username", async () => {
    const fetchImpl = respond(422, {
      detail: { code: "confirmation_mismatch", field: "confirm_username" },
    });
    const result = await deleteAccount(API, "tok", "nope", fetchImpl);
    expect(result).toMatchObject({
      ok: false,
      reason: "rejected",
      code: "confirmation_mismatch",
    });
  });

  it("reports Auth being unavailable", async () => {
    const fetchImpl = respond(503, {
      detail: { code: "deletion_unavailable" },
    });
    const result = await deleteAccount(API, "tok", "asha", fetchImpl);
    expect(result).toEqual({ ok: false, reason: "unavailable" });
  });

  it("reports an expired session", async () => {
    const result = await deleteAccount(API, "tok", "asha", respond(401, {}));
    expect(result).toEqual({ ok: false, reason: "unauthorized" });
  });
});
