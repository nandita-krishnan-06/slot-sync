import { beforeEach, describe, expect, it, vi } from "vitest";

const supabase = vi.hoisted(() => ({
  auth: {
    signUp: vi.fn(),
    signInWithPassword: vi.fn(),
    signInWithIdToken: vi.fn(),
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => supabase,
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(() => {
    throw new Error("NEXT_REDIRECT");
  }),
}));
vi.mock("@/lib/env", () => ({
  publicEnv: () => ({ siteUrl: "http://localhost:3000" }),
}));

import { signIn, signInWithGoogleIdToken, signUp } from "./actions";

function form(email: string, password: string) {
  const data = new FormData();
  data.set("email", email);
  data.set("password", password);
  return data;
}

const PASSWORD = "correct-horse-battery-1";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("signUp", () => {
  it("gives the same notice for a new and an existing address", async () => {
    supabase.auth.signUp.mockResolvedValueOnce({ error: null });
    const created = await signUp({}, form("new@example.test", PASSWORD));

    supabase.auth.signUp.mockResolvedValueOnce({
      error: { code: "user_already_exists", status: 422 },
    });
    const existing = await signUp({}, form("taken@example.test", PASSWORD));

    expect(created.notice).toMatch(/Check your email/);
    expect(existing).toEqual(created);
  });

  it("reports rate limits and other failures without details", async () => {
    supabase.auth.signUp.mockResolvedValueOnce({
      error: { code: "over_email_send_rate_limit", status: 429 },
    });
    expect((await signUp({}, form("a@example.test", PASSWORD))).error).toMatch(
      /Too many attempts/,
    );
    supabase.auth.signUp.mockResolvedValueOnce({
      error: { code: "unexpected_failure", status: 500 },
    });
    expect((await signUp({}, form("a@example.test", PASSWORD))).error).toMatch(
      /unavailable/,
    );
    // The reason is logged for debugging, never the email address.
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain(
      "example.test",
    );
  });
});

describe("signIn", () => {
  it("uses one message for every failure and mentions Google", async () => {
    supabase.auth.signInWithPassword.mockResolvedValue({
      error: { code: "invalid_credentials", status: 400 },
    });
    const result = await signIn({}, form("a@example.test", "wrong"));
    expect(result.error).toMatch(/incorrect, or the email is not confirmed/);
    expect(result.error).toMatch(/Continue with Google/);
  });
});

describe("signInWithGoogleIdToken", () => {
  it("passes the token and raw nonce to Supabase and keeps next same-origin", async () => {
    supabase.auth.signInWithIdToken.mockResolvedValueOnce({ error: null });
    const result = await signInWithGoogleIdToken(
      "jwt",
      "raw-nonce",
      "//evil.example",
    );
    expect(supabase.auth.signInWithIdToken).toHaveBeenCalledWith({
      provider: "google",
      token: "jwt",
      nonce: "raw-nonce",
    });
    expect(result).toEqual({ ok: true, next: "/home" });
  });

  it("refuses bad input and reports Supabase failures without detail", async () => {
    expect(await signInWithGoogleIdToken(42, "n", "/home")).toEqual({
      ok: false,
    });
    supabase.auth.signInWithIdToken.mockResolvedValueOnce({
      error: { code: "bad_jwt", status: 400 },
    });
    expect(await signInWithGoogleIdToken("jwt", "n", "/people")).toEqual({
      ok: false,
    });
  });
});
