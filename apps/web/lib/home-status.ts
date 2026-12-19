import type { DayItem, MyDay } from "@/lib/exams";
import { todayIn } from "@/lib/schedule-changes";
import {
  clockText,
  dayIsKnown,
  itemSpan,
  minuteOfDay,
} from "@/lib/time-canvas";

/**
 * Home's headline (Task 037c): one sentence about right now, from the same
 * GET /me/day answer the Time Canvas draws. It never claims you are free
 * when your day isn't known to be complete (a confirmed semester, and
 * confirmed exams in an exam period): then it names what's next instead,
 * because a gap might be a class we don't know about.
 */

function label(item: DayItem): string {
  if (item.kind === "busy_block") return item.title ?? "a private commitment";
  if (item.kind === "exam")
    return item.title ? `your ${item.title} exam` : "an exam";
  return item.title ?? "class";
}

export function headline(day: MyDay | null, nowMs: number): string | null {
  if (!day || todayIn(day.timezone, new Date(nowMs)) !== day.date) return null;
  const now = Math.floor(minuteOfDay(nowMs, day.timezone));
  const on = day.items
    .filter((item) => item.status === "on")
    .map((item) => ({ item, span: itemSpan(item) }))
    .sort((a, b) => a.span[0] - b.span[0]);

  const current = on.filter(({ span }) => span[0] <= now && now < span[1]);
  if (current.length > 0) {
    // Back-to-back or overlapping items: say when the busy stretch ends.
    let end = Math.max(...current.map(({ span }) => span[1]));
    for (const { span } of on)
      if (span[0] <= end && span[1] > end) end = span[1];
    const first = current[0].item;
    const until = end >= 24 * 60 ? "midnight" : clockText(end);
    if (first.kind === "busy_block") return `Busy until ${until}`;
    return `In ${label(first)} until ${until}`;
  }

  const next = on.find(({ span }) => span[0] > now);
  if (!dayIsKnown(day)) {
    if (next) return `Next: ${label(next.item)} at ${clockText(next.span[0])}`;
    if (day.holiday) return "Holiday today";
    // Nothing on the timetable at all: there's nothing true to say yet.
    if (day.items.length === 0) return null;
    return "Nothing else on your timetable today";
  }
  if (next) return `You're free until ${clockText(next.span[0])}`;
  return day.holiday
    ? "Holiday today, you're free"
    : "You're free for the rest of today";
}

/** The current instant; a function so server components stay pure. */
export function instantNow(): number {
  return Date.now();
}

/** "Thursday 19 December" in the given zone. */
export function dateLine(nowMs: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
  })
    .format(nowMs)
    .replace(",", "");
}
