"use server";

import { redirect } from "next/navigation";
import { publicEnv } from "@/lib/env";
import {
  extractFromText,
  MAX_TEXT_CHARS,
  type ImportResult,
} from "@/lib/extraction";
import type { Result } from "@/lib/people";
import { getViewer } from "@/lib/session";
import {
  changeTimezone,
  confirmTimetable,
  createSemester,
  deleteSemester,
  endSemester,
  MAX_CLASSES,
  normalizeSemesterId,
  saveClasses,
  TERMS,
  YEARS,
  type ClassInput,
} from "@/lib/timetable";
import {
  isTimetableNoticeCode,
  TIMETABLE_NOTICES,
  type TimetableNoticeCode,
} from "./notices";

/**
 * Server actions for the owner's timetable. Each forwards the signed-in
 * person's own access token to FastAPI, which decides everything (ownership,
 * overlaps, readiness), then redirects with a notice code. The token never
 * reaches the browser.
 */

const BACK = "/timetable";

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

const to = (notice: TimetableNoticeCode, path = BACK) =>
  `${path}${path.includes("?") ? "&" : "?"}notice=${notice}`;

function readChoice(
  formData: FormData,
  name: string,
  allowed: readonly number[],
): number | null {
  const value = Number(formData.get(name));
  return allowed.includes(value) ? value : null;
}

function readCount(formData: FormData, name: string): number | null {
  const raw = formData.get(name);
  const value = Number(raw);
  return typeof raw === "string" && Number.isInteger(value) && value >= 0
    ? value
    : null;
}

function readTimezone(formData: FormData): string | null {
  const raw = formData.get("timezone");
  // The API checks the name against the tz database; this only bounds it.
  return typeof raw === "string" && /^[A-Za-z][A-Za-z0-9_+/-]{0,63}$/.test(raw)
    ? raw
    : null;
}

export async function createSemesterAction(formData: FormData) {
  const year = readChoice(formData, "year", YEARS);
  const term = readChoice(formData, "term", TERMS);
  const timezone = readTimezone(formData);
  const endCurrent = formData.get("end_current") === "1";
  if (!year || !term || !timezone) redirect(to("invalid"));
  const accessToken = await token();
  if (!accessToken) redirect(to("unavailable"));
  const result = await createSemester(publicEnv().apiBaseUrl, accessToken, {
    year,
    term,
    timezone,
    end_current: endCurrent,
  });
  if (!result.ok) redirect(to(noticeFor(result)));
  redirect(to(endCurrent ? "started_next" : "created"));
}

export async function endSemesterAction(formData: FormData) {
  const id = normalizeSemesterId(formData.get("semester"));
  if (!id) redirect(to("semester_not_found"));
  const accessToken = await token();
  if (!accessToken) redirect(to("unavailable"));
  const result = await endSemester(publicEnv().apiBaseUrl, accessToken, id);
  redirect(to(result.ok ? "ended" : noticeFor(result)));
}

export async function deleteSemesterAction(formData: FormData) {
  const id = normalizeSemesterId(formData.get("semester"));
  if (!id) redirect(to("semester_not_found"));
  const accessToken = await token();
  if (!accessToken) redirect(to("unavailable"));
  const result = await deleteSemester(publicEnv().apiBaseUrl, accessToken, id);
  redirect(to(result.ok ? "deleted" : noticeFor(result)));
}

export async function changeTimezoneAction(formData: FormData) {
  const id = normalizeSemesterId(formData.get("semester"));
  const timezone = readTimezone(formData);
  const base = readCount(formData, "base_version");
  if (!id) redirect(to("semester_not_found"));
  if (!timezone || base === null) redirect(to("invalid"));
  const accessToken = await token();
  if (!accessToken) redirect(to("unavailable"));
  const result = await changeTimezone(publicEnv().apiBaseUrl, accessToken, id, {
    timezone,
    base_version: base,
  });
  if (!result.ok) redirect(to(noticeFor(result)));
  redirect(to(result.value.semester.ready ? "saved" : "timezone_changed"));
}

export async function confirmAction(formData: FormData) {
  const id = normalizeSemesterId(formData.get("semester"));
  const revision = readCount(formData, "revision");
  if (!id) redirect(to("semester_not_found"));
  if (revision === null) redirect(to("invalid"));
  const accessToken = await token();
  if (!accessToken) redirect(to("unavailable"));
  const result = await confirmTimetable(
    publicEnv().apiBaseUrl,
    accessToken,
    id,
    revision,
  );
  redirect(to(result.ok ? "confirmed" : noticeFor(result)));
}

export type SaveResult = { ok: false; error: string };

function readClass(value: unknown): ClassInput | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  const { weekday, start, end, subject, classroom, id } = v;
  if (typeof weekday !== "number" || !Number.isInteger(weekday)) return null;
  if (typeof start !== "string" || typeof end !== "string") return null;
  if (typeof subject !== "string") return null;
  if (
    classroom !== null &&
    classroom !== undefined &&
    typeof classroom !== "string"
  )
    return null;
  if (id !== undefined && normalizeSemesterId(id) === null) return null;
  return {
    ...(typeof id === "string" ? { id } : {}),
    weekday,
    start,
    end,
    subject,
    classroom: typeof classroom === "string" ? classroom : null,
  };
}

/**
 * Saves the editor's whole week in one request, optionally confirming it.
 * Success redirects to the timetable; failures return a message for the
 * editor, which keeps the person's unsaved rows.
 */
export async function saveClassesAction(input: unknown): Promise<SaveResult> {
  // The browser is untrusted: forward only known fields. The API validates
  // every value and derives whose timetable it is from the token.
  const source = (typeof input === "object" && input) || {};
  const { semester, base_version, confirm, classes } = source as Record<
    string,
    unknown
  >;
  const id = normalizeSemesterId(semester);
  if (
    !id ||
    typeof base_version !== "number" ||
    !Array.isArray(classes) ||
    classes.length > MAX_CLASSES
  ) {
    return { ok: false, error: "Something in the timetable wasn't valid." };
  }
  const parsed = classes.map(readClass);
  if (parsed.some((c) => c === null)) {
    return { ok: false, error: "Something in the timetable wasn't valid." };
  }
  const accessToken = await token();
  if (!accessToken) {
    return {
      ok: false,
      error: "We couldn't reach SlotSync. Please try again.",
    };
  }
  const result = await saveClasses(publicEnv().apiBaseUrl, accessToken, id, {
    base_version,
    confirm: confirm === true,
    classes: parsed as ClassInput[],
  });
  if (result.ok) redirect(to(confirm === true ? "saved_confirmed" : "saved"));
  if (result.reason === "unauthorized")
    redirect(`/sign-in?next=${encodeURIComponent(BACK)}`);
  if (result.reason === "rejected") {
    if (result.code === "classes_overlap") {
      return {
        ok: false,
        error: "Some classes overlap. Change or remove them, then save again.",
      };
    }
    if (isTimetableNoticeCode(result.code)) {
      return { ok: false, error: TIMETABLE_NOTICES[result.code].text };
    }
    if (result.status === 422) {
      return { ok: false, error: "Something in the timetable wasn't valid." };
    }
  }
  return { ok: false, error: "We couldn't reach SlotSync. Please try again." };
}

/**
 * Reads pasted timetable text into a proposal (Task 027d, decision D12).
 * Nothing is saved: the editor shows the proposal as unsaved rows.
 */
export async function extractTextAction(input: unknown): Promise<ImportResult> {
  const source = (typeof input === "object" && input) || {};
  const { semester, text } = source as Record<string, unknown>;
  const id = normalizeSemesterId(semester);
  if (!id) return { ok: false, code: "semester_not_found" };
  if (typeof text !== "string" || text.trim().length === 0)
    return { ok: false, code: "empty_text" };
  if (text.length > MAX_TEXT_CHARS) return { ok: false, code: "text_too_long" };
  const accessToken = await token();
  if (!accessToken) return { ok: false, code: "unavailable" };
  const result = await extractFromText(
    publicEnv().apiBaseUrl,
    accessToken,
    id,
    text,
  );
  if (!result.ok && result.code === "unauthorized")
    redirect(`/sign-in?next=${encodeURIComponent(BACK)}`);
  return result;
}
