import type { DayItem, MyDay } from "@/lib/exams";
import type { FreeFriend } from "@/lib/free-now";
import { todayIn } from "@/lib/schedule-changes";

/**
 * Geometry and content of Home's Time Canvas (Task 034f, plan D6).
 *
 * The canvas is a picture of data Home already has: today's items from
 * GET /me/day and the Free Right Now answer. Nothing here invents a time.
 * A free gap in your own lane is drawn only when your day is known to be
 * complete (a confirmed semester, and confirmed exams in an exam period);
 * otherwise the lane says Unknown. Friends appear only while the Free Right
 * Now answer says they are free, from now to their own free-until.
 *
 * Minutes are counted from local midnight in the day's time zone, so a
 * boundary of 10:15 sits at exactly 615 on the axis. The functions are pure
 * so the mapping can be tested with plain numbers.
 */

export type Span = readonly [start: number, end: number];
export const DAY_MINUTES = 24 * 60;
const DEFAULT_DOMAIN: Span = [8 * 60, 20 * 60];

/** '09:30' or '09:30:00' -> 570. */
export function toMinutes(clock: string): number {
  const [h, m] = clock.split(":").map(Number);
  return h * 60 + (m || 0);
}

/** 570 -> '09:30'. 1440 is shown as '24:00'. */
export function clockText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes - h * 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** An item's span; an end at or before its start runs to midnight. */
export function itemSpan(item: Pick<DayItem, "start" | "end">): Span {
  const start = toMinutes(item.start);
  const end = toMinutes(item.end);
  return [start, end > start ? end : DAY_MINUTES];
}

/** Minutes since local midnight of `instant` in `timeZone`. */
export function minuteOfDay(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  return get("hour") * 60 + get("minute") + get("second") / 60;
}

/**
 * The visible part of the day: 08:00 to 20:00, widened to whole hours so
 * every item and the current time fit.
 */
export function domainFor(spans: readonly Span[], now: number | null): Span {
  let [start, end] = DEFAULT_DOMAIN;
  for (const [a, b] of spans) {
    start = Math.min(start, Math.floor(a / 60) * 60);
    end = Math.max(end, Math.ceil(b / 60) * 60);
  }
  if (now !== null) {
    start = Math.min(start, Math.floor(now / 60) * 60);
    end = Math.max(end, Math.ceil(now / 60) * 60);
  }
  return [Math.max(0, start), Math.min(DAY_MINUTES, end)];
}

/** Where a minute sits on the axis, as a percentage. Exact, not rounded. */
export function position(minute: number, domain: Span): number {
  return ((minute - domain[0]) / (domain[1] - domain[0])) * 100;
}

/** A span's [from, to] percentages, clipped to the axis; null if outside. */
export function place(span: Span, domain: Span): Span | null {
  const start = Math.max(span[0], domain[0]);
  const end = Math.min(span[1], domain[1]);
  if (end <= start) return null;
  return [position(start, domain), position(end, domain)];
}

/** Whole-hour ticks inside the axis. */
export function ticks(domain: Span): number[] {
  const out: number[] = [];
  for (let m = Math.ceil(domain[0] / 60) * 60; m <= domain[1]; m += 60)
    out.push(m);
  return out;
}

// --- Content --------------------------------------------------------------

export type Mark =
  | {
      kind: "class" | "exam" | "busy_block";
      span: Span;
      label: string;
      /** Not happening today; said in words as well as drawn faded. */
      off: string | null;
    }
  | { kind: "free"; span: Span; label: string; current: boolean }
  | { kind: "unknown"; span: Span; label: string };

const OFF: Record<Exclude<DayItem["status"], "on">, string> = {
  cancelled: "Cancelled",
  holiday: "Holiday",
  replaced_by_exams: "Exam period",
};

/**
 * Whether your own free gaps can be stated. Without a confirmed semester,
 * or in an exam period whose exams aren't confirmed, a gap might be a class
 * we don't know about, so it is Unknown (AVAIL rules: unknown is never free).
 */
export function dayIsKnown(day: MyDay): boolean {
  if (day.semester_ready !== true) return false;
  if (day.exam_period && !day.exam_period.ready) return false;
  return true;
}

function label(item: DayItem): string {
  if (item.kind === "busy_block") return item.title ?? "Private";
  if (item.kind === "exam") return `Exam${item.title ? `: ${item.title}` : ""}`;
  return item.title ?? "Class";
}

/** Your lane: items, then free gaps or Unknown between them. */
export function personalMarks(
  day: MyDay,
  domain: Span,
  now: number | null,
): Mark[] {
  const items: Mark[] = day.items.map((item) => ({
    kind: item.kind,
    span: itemSpan(item),
    label: label(item),
    off: item.status === "on" ? null : OFF[item.status],
  }));
  const busy = day.items
    .filter((item) => item.status === "on")
    .map(itemSpan)
    .sort((a, b) => a[0] - b[0]);
  const between: Mark[] = [];
  const known = dayIsKnown(day);
  let cursor = domain[0];
  const gap = (start: number, end: number) => {
    if (end <= start) return;
    const span: Span = [start, end];
    between.push(
      known
        ? {
            kind: "free",
            span,
            label: "Free",
            current: now !== null && now >= start && now < end,
          }
        : { kind: "unknown", span, label: "Unknown" },
    );
  };
  for (const [a, b] of busy) {
    gap(cursor, Math.min(a, domain[1]));
    cursor = Math.max(cursor, b);
  }
  gap(cursor, domain[1]);
  return [...between, ...items];
}

export type FriendLane = {
  username: string;
  name: string;
  initials: string;
  span: Span;
  /** Words for the end of the window, e.g. 'until 11:30'. */
  until: string;
  /** Shown from an answer that could not be refreshed. */
  stale: boolean;
};

export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => [...word][0]?.toUpperCase() ?? "")
    .join("");
}

/**
 * One lane per friend the Free Right Now answer says is free: from now to
 * their free-until, ending at the edge of today when it runs past it.
 */
export function friendLanes(
  free: readonly FreeFriend[],
  nowMs: number,
  now: number,
  timeZone: string,
  stale: boolean,
): FriendLane[] {
  const today = todayIn(timeZone, new Date(nowMs));
  return free.map((friend) => {
    const untilMs = Date.parse(friend.free_until);
    const sameDay =
      friend.reason !== "horizon" &&
      todayIn(timeZone, new Date(untilMs)) === today;
    const end = sameDay ? minuteOfDay(untilMs, timeZone) : DAY_MINUTES;
    return {
      username: friend.username,
      name: friend.display_name,
      initials: initialsOf(friend.display_name),
      span: [now, Math.max(now, end)] as Span,
      until: sameDay ? `until ${clockText(Math.floor(end))}` : "beyond today",
      stale,
    };
  });
}
