import Link from "next/link";
import type { CSSProperties } from "react";
import { SubmitButton } from "@/components/ui/submit-button";
import {
  describeDays,
  formatDay,
  LABEL_MAX,
  type Cancellation,
  type Holiday,
} from "@/lib/schedule-changes";
import {
  monthDays,
  monthTitle,
  shiftMonth,
  weekdayOf,
} from "@/lib/timetable-board";
import { classesOn, weekdayName, type TimetableClass } from "@/lib/timetable";
import {
  addHolidayAction,
  cancelClassAction,
  deleteHolidayAction,
  restoreClassAction,
} from "./changes-actions";
import { describeCancellations } from "./changes";
import { classLabel } from "./ui";

const BACK = "/timetable?tab=changes";
const monthHref = (month: string) => `${BACK}&month=${month}`;
const dayHref = (month: string, date: string) =>
  `${BACK}&month=${month}&sheet=day&date=${date}`;
const DOW = ["M", "T", "W", "T", "F", "S", "S"];

/**
 * The Changes tab (Task 037d): a month you tap to change one day, and the
 * changes still to come. A change never edits your weekly timetable or its
 * readiness. Holiday labels are only ever shown to you.
 */
export function ChangesView({
  month,
  today,
  classes,
  cancellations,
  holidays,
  semesterId,
}: {
  month: string;
  today: string;
  classes: TimetableClass[];
  cancellations: Cancellation[] | null;
  holidays: Holiday[] | null;
  semesterId: string;
}) {
  const { lead, days } = monthDays(month, holidays ?? [], cancellations ?? []);
  const comingCancellations = cancellations
    ? describeCancellations(cancellations, classes).filter(
        (c) => c.date >= today,
      )
    : null;
  const comingHolidays = holidays
    ? holidays.filter((h) => h.last_day >= today)
    : null;

  return (
    <div className="tt-changes" id="changes">
      <section className="tt-card tt-month" aria-labelledby="month-heading">
        <div className="tt-month-head">
          <h2 id="month-heading">{monthTitle(month)}</h2>
          <Link
            href={monthHref(shiftMonth(month, -1))}
            scroll={false}
            className="tt-round"
            aria-label="Previous month"
          >
            <span aria-hidden="true">‹</span>
          </Link>
          <Link
            href={monthHref(shiftMonth(month, 1))}
            scroll={false}
            className="tt-round"
            aria-label="Next month"
          >
            <span aria-hidden="true">›</span>
          </Link>
        </div>
        <div className="tt-calendar">
          {DOW.map((d, i) => (
            <span key={i} className="tt-dow" aria-hidden="true">
              {d}
            </span>
          ))}
          {Array.from({ length: lead }, (_, i) => (
            <span key={`lead-${i}`} aria-hidden="true" />
          ))}
          {days.map((d, i) => {
            const what = d.holiday
              ? "holiday"
              : d.cancelled > 0
                ? "cancelled"
                : null;
            const words = [
              formatDay(d.date),
              d.date === today ? "today" : null,
              d.holiday
                ? `holiday${d.holiday.label ? `: ${d.holiday.label}` : ""}`
                : null,
              d.cancelled > 0
                ? `${d.cancelled} ${d.cancelled === 1 ? "class" : "classes"} not happening`
                : null,
            ].filter(Boolean);
            return (
              <Link
                key={d.date}
                href={dayHref(month, d.date)}
                scroll={false}
                className="tt-date"
                data-mark={what ?? undefined}
                aria-current={d.date === today ? "date" : undefined}
                aria-label={words.join(", ")}
                style={{ "--i": i } as CSSProperties}
              >
                {d.day}
                {what && (
                  <span className="tt-date-mark" aria-hidden="true">
                    {what === "holiday" ? "Holiday" : "Off"}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
        <p className="tt-hint">
          Tap a day to add a holiday or mark a class as not happening.
        </p>
      </section>

      <section className="tt-coming" aria-labelledby="coming-heading">
        <h2 id="coming-heading">Coming up</h2>
        {comingCancellations === null || comingHolidays === null ? (
          <p role="alert">We couldn&apos;t load your changes.</p>
        ) : comingCancellations.length + comingHolidays.length === 0 ? (
          <p className="text-ink-quiet">
            Nothing changes in the weeks ahead. Your week runs as usual.
          </p>
        ) : (
          <>
            <ul data-testid="holidays">
              {comingHolidays.map((h, i) => (
                <li
                  key={h.id}
                  className="tt-change"
                  data-mark="holiday"
                  style={{ "--i": i } as CSSProperties}
                >
                  <span className="tt-change-icon" aria-hidden="true">
                    H
                  </span>
                  <span className="min-w-0 flex-1">
                    <strong>{h.label ?? "Holiday"}</strong>
                    <span>{describeDays(h.first_day, h.last_day)}</span>
                  </span>
                  <form action={deleteHolidayAction}>
                    <input type="hidden" name="semester" value={semesterId} />
                    <input type="hidden" name="holiday" value={h.id} />
                    <input type="hidden" name="back" value={BACK} />
                    <SubmitButton
                      className="tt-undo"
                      aria-label={`Remove holiday from ${formatDay(h.first_day)}`}
                    >
                      Remove
                    </SubmitButton>
                  </form>
                </li>
              ))}
            </ul>
            <ul data-testid="cancellations">
              {comingCancellations.map((c, i) => (
                <li
                  key={`${c.class_id}-${c.date}`}
                  className="tt-change"
                  data-mark="cancelled"
                  style={{ "--i": comingHolidays.length + i } as CSSProperties}
                >
                  <span className="tt-change-icon" aria-hidden="true">
                    ×
                  </span>
                  <span className="min-w-0 flex-1">
                    <strong>
                      {c.klass ? c.klass.subject : "A class you removed"} not
                      happening
                    </strong>
                    <span>
                      {formatDay(c.date)}
                      {c.klass ? `, ${c.klass.start}–${c.klass.end}` : ""}
                    </span>
                  </span>
                  <form action={restoreClassAction}>
                    <input type="hidden" name="semester" value={semesterId} />
                    <input type="hidden" name="class" value={c.class_id} />
                    <input type="hidden" name="date" value={c.date} />
                    <input type="hidden" name="back" value={BACK} />
                    <SubmitButton
                      className="tt-undo"
                      aria-label={`Restore class on ${formatDay(c.date)}`}
                    >
                      Restore
                    </SubmitButton>
                  </form>
                </li>
              ))}
            </ul>
          </>
        )}
        <Link href="/timetable/busy" className="tt-change tt-change-link">
          <span className="tt-change-icon" data-mark="busy" aria-hidden="true">
            P
          </span>
          <span className="min-w-0 flex-1">
            <strong>Private commitments</strong>
            <span>Busy time only you can see the reason for</span>
          </span>
          <span aria-hidden="true">›</span>
        </Link>
      </section>
    </div>
  );
}

/** What you can do on one day, in the side sheet. */
export function DaySheetBody({
  date,
  classes,
  cancellations,
  holiday,
  semesterId,
}: {
  date: string;
  classes: TimetableClass[];
  cancellations: Cancellation[];
  holiday: Holiday | null;
  semesterId: string;
}) {
  const weekday = weekdayOf(date);
  const onDay = classesOn(classes, weekday);
  const off = new Set(
    cancellations.filter((c) => c.date === date).map((c) => c.class_id),
  );
  const running = onDay.filter((c) => !off.has(c.id));
  return (
    <div className="tt-day-sheet">
      {holiday ? (
        <section className="tt-sheet-block" aria-labelledby="day-holiday">
          <h3 id="day-holiday">Holiday</h3>
          <p>
            {describeDays(holiday.first_day, holiday.last_day)}
            {holiday.label ? `, ${holiday.label}` : ""}. Your classes don&apos;t
            count.
          </p>
          <form action={deleteHolidayAction}>
            <input type="hidden" name="semester" value={semesterId} />
            <input type="hidden" name="holiday" value={holiday.id} />
            <input type="hidden" name="back" value={BACK} />
            <SubmitButton className="tt-secondary">Remove holiday</SubmitButton>
          </form>
        </section>
      ) : (
        <section className="tt-sheet-block" aria-labelledby="day-holiday">
          <h3 id="day-holiday">Make it a holiday</h3>
          <form action={addHolidayAction} className="tt-form">
            <input type="hidden" name="semester" value={semesterId} />
            <input type="hidden" name="first_day" value={date} />
            <input type="hidden" name="back" value={BACK} />
            <label className="tt-field">
              <span>Last day (optional)</span>
              <input type="date" name="last_day" min={date} />
            </label>
            <label className="tt-field">
              <span>Label (optional)</span>
              <input
                type="text"
                name="label"
                maxLength={LABEL_MAX}
                autoComplete="off"
              />
            </label>
            <SubmitButton className="tt-secondary">Add holiday</SubmitButton>
          </form>
        </section>
      )}

      <section className="tt-sheet-block" aria-labelledby="day-cancel">
        <h3 id="day-cancel">A class isn&apos;t happening</h3>
        {onDay.length === 0 ? (
          <p className="text-ink-quiet">
            No classes on {weekdayName(weekday)}s.
          </p>
        ) : (
          <>
            {off.size > 0 && (
              <ul className="tt-off">
                {onDay
                  .filter((c) => off.has(c.id))
                  .map((c) => (
                    <li key={c.id}>
                      <s>{classLabel(c)}</s>
                      <form action={restoreClassAction}>
                        <input
                          type="hidden"
                          name="semester"
                          value={semesterId}
                        />
                        <input type="hidden" name="class" value={c.id} />
                        <input type="hidden" name="date" value={date} />
                        <input type="hidden" name="back" value={BACK} />
                        <SubmitButton
                          className="tt-undo"
                          aria-label={`Restore class on ${formatDay(date)}`}
                        >
                          Restore
                        </SubmitButton>
                      </form>
                    </li>
                  ))}
              </ul>
            )}
            {running.length > 0 && (
              <form action={cancelClassAction} className="tt-form">
                <input type="hidden" name="semester" value={semesterId} />
                <input type="hidden" name="date" value={date} />
                <input type="hidden" name="back" value={BACK} />
                <fieldset className="tt-field">
                  <legend>Class</legend>
                  <div className="tt-pick">
                    {running.map((c, i) => (
                      <label key={c.id}>
                        <input
                          type="radio"
                          name="class"
                          value={c.id}
                          required
                          defaultChecked={i === 0}
                        />
                        <span>{classLabel(c)}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <SubmitButton className="tt-secondary">
                  Mark as not happening
                </SubmitButton>
              </form>
            )}
          </>
        )}
      </section>

      <Link href="/timetable/busy" className="tt-change tt-change-link">
        <span className="tt-change-icon" data-mark="busy" aria-hidden="true">
          P
        </span>
        <span className="min-w-0 flex-1">
          <strong>Private busy time</strong>
          <span>Only you see what it is</span>
        </span>
        <span aria-hidden="true">›</span>
      </Link>
    </div>
  );
}
