import {
  describeWindow,
  durationText,
  listNames,
  sortWindows,
  type SearchResult,
} from "@/lib/find";

/**
 * Shareable text for a search result (Task 032a, plan D1 and D12).
 *
 * The text leaves the app, so it holds only what the recipient needs:
 * confirmed free windows, the range, the minimum length, the zone and the
 * time it was made. It never holds usernames, Unknown spans, who has an
 * incomplete timetable, or anything about classes or private busy blocks.
 * Display names appear only when the requester opts in.
 */

export const MAX_SHARED_WINDOWS = 10;

function day(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(instant));
}

function stamp(instant: string, timeZone: string): string {
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(instant));
  return `${day(instant, timeZone)}, ${time}`;
}

/** The searched range as local days; its end is exclusive, so step back a minute. */
function rangeText(result: SearchResult): string {
  const first = day(result.searched.start, result.timezone);
  const last = day(
    new Date(Date.parse(result.searched.end) - 60000).toISOString(),
    result.timezone,
  );
  return first === last ? first : `${first} to ${last}`;
}

export function buildShareText(
  result: SearchResult,
  options: { includeNames: boolean },
): string {
  const windows = sortWindows(result.windows, "earliest");
  const count = result.participants.length;
  const title = `Free times for ${count === 1 ? "1 person" : `${count} people`}`;
  const who = options.includeNames
    ? ` (${listNames(result.participants.map((p) => (p.me ? "you" : p.display_name)))})`
    : "";
  const lines = [
    `${title}${who}`,
    `${rangeText(result)}, at least ${durationText(result.minimum_minutes)}. Times in ${result.timezone}.`,
    "",
    ...windows
      .slice(0, MAX_SHARED_WINDOWS)
      .map((window) => `- ${describeWindow(window, result.timezone)}`),
  ];
  if (windows.length > MAX_SHARED_WINDOWS) {
    const more = windows.length - MAX_SHARED_WINDOWS;
    lines.push(`and ${more} more ${more === 1 ? "time" : "times"} in SlotSync`);
  }
  if (result.outcome === "windows_with_incomplete_coverage") {
    lines.push("There may be more times.");
  }
  lines.push(
    "",
    `Based on SlotSync timetables at ${stamp(result.generated_at, result.timezone)}. Schedules may change. This is not an invitation.`,
  );
  return lines.join("\n");
}

export function whatsAppHref(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
