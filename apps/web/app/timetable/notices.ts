/**
 * Messages shown on the timetable pages after an action. Pages read `notice`
 * from the URL, so only these known codes are ever rendered.
 */
export const TIMETABLE_NOTICES = {
  created: {
    tone: "success",
    text: "Semester started. Add your classes, then confirm your timetable is complete.",
  },
  started_next: {
    tone: "success",
    text: "New semester started. Your previous semester is ended and kept read-only below.",
  },
  ended: {
    tone: "success",
    text: "Semester ended. It stays read-only in Past semesters.",
  },
  deleted: { tone: "success", text: "Semester deleted with all its classes." },
  timezone_changed: {
    tone: "success",
    text: "Time zone changed. Classes keep their times; confirm your timetable again.",
  },
  saved: {
    tone: "success",
    text: "Timetable saved.",
  },
  saved_confirmed: {
    tone: "success",
    text: "Timetable saved and confirmed as complete.",
  },
  confirmed: {
    tone: "success",
    text: "Timetable confirmed as complete.",
  },
  semester_active: {
    tone: "error",
    text: "You already have an active semester. End it, or use Start next semester.",
  },
  semester_number_taken: {
    tone: "error",
    text: "You already have a semester with that number. Choose another, or delete the old one.",
  },
  semester_ended: {
    tone: "error",
    text: "That semester has ended, so it can't be changed.",
  },
  stale_version: {
    tone: "error",
    text: "Your timetable changed somewhere else, such as another tab. Reload and try again.",
  },
  stale_revision: {
    tone: "error",
    text: "Your timetable changed since you looked at it. Check it again before confirming.",
  },
  semester_not_found: {
    tone: "error",
    text: "That semester doesn't exist.",
  },
  invalid: {
    tone: "error",
    text: "Something in the form wasn't valid. Check it and try again.",
  },
  unavailable: {
    tone: "error",
    text: "We couldn't reach SlotSync. Please try again.",
  },
} as const satisfies Record<
  string,
  { tone: "success" | "info" | "error"; text: string }
>;

export type TimetableNoticeCode = keyof typeof TIMETABLE_NOTICES;

export function isTimetableNoticeCode(
  value: unknown,
): value is TimetableNoticeCode {
  return typeof value === "string" && Object.hasOwn(TIMETABLE_NOTICES, value);
}
