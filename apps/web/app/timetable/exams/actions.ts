"use server";

import { redirect } from "next/navigation";
import { publicEnv } from "@/lib/env";
import {
  confirmExams,
  createExamPeriod,
  deleteExamPeriod,
  getExamPeriod,
  ROOM_MAX,
  saveExams,
  toExamInputs,
  updateExamPeriod,
  type ExamInput,
} from "@/lib/exams";
import type { Result } from "@/lib/people";
import { normalizeDate } from "@/lib/schedule-changes";
import { getViewer } from "@/lib/session";
import { normalizeSemesterId, SUBJECT_MAX, toMinutes } from "@/lib/timetable";
import { isTimetableNoticeCode, type TimetableNoticeCode } from "../notices";

/**
 * Server actions for exam periods and exams. Exams are saved as a whole
 * list with the version the page showed, so a change made in another tab is
 * refused (stale_version) rather than overwritten. FastAPI checks
 * everything; these only bound the form values.
 */

const PATH = "/timetable/exams";

async function token(): Promise<string | null> {
  const viewer = await getViewer();
  if (viewer.state === "signed-out")
    redirect(`/sign-in?next=${encodeURIComponent(PATH)}`);
  return viewer.state === "ready" ? viewer.accessToken : null;
}

function noticeFor(result: Result<unknown>): TimetableNoticeCode {
  if (result.ok) throw new Error("noticeFor expects a failure");
  if (result.reason === "unauthorized")
    redirect(`/sign-in?next=${encodeURIComponent(PATH)}`);
  if (result.reason === "rejected" && result.code === "profile_required")
    redirect("/onboarding");
  if (result.reason === "rejected" && isTimetableNoticeCode(result.code))
    return result.code;
  if (result.reason === "rejected" && result.status === 422) return "invalid";
  return "unavailable";
}

const to = (notice: TimetableNoticeCode) => `${PATH}?notice=${notice}`;

function readCount(formData: FormData, name: string): number | null {
  const raw = formData.get(name);
  const value = Number(raw);
  return typeof raw === "string" &&
    raw !== "" &&
    Number.isInteger(value) &&
    value >= 0
    ? value
    : null;
}

function readTime(
  formData: FormData,
  name: string,
  fallback: string,
): string | null {
  const raw = formData.get(name);
  if (raw === null || raw === "") return fallback;
  return typeof raw === "string" && toMinutes(raw) !== null ? raw : null;
}

/** Period boundaries: times may be left empty for whole days. */
function readPeriod(formData: FormData) {
  const startDate = normalizeDate(formData.get("start_date"));
  const endDate = normalizeDate(formData.get("end_date"));
  const start = readTime(formData, "start", "00:00");
  const end = readTime(formData, "end", "24:00");
  if (!startDate || !endDate || !start || !end) return null;
  return { start_date: startDate, start, end_date: endDate, end };
}

function readExam(formData: FormData): Omit<ExamInput, "id"> | null {
  const day = normalizeDate(formData.get("date"));
  const start = readTime(formData, "start", "");
  const end = readTime(formData, "end", "");
  const subject = String(formData.get("subject") ?? "").trim();
  const room = String(formData.get("room") ?? "").trim();
  if (!day || !start || !end) return null;
  if (subject.length === 0 || subject.length > SUBJECT_MAX) return null;
  if (room.length > ROOM_MAX) return null;
  return { date: day, start, end, subject, room: room || null };
}

function ids(formData: FormData) {
  return {
    semester: normalizeSemesterId(formData.get("semester")),
    period: normalizeSemesterId(formData.get("period")),
  };
}

export async function createPeriodAction(formData: FormData) {
  const semester = normalizeSemesterId(formData.get("semester"));
  const body = readPeriod(formData);
  if (!semester) redirect(to("semester_not_found"));
  if (!body) redirect(to("invalid"));
  const accessToken = await token();
  if (!accessToken) redirect(to("unavailable"));
  const result = await createExamPeriod(
    publicEnv().apiBaseUrl,
    accessToken,
    semester,
    body,
  );
  redirect(to(result.ok ? "exam_period_added" : noticeFor(result)));
}

export async function updatePeriodAction(formData: FormData) {
  const { semester, period } = ids(formData);
  const body = readPeriod(formData);
  const base = readCount(formData, "base_version");
  if (!semester) redirect(to("semester_not_found"));
  if (!period) redirect(to("exam_period_not_found"));
  if (!body || base === null) redirect(to("invalid"));
  const accessToken = await token();
  if (!accessToken) redirect(to("unavailable"));
  const result = await updateExamPeriod(
    publicEnv().apiBaseUrl,
    accessToken,
    semester,
    period,
    { ...body, base_version: base },
  );
  redirect(to(result.ok ? "exam_period_saved" : noticeFor(result)));
}

export async function deletePeriodAction(formData: FormData) {
  const { semester, period } = ids(formData);
  if (!semester) redirect(to("semester_not_found"));
  if (!period) redirect(to("exam_period_not_found"));
  const accessToken = await token();
  if (!accessToken) redirect(to("unavailable"));
  const result = await deleteExamPeriod(
    publicEnv().apiBaseUrl,
    accessToken,
    semester,
    period,
  );
  redirect(to(result.ok ? "exam_period_deleted" : noticeFor(result)));
}

/**
 * Change one exam (or add one when `exam` is empty, or remove one) by
 * saving the whole list against the version the page showed.
 */
async function changeExams(
  formData: FormData,
  change: (exams: ExamInput[]) => ExamInput[] | null,
  done: TimetableNoticeCode,
) {
  const { semester, period } = ids(formData);
  const base = readCount(formData, "base_version");
  if (!semester) redirect(to("semester_not_found"));
  if (!period) redirect(to("exam_period_not_found"));
  if (base === null) redirect(to("invalid"));
  const accessToken = await token();
  if (!accessToken) redirect(to("unavailable"));
  const api = publicEnv().apiBaseUrl;
  const current = await getExamPeriod(api, accessToken, semester, period);
  if (!current.ok) redirect(to(noticeFor(current)));
  if (current.value.period.version !== base) redirect(to("stale_version"));
  const exams = change(toExamInputs(current.value.exams));
  if (!exams) redirect(to("unknown_exam"));
  const result = await saveExams(api, accessToken, semester, period, {
    base_version: base,
    exams,
    confirm: false,
  });
  redirect(to(result.ok ? done : noticeFor(result)));
}

export async function addExamAction(formData: FormData) {
  const exam = readExam(formData);
  if (!exam) redirect(to("invalid"));
  await changeExams(formData, (exams) => [...exams, exam], "exam_saved");
}

export async function updateExamAction(formData: FormData) {
  const exam = readExam(formData);
  const id = normalizeSemesterId(formData.get("exam"));
  if (!exam || !id) redirect(to("invalid"));
  await changeExams(
    formData,
    (exams) =>
      exams.some((e) => e.id === id)
        ? exams.map((e) => (e.id === id ? { ...exam, id } : e))
        : null,
    "exam_saved",
  );
}

export async function removeExamAction(formData: FormData) {
  const id = normalizeSemesterId(formData.get("exam"));
  if (!id) redirect(to("invalid"));
  await changeExams(
    formData,
    (exams) =>
      exams.some((e) => e.id === id) ? exams.filter((e) => e.id !== id) : null,
    "exam_removed",
  );
}

export async function confirmExamsAction(formData: FormData) {
  const { semester, period } = ids(formData);
  const revision = readCount(formData, "revision");
  if (!semester) redirect(to("semester_not_found"));
  if (!period) redirect(to("exam_period_not_found"));
  if (revision === null) redirect(to("invalid"));
  const accessToken = await token();
  if (!accessToken) redirect(to("unavailable"));
  const result = await confirmExams(
    publicEnv().apiBaseUrl,
    accessToken,
    semester,
    period,
    revision,
  );
  redirect(to(result.ok ? "exams_confirmed" : noticeFor(result)));
}
