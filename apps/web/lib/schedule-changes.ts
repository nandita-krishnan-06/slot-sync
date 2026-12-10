import { isRecord, type ApiSchemas } from "@/lib/api";
import { call } from "@/lib/people";
import { normalizeSemesterId, toMinutes } from "@/lib/timetable";

/**
 * Date-specific changes to the owner's schedule (milestone 12): class
 * cancellations and personal holidays on a semester (Task 029b), and private
 * busy blocks on the person (Task 029d). All of these are the owner's own;
 * the API never shows them to anyone else.
 */

export type Cancellation = ApiSchemas["CancellationOut"];
export type Holiday = ApiSchemas["HolidayOut"];
export type HolidayInput = ApiSchemas["HolidayIn"];
export type BusyBlock = ApiSchemas["BusyBlockOut"];
export type BusyBlockInput = ApiSchemas["BusyBlockIn"];

/** The same limits the API applies, so forms can explain them up front. */
export const HOLIDAY_MAX_DAYS = 60;
export const LABEL_MAX = 80;
export const BLOCK_MAX_DAYS = 31;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A calendar date as the API sends it ('2027-01-11'), or null. */
export function normalizeDate(raw: unknown): string | null {
  if (typeof raw !== "string" || !DATE.test(raw)) return null;
  const parsed = new Date(`${raw}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== raw
    ? null
    : raw;
}

/** ISO weekday (1 = Monday) of a 'YYYY-MM-DD' date. */
export function isoWeekday(day: string): number {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

/** Whole days from `first` to `last` ('2027-01-11' to '2027-01-12' is 1). */
export function daysBetween(first: string, last: string): number {
  const ms =
    new Date(`${last}T00:00:00Z`).getTime() -
    new Date(`${first}T00:00:00Z`).getTime();
  return Math.round(ms / 86_400_000);
}

/** Today's date in an IANA zone, as 'YYYY-MM-DD'. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** '2027-01-11' -> 'Mon 11 Jan 2027', independent of the server's zone. */
export function formatDay(day: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${day}T00:00:00Z`));
}

/** Holidays as 'Mon 11 Jan 2027' or 'Mon 11 Jan 2027 to Fri 15 Jan 2027'. */
export function describeDays(first: string, last: string): string {
  return first === last
    ? formatDay(first)
    : `${formatDay(first)} to ${formatDay(last)}`;
}

/** 'Mon 11 Jan 2027, 14:00 to 16:00' or across days with both dates. */
export function describeBlock(block: BusyBlock): string {
  const start = formatDay(block.start_date);
  return block.start_date === block.end_date
    ? `${start}, ${block.start} to ${block.end}`
    : `${start}, ${block.start} to ${formatDay(block.end_date)}, ${block.end}`;
}

/** Upcoming (not yet ended) first by start, then past ones, newest first. */
export function splitBlocks(blocks: readonly BusyBlock[], now: Date) {
  const at = (iso: string) => new Date(iso).getTime();
  const upcoming = blocks
    .filter((b) => at(b.ends_at) > now.getTime())
    .sort((a, b) => at(a.starts_at) - at(b.starts_at));
  const past = blocks
    .filter((b) => at(b.ends_at) <= now.getTime())
    .sort((a, b) => at(b.starts_at) - at(a.starts_at));
  return { upcoming, past };
}

// --- Response checks -----------------------------------------------------

function listOf<T>(parse: (value: unknown) => T | null) {
  return (value: unknown): T[] | null => {
    if (!Array.isArray(value)) return null;
    const items: T[] = [];
    for (const item of value) {
      const parsed = parse(item);
      if (parsed === null) return null;
      items.push(parsed);
    }
    return items;
  };
}

function parseCancellation(value: unknown): Cancellation | null {
  if (!isRecord(value)) return null;
  const classId = normalizeSemesterId(value.class_id);
  const day = normalizeDate(value.date);
  return classId && day ? { class_id: classId, date: day } : null;
}

export function parseHoliday(value: unknown): Holiday | null {
  if (!isRecord(value)) return null;
  const id = normalizeSemesterId(value.id);
  const first = normalizeDate(value.first_day);
  const last = normalizeDate(value.last_day);
  const { label } = value;
  if (!id || !first || !last) return null;
  if (label !== null && typeof label !== "string") return null;
  return { id, first_day: first, last_day: last, label };
}

export function parseBusyBlock(value: unknown): BusyBlock | null {
  if (!isRecord(value)) return null;
  const id = normalizeSemesterId(value.id);
  const startDate = normalizeDate(value.start_date);
  const endDate = normalizeDate(value.end_date);
  const { start, end, timezone, starts_at, ends_at, label } = value;
  if (!id || !startDate || !endDate) return null;
  if (typeof start !== "string" || toMinutes(start) === null) return null;
  if (typeof end !== "string" || toMinutes(end) === null) return null;
  if (typeof timezone !== "string") return null;
  if (typeof starts_at !== "string" || typeof ends_at !== "string") return null;
  if (label !== null && typeof label !== "string") return null;
  return {
    id,
    start_date: startDate,
    start,
    end_date: endDate,
    end,
    timezone,
    starts_at,
    ends_at,
    label,
  };
}

// --- API calls -----------------------------------------------------------

const none = () => true as const;
const semesterPath = (id: string) =>
  `/api/v1/me/semesters/${encodeURIComponent(id)}`;

export function listCancellations(
  api: string,
  token: string,
  semesterId: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `${semesterPath(semesterId)}/cancellations`,
    listOf(parseCancellation),
    {},
    fetchImpl,
  );
}

function cancellationPath(semesterId: string, classId: string, day: string) {
  return `${semesterPath(semesterId)}/cancellations/${encodeURIComponent(classId)}/${encodeURIComponent(day)}`;
}

export function cancelClass(
  api: string,
  token: string,
  semesterId: string,
  classId: string,
  day: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    cancellationPath(semesterId, classId, day),
    none,
    { method: "PUT" },
    fetchImpl,
  );
}

export function restoreClass(
  api: string,
  token: string,
  semesterId: string,
  classId: string,
  day: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    cancellationPath(semesterId, classId, day),
    none,
    { method: "DELETE" },
    fetchImpl,
  );
}

export function listHolidays(
  api: string,
  token: string,
  semesterId: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `${semesterPath(semesterId)}/holidays`,
    listOf(parseHoliday),
    {},
    fetchImpl,
  );
}

export function addHoliday(
  api: string,
  token: string,
  semesterId: string,
  body: HolidayInput,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `${semesterPath(semesterId)}/holidays`,
    parseHoliday,
    { method: "POST", body },
    fetchImpl,
  );
}

export function deleteHoliday(
  api: string,
  token: string,
  semesterId: string,
  holidayId: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `${semesterPath(semesterId)}/holidays/${encodeURIComponent(holidayId)}`,
    none,
    { method: "DELETE" },
    fetchImpl,
  );
}

const BLOCKS = "/api/v1/me/busy-blocks";

export function listBusyBlocks(
  api: string,
  token: string,
  fetchImpl?: typeof fetch,
) {
  return call(api, token, BLOCKS, listOf(parseBusyBlock), {}, fetchImpl);
}

export function addBusyBlock(
  api: string,
  token: string,
  body: BusyBlockInput,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    BLOCKS,
    parseBusyBlock,
    { method: "POST", body },
    fetchImpl,
  );
}

export function replaceBusyBlock(
  api: string,
  token: string,
  blockId: string,
  body: BusyBlockInput,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `${BLOCKS}/${encodeURIComponent(blockId)}`,
    parseBusyBlock,
    { method: "PUT", body },
    fetchImpl,
  );
}

export function deleteBusyBlock(
  api: string,
  token: string,
  blockId: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `${BLOCKS}/${encodeURIComponent(blockId)}`,
    none,
    { method: "DELETE" },
    fetchImpl,
  );
}
