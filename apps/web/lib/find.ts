import { isRecord, request, type ApiSchemas } from "@/lib/api";
import { call } from "@/lib/people";

/**
 * Common availability search (Task 030d).
 *
 * The page address is the single source of truth for a search (plan D11):
 * the people picked, the range, the duration, the filter, the zone and the
 * chosen day all live in the query string. The server renders the result
 * for exactly that address, so a reload repeats the search, and an older
 * response can never be shown under a newer selection. Since Task 037b the
 * page changes the address as you pick (live search), and a plain submit
 * button keeps it working without JavaScript.
 */

export type SearchBody = ApiSchemas["SearchIn"];
export type SearchResult = ApiSchemas["SearchOut"];
export type SearchWindow = ApiSchemas["WindowOut"];
export type SearchPeople = ApiSchemas["SearchPeopleOut"];
export type Lane = ApiSchemas["LaneOut"];
export type Outcome = SearchResult["outcome"];
export type Preset = NonNullable<SearchBody["preset"]>;
export type Sort = "earliest" | "longest";

/** The default: every day from today to the end of next month (Task 037b). */
export const DEFAULT_PRESET: Preset = "through_next_month";
export const PRESETS: readonly { value: Preset; label: string }[] = [
  { value: "through_next_month", label: "Today to the end of next month" },
  { value: "today", label: "Today" },
  { value: "tomorrow", label: "Tomorrow" },
  { value: "next_7_days", label: "Next 7 days" },
  { value: "custom", label: "Choose dates" },
];
export const DURATIONS: readonly { value: number; label: string }[] = [
  { value: 30, label: "30 minutes" },
  { value: 60, label: "1 hour" },
  { value: 120, label: "2 hours" },
];
export const DEFAULT_MINIMUM = 60;
export const MIN_MINIMUM = 5;
export const MAX_MINIMUM = 1440;
export const MAX_PEOPLE = 50;

const OUTCOMES: readonly Outcome[] = [
  "windows",
  "windows_with_incomplete_coverage",
  "insufficient_information",
  "no_match",
];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$|^24:00$/;
const USERNAME = /^[a-z][a-z0-9_]{2,23}$/;
const ZONE = /^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)*$/;

type Params = Record<string, string | string[] | undefined>;

export type FindQuery = {
  people: string[];
  includeMe: boolean;
  preset: Preset;
  startDate: string | null;
  endDate: string | null;
  startTime: string | null;
  endTime: string | null;
  minimum: number;
  filterStart: string | null;
  filterEnd: string | null;
  timezone: string | null;
  /** The order of the full list of times (FIND-04). */
  sort: Sort;
  /** The day whose ribbons and times are shown, in the display zone. */
  day: string | null;
  /** The form was submitted, so "me" counts only when ticked. */
  run: boolean;
};

function all(value: string | string[] | undefined): string[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

function one(value: string | string[] | undefined): string | null {
  const values = all(value);
  return values.length ? values[0] : null;
}

const match = (value: string | null, pattern: RegExp) =>
  value !== null && pattern.test(value) ? value : null;

/** Reads the address. Anything malformed falls back to the default. */
export function parseFindQuery(params: Params): FindQuery {
  const run = one(params.run) === "1";
  const people: string[] = [];
  for (const raw of all(params.with).flatMap((v) => v.split(","))) {
    const name = raw.trim().toLowerCase();
    if (USERNAME.test(name) && !people.includes(name)) people.push(name);
  }
  const preset = PRESETS.some((p) => p.value === one(params.range))
    ? (one(params.range) as Preset)
    : DEFAULT_PRESET;
  // A custom duration, when given, wins over the preset list.
  const custom = Number.parseInt(one(params.minc) ?? "", 10);
  const minimum = Number.isInteger(custom)
    ? custom
    : Number.parseInt(one(params.min) ?? "", 10);
  return {
    people: people.slice(0, MAX_PEOPLE),
    // On a fresh visit you are picked; after a submit, only if ticked.
    includeMe: run ? one(params.me) === "1" : one(params.me) !== "0",
    preset,
    startDate: match(one(params.from), DATE),
    endDate: match(one(params.to), DATE),
    startTime: match(one(params.start), TIME),
    endTime: match(one(params.end), TIME),
    minimum:
      Number.isInteger(minimum) &&
      minimum >= MIN_MINIMUM &&
      minimum <= MAX_MINIMUM
        ? minimum
        : DEFAULT_MINIMUM,
    filterStart: match(one(params.fs), TIME),
    filterEnd: match(one(params.fe), TIME),
    timezone: match(one(params.tz), ZONE),
    sort: one(params.sort) === "longest" ? "longest" : "earliest",
    day: match(one(params.day), DATE),
    run,
  };
}

/** Anyone to search? You alone counts (AC-28). */
export function hasSelection(query: FindQuery): boolean {
  return query.includeMe || query.people.length > 0;
}

export function toSearchBody(
  query: FindQuery,
  lanesDay: string | null = null,
): SearchBody {
  const custom = query.preset === "custom";
  const filter =
    query.filterStart && query.filterEnd
      ? [{ start: query.filterStart, end: query.filterEnd }]
      : [];
  return {
    people: query.people,
    include_me: query.includeMe,
    preset: query.preset,
    start_date: custom ? query.startDate : null,
    end_date: custom ? (query.endDate ?? query.startDate) : null,
    start_time: custom ? query.startTime : null,
    end_time: custom ? query.endTime : null,
    timezone: query.timezone,
    minimum_minutes: query.minimum,
    time_filter: filter,
    lanes_day: lanesDay,
  };
}

/** The address for a query, for links that change one thing (a day, removals). */
export function toSearchParams(query: FindQuery): URLSearchParams {
  const params = new URLSearchParams();
  for (const person of query.people) params.append("with", person);
  params.set("me", query.includeMe ? "1" : "0");
  params.set("range", query.preset);
  if (query.preset === "custom") {
    if (query.startDate) params.set("from", query.startDate);
    if (query.endDate) params.set("to", query.endDate);
    if (query.startTime) params.set("start", query.startTime);
    if (query.endTime) params.set("end", query.endTime);
  }
  params.set("min", String(query.minimum));
  if (query.filterStart && query.filterEnd) {
    params.set("fs", query.filterStart);
    params.set("fe", query.filterEnd);
  }
  if (query.timezone) params.set("tz", query.timezone);
  if (query.sort !== "earliest") params.set("sort", query.sort);
  if (query.day) params.set("day", query.day);
  if (query.run) params.set("run", "1");
  return params;
}

export function findHref(query: FindQuery): string {
  return `/find?${toSearchParams(query).toString()}`;
}

// --- Responses ----------------------------------------------------------------

function parseWindow(value: unknown): SearchWindow | null {
  if (!isRecord(value)) return null;
  const { start, end } = value;
  if (typeof start !== "string" || typeof end !== "string") return null;
  if (Number.isNaN(Date.parse(start)) || Number.isNaN(Date.parse(end)))
    return null;
  return { start, end };
}

function parseWindows(value: unknown): SearchWindow[] | null {
  if (!Array.isArray(value)) return null;
  const windows = value.map(parseWindow);
  return windows.every((w) => w !== null) ? (windows as SearchWindow[]) : null;
}

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((v) => typeof v === "string");

function parseLanes(value: unknown): Lane[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  const lanes: Lane[] = [];
  for (const lane of value) {
    if (!isRecord(lane) || typeof lane.username !== "string") return null;
    const free = parseWindows(lane.free);
    const unknown = parseWindows(lane.unknown);
    if (!free || !unknown) return null;
    lanes.push({ username: lane.username, free, unknown });
  }
  return lanes;
}

export function parseSearchResult(value: unknown): SearchResult | null {
  if (!isRecord(value)) return null;
  const outcome = value.outcome as Outcome;
  if (!OUTCOMES.includes(outcome)) return null;
  const windows = parseWindows(value.windows);
  const spans = parseWindows(value.unknown_spans);
  const searched = parseWindow(value.searched);
  const lanes = parseLanes(value.lanes);
  if (!windows || !spans || !searched || !lanes) return null;
  if (!Array.isArray(value.participants)) return null;
  const participants = value.participants.filter(
    (p): p is SearchResult["participants"][number] =>
      isRecord(p) &&
      typeof p.username === "string" &&
      typeof p.display_name === "string",
  );
  if (participants.length !== value.participants.length) return null;
  if (!isStrings(value.unknown_participants)) return null;
  if (typeof value.timezone !== "string") return null;
  if (typeof value.unknown_present !== "boolean") return null;
  if (typeof value.minimum_minutes !== "number") return null;
  if (typeof value.generated_at !== "string") return null;
  return {
    outcome,
    unknown_present: value.unknown_present,
    windows,
    participants: participants.map((p) => ({
      username: p.username,
      display_name: p.display_name,
      me: p.me === true,
    })),
    unknown_participants: value.unknown_participants,
    unknown_spans: spans,
    searched,
    timezone: value.timezone,
    minimum_minutes: value.minimum_minutes,
    time_filter: Array.isArray(value.time_filter)
      ? (value.time_filter as SearchResult["time_filter"])
      : [],
    generated_at: value.generated_at,
    lanes_day:
      typeof value.lanes_day === "string" && DATE.test(value.lanes_day)
        ? value.lanes_day
        : null,
    lanes,
  };
}

export function parseSearchPeople(value: unknown): SearchPeople | null {
  if (!isRecord(value) || !isRecord(value.me)) return null;
  const { me, timezone, people, groups } = value;
  if (typeof me.username !== "string" || typeof me.display_name !== "string")
    return null;
  if (typeof timezone !== "string") return null;
  if (!Array.isArray(people) || !Array.isArray(groups)) return null;
  const okPeople = people.every(
    (p) =>
      isRecord(p) &&
      typeof p.username === "string" &&
      typeof p.display_name === "string" &&
      typeof p.friend === "boolean" &&
      isStrings(p.group_ids),
  );
  const okGroups = groups.every(
    (g) =>
      isRecord(g) &&
      typeof g.id === "string" &&
      typeof g.name === "string" &&
      isStrings(g.members),
  );
  if (!okPeople || !okGroups) return null;
  return {
    me: { username: me.username, display_name: me.display_name, me: true },
    timezone,
    people: people as SearchPeople["people"],
    groups: groups as SearchPeople["groups"],
  };
}

export type SearchOutcome =
  | { ok: true; value: SearchResult }
  | { ok: false; reason: "denied"; usernames: string[] }
  | { ok: false; reason: "invalid"; code: string }
  | { ok: false; reason: "rate_limited"; retryAfter: number }
  | { ok: false; reason: "unauthorized" | "unavailable" };

export async function searchAvailability(
  api: string,
  token: string,
  body: SearchBody,
  fetchImpl: typeof fetch = fetch,
): Promise<SearchOutcome> {
  let response: Response;
  try {
    response = await request(
      api,
      "/api/v1/availability/search",
      token,
      fetchImpl,
      {
        method: "POST",
        body,
      },
    );
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  if (response.status === 401) return { ok: false, reason: "unauthorized" };
  if (response.status === 429) {
    const seconds = Number.parseInt(
      response.headers.get("Retry-After") ?? "",
      10,
    );
    return {
      ok: false,
      reason: "rate_limited",
      retryAfter: Number.isFinite(seconds) && seconds > 0 ? seconds : 60,
    };
  }
  const data: unknown = await response.json().catch(() => null);
  const detail = isRecord(data) ? data.detail : undefined;
  if (response.status === 403 && isRecord(detail)) {
    if (
      detail.code === "participants_unavailable" &&
      isStrings(detail.usernames)
    )
      return { ok: false, reason: "denied", usernames: detail.usernames };
    return { ok: false, reason: "unavailable" };
  }
  if (response.status === 422) {
    const code =
      isRecord(detail) && typeof detail.code === "string"
        ? detail.code
        : "invalid";
    return { ok: false, reason: "invalid", code };
  }
  if (!response.ok) return { ok: false, reason: "unavailable" };
  const value = parseSearchResult(data);
  return value ? { ok: true, value } : { ok: false, reason: "unavailable" };
}

export function getSearchPeople(
  api: string,
  token: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    "/api/v1/availability/people",
    parseSearchPeople,
    {},
    fetchImpl,
  );
}

// --- Presentation ---------------------------------------------------------------

export const INVALID_MESSAGES: Record<string, string> = {
  empty_selection: "Pick at least one person, or include yourself.",
  range_in_past: "Those dates have already passed. Pick dates from today on.",
  range_too_long: "Search at most 62 days at a time.",
  invalid_range:
    "Choose a start date and an end date, with the end after the start.",
  invalid_timezone: "Choose a time zone from the list.",
  invalid_time_filter:
    "The time of day needs different start and end times, such as 09:00 to 18:00.",
  invalid:
    "Something in the search isn't valid. Check the fields and try again.",
};

export function durationText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  if (rest === 0) return hours === 1 ? "1 hour" : `${hours} hours`;
  return `${hours} h ${rest} min`;
}

export function windowMinutes(window: SearchWindow): number {
  return Math.round(
    (Date.parse(window.end) - Date.parse(window.start)) / 60000,
  );
}

function parts(instant: string, timeZone: string) {
  const date = new Date(instant);
  const day = new Intl.DateTimeFormat("en-IN", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(date);
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
  return { day, time };
}

/**
 * "Mon, 11 Jan, 11:00 to 12:00" in the display zone, naming the end's day
 * too when a window crosses midnight. An end at midnight reads as 24:00 on
 * the start's day.
 */
export function describeWindow(window: SearchWindow, timeZone: string): string {
  const start = parts(window.start, timeZone);
  const end = parts(window.end, timeZone);
  const lastMinute = parts(
    new Date(Date.parse(window.end) - 60000).toISOString(),
    timeZone,
  );
  if (end.day === start.day)
    return `${start.day}, ${start.time} to ${end.time}`;
  if (end.time === "00:00" && lastMinute.day === start.day)
    return `${start.day}, ${start.time} to 24:00`;
  return `${start.day}, ${start.time} to ${end.day}, ${end.time}`;
}

export function sortWindows(
  windows: SearchWindow[],
  sort: Sort,
): SearchWindow[] {
  const copy = [...windows];
  if (sort === "longest") {
    copy.sort(
      (a, b) =>
        windowMinutes(b) - windowMinutes(a) ||
        Date.parse(a.start) - Date.parse(b.start),
    );
  } else {
    copy.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  }
  return copy;
}

/** Display names for usernames, in the order given; "you" for the requester. */
export function names(result: SearchResult, usernames: string[]): string[] {
  return usernames.map((username) => {
    const person = result.participants.find((p) => p.username === username);
    if (!person) return username;
    return person.me ? "you" : person.display_name;
  });
}

export function listNames(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}
