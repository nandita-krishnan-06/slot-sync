"use server";

import { redirect } from "next/navigation";
import { publicEnv } from "@/lib/env";
import type { Result } from "@/lib/people";
import {
  addBusyBlock,
  addHoliday,
  cancelClass,
  deleteBusyBlock,
  deleteHoliday,
  LABEL_MAX,
  normalizeDate,
  replaceBusyBlock,
  restoreClass,
  type BusyBlockInput,
} from "@/lib/schedule-changes";
import { getViewer } from "@/lib/session";
import { normalizeSemesterId, toMinutes } from "@/lib/timetable";
import { isTimetableNoticeCode, type TimetableNoticeCode } from "./notices";

/**
 * Server actions for date-specific changes: cancelled classes and holidays
 * on /timetable, and private commitments on /timetable/busy. FastAPI checks
 * ownership and every rule; these only bound the form values and forward
 * the person's own token. Labels are never put in a URL or a log.
 */

const TIMETABLE = "/timetable";
const BUSY = "/timetable/busy";

async function token(back: string): Promise<string | null> {
  const viewer = await getViewer();
  if (viewer.state === "signed-out")
    redirect(`/sign-in?next=${encodeURIComponent(back)}`);
  return viewer.state === "ready" ? viewer.accessToken : null;
}

function noticeFor(result: Result<unknown>, back: string): TimetableNoticeCode {
  if (result.ok) throw new Error("noticeFor expects a failure");
  if (result.reason === "unauthorized")
    redirect(`/sign-in?next=${encodeURIComponent(back)}`);
  if (result.reason === "rejected" && result.code === "profile_required")
    redirect("/onboarding");
  if (result.reason === "rejected" && isTimetableNoticeCode(result.code))
    return result.code;
  if (result.reason === "rejected" && result.status === 422) return "invalid";
  return "unavailable";
}

const to = (back: string, notice: TimetableNoticeCode) =>
  `${back}${back.includes("?") ? "&" : "?"}notice=${notice}#changes`;

const toBusy = (notice: TimetableNoticeCode) => `${BUSY}?notice=${notice}`;

/** An optional label: trimmed, empty means none, too long is invalid. */
function readLabel(formData: FormData): string | null | undefined {
  const raw = formData.get("label");
  if (raw === null) return null;
  if (typeof raw !== "string") return undefined;
  const label = raw.trim();
  if (label.length === 0) return null;
  return label.length <= LABEL_MAX ? label : undefined;
}

function readTime(formData: FormData, name: string): string | null {
  const raw = formData.get(name);
  return typeof raw === "string" && toMinutes(raw) !== null ? raw : null;
}

// --- Cancellations and holidays (on /timetable) --------------------------

/**
 * Where to come back to: the Changes tab sends its own address (Task
 * 037d). Only Timetable addresses are accepted.
 */
function readBack(formData: FormData): string {
  const raw = formData.get("back");
  return raw === "/timetable?tab=changes" ? raw : TIMETABLE;
}

function readCancellation(formData: FormData) {
  return {
    semester: normalizeSemesterId(formData.get("semester")),
    klass: normalizeSemesterId(formData.get("class")),
    day: normalizeDate(formData.get("date")),
  };
}

export async function cancelClassAction(formData: FormData) {
  const back = readBack(formData);
  const { semester, klass, day } = readCancellation(formData);
  if (!semester) redirect(to(back, "semester_not_found"));
  if (!klass || !day) redirect(to(back, "invalid"));
  const accessToken = await token(back);
  if (!accessToken) redirect(to(back, "unavailable"));
  const result = await cancelClass(
    publicEnv().apiBaseUrl,
    accessToken,
    semester,
    klass,
    day,
  );
  redirect(to(back, result.ok ? "cancelled" : noticeFor(result, back)));
}

export async function restoreClassAction(formData: FormData) {
  const back = readBack(formData);
  const { semester, klass, day } = readCancellation(formData);
  if (!semester) redirect(to(back, "semester_not_found"));
  if (!klass || !day) redirect(to(back, "invalid"));
  const accessToken = await token(back);
  if (!accessToken) redirect(to(back, "unavailable"));
  const result = await restoreClass(
    publicEnv().apiBaseUrl,
    accessToken,
    semester,
    klass,
    day,
  );
  redirect(to(back, result.ok ? "restored" : noticeFor(result, back)));
}

export async function addHolidayAction(formData: FormData) {
  const back = readBack(formData);
  const semester = normalizeSemesterId(formData.get("semester"));
  const firstDay = normalizeDate(formData.get("first_day"));
  // A one-day holiday may leave the last day empty.
  const lastRaw = formData.get("last_day");
  const lastDay = lastRaw ? normalizeDate(lastRaw) : firstDay;
  const label = readLabel(formData);
  if (!semester) redirect(to(back, "semester_not_found"));
  if (!firstDay || !lastDay || label === undefined)
    redirect(to(back, "invalid"));
  const accessToken = await token(back);
  if (!accessToken) redirect(to(back, "unavailable"));
  const result = await addHoliday(
    publicEnv().apiBaseUrl,
    accessToken,
    semester,
    { first_day: firstDay, last_day: lastDay, label },
  );
  redirect(to(back, result.ok ? "holiday_added" : noticeFor(result, back)));
}

export async function deleteHolidayAction(formData: FormData) {
  const back = readBack(formData);
  const semester = normalizeSemesterId(formData.get("semester"));
  const holiday = normalizeSemesterId(formData.get("holiday"));
  if (!semester) redirect(to(back, "semester_not_found"));
  if (!holiday) redirect(to(back, "holiday_not_found"));
  const accessToken = await token(back);
  if (!accessToken) redirect(to(back, "unavailable"));
  const result = await deleteHoliday(
    publicEnv().apiBaseUrl,
    accessToken,
    semester,
    holiday,
  );
  redirect(to(back, result.ok ? "holiday_deleted" : noticeFor(result, back)));
}

// --- Private commitments (on /timetable/busy) ----------------------------

function readBlock(formData: FormData): BusyBlockInput | null {
  const startDate = normalizeDate(formData.get("start_date"));
  const start = readTime(formData, "start");
  // Same-day commitments may leave the end date empty.
  const endRaw = formData.get("end_date");
  const endDate = endRaw ? normalizeDate(endRaw) : startDate;
  const end = readTime(formData, "end");
  const label = readLabel(formData);
  if (!startDate || !start || !endDate || !end || label === undefined)
    return null;
  return { start_date: startDate, start, end_date: endDate, end, label };
}

export async function addBusyBlockAction(formData: FormData) {
  const body = readBlock(formData);
  if (!body) redirect(toBusy("invalid"));
  const accessToken = await token(BUSY);
  if (!accessToken) redirect(toBusy("unavailable"));
  const result = await addBusyBlock(publicEnv().apiBaseUrl, accessToken, body);
  redirect(toBusy(result.ok ? "block_added" : noticeFor(result, BUSY)));
}

export async function replaceBusyBlockAction(formData: FormData) {
  const id = normalizeSemesterId(formData.get("block"));
  const body = readBlock(formData);
  if (!id) redirect(toBusy("busy_block_not_found"));
  if (!body) redirect(toBusy("invalid"));
  // Editing keeps the block's own zone, so its times mean the same thing.
  const raw = formData.get("timezone");
  const zone =
    typeof raw === "string" && /^[A-Za-z][A-Za-z0-9_+/-]{0,63}$/.test(raw)
      ? raw
      : null;
  const accessToken = await token(BUSY);
  if (!accessToken) redirect(toBusy("unavailable"));
  const result = await replaceBusyBlock(
    publicEnv().apiBaseUrl,
    accessToken,
    id,
    {
      ...body,
      timezone: zone,
    },
  );
  redirect(toBusy(result.ok ? "block_saved" : noticeFor(result, BUSY)));
}

export async function deleteBusyBlockAction(formData: FormData) {
  const id = normalizeSemesterId(formData.get("block"));
  if (!id) redirect(toBusy("busy_block_not_found"));
  const accessToken = await token(BUSY);
  if (!accessToken) redirect(toBusy("unavailable"));
  const result = await deleteBusyBlock(publicEnv().apiBaseUrl, accessToken, id);
  redirect(toBusy(result.ok ? "block_deleted" : noticeFor(result, BUSY)));
}
