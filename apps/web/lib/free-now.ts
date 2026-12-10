import { isRecord, type ApiSchemas } from "@/lib/api";
import { call } from "@/lib/people";
import { todayIn } from "@/lib/schedule-changes";

/**
 * Free Right Now on Home (Task 031d; NOW-01 to NOW-03, AC-20, AC-21).
 *
 * The API answers "who is known free at observed_at, until when, and when
 * should I look again". Everything here that depends on time takes the
 * elapsed milliseconds since that answer arrived, measured with a monotonic
 * clock (performance.now()), so a device whose clock is wrong never shows
 * a wrong countdown (plan D9). The functions are pure so the refresh rules
 * can be tested with plain numbers.
 */

export type FreeNow = ApiSchemas["FreeNowOut"];
export type FreeFriend = ApiSchemas["FreeFriendOut"];

const REASONS = new Set(["busy", "coverage_end", "horizon"]);
const isInstant = (value: unknown): value is string =>
  typeof value === "string" && !Number.isNaN(Date.parse(value));

function parseFriend(value: unknown): FreeFriend | null {
  if (!isRecord(value)) return null;
  const { username, display_name, free_until, reason } = value;
  if (typeof username !== "string" || typeof display_name !== "string")
    return null;
  if (!isInstant(free_until) || typeof reason !== "string") return null;
  if (!REASONS.has(reason)) return null;
  return {
    username,
    display_name,
    free_until,
    reason: reason as FreeFriend["reason"],
  };
}

export function parseFreeNow(value: unknown): FreeNow | null {
  if (!isRecord(value) || !Array.isArray(value.free)) return null;
  const { observed_at, friend_count, next_check_at } = value;
  if (!isInstant(observed_at)) return null;
  if (typeof friend_count !== "number" || friend_count < 0) return null;
  if (next_check_at !== null && !isInstant(next_check_at)) return null;
  const free = value.free.map(parseFriend);
  if (free.some((f) => f === null)) return null;
  return {
    observed_at,
    friend_count,
    free: free as FreeFriend[],
    next_check_at,
  };
}

export function getFreeNow(
  api: string,
  token: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    "/api/v1/availability/now",
    parseFreeNow,
    {},
    fetchImpl,
  );
}

// --- Timing rules (plan D5, D6) ---------------------------------------------

export const PERIODIC_MS = 5 * 60_000;
export const BACKOFF_MS = [30_000, 60_000, 120_000, PERIODIC_MS];
export const STALE_LIMIT_MS = 10 * 60_000;
// Look a moment after a known change, so the server's clock has passed it.
export const AFTER_CHANGE_MS = 2_000;

/** The server's "now", estimated from its answer and the time since. */
export function serverNow(data: FreeNow, elapsedMs: number): number {
  return Date.parse(data.observed_at) + elapsedMs;
}

/**
 * Friends still free at this moment. A Free claim ends at its own
 * free-until whether or not a refresh has succeeded (NOW-03, AC-21).
 */
export function stillFree(data: FreeNow, elapsedMs: number): FreeFriend[] {
  const now = serverNow(data, elapsedMs);
  return data.free.filter((f) => Date.parse(f.free_until) > now);
}

/** Whether data this old must no longer be shown at all (plan D6). */
export function expired(sinceSuccessMs: number): boolean {
  return sinceSuccessMs >= STALE_LIMIT_MS;
}

/**
 * Milliseconds until the next refresh. After a success: at next_check_at
 * (plus a moment), but never later than the periodic check. After failures:
 * the backoff for how many have happened in a row.
 */
export function nextRefreshIn(
  data: FreeNow | null,
  elapsedMs: number,
  failures: number,
): number {
  if (failures > 0)
    return BACKOFF_MS[Math.min(failures, BACKOFF_MS.length) - 1];
  if (!data?.next_check_at) return PERIODIC_MS;
  const untilChange =
    Date.parse(data.next_check_at) -
    serverNow(data, elapsedMs) +
    AFTER_CHANGE_MS;
  return Math.max(AFTER_CHANGE_MS, Math.min(PERIODIC_MS, untilChange));
}

// --- Wording (plan D11) -----------------------------------------------------

function clock(instant: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(instant);
}

function weekday(instant: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
  }).format(instant);
}

/** "Free until 10:15", or "Free until Tue 09:00" on a later day. */
export function describeUntil(
  friend: FreeFriend,
  now: number,
  timeZone: string,
): string {
  if (friend.reason === "horizon") return "Free for at least the next 7 days";
  const until = Date.parse(friend.free_until);
  const sameDay =
    todayIn(timeZone, new Date(until)) === todayIn(timeZone, new Date(now));
  const day = sameDay ? "" : `${weekday(until, timeZone)} `;
  return `Free until ${day}${clock(until, timeZone)}`;
}

/** "15 min left", "2 h 5 min left", "less than a minute left". */
export function describeRemaining(friend: FreeFriend, now: number): string {
  const minutes = Math.floor((Date.parse(friend.free_until) - now) / 60_000);
  if (minutes < 1) return "less than a minute left";
  if (minutes < 60) return `${minutes} min left`;
  const hours = Math.floor(minutes / 60);
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    return `${days} ${days === 1 ? "day" : "days"} ${hours % 24} h left`;
  }
  return minutes % 60
    ? `${hours} h ${minutes % 60} min left`
    : `${hours} h left`;
}

/** The note for a coverage boundary: no commitment is implied (NOW-02). */
export const COVERAGE_NOTE =
  "their timetable doesn't cover the time after that";

/** The summary line, also announced to screen readers when it changes. */
export function summary(friendCount: number, freeCount: number): string {
  if (friendCount === 0) return "Add friends to see who's free right now.";
  if (freeCount === 0)
    return friendCount === 1
      ? "Your friend isn't known to be free right now."
      : `None of your ${friendCount} friends is known to be free right now.`;
  return freeCount === 1
    ? "1 friend is free right now."
    : `${freeCount} friends are free right now.`;
}
