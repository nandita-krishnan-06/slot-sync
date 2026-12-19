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

/** "India Standard Time" for Asia/Kolkata, or the zone's name. */
export function zoneName(timeZone: string, at: string): string {
  try {
    const part = new Intl.DateTimeFormat("en-IN", {
      timeZone,
      timeZoneName: "longGeneric",
    })
      .formatToParts(new Date(at))
      .find((p) => p.type === "timeZoneName")?.value;
    return part && !/^GMT/.test(part) ? part : timeZone;
  } catch {
    return timeZone;
  }
}

/**
 * The message for one time (Task 037b, requirement 4: the sheet shows the
 * exact text, names included when chosen). Names are display names, with
 * "I" for the requester, as in "Meera, Rohan and I are all free on ...".
 * Without names only the number of people is shared. Like buildShareText,
 * it carries no usernames, Unknown time or anything about classes.
 */
export function buildWindowShareText(
  result: SearchResult,
  window: SearchResult["windows"][number],
  options: { includeNames: boolean },
): string {
  const people = result.participants;
  const count = people.length;
  const withMe = people.some((p) => p.me);
  const all = count === 2 ? "both" : "all";
  let who: string;
  if (options.includeNames) {
    const others = people.filter((p) => !p.me).map((p) => p.display_name);
    who = withMe ? listNames([...others, "I"]) : listNames(others);
    who = count === 1 ? (withMe ? "I am" : `${who} is`) : `${who} are ${all}`;
  } else if (count === 1) {
    who = withMe ? "I am" : "1 person is";
  } else {
    who = withMe ? `${count} of us are ${all}` : `${count} people are ${all}`;
  }
  const zone = zoneName(result.timezone, window.start);
  return [
    `${who} free on ${describeWindow(window, result.timezone)} (${zone}).`,
    `Found with SlotSync at ${stamp(result.generated_at, result.timezone)}. Schedules may change. Just a time, not an invitation.`,
  ].join("\n");
}

export function whatsAppHref(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
