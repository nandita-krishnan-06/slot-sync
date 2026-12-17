import { isRecord, type ApiSchemas } from "@/lib/api";
import { call } from "@/lib/people";

export type Semester = ApiSchemas["SemesterOut"];
export type TimetableClass = ApiSchemas["ClassOut"];
export type SemesterTimetable = ApiSchemas["SemesterTimetable"];
export type MyTimetable = ApiSchemas["MyTimetable"];
export type ClassInput = ApiSchemas["ClassIn"];

/** ISO weekdays: index 0 is Monday (1). */
export const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

export const weekdayName = (weekday: number) => WEEKDAYS[weekday - 1] ?? "";

/** The same limits the API applies, so forms can explain them up front. */
export const SUBJECT_MAX = 80;
export const CLASSROOM_MAX = 60;
export const MAX_CLASSES = 100;
export const YEARS = [1, 2, 3, 4, 5, 6] as const;
export const TERMS = [1, 2, 3, 4] as const;
export const DEFAULT_TIMEZONE = "Asia/Kolkata";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HHMM = /^(?:([01]\d|2[0-3]):([0-5]\d)|24:00)$/;

/** Semester ids go into URL paths, so only a well-formed UUID is ever sent. */
export function normalizeSemesterId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const id = raw.trim().toLowerCase();
  return UUID.test(id) ? id : null;
}

/** '09:30' -> 570, '24:00' -> 1440, anything else -> null. */
export function toMinutes(value: string): number | null {
  const match = HHMM.exec(value);
  if (!match) return null;
  if (value === "24:00") return 1440;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** The editor's working copy of one class. `key` is local to the browser. */
export type DraftClass = {
  key: string;
  id: string | null;
  weekday: number;
  start: string;
  end: string;
  subject: string;
  classroom: string;
  /** Review flags on a class imported from an image or pasted text. */
  flags?: ApiSchemas["ProposedClassOut"]["flags"];
};

export function toDraft(saved: TimetableClass, key: string): DraftClass {
  return {
    key,
    id: saved.id,
    weekday: saved.weekday,
    start: saved.start,
    end: saved.end,
    subject: saved.subject,
    classroom: saved.classroom ?? "",
  };
}

/** Problems with one row, mirroring the API's validation. */
export function rowProblems(row: DraftClass): string[] {
  const problems: string[] = [];
  const start = toMinutes(row.start);
  const end = toMinutes(row.end);
  if (start === null || start === 1440) problems.push("Enter a start time.");
  if (end === null || end === 0) problems.push("Enter an end time.");
  if (start !== null && end !== null && start >= end)
    problems.push("A class must end after it starts, on the same day.");
  const subject = row.subject.trim();
  if (subject.length === 0) problems.push("Enter a subject.");
  if (subject.length > SUBJECT_MAX)
    problems.push(`Subject must be ${SUBJECT_MAX} characters or fewer.`);
  if (row.classroom.trim().length > CLASSROOM_MAX)
    problems.push(`Classroom must be ${CLASSROOM_MAX} characters or fewer.`);
  return problems;
}

/**
 * Every pair of rows on the same weekday whose half-open times intersect.
 * 10:00-11:00 and 11:00-12:00 touch but do not overlap. The API applies the
 * same rule and refuses the save; checking here lets the editor flag each
 * conflict before anything is sent.
 */
export function findOverlaps(rows: DraftClass[]): [number, number][] {
  const pairs: [number, number][] = [];
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i];
      const b = rows[j];
      const [as, ae, bs, be] = [a.start, a.end, b.start, b.end].map(toMinutes);
      if (as === null || ae === null || bs === null || be === null) continue;
      if (a.weekday === b.weekday && as < be && bs < ae) pairs.push([i, j]);
    }
  }
  return pairs;
}

/** The request body for a save, from the editor's rows. */
export function toClassInputs(rows: DraftClass[]): ClassInput[] {
  return rows.map((row) => ({
    ...(row.id ? { id: row.id } : {}),
    weekday: row.weekday,
    start: row.start,
    end: row.end,
    subject: row.subject.trim(),
    classroom: row.classroom.trim() || null,
  }));
}

/** Classes on one weekday, earliest first. */
export function classesOn(
  classes: readonly TimetableClass[],
  weekday: number,
): TimetableClass[] {
  return classes
    .filter((c) => c.weekday === weekday)
    .sort((a, b) => (toMinutes(a.start) ?? 0) - (toMinutes(b.start) ?? 0));
}

/** ISO weekday (1 = Monday) at `now` in an IANA time zone. */
export function weekdayIn(timeZone: string, now: Date): number {
  const name = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    timeZone,
  }).format(now);
  const index = WEEKDAYS.indexOf(name as (typeof WEEKDAYS)[number]);
  return index === -1 ? 1 : index + 1;
}

export type ReadinessState = "none" | "not_confirmed" | "confirmed" | "ended";

/** What Home and the timetable page say about the active semester. */
export function readinessOf(semester: Semester | null): ReadinessState {
  if (!semester) return "none";
  if (semester.status === "ended") return "ended";
  return semester.ready ? "confirmed" : "not_confirmed";
}

// --- Response checks (the API is a separate trust boundary) -------------

function parseSemester(value: unknown): Semester | null {
  if (!isRecord(value)) return null;
  const v = value as Partial<Record<keyof Semester, unknown>>;
  if (normalizeSemesterId(v.id) === null) return null;
  if (typeof v.number !== "string" || typeof v.timezone !== "string")
    return null;
  if (typeof v.year !== "number" || typeof v.term !== "number") return null;
  if (v.status !== "active" && v.status !== "ended") return null;
  if (typeof v.revision !== "number" || typeof v.version !== "number")
    return null;
  if (typeof v.ready !== "boolean" || typeof v.started_at !== "string")
    return null;
  return value as Semester;
}

function parseClass(value: unknown): TimetableClass | null {
  if (!isRecord(value)) return null;
  const { id, weekday, start, end, subject, classroom } = value;
  if (normalizeSemesterId(id) === null) return null;
  if (typeof weekday !== "number" || weekday < 1 || weekday > 7) return null;
  if (typeof start !== "string" || toMinutes(start) === null) return null;
  if (typeof end !== "string" || toMinutes(end) === null) return null;
  if (typeof subject !== "string") return null;
  if (classroom !== null && typeof classroom !== "string") return null;
  return { id: id as string, weekday, start, end, subject, classroom };
}

function parseClasses(value: unknown): TimetableClass[] | null {
  if (!Array.isArray(value)) return null;
  const classes: TimetableClass[] = [];
  for (const item of value) {
    const parsed = parseClass(item);
    if (!parsed) return null;
    classes.push(parsed);
  }
  return classes;
}

export function parseSemesterTimetable(
  value: unknown,
): SemesterTimetable | null {
  if (!isRecord(value)) return null;
  const semester = parseSemester(value.semester);
  const classes = parseClasses(value.classes);
  return semester && classes ? { semester, classes } : null;
}

export function parseMyTimetable(value: unknown): MyTimetable | null {
  if (!isRecord(value)) return null;
  const classes = parseClasses(value.classes);
  if (!classes) return null;
  if (value.semester === null) return { semester: null, classes };
  const semester = parseSemester(value.semester);
  return semester ? { semester, classes } : null;
}

function parseSemesters(value: unknown): Semester[] | null {
  if (!Array.isArray(value)) return null;
  const semesters: Semester[] = [];
  for (const item of value) {
    const parsed = parseSemester(item);
    if (!parsed) return null;
    semesters.push(parsed);
  }
  return semesters;
}

function parseStrings(value: unknown): string[] | null {
  return Array.isArray(value) && value.every((v) => typeof v === "string")
    ? value
    : null;
}

// --- API calls -----------------------------------------------------------

const none = () => true as const;
const semesterPath = (id: string) =>
  `/api/v1/me/semesters/${encodeURIComponent(id)}`;

export function getMyTimetable(
  api: string,
  token: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    "/api/v1/me/timetable",
    parseMyTimetable,
    {},
    fetchImpl,
  );
}

export function listSemesters(
  api: string,
  token: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    "/api/v1/me/semesters",
    parseSemesters,
    {},
    fetchImpl,
  );
}

export function getSemester(
  api: string,
  token: string,
  id: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    semesterPath(id),
    parseSemesterTimetable,
    {},
    fetchImpl,
  );
}

export function listTimezones(
  api: string,
  token: string,
  fetchImpl?: typeof fetch,
) {
  return call(api, token, "/api/v1/timezones", parseStrings, {}, fetchImpl);
}

export function createSemester(
  api: string,
  token: string,
  body: ApiSchemas["SemesterCreate"],
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    "/api/v1/me/semesters",
    parseSemesterTimetable,
    { method: "POST", body },
    fetchImpl,
  );
}

export function changeTimezone(
  api: string,
  token: string,
  id: string,
  body: ApiSchemas["SemesterUpdate"],
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    semesterPath(id),
    parseSemesterTimetable,
    { method: "PATCH", body },
    fetchImpl,
  );
}

export function endSemester(
  api: string,
  token: string,
  id: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `${semesterPath(id)}/end`,
    parseSemesterTimetable,
    { method: "POST" },
    fetchImpl,
  );
}

export function deleteSemester(
  api: string,
  token: string,
  id: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    semesterPath(id),
    none,
    { method: "DELETE" },
    fetchImpl,
  );
}

export function saveClasses(
  api: string,
  token: string,
  id: string,
  body: ApiSchemas["ClassesUpdate"],
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `${semesterPath(id)}/classes`,
    parseSemesterTimetable,
    { method: "PUT", body },
    fetchImpl,
  );
}

export function confirmTimetable(
  api: string,
  token: string,
  id: string,
  revision: number,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `${semesterPath(id)}/confirm`,
    parseSemesterTimetable,
    { method: "POST", body: { revision } },
    fetchImpl,
  );
}

// --- Another person's timetable (Task 026e) ------------------------------

export type PersonTimetable =
  | ApiSchemas["PersonTimetableFull"]
  | ApiSchemas["PersonTimetableAvailability"];

export function parsePersonTimetable(value: unknown): PersonTimetable | null {
  if (!isRecord(value) || !Array.isArray(value.classes)) return null;
  const { visibility, semester } = value;
  if (visibility !== "full" && visibility !== "availability") return null;
  if (semester !== null) {
    if (!isRecord(semester)) return null;
    if (typeof semester.timezone !== "string") return null;
    if (typeof semester.ready !== "boolean") return null;
    if (visibility === "full" && typeof semester.number !== "string")
      return null;
  }
  for (const item of value.classes) {
    if (!isRecord(item)) return null;
    const { weekday, start, end } = item;
    if (typeof weekday !== "number" || weekday < 1 || weekday > 7) return null;
    if (typeof start !== "string" || toMinutes(start) === null) return null;
    if (typeof end !== "string" || toMinutes(end) === null) return null;
    if (visibility === "full" && typeof item.subject !== "string") return null;
  }
  return value as PersonTimetable;
}

/**
 * Classes in the shape the grid and agenda draw. Availability-only classes
 * have no subject, so they read as "Busy" and nothing more.
 */
export function displayClasses(timetable: PersonTimetable): TimetableClass[] {
  return timetable.classes.map((c, i) => ({
    id: String(i),
    weekday: c.weekday,
    start: c.start,
    end: c.end,
    subject: "subject" in c ? c.subject : "Busy",
    classroom: "classroom" in c ? c.classroom : null,
  }));
}

export function getPersonTimetable(
  api: string,
  token: string,
  username: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `/api/v1/people/${encodeURIComponent(username)}/timetable`,
    parsePersonTimetable,
    {},
    fetchImpl,
  );
}
