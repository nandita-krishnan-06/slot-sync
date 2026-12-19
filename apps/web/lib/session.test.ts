import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  getClaims: vi.fn(),
  getSession: vi.fn(),
}));
const me = vi.hoisted(() => vi.fn());
vi.mock("react", async (orig) => ({
  ...(await orig<typeof import("react")>()),
  // No request scope in tests: call straight through.
  cache: <T>(fn: T) => fn,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth }),
}));
vi.mock("@/lib/env", () => ({
  publicEnv: () => ({ apiBaseUrl: "http://api.test" }),
}));
vi.mock("@/lib/api", () => ({ fetchMe: me }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`);
  }),
}));

import { requireProfileAnd } from "./session";

const PROFILE = { username: "asha" };

beforeEach(() => {
  vi.clearAllMocks();
  auth.getClaims.mockResolvedValue({ data: { claims: { sub: "u1" } } });
  auth.getSession.mockResolvedValue({
    data: { session: { access_token: "t" } },
  });
});

describe("requireProfileAnd", () => {
  it("starts the page's calls before /me answers", async () => {
    let answer: (v: unknown) => void = () => {};
    me.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const load = vi.fn(async (token: string) => `data for ${token}`);

    const pending = requireProfileAnd("/home", load);
    await vi.waitFor(() => expect(load).toHaveBeenCalledWith("t"));
    answer({ ok: true, me: { id: "u1", profile: PROFILE } });

    const result = await pending;
    expect(result.state).toBe("ready");
    expect(result.data).toBe("data for t");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("drops the data when the account can't be loaded", async () => {
    me.mockResolvedValue({ ok: false, reason: "unavailable" });
    const result = await requireProfileAnd("/home", async () => "secret");
    expect(result).toMatchObject({ state: "unavailable", data: null });
  });

  it("still redirects without a profile, and a failed early call stays quiet", async () => {
    me.mockResolvedValue({ ok: true, me: { id: "u1", profile: null } });
    await expect(
      requireProfileAnd("/home", async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("redirect:/onboarding");
  });

  it("redirects signed-out visitors without calling anything", async () => {
    auth.getClaims.mockResolvedValue({ data: null });
    const load = vi.fn();
    await expect(requireProfileAnd("/home", load)).rejects.toThrow(
      "redirect:/sign-in?next=%2Fhome",
    );
    expect(load).not.toHaveBeenCalled();
  });
});
