import { beforeEach, describe, expect, it, vi } from "vitest";

const supabase = vi.hoisted(() => ({
  auth: {
    getClaims: vi.fn(),
    updateUser: vi.fn(),
    reauthenticate: vi.fn(),
    resetPasswordForEmail: vi.fn(),
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => supabase,
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`REDIRECT ${to}`);
  }),
}));
vi.mock("@/lib/env", () => ({
  publicEnv: () => ({ siteUrl: "http://localhost:3000" }),
}));

import {
  changePassword,
  requestPasswordReset,
  resetPassword,
} from "./password-actions";

const NEW = "correct-horse-battery-2";

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  supabase.auth.getClaims.mockResolvedValue({
    data: { claims: { sub: "user-1" } },
  });
});

describe("changePassword", () => {
  it("checks length and confirmation before calling Supabase", async () => {
    expect(
      (await changePassword({}, form({ password: "short", confirm: "short" })))
        .error,
    ).toMatch(/at least 10/);
    expect(
      (await changePassword({}, form({ password: NEW, confirm: `${NEW}x` })))
        .error,
    ).toMatch(/don't match/);
    expect(supabase.auth.updateUser).not.toHaveBeenCalled();
  });

  it("saves the password for a signed-in user", async () => {
    supabase.auth.updateUser.mockResolvedValue({ error: null });
    expect(
      await changePassword({}, form({ password: NEW, confirm: NEW })),
    ).toEqual({ notice: "Password saved." });
    expect(supabase.auth.updateUser).toHaveBeenCalledWith({ password: NEW });
  });

  it("asks for an emailed code when Supabase requires reauthentication", async () => {
    supabase.auth.updateUser.mockResolvedValueOnce({
      error: { code: "reauthentication_needed", status: 400 },
    });
    supabase.auth.reauthenticate.mockResolvedValue({ error: null });
    const first = await changePassword(
      {},
      form({ password: NEW, confirm: NEW }),
    );
    expect(first.needsCode).toBe(true);
    expect(supabase.auth.reauthenticate).toHaveBeenCalledTimes(1);

    supabase.auth.updateUser.mockResolvedValueOnce({ error: null });
    const second = await changePassword(
      first,
      form({ password: NEW, confirm: NEW, code: " 123456 " }),
    );
    expect(second).toEqual({ notice: "Password saved." });
    expect(supabase.auth.updateUser).toHaveBeenLastCalledWith({
      password: NEW,
      nonce: "123456",
    });
  });

  it("keeps asking for the code when it is wrong", async () => {
    supabase.auth.updateUser.mockResolvedValue({
      error: { code: "reauthentication_not_valid", status: 400 },
    });
    const result = await changePassword(
      { needsCode: true },
      form({ password: NEW, confirm: NEW, code: "000000" }),
    );
    expect(result.needsCode).toBe(true);
    expect(result.error).toMatch(/wrong or has expired/);
  });

  it("sends signed-out callers to sign in", async () => {
    supabase.auth.getClaims.mockResolvedValue({ data: null });
    await expect(
      changePassword({}, form({ password: NEW, confirm: NEW })),
    ).rejects.toThrow("REDIRECT /sign-in?next=/settings/account");
    expect(supabase.auth.updateUser).not.toHaveBeenCalled();
  });
});

describe("requestPasswordReset", () => {
  it("gives the same notice whether or not the address has an account", async () => {
    supabase.auth.resetPasswordForEmail.mockResolvedValueOnce({ error: null });
    const known = await requestPasswordReset(
      {},
      form({ email: "a@example.test" }),
    );
    supabase.auth.resetPasswordForEmail.mockResolvedValueOnce({
      error: { code: "user_not_found", status: 400 },
    });
    const unknown = await requestPasswordReset(
      {},
      form({ email: "b@example.test" }),
    );
    expect(known).toEqual(unknown);
    expect(known.notice).toMatch(/If an account uses that address/);
    expect(supabase.auth.resetPasswordForEmail).toHaveBeenCalledWith(
      "a@example.test",
      { redirectTo: "http://localhost:3000/auth/recovery" },
    );
  });
});

describe("resetPassword", () => {
  it("saves and opens Home", async () => {
    supabase.auth.updateUser.mockResolvedValue({ error: null });
    await expect(
      resetPassword({}, form({ password: NEW, confirm: NEW })),
    ).rejects.toThrow("REDIRECT /home");
  });

  it("needs the session from the reset link", async () => {
    supabase.auth.getClaims.mockResolvedValue({ data: null });
    await expect(
      resetPassword({}, form({ password: NEW, confirm: NEW })),
    ).rejects.toThrow("REDIRECT /sign-in?error=link");
  });
});
