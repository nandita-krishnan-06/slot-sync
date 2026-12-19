import type { Cancellation, Holiday } from "@/lib/schedule-changes";
import { toMinutes, type TimetableClass } from "@/lib/timetable";

/**
 * Geometry and content of the Timetable screen (Task 037d): the week board
 * you tap to add or change a class, and the month you tap to add a change.
 * Pure functions, so the placement can be tested with plain numbers.
 */

export type Tab = "week" | "changes" | "exams";
export const TABS: readonly { tab: Tab; label: string }[] = [
  { tab: "week", label: "Week" },
  { tab: "changes", label: "Changes" },
  { tab: "exams", label: "Exams" },
];

export function readTab(raw: string | undefined): Tab {
  return raw === "changes" || raw === "exams" ? raw : "week";
}

/**
 * The hours the board shows: 08:00 to 18:00, widened to whole hours so
 * every class fits.
 */
export function boardHours(
  classes: readonly TimetableClass[],
): [number, number] {
  let low = 8;
  let high = 18;
  for (const c of classes) {
    const start = toMinutes(c.start);
    const end = toMinutes(c.end);
    if (start !== null) low = Math.min(low, Math.floor(start / 60));
    if (end !== null) high = Math.max(high, Math.ceil(end / 60));
  }
  return [Math.max(0, low), Math.min(24, high)];
}

/** Monday to Saturday, and Sunday too when a class meets on it. */
export function boardDays(classes: readonly TimetableClass[]): number[] {
  const days = [1, 2, 3, 4, 5, 6];
  if (classes.some((c) => c.weekday === 7)) days.push(7);
  return days;
}

/** A class's top and height as percentages of the board's hours. */
export function placeClass(
  c: Pick<TimetableClass, "start" | "end">,
  [low, high]: [number, number],
): { top: number; height: number } {
  const span = (high - low) * 60;
  const start = (toMinutes(c.start) ?? low * 60) - low * 60;
  const end = (toMinutes(c.end) ?? low * 60) - low * 60;
  return {
    top: (start / span) * 100,
    height: (Math.max(end - start, 0) / span) * 100,
  };
}

/** Colour family for a subject, the same on every visit. */
const SUBJECT_HUES = ["blue", "lavender", "coral", "sage", "sand"] as const;
export type SubjectHue = (typeof SUBJECT_HUES)[number];
export function subjectHue(subject: string): SubjectHue {
  let hash = 0;
  for (const ch of subject.trim().toLowerCase())
    hash = (hash * 31 + ch.codePointAt(0)!) >>> 0;
  return SUBJECT_HUES[hash % SUBJECT_HUES.length];
}

/** '09:00' for hour 9. */
export const hourText = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

// --- The month ------------------------------------------------------------

/** 'YYYY-MM' for a 'YYYY-MM-DD' date. */
export const monthOf = (date: string) => date.slice(0, 7);

export function readMonth(raw: string | undefined, fallback: string): string {
  return raw && /^\d{4}-(0[1-9]|1[0-2])$/.test(raw) ? raw : fallback;
}

/** The month before or after 'YYYY-MM'. */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const total = y * 12 + (m - 1) + by;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

const iso = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** ISO weekday (1 = Monday) of a calendar date. */
export function weekdayOf(date: string): number {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

export type MonthDay = {
  date: string;
  day: number;
  holiday: Holiday | null;
  cancelled: number;
};

/**
 * The days of a month with what changes on each, and how many blank cells
 * come before the 1st in a week that starts on Monday.
 */
export function monthDays(
  month: string,
  holidays: readonly Holiday[],
  cancellations: readonly Cancellation[],
): { lead: number; days: MonthDay[] } {
  const [y, m] = month.split("-").map(Number);
  const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const days: MonthDay[] = [];
  for (let d = 1; d <= length; d++) {
    const date = iso(y, m, d);
    days.push({
      date,
      day: d,
      holiday:
        holidays.find((h) => h.first_day <= date && date <= h.last_day) ?? null,
      cancelled: cancellations.filter((c) => c.date === date).length,
    });
  }
  return { lead: weekdayOf(iso(y, m, 1)) - 1, days };
}

/** "December 2026". */
export function monthTitle(month: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T12:00:00Z`));
}
