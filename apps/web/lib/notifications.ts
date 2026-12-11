import { isRecord, type ApiSchemas } from "@/lib/api";
import { normalizeGroupId } from "@/lib/groups";
import { call, normalizeUsername } from "@/lib/people";

/**
 * In-app notifications (Task 032d; NOTIF-01, AC-22).
 *
 * The API renders every notification's text against current state (plan
 * D6), so the web app shows what it is given and decides nothing about
 * disclosure. It only turns a link kind into a page address, from a fixed
 * set of shapes, so a notification can never send anyone off the site.
 */

export type Notification = ApiSchemas["NotificationOut"];
export type NotificationPage = ApiSchemas["NotificationPage"];
export type Preferences = ApiSchemas["Preferences"];
export type EventType = Notification["event_type"];

export const EVENT_TYPES: readonly EventType[] = [
  "friend_request_received",
  "friend_request_accepted",
  "group_member_removed",
  "group_ownership_received",
  "group_deleted",
];

export const PREFERENCE_LABELS: Record<EventType, string> = {
  friend_request_received: "Someone sends me a friend request",
  friend_request_accepted: "Someone accepts my friend request",
  group_member_removed: "I'm removed from a group",
  group_ownership_received: "I become the owner of a group",
  group_deleted: "A group I'm in is deleted",
};

const LINKS = ["person", "requests", "group"] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const optional = (v: unknown) => v === undefined || v === null;

export function parseNotification(value: unknown): Notification | null {
  if (!isRecord(value)) return null;
  const { id, event_type, created_at, read, text, link, username, group_id } =
    value;
  if (typeof id !== "string" || !UUID.test(id)) return null;
  if (!EVENT_TYPES.includes(event_type as EventType)) return null;
  if (typeof created_at !== "string" || typeof text !== "string") return null;
  if (typeof read !== "boolean") return null;
  if (!optional(link) && !LINKS.includes(link as (typeof LINKS)[number]))
    return null;
  if (!optional(username) && typeof username !== "string") return null;
  if (!optional(group_id) && typeof group_id !== "string") return null;
  return {
    id,
    event_type: event_type as EventType,
    created_at,
    read,
    text,
    link: (link ?? null) as Notification["link"],
    username: (username ?? null) as string | null,
    group_id: (group_id ?? null) as string | null,
    respond: value.respond === true,
  };
}

export function parseNotificationPage(value: unknown): NotificationPage | null {
  if (!isRecord(value) || !Array.isArray(value.items)) return null;
  const items: Notification[] = [];
  for (const raw of value.items) {
    const item = parseNotification(raw);
    if (!item) return null;
    items.push(item);
  }
  const cursor = value.next_cursor;
  if (cursor !== null && typeof cursor !== "string") return null;
  return { items, next_cursor: cursor };
}

export function parseUnreadCount(value: unknown): number | null {
  if (!isRecord(value)) return null;
  const { count } = value;
  return typeof count === "number" && Number.isInteger(count) && count >= 0
    ? count
    : null;
}

export function parsePreferences(value: unknown): Preferences | null {
  if (!isRecord(value)) return null;
  const prefs = {} as Preferences;
  for (const event of EVENT_TYPES) {
    if (typeof value[event] !== "boolean") return null;
    prefs[event] = value[event] as boolean;
  }
  return prefs;
}

/** The page a notification opens, or null when it links nowhere. */
export function notificationHref(item: Notification): string | null {
  if (item.link === "requests") return "/people#requests-heading";
  if (item.link === "person") {
    const username = normalizeUsername(item.username);
    return username ? `/people/${username}` : null;
  }
  if (item.link === "group") {
    const id = normalizeGroupId(item.group_id);
    return id ? `/groups/${id}` : null;
  }
  return null;
}

/**
 * Accepts only the addresses `notificationHref` can produce, for the
 * server action that marks a notification read and then opens it.
 */
export function isNotificationHref(value: unknown): value is string {
  return (
    typeof value === "string" &&
    (value === "/people#requests-heading" ||
      /^\/people\/[a-z][a-z0-9_]{2,23}$/.test(value) ||
      /^\/groups\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(
        value,
      ))
  );
}

/** "99+" past 99, so the badge never grows without bound. */
export function countText(count: number): string {
  return count > 99 ? "99+" : String(count);
}

/** The link's accessible name, which says the count in words (D11). */
export function linkLabel(count: number): string {
  if (count === 0) return "Notifications, none unread";
  return `Notifications, ${countText(count)} unread`;
}

export function whenText(instant: string, now: Date = new Date()): string {
  const date = new Date(instant);
  const minutes = Math.round((now.getTime() - date.getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  }).format(date);
}

const BASE = "/api/v1/notifications";
const none = () => true as const;

export function listNotifications(
  api: string,
  token: string,
  cursor: string | null,
  fetchImpl?: typeof fetch,
) {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
  return call(
    api,
    token,
    `${BASE}${query}`,
    parseNotificationPage,
    {},
    fetchImpl,
  );
}

export function getUnreadCount(
  api: string,
  token: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `${BASE}/unread-count`,
    parseUnreadCount,
    {},
    fetchImpl,
  );
}

export function markRead(
  api: string,
  token: string,
  id: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `${BASE}/${encodeURIComponent(id)}/read`,
    none,
    { method: "POST" },
    fetchImpl,
  );
}

export function markAllRead(
  api: string,
  token: string,
  upTo: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `${BASE}/read-all`,
    none,
    { method: "POST", body: { up_to: upTo } },
    fetchImpl,
  );
}

export function getPreferences(
  api: string,
  token: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    "/api/v1/me/notification-preferences",
    parsePreferences,
    {},
    fetchImpl,
  );
}

export function savePreferences(
  api: string,
  token: string,
  prefs: Preferences,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    "/api/v1/me/notification-preferences",
    parsePreferences,
    { method: "PUT", body: prefs },
    fetchImpl,
  );
}

export function isNotificationId(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}
