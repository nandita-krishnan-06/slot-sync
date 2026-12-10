/**
 * Splitting search results into calendar days (Task 030e, plan D12).
 *
 * A window is one continuous stretch, and it may cross midnight (decision
 * 043). The calendar draws it as one piece per local day, every piece
 * pointing back to the same window in the list, so the two views always
 * show the same windows (AC-18). Days follow the display zone, including
 * days that daylight saving makes 23 or 25 hours long.
 */

export type Span = { start: string; end: string };

export type DayPiece = {
  /** Local date, YYYY-MM-DD. */
  date: string;
  /** Minutes after local midnight; end may be 1440. */
  startMinute: number;
  endMinute: number;
  /** The window this piece belongs to. */
  window: Span;
};

const MINUTE = 60_000;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    formatters.set(timeZone, f);
  }
  return f;
}

/** The local date and minute of the day of an instant (ms since epoch). */
export function localParts(
  ms: number,
  timeZone: string,
): { date: string; minute: number } {
  const parts = Object.fromEntries(
    formatter(timeZone)
      .formatToParts(new Date(ms))
      .map((p) => [p.type, p.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minute: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

/** The instant of the next local midnight after `ms`. */
export function nextMidnight(ms: number, timeZone: string): number {
  const { date, minute } = localParts(ms, timeZone);
  let candidate = ms - (ms % MINUTE) + (1440 - minute) * MINUTE;
  // A daylight-saving change that day makes it shorter or longer than 24
  // hours: step forward to midnight or back to it until it lands.
  for (let i = 0; i < 3; i++) {
    const at = localParts(candidate, timeZone);
    if (at.date === date) candidate += (1440 - at.minute) * MINUTE;
    else if (at.minute !== 0) candidate -= at.minute * MINUTE;
    else break;
  }
  return candidate;
}

/** One piece per local day the window touches. */
export function dayPieces(window: Span, timeZone: string): DayPiece[] {
  const end = Date.parse(window.end);
  const pieces: DayPiece[] = [];
  let cursor = Date.parse(window.start);
  while (cursor < end) {
    const { date, minute } = localParts(cursor, timeZone);
    const midnight = nextMidnight(cursor, timeZone);
    const pieceEnd = Math.min(end, midnight);
    const endMinute =
      pieceEnd === midnight ? 1440 : localParts(pieceEnd, timeZone).minute;
    pieces.push({ date, startMinute: minute, endMinute, window });
    cursor = pieceEnd;
  }
  return pieces;
}

/** Every local date in [start, end), in order. */
export function daysIn(range: Span, timeZone: string): string[] {
  const end = Date.parse(range.end);
  const days: string[] = [];
  let cursor = Date.parse(range.start);
  while (cursor < end) {
    days.push(localParts(cursor, timeZone).date);
    cursor = nextMidnight(cursor, timeZone);
  }
  return days;
}

/** Pieces of many windows grouped by local date. */
export function piecesByDay(
  windows: Span[],
  timeZone: string,
): Map<string, DayPiece[]> {
  const byDay = new Map<string, DayPiece[]>();
  for (const window of windows) {
    for (const piece of dayPieces(window, timeZone)) {
      const list = byDay.get(piece.date) ?? [];
      list.push(piece);
      byDay.set(piece.date, list);
    }
  }
  return byDay;
}

export const DAYS_PER_PAGE = 7;

export function weekPages(days: string[]): string[][] {
  const pages: string[][] = [];
  for (let i = 0; i < days.length; i += DAYS_PER_PAGE) {
    pages.push(days.slice(i, i + DAYS_PER_PAGE));
  }
  return pages;
}
