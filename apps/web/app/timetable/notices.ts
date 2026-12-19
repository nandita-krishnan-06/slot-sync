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
  class_added: {
    tone: "success",
    text: "Class added.",
  },
  class_saved: {
    tone: "success",
    text: "Class saved.",
  },
  class_deleted: {
    tone: "success",
    text: "Class removed.",
  },
  classes_overlap: {
    tone: "error",
    text: "That time overlaps another class on the same day. Change the time, or move the other class first.",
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
  cancelled: {
    tone: "success",
    text: "Class marked as not happening on that date. Your weekly timetable is unchanged.",
  },
  restored: { tone: "success", text: "Class restored for that date." },
  holiday_added: {
    tone: "success",
    text: "Holiday added. Your classes don't count on those days.",
  },
  holiday_deleted: { tone: "success", text: "Holiday removed." },
  not_class_weekday: {
    tone: "error",
    text: "That class doesn't meet on the date you chose. Pick a date on its weekday.",
  },
  date_before_semester: {
    tone: "error",
    text: "That date is before this semester started.",
  },
  date_too_far_ahead: {
    tone: "error",
    text: "That date is more than a year away. Choose a nearer date.",
  },
  date_too_far_back: {
    tone: "error",
    text: "That date is too far in the past.",
  },
  too_many_cancellations: {
    tone: "error",
    text: "This semester has the most cancelled classes allowed (200). Restore some first.",
  },
  too_many_holidays: {
    tone: "error",
    text: "This semester has the most holidays allowed (50). Remove some first.",
  },
  class_not_found: {
    tone: "error",
    text: "That class isn't in your timetable any more.",
  },
  holiday_not_found: {
    tone: "error",
    text: "That holiday doesn't exist any more.",
  },
  block_added: { tone: "success", text: "Commitment added." },
  block_saved: { tone: "success", text: "Commitment saved." },
  block_deleted: { tone: "success", text: "Commitment deleted." },
  block_too_long: {
    tone: "error",
    text: "A commitment must end after it starts and last at most 31 days.",
  },
  too_many_busy_blocks: {
    tone: "error",
    text: "You have the most commitments allowed (500). Delete some old ones first.",
  },
  busy_block_not_found: {
    tone: "error",
    text: "That commitment doesn't exist any more.",
  },
  exam_period_added: {
    tone: "success",
    text: "Exam period added. Add your exams, then confirm the list is complete.",
  },
  exam_period_saved: {
    tone: "success",
    text: "Exam period saved. If its dates changed, confirm your exams again.",
  },
  exam_period_deleted: {
    tone: "success",
    text: "Exam period deleted with its exams.",
  },
  exam_saved: { tone: "success", text: "Exams saved." },
  exam_removed: { tone: "success", text: "Exam removed." },
  exams_confirmed: {
    tone: "success",
    text: "Exams confirmed as complete for this period.",
  },
  too_many_exam_periods: {
    tone: "error",
    text: "A semester can have at most 4 exam periods.",
  },
  exam_periods_overlap: {
    tone: "error",
    text: "That overlaps another exam period. Change the dates or edit the other period.",
  },
  exams_outside_period: {
    tone: "error",
    text: "An exam would fall outside its exam period. Check the exam's date and times.",
  },
  exams_overlap: {
    tone: "error",
    text: "That exam overlaps another exam in this period.",
  },
  exam_period_not_found: {
    tone: "error",
    text: "That exam period doesn't exist any more.",
  },
  unknown_exam: {
    tone: "error",
    text: "That exam doesn't exist any more. Reload and try again.",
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
