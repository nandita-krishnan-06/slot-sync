import { describe, expect, it, vi } from "vitest";
import {
  acceptInvite,
  createGroupInvite,
  getPersonalLink,
  inviteUrl,
  listGroupInvites,
  normalizeToken,
  parseAccepted,
  parseExpiresIn,
  parseInvites,
  parseMaxUses,
  parsePersonalExpiresIn,
  parsePreview,
  previewInvite,
  replacePersonalLink,
  revokeGroupInvite,
  withdrawPersonalLink,
} from "./invites";
import { resumePath } from "./resume";

const API = "http://127.0.0.1:8000";
const GROUP = "0b5f9a1e-3c2d-4e8f-9a7b-1c2d3e4f5a6b";
const INVITE = "1c6f9a1e-3c2d-4e8f-9a7b-1c2d3e4f5a6b";
const TOKEN = "AbCdEfGhIjKlMnOpQr_-12";

function respond(status: number, body?: unknown) {
  return vi.fn().mockResolvedValue(
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
}

const LINK = {
  id: INVITE,
  token: TOKEN,
  expires_at: "2026-12-16T07:00:00Z",
  max_uses: null,
  uses: 0,
  created_at: "2026-12-09T07:00:00Z",
};

const RAVI_CARD = {
  username: "ravi_k",
  display_name: "Ravi Kumar",
  relationship: "none",
  details: null,
};

const PREVIEW = {
  kind: "group",
  group_name: "Physics lab",
  invited_by: { username: "asha_r", display_name: "Asha Rao" },
  expires_at: null,
  already_member: false,
};

describe("tokens and URLs", () => {
  it("accept only the 22-character token shape", () => {
    expect(normalizeToken(TOKEN)).toBe(TOKEN);
    for (const bad of ["", "short", `${TOKEN}x`, "../../../etc/passwd!!!", 7])
      expect(normalizeToken(bad)).toBeNull();
  });

  it("build a link on the site's own origin", () => {
    expect(inviteUrl("https://slotsync.example", TOKEN)).toBe(
      `https://slotsync.example/invite/${TOKEN}`,
    );
  });

  it("resume only invitation paths, never other redirects", () => {
    expect(resumePath(`/invite/${TOKEN}`)).toBe(`/invite/${TOKEN}`);
    for (const bad of [
      "/home",
      "//evil.example",
      "https://evil.example/invite/x",
      `/invite/${TOKEN}/../../admin`,
      undefined,
    ])
      expect(resumePath(bad)).toBeNull();
  });
});

describe("presets", () => {
  it("parse only the offered values", () => {
    expect(parseExpiresIn("7d")).toBe("7d");
    expect(parseExpiresIn("2d")).toBeNull();
    expect(parseMaxUses("none")).toBeNull();
    expect(parseMaxUses("10")).toBe(10);
    expect(parseMaxUses("7")).toBeUndefined();
    expect(parsePersonalExpiresIn("never")).toBeNull();
    expect(parsePersonalExpiresIn("30d")).toBe("30d");
    expect(parsePersonalExpiresIn("1h")).toBeUndefined();
  });
});

describe("parsers", () => {
  it("accept well-formed responses", () => {
    expect(parseInvites([LINK])).toEqual([LINK]);
    expect(parsePreview(PREVIEW)).toEqual(PREVIEW);
    expect(parsePreview({ ...PREVIEW, invited_by: null })).toMatchObject({
      invited_by: null,
    });
    expect(
      parsePreview({
        kind: "personal",
        expires_at: null,
        person: { ...RAVI_CARD },
      }),
    ).toEqual({ kind: "personal", expires_at: null, person: RAVI_CARD });
    expect(
      parseAccepted({ kind: "group", group_id: GROUP, already_member: true }),
    ).toEqual({ kind: "group", group_id: GROUP, already_member: true });
    expect(parseAccepted({ kind: "personal", person: RAVI_CARD })).toEqual({
      kind: "personal",
      person: RAVI_CARD,
    });
  });

  it("reject malformed ones, and a preview never carries a roster", () => {
    expect(parseInvites([{ ...LINK, token: "bad" }])).toBeNull();
    expect(parsePreview({ ...PREVIEW, kind: "personal" })).toBeNull();
    expect(
      parsePreview({
        kind: "personal",
        expires_at: null,
        person: { ...RAVI_CARD, relationship: "admin" },
      }),
    ).toBeNull();
    expect(
      parsePreview({ ...PREVIEW, members: [{ username: "x" }] }),
    ).not.toHaveProperty("members");
    expect(
      parseAccepted({ kind: "group", group_id: "x", already_member: true }),
    ).toBeNull();
    expect(parseAccepted({ group_id: GROUP, already_member: true })).toBeNull();
  });
});

describe("API calls", () => {
  it("send tokens in bodies, not in URLs", async () => {
    const preview = respond(200, PREVIEW);
    await previewInvite(API, "tok", TOKEN, preview);
    const [url, init] = preview.mock.calls[0];
    expect(String(url)).toBe(`${API}/api/v1/invites/preview`);
    expect(String(url)).not.toContain(TOKEN);
    expect(JSON.parse(init.body)).toEqual({ token: TOKEN });

    const accept = respond(200, {
      kind: "group",
      group_id: GROUP,
      already_member: false,
    });
    expect((await acceptInvite(API, "tok", TOKEN, accept)).ok).toBe(true);
    expect(String(accept.mock.calls[0][0])).toBe(
      `${API}/api/v1/invites/accept`,
    );
  });

  it("list, create and revoke a group's links", async () => {
    const list = respond(200, [LINK]);
    await listGroupInvites(API, "tok", GROUP, list);
    expect(String(list.mock.calls[0][0])).toBe(
      `${API}/api/v1/groups/${GROUP}/invites`,
    );

    const create = respond(201, LINK);
    await createGroupInvite(
      API,
      "tok",
      GROUP,
      { expires_in: "1d", max_uses: 10 },
      create,
    );
    expect(JSON.parse(create.mock.calls[0][1].body)).toEqual({
      expires_in: "1d",
      max_uses: 10,
    });

    const revoke = respond(204);
    await revokeGroupInvite(API, "tok", GROUP, INVITE, revoke);
    expect(revoke.mock.calls[0][1].method).toBe("DELETE");
    expect(String(revoke.mock.calls[0][0])).toBe(
      `${API}/api/v1/groups/${GROUP}/invites/${INVITE}`,
    );
  });

  it("read, replace and withdraw the personal link", async () => {
    const none = respond(200, null);
    expect(await getPersonalLink(API, "tok", none)).toEqual({
      ok: true,
      value: { link: null },
    });
    const some = respond(200, LINK);
    expect(await getPersonalLink(API, "tok", some)).toEqual({
      ok: true,
      value: { link: LINK },
    });
    const replace = respond(201, LINK);
    await replacePersonalLink(API, "tok", { expires_in: null }, replace);
    expect(String(replace.mock.calls[0][0])).toBe(`${API}/api/v1/me/invite`);
    expect(JSON.parse(replace.mock.calls[0][1].body)).toEqual({
      expires_in: null,
    });
    const withdraw = respond(204);
    await withdrawPersonalLink(API, "tok", withdraw);
    expect(withdraw.mock.calls[0][1].method).toBe("DELETE");
  });

  it("report an unusable invitation as a 404 code", async () => {
    const gone = respond(404, { detail: { code: "invite_not_valid" } });
    expect(await acceptInvite(API, "tok", TOKEN, gone)).toEqual({
      ok: false,
      reason: "rejected",
      status: 404,
      code: "invite_not_valid",
    });
  });
});
