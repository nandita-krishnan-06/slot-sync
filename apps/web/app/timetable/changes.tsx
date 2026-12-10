import Link from "next/link";
import { CARD, FOCUS, LINK, SECONDARY } from "@/app/people/ui";
import {
  describeDays,
  formatDay,
  HOLIDAY_MAX_DAYS,
  LABEL_MAX,
  type Cancellation,
  type Holiday,
} from "@/lib/schedule-changes";
import { weekdayName, type TimetableClass } from "@/lib/timetable";
import {
  addHolidayAction,
  cancelClassAction,
  deleteHolidayAction,
  restoreClassAction,
} from "./changes-actions";
import { classLabel } from "./ui";

const INPUT = `rounded border border-slate-500 px-2 py-1 ${FOCUS}`;

/** 'Mon 09:00–10:00 Physics · LT1', for the class picker and the list. */
export function classOption(c: TimetableClass): string {
  return `${weekdayName(c.weekday).slice(0, 3)} ${classLabel(c)}`;
}

/** Cancellations sorted by date, each with its class (when it still exists). */
export function describeCancellations(
  cancellations: readonly Cancellation[],
  classes: readonly TimetableClass[],
) {
  const byId = new Map(classes.map((c) => [c.id, c]));
  return [...cancellations]
    .sort((a, b) =>
      a.date === b.date
        ? a.class_id.localeCompare(b.class_id)
        : a.date.localeCompare(b.date),
    )
    .map((c) => ({ ...c, klass: byId.get(c.class_id) ?? null }));
}

/**
 * "Changes to your week": classes that don't happen on one date, and
 * personal holidays. Neither changes the weekly timetable or its readiness.
 * Holiday labels are only shown here, to the owner.
 */
export function ScheduleChanges({
  semesterId,
  classes,
  cancellations,
  holidays,
  today,
}: {
  semesterId: string;
  classes: TimetableClass[];
  cancellations: Cancellation[] | null;
  holidays: Holiday[] | null;
  today: string;
}) {
  const ordered = [...classes].sort(
    (a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start),
  );
  const listed = cancellations
    ? describeCancellations(cancellations, classes)
    : null;
  return (
    <section
      id="changes"
      aria-labelledby="changes-heading"
      className={CARD}
      data-testid="schedule-changes"
    >
      <h2 id="changes-heading" className="text-lg font-semibold">
        Changes to your week
      </h2>
      <p className="text-slate-700">
        Mark a class that isn&apos;t happening on one date, or add a holiday.
        Your weekly timetable stays the same. For a personal commitment, use{" "}
        <Link href="/timetable/busy" className={LINK}>
          Private commitments
        </Link>
        .
      </p>

      <div className="space-y-2 border-t border-slate-200 pt-3">
        <h3 className="font-semibold">Cancelled classes</h3>
        {ordered.length === 0 ? (
          <p className="text-slate-700">Add classes first to cancel one.</p>
        ) : (
          <form
            action={cancelClassAction}
            className="flex flex-wrap items-end gap-3"
          >
            <input type="hidden" name="semester" value={semesterId} />
            <label className="flex flex-col">
              <span className="font-medium">Class</span>
              <select name="class" required className={INPUT}>
                {ordered.map((c) => (
                  <option key={c.id} value={c.id}>
                    {classOption(c)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col">
              <span className="font-medium">Date</span>
              <input
                type="date"
                name="date"
                required
                defaultValue={today}
                className={INPUT}
              />
            </label>
            <button type="submit" className={SECONDARY}>
              Mark as not happening
            </button>
          </form>
        )}
        {listed === null ? (
          <p role="alert">We couldn&apos;t load your cancelled classes.</p>
        ) : listed.length === 0 ? (
          <p className="text-slate-700">No cancelled classes.</p>
        ) : (
          <ul className="space-y-1" data-testid="cancellations">
            {listed.map((c) => (
              <li
                key={`${c.class_id}-${c.date}`}
                className="flex flex-wrap items-center gap-3"
              >
                <span>
                  {formatDay(c.date)}:{" "}
                  {c.klass ? classLabel(c.klass) : "a class you removed"}
                </span>
                <form action={restoreClassAction}>
                  <input type="hidden" name="semester" value={semesterId} />
                  <input type="hidden" name="class" value={c.class_id} />
                  <input type="hidden" name="date" value={c.date} />
                  <button
                    type="submit"
                    className={LINK}
                    aria-label={`Restore class on ${formatDay(c.date)}`}
                  >
                    Restore
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-2 border-t border-slate-200 pt-3">
        <h3 className="font-semibold">Holidays</h3>
        <p className="text-sm text-slate-700">
          Up to {HOLIDAY_MAX_DAYS} days. Your classes don&apos;t count on these
          days. The label is only shown to you.
        </p>
        <form
          action={addHolidayAction}
          className="flex flex-wrap items-end gap-3"
        >
          <input type="hidden" name="semester" value={semesterId} />
          <label className="flex flex-col">
            <span className="font-medium">First day</span>
            <input type="date" name="first_day" required className={INPUT} />
          </label>
          <label className="flex flex-col">
            <span className="font-medium">Last day (optional)</span>
            <input type="date" name="last_day" className={INPUT} />
          </label>
          <label className="flex flex-col">
            <span className="font-medium">Label (optional)</span>
            <input
              type="text"
              name="label"
              maxLength={LABEL_MAX}
              className={INPUT}
            />
          </label>
          <button type="submit" className={SECONDARY}>
            Add holiday
          </button>
        </form>
        {holidays === null ? (
          <p role="alert">We couldn&apos;t load your holidays.</p>
        ) : holidays.length === 0 ? (
          <p className="text-slate-700">No holidays.</p>
        ) : (
          <ul className="space-y-1" data-testid="holidays">
            {holidays.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center gap-3">
                <span>
                  {describeDays(h.first_day, h.last_day)}
                  {h.label ? ` · ${h.label}` : ""}
                </span>
                <form action={deleteHolidayAction}>
                  <input type="hidden" name="semester" value={semesterId} />
                  <input type="hidden" name="holiday" value={h.id} />
                  <button
                    type="submit"
                    className={LINK}
                    aria-label={`Remove holiday from ${formatDay(h.first_day)}`}
                  >
                    Remove
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
