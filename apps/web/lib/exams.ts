import { isRecord, type ApiSchemas } from "@/lib/api";
import { call } from "@/lib/people";
import { formatDay, normalizeDate } from "@/lib/schedule-changes";
import { normalizeSemesterId, toMinutes } from "@/lib/timetable";

/**
 * Exam periods and their exams (Task 029c), and the owner's own day as it
 * will really happen (Task 029e, GET /api/v1/me/day). Inside an exam period
 * exams replace regular classes; the exam list has its own readiness.
 */

export type ExamPeriod = ApiSchemas["ExamPeriodOut"];
export type Exam = ApiSchemas["ExamOut"];
export type ExamInput = ApiSchemas["ExamIn"];
export type ExamTimetable = ApiSchemas["ExamTimetable"];
export type ExamPeriodInput = ApiSchemas["ExamPeriodIn"];
export type MyDay = ApiSchemas["MyDay"];
export type DayItem = ApiSchemas["DayItem"];

export const MAX_EXAM_PERIODS = 4;
export const MAX_EXAMS = 60;
export const EXAM_PERIOD_MAX_DAYS = 60;
export const ROOM_MAX = 60;

const isTime = (value: unknown): value is string =>
  typeof value === "string" && toMinutes(value) !== null;

function parsePeriod(value: unknown): ExamPeriod | null {
  if (!isRecord(value)) return null;
  const id = normalizeSemesterId(value.id);
  const startDate = normalizeDate(value.start_date);
  const endDate = normalizeDate(value.end_date);
  const { start, end, revision, confirmed_revision, version, ready } = value;
  const confirmedAt = value.confirmed_at;
  if (!id || !startDate || !endDate || !isTime(start) || !isTime(end))
    return null;
  if (typeof revision !== "number" || typeof version !== "number") return null;
  if (confirmed_revision !== null && typeof confirmed_revision !== "number")
    return null;
  if (confirmedAt !== null && typeof confirmedAt !== "string") return null;
  if (typeof ready !== "boolean") return null;
  return {
    id,
    start_date: startDate,
    start,
    end_date: endDate,
    end,
    revision,
    confirmed_revision,
    confirmed_at: confirmedAt,
    version,
    ready,
  };
}

function parseExam(value: unknown): Exam | null {
  if (!isRecord(value)) return null;
  const id = normalizeSemesterId(value.id);
  const day = normalizeDate(value.date);
  const { start, end, subject, room } = value;
  if (!id || !day || !isTime(start) || !isTime(end)) return null;
  if (typeof subject !== "string") return null;
  if (room !== null && typeof room !== "string") return null;
  return { id, date: day, start, end, subject, room };
}

export function parseExamTimetable(value: unknown): ExamTimetable | null {
  if (!isRecord(value) || !Array.isArray(value.exams)) return null;
  const period = parsePeriod(value.period);
  const exams = value.exams.map(parseExam);
  if (!period || exams.some((e) => e === null)) return null;
  return { period, exams: exams as Exam[] };
}

function parseExamTimetables(value: unknown): ExamTimetable[] | null {
  if (!Array.isArray(value)) return null;
  const items = value.map(parseExamTimetable);
  return items.some((i) => i === null) ? null : (items as ExamTimetable[]);
}

const KINDS = new Set(["class", "exam", "busy_block"]);
const STATUSES = new Set(["on", "cancelled", "holiday", "replaced_by_exams"]);

function parseDayItem(value: unknown): DayItem | null {
  if (!isRecord(value)) return null;
  const { id, kind, start, end, title, place, status } = value;
  if (typeof id !== "string" || !isTime(start) || !isTime(end)) return null;
  if (typeof kind !== "string" || !KINDS.has(kind)) return null;
  if (typeof status !== "string" || !STATUSES.has(status)) return null;
  if (title !== null && typeof title !== "string") return null;
  if (place !== null && typeof place !== "string") return null;
  return {
    id,
    kind: kind as DayItem["kind"],
    start,
    end,
    title,
    place,
    status: status as DayItem["status"],
  };
}

export function parseMyDay(value: unknown): MyDay | null {
  if (!isRecord(value) || !Array.isArray(value.items)) return null;
  const day = normalizeDate(value.date);
  const { timezone, semester_ready: ready } = value;
  if (!day || typeof timezone !== "string") return null;
  if (ready !== null && typeof ready !== "boolean") return null;
  const items = value.items.map(parseDayItem);
  if (items.some((i) => i === null)) return null;
  const holiday = isRecord(value.holiday)
    ? {
        id: String(value.holiday.id),
        label:
          typeof value.holiday.label === "string" ? value.holiday.label : null,
      }
    : null;
  const examPeriod =
    isRecord(value.exam_period) && typeof value.exam_period.ready === "boolean"
      ? { id: String(value.exam_period.id), ready: value.exam_period.ready }
      : null;
  return {
    date: day,
    timezone,
    semester_ready: ready,
    items: items as DayItem[],
    holiday,
    exam_period: examPeriod,
  };
}

// --- Views --------------------------------------------------------------

/**
 * 'Mon, 1 Mar 2027 to Wed, 10 Mar 2027' for whole days; times are added
 * only where a boundary isn't a day's edge.
 */
export function describePeriod(period: ExamPeriod): string {
  const start =
    period.start === "00:00"
      ? formatDay(period.start_date)
      : `${formatDay(period.start_date)} ${period.start}`;
  const end =
    period.end === "24:00"
      ? formatDay(period.end_date)
      : `${formatDay(period.end_date)} ${period.end}`;
  return start === end ? start : `${start} to ${end}`;
}

export type PeriodTiming = "upcoming" | "current" | "past";

/**
 * Where `today` (a local date in the semester zone) falls relative to the
 * period's dates. A period that ends at 00:00 has finished on its end date.
 */
export function periodTiming(period: ExamPeriod, today: string): PeriodTiming {
  const lastDay =
    period.end === "00:00" ? dayBefore(period.end_date) : period.end_date;
  if (today < period.start_date) return "upcoming";
  if (today > lastDay) return "past";
  return "current";
}

function dayBefore(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

/** Periods that are current or upcoming and whose exams aren't confirmed. */
export function periodsNeedingExams(
  periods: readonly ExamTimetable[],
  today: string,
): ExamTimetable[] {
  return periods.filter(
    (p) => !p.period.ready && periodTiming(p.period, today) !== "past",
  );
}

/** Exams as inputs for a whole-list save, keeping their ids. */
export function toExamInputs(exams: readonly Exam[]): ExamInput[] {
  return exams.map(({ id, date, start, end, subject, room }) => ({
    id,
    date,
    start,
    end,
    subject,
    room,
  }));
}

// --- API calls -----------------------------------------------------------

const none = () => true as const;
const periodsPath = (semesterId: string) =>
  `/api/v1/me/semesters/${encodeURIComponent(semesterId)}/exam-periods`;
const periodPath = (semesterId: string, periodId: string) =>
  `${periodsPath(semesterId)}/${encodeURIComponent(periodId)}`;

export function listExamPeriods(
  api: string,
  token: string,
  semesterId: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    periodsPath(semesterId),
    parseExamTimetables,
    {},
    fetchImpl,
  );
}

export function getExamPeriod(
  api: string,
  token: string,
  semesterId: string,
  periodId: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    periodPath(semesterId, periodId),
    parseExamTimetable,
    {},
    fetchImpl,
  );
}

export function createExamPeriod(
  api: string,
  token: string,
  semesterId: string,
  body: ExamPeriodInput,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    periodsPath(semesterId),
    parseExamTimetable,
    { method: "POST", body },
    fetchImpl,
  );
}

export function updateExamPeriod(
  api: string,
  token: string,
  semesterId: string,
  periodId: string,
  body: ApiSchemas["ExamPeriodUpdate"],
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    periodPath(semesterId, periodId),
    parseExamTimetable,
    { method: "PATCH", body },
    fetchImpl,
  );
}

export function deleteExamPeriod(
  api: string,
  token: string,
  semesterId: string,
  periodId: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    periodPath(semesterId, periodId),
    none,
    { method: "DELETE" },
    fetchImpl,
  );
}

export function saveExams(
  api: string,
  token: string,
  semesterId: string,
  periodId: string,
  body: ApiSchemas["ExamsUpdate"],
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `${periodPath(semesterId, periodId)}/exams`,
    parseExamTimetable,
    { method: "PUT", body },
    fetchImpl,
  );
}

export function confirmExams(
  api: string,
  token: string,
  semesterId: string,
  periodId: string,
  revision: number,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `${periodPath(semesterId, periodId)}/confirm`,
    parseExamTimetable,
    { method: "POST", body: { revision } },
    fetchImpl,
  );
}

export function getMyDay(api: string, token: string, fetchImpl?: typeof fetch) {
  return call(api, token, "/api/v1/me/day", parseMyDay, {}, fetchImpl);
}
