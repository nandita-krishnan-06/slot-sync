import { describe, expect, it, vi } from "vitest";
import {
  createProfile,
  fetchMe,
  fieldErrorsFrom,
  lookupAccount,
  searchUniversities,
} from "./api";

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
      me: { id: ME.id, createdAt: ME.created_at, profile: null },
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

const PROFILE = {
  username: "asha_rao",
  display_name: "Asha Rao",
  university: { id: null, name: "Example College" },
  degree: null,
  department: null,
  graduation_year: 2027,
  created_at: "2026-12-08T10:00:00Z",
  updated_at: "2026-12-08T10:00:00Z",
};

const BODY = {
  display_name: "Asha Rao",
  username: "asha_rao",
  university_id: null,
  custom_university: "Example College",
};

describe("fetchMe with a profile", () => {
  it("returns the profile", async () => {
    const result = await fetchMe(
      API,
      "t",
      respond(200, { ...ME, profile: PROFILE }),
    );
    expect(result).toEqual({
      ok: true,
      me: { id: ME.id, createdAt: ME.created_at, profile: PROFILE },
    });
  });

  it("treats a malformed profile as unavailable", async () => {
    const result = await fetchMe(
      API,
      "t",
      respond(200, { ...ME, profile: { username: 1 } }),
    );
    expect(result).toEqual({ ok: false, reason: "unavailable" });
  });
});

describe("createProfile", () => {
  it("posts JSON with the token and returns the profile", async () => {
    const fetchImpl = respond(201, PROFILE);
    expect(await createProfile(API, "token-1", BODY, fetchImpl)).toEqual({
      ok: true,
      profile: PROFILE,
    });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe("http://127.0.0.1:8000/api/v1/me/profile");
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer token-1");
    expect(JSON.parse(init.body)).toEqual(BODY);
  });

  it("maps a taken username to the username field", async () => {
    const taken = respond(409, {
      detail: { code: "username_taken", field: "username" },
    });
    expect(await createProfile(API, "t", BODY, taken)).toEqual({
      ok: false,
      reason: "invalid",
      fieldErrors: { username: "That username is taken. Try another." },
    });
  });

  it("reports an existing profile", async () => {
    const exists = respond(409, { detail: { code: "profile_exists" } });
    expect(await createProfile(API, "t", BODY, exists)).toEqual({
      ok: false,
      reason: "exists",
    });
  });

  it("maps validation errors to fields", () => {
    expect(
      fieldErrorsFrom(422, {
        detail: [
          { loc: ["body", "username"], msg: "Value error, is reserved" },
          { loc: ["body"], msg: "Value error, choose a university" },
        ],
      }),
    ).toEqual({ username: "Is reserved", university: "Choose a university" });
  });
});

describe("searchUniversities", () => {
  it("sends the query and drops malformed entries", async () => {
    const good = {
      id: ME.id,
      name: "Example University",
      city: null,
      state: null,
    };
    const fetchImpl = respond(200, [good, { id: "x", name: 3 }]);
    expect(await searchUniversities(API, "t", "delhi", fetchImpl)).toEqual({
      ok: true,
      universities: [good],
    });
    const [url] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe(
      "http://127.0.0.1:8000/api/v1/universities?q=delhi&limit=10",
    );
  });
});

describe("lookupAccount", () => {
  const reply = (status: number, body: unknown) =>
    vi.fn(async () => new Response(JSON.stringify(body), { status }));

  it("posts the email without a token and reads the answer", async () => {
    const fetchImpl = reply(200, { exists: false });
    expect(
      await lookupAccount("http://api.test", "a@example.test", fetchImpl),
    ).toBe("missing");
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      URL,
      RequestInit,
    ];
    expect(String(url)).toBe("http://api.test/api/v1/accounts/lookup");
    expect(init.body).toBe(JSON.stringify({ email: "a@example.test" }));
    expect(JSON.stringify(init.headers)).not.toContain("Authorization");
    expect(
      await lookupAccount(
        "http://api.test",
        "a@x.test",
        reply(200, { exists: true }),
      ),
    ).toBe("exists");
  });

  it("gives unknown for rate limits, bad bodies and network errors", async () => {
    expect(
      await lookupAccount("http://api.test", "a@x.test", reply(429, {})),
    ).toBe("unknown");
    expect(
      await lookupAccount(
        "http://api.test",
        "a@x.test",
        reply(200, { exists: "no" }),
      ),
    ).toBe("unknown");
    const failing = vi.fn(async () => {
      throw new TypeError("network");
    });
    expect(await lookupAccount("http://api.test", "a@x.test", failing)).toBe(
      "unknown",
    );
  });
});
