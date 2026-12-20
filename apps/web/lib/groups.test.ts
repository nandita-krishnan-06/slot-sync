import { describe, expect, it, vi } from "vitest";
import {
  createGroup,
  deleteGroup,
  getGroup,
  leaveGroup,
  listGroups,
  normalizeGroupId,
  parseGroup,
  describeGroup,
  parseGroups,
  removeMember,
  renameGroup,
  transferOwnership,
} from "./groups";
import { isGroupNoticeCode, GROUP_NOTICES } from "@/app/groups/notices";

const API = "http://127.0.0.1:8000";
const ID = "0b5f9a1e-3c2d-4e8f-9a7b-1c2d3e4f5a6b";

function respond(status: number, body?: unknown) {
  return vi.fn().mockResolvedValue(
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
}

const SUMMARY = {
  id: ID,
  name: "Study circle",
  my_role: "owner",
  member_count: 2,
  joined_at: "2026-12-09T07:00:00Z",
  preview: [{ username: "ravi_k", display_name: "Ravi Kumar" }],
};

const DETAIL = {
  id: ID,
  name: "Study circle",
  my_role: "member",
  created_at: "2026-12-09T07:00:00Z",
  members: [
    {
      username: "asha_r",
      display_name: "Asha Rao",
      role: "owner",
      joined_at: "2026-12-09T07:00:00Z",
    },
  ],
};

describe("normalizeGroupId", () => {
  it("accepts a UUID in any case", () => {
    expect(normalizeGroupId(` ${ID.toUpperCase()} `)).toBe(ID);
  });

  it.each(["", "not-a-uuid", "../groups", `${ID}/leave`, 7, null])(
    "rejects %s",
    (value) => {
      expect(normalizeGroupId(value)).toBeNull();
    },
  );
});

describe("describeGroup", () => {
  it("counts members and says when you own the group", () => {
    expect(describeGroup({ member_count: 4, my_role: "owner" })).toBe(
      "4 members, you own it",
    );
    expect(describeGroup({ member_count: 1, my_role: "owner" })).toBe(
      "1 member, you own it",
    );
    expect(describeGroup({ member_count: 2, my_role: "member" })).toBe(
      "2 members",
    );
  });
});

describe("parsers", () => {
  it("accept well-formed responses", () => {
    expect(parseGroups([SUMMARY])).toEqual([SUMMARY]);
    expect(parseGroup(DETAIL)).toEqual(DETAIL);
  });

  it("reject unknown roles and malformed members", () => {
    expect(parseGroups([{ ...SUMMARY, my_role: "admin" }])).toBeNull();
    expect(parseGroup({ ...DETAIL, members: [{ username: 1 }] })).toBeNull();
    expect(parseGroup({ ...DETAIL, id: "x" })).toBeNull();
  });

  it("read a summary without faces as an empty preview, but reject bad faces", () => {
    const older: Record<string, unknown> = { ...SUMMARY };
    delete older.preview;
    expect(parseGroups([older])).toEqual([{ ...older, preview: [] }]);
    expect(
      parseGroups([{ ...SUMMARY, preview: [{ username: 1 }] }]),
    ).toBeNull();
    expect(parseGroups([{ ...SUMMARY, preview: "ravi_k" }])).toBeNull();
  });
});

describe("API calls", () => {
  it("list and read groups with the caller's token", async () => {
    const list = respond(200, [SUMMARY]);
    expect(await listGroups(API, "tok", list)).toEqual({
      ok: true,
      value: [SUMMARY],
    });
    const [url, init] = list.mock.calls[0];
    expect(String(url)).toBe(`${API}/api/v1/groups`);
    expect(init.headers.Authorization).toBe("Bearer tok");

    const read = respond(200, DETAIL);
    expect((await getGroup(API, "tok", ID, read)).ok).toBe(true);
    expect(String(read.mock.calls[0][0])).toBe(`${API}/api/v1/groups/${ID}`);
  });

  it("send create, rename, delete and leave to the right endpoints", async () => {
    const created = respond(201, { ...DETAIL, my_role: "owner" });
    await createGroup(API, "tok", "Study circle", created);
    expect(created.mock.calls[0][1].method).toBe("POST");
    expect(JSON.parse(created.mock.calls[0][1].body)).toEqual({
      name: "Study circle",
    });

    const renamed = respond(200, DETAIL);
    await renameGroup(API, "tok", ID, "Exam prep", renamed);
    expect(renamed.mock.calls[0][1].method).toBe("PATCH");

    const deleted = respond(204);
    expect(await deleteGroup(API, "tok", ID, deleted)).toEqual({
      ok: true,
      value: true,
    });
    expect(deleted.mock.calls[0][1].method).toBe("DELETE");

    const left = respond(204);
    await leaveGroup(API, "tok", ID, left);
    expect(String(left.mock.calls[0][0])).toBe(
      `${API}/api/v1/groups/${ID}/leave`,
    );
  });

  it("transfer ownership and remove members by username", async () => {
    const moved = respond(200, DETAIL);
    await transferOwnership(API, "tok", ID, "ravi_k", moved);
    expect(String(moved.mock.calls[0][0])).toBe(
      `${API}/api/v1/groups/${ID}/transfer`,
    );
    expect(JSON.parse(moved.mock.calls[0][1].body)).toEqual({
      username: "ravi_k",
    });

    const removed = respond(204);
    await removeMember(API, "tok", ID, "ravi_k", removed);
    expect(removed.mock.calls[0][1].method).toBe("DELETE");
    expect(String(removed.mock.calls[0][0])).toBe(
      `${API}/api/v1/groups/${ID}/members/ravi_k`,
    );
  });

  it("pass on the API's error codes", async () => {
    const missing = respond(404, { detail: { code: "group_not_found" } });
    expect(await getGroup(API, "tok", ID, missing)).toEqual({
      ok: false,
      reason: "rejected",
      status: 404,
      code: "group_not_found",
    });
    const forbidden = respond(403, { detail: { code: "owner_only" } });
    expect(await deleteGroup(API, "tok", ID, forbidden)).toMatchObject({
      status: 403,
      code: "owner_only",
    });
  });
});

describe("group notices", () => {
  it("cover every error code the group endpoints return", () => {
    for (const code of [
      "group_not_found",
      "owner_only",
      "owner_must_transfer",
      "group_limit_reached",
      "invite_limit_reached",
      "invite_not_found",
      "invite_not_valid",
      "member_not_found",
      "self_transfer",
      "self_remove",
    ]) {
      expect(isGroupNoticeCode(code)).toBe(true);
    }
    expect(isGroupNoticeCode("toString")).toBe(false);
    expect(GROUP_NOTICES.created.text("Lab")).toContain("Lab");
  });
});
