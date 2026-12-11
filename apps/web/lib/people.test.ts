import { describe, expect, it, vi } from "vitest";
import {
  acceptFriendRequest,
  blockPerson,
  cancelFriendRequest,
  listBlocked,
  listFriendRequests,
  listFriends,
  lookupPerson,
  normalizeUsername,
  parsePersonCard,
  removeFriend,
  sendFriendRequest,
  unblockPerson,
} from "./people";
import { isNoticeCode, NOTICES } from "@/app/people/notices";

const API = "http://127.0.0.1:8000";

function respond(status: number, body?: unknown) {
  return vi.fn().mockResolvedValue(
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
}

const RAVI = {
  username: "ravi_k",
  display_name: "Ravi Kumar",
  relationship: "none",
  details: null,
};

describe("normalizeUsername", () => {
  it("accepts a leading @, spaces and capitals", () => {
    expect(normalizeUsername("  @Ravi_K ")).toBe("ravi_k");
  });

  it.each(["", "ab", "1abc", "has space", "../me", "a".repeat(25), 7, null])(
    "rejects %s",
    (value) => {
      expect(normalizeUsername(value)).toBeNull();
    },
  );
});

describe("parsePersonCard", () => {
  it("rejects unknown relationship values", () => {
    expect(parsePersonCard({ ...RAVI, relationship: "admin" })).toBeNull();
  });

  it("keeps friend details and rejects malformed ones", () => {
    const details = {
      university: "IIT Bombay",
      degree: null,
      department: "CSE",
      graduation_year: 2027,
    };
    expect(parsePersonCard({ ...RAVI, details })).toEqual({ ...RAVI, details });
    expect(parsePersonCard({ ...RAVI, details: { university: 5 } })).toBeNull();
  });

  it("drops fields the UI does not use", () => {
    expect(parsePersonCard({ ...RAVI, university: "X" })).toEqual(RAVI);
  });

  it("keeps a photo URL only when one is given", () => {
    const url = "http://127.0.0.1:54321/storage/v1/object/sign/p/a.webp?t=1";
    expect(parsePersonCard({ ...RAVI, photo_url: url })).toEqual({
      ...RAVI,
      photo_url: url,
    });
    expect(parsePersonCard({ ...RAVI, photo_url: null })).toEqual(RAVI);
    expect(parsePersonCard({ ...RAVI, photo_url: 5 })).toEqual(RAVI);
  });
});

describe("people API calls", () => {
  it("looks a person up with the token and no caching", async () => {
    const fetchImpl = respond(200, RAVI);
    const result = await lookupPerson(API, "token-1", "ravi_k", fetchImpl);
    expect(result).toEqual({ ok: true, value: RAVI });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe(`${API}/api/v1/people/ravi_k`);
    expect(init.headers.Authorization).toBe("Bearer token-1");
    expect(init.cache).toBe("no-store");
  });

  it("returns the API's error code for refusals", async () => {
    const fetchImpl = respond(409, {
      detail: { code: "incoming_request_exists" },
    });
    expect(await sendFriendRequest(API, "t", "ravi_k", fetchImpl)).toEqual({
      ok: false,
      reason: "rejected",
      status: 409,
      code: "incoming_request_exists",
    });
    const [, init] = fetchImpl.mock.calls[0];
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ username: "ravi_k" });
  });

  it("treats 401 as signed out and 500 or bad bodies as unavailable", async () => {
    expect(await listFriendRequests(API, "t", respond(401, {}))).toEqual({
      ok: false,
      reason: "unauthorized",
    });
    expect(await listFriendRequests(API, "t", respond(500, {}))).toEqual({
      ok: false,
      reason: "unavailable",
    });
    expect(
      await listFriendRequests(API, "t", respond(200, { incoming: "x" })),
    ).toEqual({ ok: false, reason: "unavailable" });
  });

  it("parses request lists", async () => {
    const body = {
      incoming: [
        {
          person: { username: "asha", display_name: "Asha" },
          created_at: "2026-12-09T05:00:00Z",
        },
      ],
      outgoing: [],
    };
    expect(await listFriendRequests(API, "t", respond(200, body))).toEqual({
      ok: true,
      value: body,
    });
  });

  it("uses the right method and path for accept and cancel", async () => {
    const accept = respond(200, { ...RAVI, relationship: "friends" });
    await acceptFriendRequest(API, "t", "ravi_k", accept);
    expect(String(accept.mock.calls[0][0])).toBe(
      `${API}/api/v1/friend-requests/ravi_k/accept`,
    );
    const cancel = respond(204);
    expect(await cancelFriendRequest(API, "t", "ravi_k", cancel)).toEqual({
      ok: true,
      value: true,
    });
    expect(cancel.mock.calls[0][1].method).toBe("DELETE");
  });

  it("reports network failures as unavailable", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError("offline"));
    expect(await lookupPerson(API, "t", "ravi_k", fetchImpl)).toEqual({
      ok: false,
      reason: "unavailable",
    });
  });
});

describe("friends", () => {
  it("parses the friends list and removes with DELETE", async () => {
    const body = [
      {
        username: "asha",
        display_name: "Asha",
        friends_since: "2026-12-09T05:00:00Z",
      },
    ];
    expect(await listFriends(API, "t", respond(200, body))).toEqual({
      ok: true,
      value: body,
    });
    expect(
      await listFriends(API, "t", respond(200, [{ username: "a" }])),
    ).toEqual({ ok: false, reason: "unavailable" });
    const remove = respond(204);
    await removeFriend(API, "t", "asha", remove);
    expect(String(remove.mock.calls[0][0])).toBe(`${API}/api/v1/friends/asha`);
    expect(remove.mock.calls[0][1].method).toBe("DELETE");
  });
});

describe("blocking", () => {
  it("blocks with PUT, unblocks with DELETE and parses the list", async () => {
    const put = respond(204);
    expect(await blockPerson(API, "t", "ravi_k", put)).toEqual({
      ok: true,
      value: true,
    });
    expect(String(put.mock.calls[0][0])).toBe(`${API}/api/v1/blocks/ravi_k`);
    expect(put.mock.calls[0][1].method).toBe("PUT");
    const del = respond(404, { detail: { code: "block_not_found" } });
    expect(await unblockPerson(API, "t", "ravi_k", del)).toEqual({
      ok: false,
      reason: "rejected",
      status: 404,
      code: "block_not_found",
    });
    const body = [
      { username: "ravi_k", display_name: "Ravi", blocked_at: "2026-12-09" },
    ];
    expect(await listBlocked(API, "t", respond(200, body))).toEqual({
      ok: true,
      value: body,
    });
  });

  it("accepts the blocked relationship", () => {
    expect(parsePersonCard({ ...RAVI, relationship: "blocked" })).toEqual({
      ...RAVI,
      relationship: "blocked",
    });
  });
});

describe("notices", () => {
  it("recognises only known codes", () => {
    expect(isNoticeCode("sent")).toBe(true);
    expect(isNoticeCode("toString")).toBe(false);
    expect(isNoticeCode("<script>")).toBe(false);
  });

  it("covers every refusal code the API documents", () => {
    for (const code of [
      "already_friends",
      "request_exists",
      "incoming_request_exists",
      "pending_limit_reached",
      "request_not_found",
      "person_not_found",
      "self_request",
      "friendship_not_found",
      "you_blocked",
      "self_block",
      "block_not_found",
    ]) {
      expect(NOTICES).toHaveProperty(code);
    }
  });
});
