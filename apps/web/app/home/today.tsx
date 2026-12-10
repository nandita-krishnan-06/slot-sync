import Link from "next/link";
import type { DayItem, MyDay } from "@/lib/exams";
import { isoWeekday } from "@/lib/schedule-changes";
import { weekdayName } from "@/lib/timetable";

const LINK =
  "text-blue-800 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";

const NOT_ON: Record<Exclude<DayItem["status"], "on">, string> = {
  cancelled: "cancelled",
  holiday: "holiday",
  replaced_by_exams: "set aside for exams",
};

/** One line of Today. Status is said in words, never by styling alone. */
export function describeItem(item: DayItem): string {
  const time = `${item.start}–${item.end}`;
  const place = item.place ? ` · ${item.place}` : "";
  if (item.kind === "busy_block")
    return `${time} ${item.title ?? "Private commitment"} (private)`;
  if (item.kind === "exam") return `${time} Exam: ${item.title ?? ""}${place}`;
  const status = item.status === "on" ? "" : ` (${NOT_ON[item.status]})`;
  return `${time} ${item.title ?? ""}${place}${status}`;
}

/**
 * Home's Today list from GET /me/day: classes after cancellations, holidays
 * and exam periods, plus exams and the owner's private commitments. Only
 * the owner ever sees this, so commitment labels may appear.
 */
export function Today({ day }: { day: MyDay }) {
  const happening = day.items.filter((i) => i.status === "on");
  return (
    <section
      aria-labelledby="today-heading"
      className="space-y-3 rounded-lg border border-slate-300 bg-white p-5"
    >
      <h2 id="today-heading" className="text-lg font-semibold">
        Today, {weekdayName(isoWeekday(day.date))}
      </h2>
      {day.holiday && (
        <p data-testid="today-holiday">
          Holiday{day.holiday.label ? `: ${day.holiday.label}` : ""}. Your
          classes are off today.
        </p>
      )}
      {day.exam_period && (
        <p data-testid="today-exam-period">
          You&apos;re in an exam period, so only exams count today.{" "}
          {!day.exam_period.ready && (
            <Link href="/timetable/exams" className={LINK}>
              Confirm your exams
            </Link>
          )}
        </p>
      )}
      {day.items.length === 0 ? (
        <p className="text-slate-700">Nothing scheduled today.</p>
      ) : (
        <ol className="space-y-1" data-testid="today-classes">
          {day.items.map((item) => (
            <li
              key={`${item.kind}-${item.id}`}
              className={item.status === "on" ? "" : "text-slate-600"}
            >
              {item.status === "on" ? (
                describeItem(item)
              ) : (
                <s>{describeItem(item)}</s>
              )}
            </li>
          ))}
        </ol>
      )}
      {day.items.length > 0 && happening.length === 0 && (
        <p className="text-slate-700">Nothing is happening today after all.</p>
      )}
      <p className="text-sm text-slate-700">
        In {day.timezone}. Includes cancelled classes, holidays, exams and your{" "}
        <Link href="/timetable/busy" className={LINK}>
          private commitments
        </Link>
        .
      </p>
    </section>
  );
}
