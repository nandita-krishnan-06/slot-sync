import { describe, expect, it, vi } from "vitest";
import {
  clearGroupVisibility,
  clearOverride,
  explain,
  getPrivacy,
  parsePrivacy,
  setDefaultVisibility,
  setGroupVisibility,
  setOverride,
  type PersonPrivacy,
} from "./privacy";

const API = "http://127.0.0.1:8000";

function respond(status: number, body: unknown) {
  return vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
}

const RAVI: PersonPrivacy = {
  username: "ravi_k",
  display_name: "Ravi",
  friend: true,
  shared_groups: 0,
  override: null,
  effective: "full",
  reason: "default",
};
const GROUP = {
  id: "0b5f9a1e-3c2d-4e8f-9a7b-1c2d3e4f5a6b",
  name: "Physics lab",
  visibility: null,
};
const BODY = {
  default_visibility: "full",
  photo_visibility: "friends",
  groups: [GROUP],
  people: [RAVI],
};

describe("parsePrivacy", () => {
  it("accepts a valid body", () => {
    expect(parsePrivacy(BODY)).toEqual(BODY);
  });

  it.each([
    { ...BODY, default_visibility: "everyone" },
    { ...BODY, photo_visibility: "groups" },
    { ...BODY, photo_visibility: undefined },
    { ...BODY, people: [{ ...RAVI, effective: "all" }] },
    { ...BODY, people: [{ ...RAVI, reason: "because" }] },
    { ...BODY, people: "x" },
    { ...BODY, groups: [{ ...GROUP, visibility: "all" }] },
    { ...BODY, groups: undefined },
    { ...BODY, people: [{ ...RAVI, shared_groups: "1" }] },
  ])("rejects malformed bodies", (body) => {
    expect(parsePrivacy(body)).toBeNull();
  });
});

describe("explain", () => {
  it.each([
    [
      RAVI,
      "Ravi sees your full timetable, including subjects and classrooms, because of your default.",
    ],
    [
      {
        ...RAVI,
        override: "availability",
        effective: "availability",
        reason: "override",
      },
      "Ravi sees only when you are free or busy, because you chose this for them.",
    ],
    [
      {
        ...RAVI,
        friend: false,
        override: "full",
        effective: null,
        reason: "no_relationship",
      },
      "Ravi sees nothing: you are not friends and share no groups. Your setting for them is kept but has no effect.",
    ],
    [
      {
        ...RAVI,
        friend: false,
        shared_groups: 2,
        effective: "availability",
        reason: "group",
      },
      "Ravi sees only when you are free or busy, because of the most private setting among the groups you share.",
    ],
    [
      { ...RAVI, effective: null, reason: "blocked" },
      "Ravi sees nothing: one of you has blocked the other.",
    ],
  ] as [PersonPrivacy, string][])("explains %#", (person, text) => {
    expect(explain(person)).toBe(text);
  });
});

describe("privacy API calls", () => {
  it("reads, changes the default, sets and clears overrides", async () => {
    const get = respond(200, BODY);
    expect(await getPrivacy(API, "t", get)).toEqual({ ok: true, value: BODY });
    expect(String(get.mock.calls[0][0])).toBe(`${API}/api/v1/me/privacy`);

    const patch = respond(200, BODY);
    await setDefaultVisibility(API, "t", "availability", patch);
    expect(patch.mock.calls[0][1].method).toBe("PATCH");
    expect(JSON.parse(patch.mock.calls[0][1].body)).toEqual({
      default_visibility: "availability",
    });

    const put = respond(409, { detail: { code: "no_relationship" } });
    expect(await setOverride(API, "t", "ravi_k", "full", put)).toEqual({
      ok: false,
      reason: "rejected",
      status: 409,
      code: "no_relationship",
    });
    expect(String(put.mock.calls[0][0])).toBe(
      `${API}/api/v1/me/privacy/overrides/ravi_k`,
    );

    const del = respond(200, BODY);
    await clearOverride(API, "t", "ravi_k", del);
    expect(del.mock.calls[0][1].method).toBe("DELETE");

    const group = respond(200, BODY);
    await setGroupVisibility(API, "t", GROUP.id, "availability", group);
    expect(String(group.mock.calls[0][0])).toBe(
      `${API}/api/v1/me/privacy/groups/${GROUP.id}`,
    );
    expect(JSON.parse(group.mock.calls[0][1].body)).toEqual({
      visibility: "availability",
    });
    const reset = respond(200, BODY);
    await clearGroupVisibility(API, "t", GROUP.id, reset);
    expect(reset.mock.calls[0][1].method).toBe("DELETE");
  });
});
