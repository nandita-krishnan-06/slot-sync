import { describe, expect, it, vi } from "vitest";
import {
  countText,
  dayGroups,
  isNotificationHref,
  linkLabel,
  listNotifications,
  markAllRead,
  notificationHref,
  notificationKind,
  parseNotificationPage,
  parsePreferences,
  parseUnreadCount,
  savePreferences,
  whenText,
  type Notification,
} from "./notifications";

const API = "http://127.0.0.1:8000";
const ID = "0b9c1d1e-1234-4abc-8def-0123456789ab";
const GROUP = "5f1e2d3c-4b5a-4968-8776-655443322110";

const ITEM: Notification = {
  id: ID,
  event_type: "friend_request_received",
  created_at: "2027-01-11T04:30:00Z",
  read: false,
  text: "Riya Shah sent you a friend request.",
  link: "requests",
  username: "riya_s",
  group_id: null,
  respond: true,
};

function respond(status: number, body?: unknown) {
  return vi.fn().mockResolvedValue(
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
}

describe("parsing", () => {
  it("reads a page and its cursor", () => {
    expect(
      parseNotificationPage({ items: [ITEM], next_cursor: "abc" }),
    ).toEqual({ items: [ITEM], next_cursor: "abc" });
  });

  it("refuses an unknown event type or link kind", () => {
    expect(
      parseNotificationPage({
        items: [{ ...ITEM, event_type: "friend_became_free" }],
        next_cursor: null,
      }),
    ).toBeNull();
    expect(
      parseNotificationPage({
        items: [{ ...ITEM, link: "https://evil.example" }],
        next_cursor: null,
      }),
    ).toBeNull();
  });

  it("reads counts and preferences strictly", () => {
    expect(parseUnreadCount({ count: 3 })).toBe(3);
    expect(parseUnreadCount({ count: -1 })).toBeNull();
    expect(parseUnreadCount({ count: "3" })).toBeNull();
    const prefs = {
      friend_request_received: true,
      friend_request_accepted: false,
      group_member_removed: true,
      group_ownership_received: true,
      group_deleted: true,
    };
    expect(parsePreferences(prefs)).toEqual(prefs);
    expect(parsePreferences({ ...prefs, group_deleted: undefined })).toBeNull();
  });
});

describe("links", () => {
  it("turns link kinds into fixed in-app pages", () => {
    expect(notificationHref(ITEM)).toBe("/people#requests-heading");
    expect(notificationHref({ ...ITEM, link: "person" })).toBe(
      "/people/riya_s",
    );
    expect(notificationHref({ ...ITEM, link: "group", group_id: GROUP })).toBe(
      `/groups/${GROUP}`,
    );
    expect(notificationHref({ ...ITEM, link: null })).toBeNull();
  });

  it("never builds a link from a malformed reference", () => {
    expect(
      notificationHref({ ...ITEM, link: "person", username: "../admin" }),
    ).toBeNull();
    expect(
      notificationHref({ ...ITEM, link: "group", group_id: "//evil" }),
    ).toBeNull();
  });

  it("accepts back only the shapes it produces", () => {
    expect(isNotificationHref("/people#requests-heading")).toBe(true);
    expect(isNotificationHref("/people/riya_s")).toBe(true);
    expect(isNotificationHref(`/groups/${GROUP}`)).toBe(true);
    for (const bad of [
      "https://evil.example",
      "//evil.example",
      "/people/riya_s/../../x",
      "/settings/privacy",
      null,
    ]) {
      expect(isNotificationHref(bad)).toBe(false);
    }
  });
});

describe("wording", () => {
  it("says the count in words and caps the badge", () => {
    expect(linkLabel(0)).toBe("Notifications, none unread");
    expect(linkLabel(3)).toBe("Notifications, 3 unread");
    expect(countText(120)).toBe("99+");
    expect(linkLabel(120)).toBe("Notifications, 99+ unread");
  });

  it("describes recent times relatively", () => {
    const now = new Date("2027-01-11T05:00:00Z");
    expect(whenText("2027-01-11T04:59:40Z", now)).toBe("just now");
    expect(whenText("2027-01-11T04:30:00Z", now)).toBe("30 min ago");
    expect(whenText("2027-01-11T03:00:00Z", now)).toBe("2 hours ago");
    expect(whenText("2027-01-08T03:00:00Z", now)).toBe("8 Jan");
    expect(whenText("2026-12-30T03:00:00Z", now)).toBe("30 Dec 2026");
  });

  it("groups by day in India Standard Time, newest first", () => {
    // 05:00 UTC is 10:30 in India.
    const now = new Date("2027-01-11T05:00:00Z");
    const at = (id: string, created_at: string) =>
      ({ id, created_at }) as Notification;
    const groups = dayGroups(
      [
        at("a", "2027-01-11T04:00:00Z"),
        // 19:00 UTC on the 10th is 00:30 on the 11th in India: still today.
        at("b", "2027-01-10T19:00:00Z"),
        at("c", "2027-01-10T10:00:00Z"),
        at("d", "2027-01-07T10:00:00Z"),
      ],
      now,
    );
    expect(groups.map((g) => [g.label, g.items.map((i) => i.id)])).toEqual([
      ["Today", ["a", "b"]],
      ["Yesterday", ["c"]],
      ["Thursday, 7 Jan", ["d"]],
    ]);
    expect(dayGroups([], now)).toEqual([]);
  });

  it("picks a picture for each kind of event", () => {
    expect(notificationKind("friend_request_received")).toBe("request");
    expect(notificationKind("friend_request_accepted")).toBe("accepted");
    expect(notificationKind("group_member_removed")).toBe("group");
    expect(notificationKind("group_ownership_received")).toBe("owner");
    expect(notificationKind("group_deleted")).toBe("gone");
  });
});

describe("API calls", () => {
  it("sends the cursor and token", async () => {
    const fetchImpl = respond(200, { items: [], next_cursor: null });
    const result = await listNotifications(API, "tok", "a/b", fetchImpl);
    expect(result).toEqual({
      ok: true,
      value: { items: [], next_cursor: null },
    });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe(`${API}/api/v1/notifications?cursor=a%2Fb`);
    expect(init.headers.Authorization).toBe("Bearer tok");
  });

  it("marks all read up to a given notification", async () => {
    const fetchImpl = respond(204);
    expect(await markAllRead(API, "tok", ID, fetchImpl)).toEqual({
      ok: true,
      value: true,
    });
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({ up_to: ID });
  });

  it("reports someone else's notification as not found", async () => {
    const fetchImpl = respond(404, {
      detail: { code: "notification_not_found" },
    });
    expect(await markAllRead(API, "tok", ID, fetchImpl)).toEqual({
      ok: false,
      reason: "rejected",
      status: 404,
      code: "notification_not_found",
    });
  });

  it("saves every preference with PUT", async () => {
    const prefs = {
      friend_request_received: false,
      friend_request_accepted: true,
      group_member_removed: true,
      group_ownership_received: true,
      group_deleted: true,
    };
    const fetchImpl = respond(200, prefs);
    const result = await savePreferences(API, "tok", prefs, fetchImpl);
    expect(result).toEqual({ ok: true, value: prefs });
    expect(fetchImpl.mock.calls[0][1].method).toBe("PUT");
  });
});
