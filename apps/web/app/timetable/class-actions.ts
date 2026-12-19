"use server";

import { redirect } from "next/navigation";
import { publicEnv } from "@/lib/env";
import type { Result } from "@/lib/people";
import { getViewer } from "@/lib/session";
import {
  CLASSROOM_MAX,
  getMyTimetable,
  normalizeSemesterId,
  saveClasses,
  SUBJECT_MAX,
  toMinutes,
  type ClassInput,
  type TimetableClass,
} from "@/lib/timetable";
import { isTimetableNoticeCode, type TimetableNoticeCode } from "./notices";

/**
 * One class at a time, from the Timetable's side sheet (Task 037d, plan
 * D7). The API saves a whole week at once with an optimistic version, so
 * these read the week, change the one class and save it with the version
 * the sheet was opened on: if the week changed meanwhile the API refuses
 * (stale_version) and nothing is lost. FastAPI still checks everything.
 */

const BACK = "/timetable";

const to = (notice: TimetableNoticeCode, path = BACK) =>
  `${path}${path.includes("?") ? "&" : "?"}notice=${notice}`;

async function token(): Promise<string | null> {
  const viewer = await getViewer();
  if (viewer.state === "signed-out")
    redirect(`/sign-in?next=${encodeURIComponent(BACK)}`);
  return viewer.state === "ready" ? viewer.accessToken : null;
}

function noticeFor(result: Result<unknown>): TimetableNoticeCode {
  if (result.ok) throw new Error("noticeFor expects a failure");
  if (result.reason === "unauthorized")
    redirect(`/sign-in?next=${encodeURIComponent(BACK)}`);
  if (result.reason === "rejected" && result.code === "profile_required")
    redirect("/onboarding");
  if (result.reason === "rejected" && isTimetableNoticeCode(result.code))
    return result.code;
  if (result.reason === "rejected" && result.status === 422) return "invalid";
  return "unavailable";
}

const asInput = (c: TimetableClass): ClassInput => ({
  id: c.id,
  weekday: c.weekday,
  start: c.start,
  end: c.end,
  subject: c.subject,
  classroom: c.classroom ?? null,
});

/** The sheet's fields, or null when any is missing or out of range. */
export async function readClassForm(formData: FormData) {
  const weekday = Number(formData.get("weekday"));
  const start = formData.get("start");
  const end = formData.get("end");
  const subject = formData.get("subject");
  const classroom = formData.get("classroom");
  if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) return null;
  if (typeof start !== "string" || typeof end !== "string") return null;
  const a = toMinutes(start);
  const b = toMinutes(end);
  if (a === null || b === null || a >= b) return null;
  if (typeof subject !== "string") return null;
  const name = subject.trim();
  if (name.length === 0 || name.length > SUBJECT_MAX) return null;
  const room = typeof classroom === "string" ? classroom.trim() : "";
  if (room.length > CLASSROOM_MAX) return null;
  return { weekday, start, end, subject: name, classroom: room || null };
}

async function change(
  formData: FormData,
  edit: (classes: ClassInput[]) => ClassInput[] | null,
  done: TimetableNoticeCode,
  retry: string,
) {
  const semester = normalizeSemesterId(formData.get("semester"));
  const baseVersion = Number(formData.get("base_version"));
  if (!semester) redirect(to("semester_not_found"));
  if (!Number.isInteger(baseVersion)) redirect(to("invalid", retry));
  const accessToken = await token();
  if (!accessToken) redirect(to("unavailable", retry));
  const api = publicEnv().apiBaseUrl;
  const mine = await getMyTimetable(api, accessToken);
  if (!mine.ok) redirect(to(noticeFor(mine), retry));
  if (mine.value.semester?.id !== semester) redirect(to("semester_not_found"));
  const next = edit(mine.value.classes.map(asInput));
  if (!next) redirect(to("class_not_found"));
  const result = await saveClasses(api, accessToken, semester, {
    base_version: baseVersion,
    confirm: false,
    classes: next,
  });
  redirect(result.ok ? to(done) : to(noticeFor(result), retry));
}

/** Adds a class, or changes the one named by `id`. */
export async function saveOneClassAction(formData: FormData) {
  const id = normalizeSemesterId(formData.get("id"));
  const retry = String(formData.get("retry") ?? BACK);
  const safeRetry = retry.startsWith("/timetable?") ? retry : BACK;
  const fields = await readClassForm(formData);
  if (!fields) redirect(to("invalid", safeRetry));
  await change(
    formData,
    (classes) => {
      if (!id) return [...classes, fields];
      if (!classes.some((c) => c.id === id)) return null;
      return classes.map((c) => (c.id === id ? { id, ...fields } : c));
    },
    id ? "class_saved" : "class_added",
    safeRetry,
  );
}

export async function deleteOneClassAction(formData: FormData) {
  const id = normalizeSemesterId(formData.get("id"));
  if (!id) redirect(to("class_not_found"));
  await change(
    formData,
    (classes) =>
      classes.some((c) => c.id === id)
        ? classes.filter((c) => c.id !== id)
        : null,
    "class_deleted",
    BACK,
  );
}
