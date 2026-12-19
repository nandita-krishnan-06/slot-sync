import type { Lane, SearchResult, SearchWindow } from "@/lib/find";

/**
 * Day-by-day views of one search for the Find page (Task 037b): the day
 * strip, the chosen day's ribbons and its times. Pure: every function takes
 * the result and the display zone, so tests need no clock.
 *
 * Dates are local dates in the result's zone, written YYYY-MM-DD. A window
 * belongs to the day it starts on, so one crossing midnight is listed once.
 */

const MINUTE = 60_000;

const dateFormat = new Map<string, Intl.DateTimeFormat>();
function formatter(timeZone: string): Intl.DateTimeFormat {
  let format = dateFormat.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    dateFormat.set(timeZone, format);
  }
  return format;
}

function wall(instant: number, timeZone: string) {
  const parts = Object.fromEntries(
    formatter(timeZone)
      .formatToParts(new Date(instant))
      .map((part) => [part.type, part.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
    asUtc: Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
    ),
  };
}

/** The local date of an instant, YYYY-MM-DD. */
export function localDate(instant: string | number, timeZone: string): string {
  const ms = typeof instant === "number" ? instant : Date.parse(instant);
  return wall(ms, timeZone).date;
}

/** Today's date in the zone, from the clock. */
export function todayIn(timeZone: string): string {
  return localDate(Date.now(), timeZone);
}

/** The instant of local midnight starting `date` (the first instant of it). */
export function startOfDay(date: string, timeZone: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d);
  // Two passes settle the zone offset, including days that change it.
  let instant = guess;
  for (let i = 0; i < 2; i++) {
    const seen = wall(instant, timeZone);
    instant += guess - seen.asUtc;
  }
  return instant;
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

const weekday = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  timeZone: "UTC",
});
const weekdayLong = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  timeZone: "UTC",
});
const monthLong = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  timeZone: "UTC",
});
const monthShort = new Intl.DateTimeFormat("en-GB", {
  month: "short",
  timeZone: "UTC",
});

function utcDate(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

export type StripDay = {
  date: string;
  /** "Today", "Tmrw" or "Mon". */
  short: string;
  /** Day of the month. */
  n: number;
  /** "January" on the first strip day and every 1st, else null. */
  month: string | null;
  /** Windows starting this day, and their minutes. */
  count: number;
  minutes: number;
  /** "Tomorrow 19 Dec, 2 times" for screen readers. */
  label: string;
};

/** The searched local days, first to last, with each day's windows. */
export function stripDays(result: SearchResult): StripDay[] {
  const zone = result.timezone;
  const first = localDate(result.searched.start, zone);
  const last = localDate(Date.parse(result.searched.end) - MINUTE, zone);
  const today = first;
  const byDay = new Map<string, { count: number; minutes: number }>();
  for (const w of result.windows) {
    const date = localDate(w.start, zone);
    const entry = byDay.get(date) ?? { count: 0, minutes: 0 };
    entry.count += 1;
    entry.minutes += (Date.parse(w.end) - Date.parse(w.start)) / MINUTE;
    byDay.set(date, entry);
  }
  const days: StripDay[] = [];
  for (let date = first; date <= last && days.length < 70; ) {
    const d = utcDate(date);
    const n = d.getUTCDate();
    const { count, minutes } = byDay.get(date) ?? { count: 0, minutes: 0 };
    const name =
      date === today ? "Today" : date === addDays(today, 1) ? "Tomorrow" : "";
    const times =
      count === 0 ? "no times" : count === 1 ? "1 time" : `${count} times`;
    days.push({
      date,
      short:
        date === today
          ? "Today"
          : date === addDays(today, 1)
            ? "Tmrw"
            : weekday.format(d),
      n,
      month: days.length === 0 || n === 1 ? monthLong.format(d) : null,
      count,
      minutes,
      label: `${name || weekdayLong.format(d)} ${n} ${monthShort.format(d)}, ${times}`,
    });
    date = addDays(date, 1);
  }
  return days;
}

/** "Today, Friday 18 Dec", "Tomorrow, Saturday 19 Dec" or "Monday 21 Dec". */
export function dayTitle(date: string, today: string): string {
  const d = utcDate(date);
  const plain = `${weekdayLong.format(d)} ${d.getUTCDate()} ${monthShort.format(d)}`;
  if (date === today) return `Today, ${plain}`;
  if (date === addDays(today, 1)) return `Tomorrow, ${plain}`;
  return plain;
}

/** The day to show: the address's day if searched, else the first day. */
export function chosenDay(days: StripDay[], wanted: string | null): string {
  if (wanted && days.some((d) => d.date === wanted)) return wanted;
  return days[0]?.date ?? "";
}

export function windowsOn(result: SearchResult, date: string): SearchWindow[] {
  return result.windows.filter(
    (w) => localDate(w.start, result.timezone) === date,
  );
}

export type Span = { left: number; width: number };

export type DayPicture = {
  /** The hours shown, as minutes from local midnight. */
  from: number;
  to: number;
  hours: { minute: number; label: string }[];
  lanes: { username: string; free: Span[]; unknown: Span[] }[];
  /** Windows long enough, as spans with their label. */
  windows: (Span & { label: string; short: boolean })[];
  /** Times everyone is free that are shorter than asked for. */
  tooShort: Span[];
};

const DEFAULT_FROM = 8 * 60;
const DEFAULT_TO = 22 * 60;

function hhmm(minute: number): string {
  if (minute >= 24 * 60) return "24:00";
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Intersect sorted, disjoint lists of [start, end) millisecond spans. */
function intersect(a: [number, number][], b: [number, number][]) {
  const out: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const start = Math.max(a[i][0], b[j][0]);
    const end = Math.min(a[i][1], b[j][1]);
    if (start < end) out.push([start, end]);
    if (a[i][1] < b[j][1]) i++;
    else j++;
  }
  return out;
}

const toPairs = (spans: SearchWindow[]): [number, number][] =>
  spans.map((s) => [Date.parse(s.start), Date.parse(s.end)]);

/**
 * The chosen day as ribbons. Hours run 08:00 to 22:00, stretched to whole
 * hours that cover any lane time or window that day.
 */
export function dayPicture(
  result: SearchResult,
  date: string,
  lanes: Lane[],
): DayPicture {
  const zone = result.timezone;
  const dayStart = startOfDay(date, zone);
  const dayEnd = startOfDay(addDays(date, 1), zone);
  const length = (dayEnd - dayStart) / MINUTE;
  const minuteOf = (instant: number) =>
    Math.min(Math.max((instant - dayStart) / MINUTE, 0), length);

  const todays = windowsOn(result, date);
  let from = DEFAULT_FROM;
  let to = DEFAULT_TO;
  for (const w of todays) {
    from = Math.min(from, Math.floor(minuteOf(Date.parse(w.start)) / 60) * 60);
    to = Math.max(to, Math.ceil(minuteOf(Date.parse(w.end)) / 60) * 60);
  }
  to = Math.min(to, length);
  const span = to - from;
  const place = (start: number, end: number): Span | null => {
    const a = Math.max(minuteOf(start), from);
    const b = Math.min(minuteOf(end), to);
    if (b <= a) return null;
    return { left: ((a - from) / span) * 100, width: ((b - a) / span) * 100 };
  };
  const placeAll = (pairs: [number, number][]) =>
    pairs.map(([a, b]) => place(a, b)).filter((s): s is Span => s !== null);

  const hours: { minute: number; label: string }[] = [];
  for (let m = Math.ceil(from / 120) * 120; m <= to; m += 120) {
    hours.push({ minute: ((m - from) / span) * 100, label: hhmm(m) });
  }

  const windows = todays
    .map((w) => {
      const s = place(Date.parse(w.start), Date.parse(w.end));
      if (!s) return null;
      const a = Math.round(minuteOf(Date.parse(w.start)));
      const b = Math.round(minuteOf(Date.parse(w.end)));
      return { ...s, label: `${hhmm(a)}–${hhmm(b)}`, short: b - a < 120 };
    })
    .filter((w): w is Span & { label: string; short: boolean } => w !== null);

  // Shared free time too short to count. Only without a time-of-day
  // filter, which would make "too short" ambiguous.
  let tooShort: Span[] = [];
  if (lanes.length > 0 && result.time_filter.length === 0) {
    let shared = toPairs(lanes[0].free);
    for (const lane of lanes.slice(1)) {
      shared = intersect(shared, toPairs(lane.free));
    }
    const long = toPairs(todays);
    tooShort = placeAll(
      shared.filter(
        ([a, b]) =>
          b - a < result.minimum_minutes * MINUTE &&
          !long.some(([c, d]) => a < d && c < b),
      ),
    );
  }

  return {
    from,
    to,
    hours,
    lanes: lanes.map((lane) => ({
      username: lane.username,
      free: placeAll(toPairs(lane.free)),
      unknown: placeAll(toPairs(lane.unknown)),
    })),
    windows,
    tooShort,
  };
}

/** The first window of the search, for "Next time you're all free". */
export function soonest(
  result: SearchResult,
): { date: string; window: SearchWindow } | null {
  const first = [...result.windows].sort(
    (a, b) => Date.parse(a.start) - Date.parse(b.start),
  )[0];
  return first
    ? { date: localDate(first.start, result.timezone), window: first }
    : null;
}

/** "10:00–11:30" in the zone, with "24:00" for an end at midnight. */
export function timeRange(window: SearchWindow, timeZone: string): string {
  const date = localDate(window.start, timeZone);
  const start = Date.parse(window.start);
  const end = Date.parse(window.end);
  const dayStart = startOfDay(date, timeZone);
  const a = Math.round((start - dayStart) / MINUTE);
  const endDate = localDate(end - MINUTE, timeZone);
  if (endDate !== date) {
    const next = startOfDay(endDate, timeZone);
    const b = Math.round((end - next) / MINUTE);
    return `${hhmm(a)}–${hhmm(b)} next day`;
  }
  const b = Math.round((end - dayStart) / MINUTE);
  return `${hhmm(a)}–${hhmm(b)}`;
}
