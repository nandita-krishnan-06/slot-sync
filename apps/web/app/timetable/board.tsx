import Link from "next/link";
import type { CSSProperties } from "react";
import {
  boardDays,
  boardHours,
  hourText,
  placeClass,
  subjectHue,
} from "@/lib/timetable-board";
import { classesOn, weekdayName, type TimetableClass } from "@/lib/timetable";
import "./timetable.css";

const addHref = (day: number, at: string) =>
  `/timetable?sheet=add&day=${day}&at=${at}`;
const classHref = (id: string) => `/timetable?sheet=class&id=${id}`;

function describe(c: TimetableClass): string {
  return `${c.subject}, ${weekdayName(c.weekday)} ${c.start} to ${c.end}${
    c.classroom ? `, ${c.classroom}` : ""
  }`;
}

function ClassBlock({
  c,
  style,
  index,
  readOnly,
}: {
  c: TimetableClass;
  style?: CSSProperties;
  index: number;
  readOnly: boolean;
}) {
  const content = (
    <>
      <span className="tt-class-time">
        {c.start}–{c.end}
      </span>
      <span className="tt-class-name">{c.subject}</span>
      {c.classroom && <span className="tt-class-room">{c.classroom}</span>}
    </>
  );
  if (readOnly)
    return (
      <span
        className="tt-class"
        data-hue={c.subject === "Busy" ? "busy" : subjectHue(c.subject)}
        style={{ ...style, "--i": index } as CSSProperties}
      >
        {content}
      </span>
    );
  return (
    <Link
      href={classHref(c.id)}
      scroll={false}
      className="tt-class"
      data-hue={subjectHue(c.subject)}
      style={{ ...style, "--i": index } as CSSProperties}
      aria-label={`Change ${describe(c)}`}
    >
      {content}
    </Link>
  );
}

/**
 * The week you tap (Task 037d, plan D7): an empty hour opens "Add a class"
 * at that time, a class opens it for changing. On phones it is one day at
 * a time. The empty hours are a pointer shortcut only; the "Add a class"
 * button does the same for keyboards and screen readers, and every class
 * is a link that says what it is.
 */
export function WeekBoard({
  classes,
  today,
  day,
  readOnly = false,
  dayHref = (d) => `/timetable?day=${d}`,
}: {
  classes: readonly TimetableClass[];
  /** ISO weekday today in the semester's zone. */
  today: number;
  /** The day shown on phones. */
  day: number;
  /** Someone else's week (Task 037e): nothing to add or change. */
  readOnly?: boolean;
  /** Where a day chip goes on phones. */
  dayHref?: (day: number) => string;
}) {
  const days = boardDays(classes);
  const hours = boardHours(classes);
  const [low, high] = hours;
  const rows = Array.from({ length: high - low }, (_, i) => low + i);
  const shownDay = days.includes(day) ? day : days[0];
  const onDay = classesOn(classes, shownDay);
  let n = 0;

  return (
    <div className="tt-board" data-testid="week-grid">
      <div
        className="tt-grid"
        style={
          {
            "--days": days.length,
            "--rows": high - low,
          } as CSSProperties
        }
      >
        <span aria-hidden="true" />
        {days.map((d) => (
          <h3
            key={d}
            className="tt-day"
            id={`grid-${weekdayName(d)}`}
            aria-current={d === today ? "date" : undefined}
          >
            <span className="max-lg:sr-only">{weekdayName(d)}</span>
            <span className="lg:hidden" aria-hidden="true">
              {weekdayName(d).slice(0, 3)}
            </span>
          </h3>
        ))}
        <div className="tt-hours" aria-hidden="true">
          {rows.map((h, i) => (
            <span
              key={h}
              style={{ top: `${(i / rows.length) * 100}%` } as CSSProperties}
            >
              {hourText(h)}
            </span>
          ))}
        </div>
        {days.map((d) => {
          const list = classesOn(classes, d);
          return (
            <div key={d} className="tt-column">
              {!readOnly &&
                rows.map((h) => (
                  <Link
                    key={h}
                    href={addHref(d, hourText(h))}
                    scroll={false}
                    className="tt-slot"
                    tabIndex={-1}
                    aria-hidden="true"
                    style={
                      {
                        top: `${((h - low) / rows.length) * 100}%`,
                        height: `${100 / rows.length}%`,
                      } as CSSProperties
                    }
                  >
                    <span>+</span>
                  </Link>
                ))}
              <ol aria-labelledby={`grid-${weekdayName(d)}`}>
                {list.map((c) => {
                  const { top, height } = placeClass(c, hours);
                  return (
                    <li key={c.id}>
                      <ClassBlock
                        c={c}
                        readOnly={readOnly}
                        index={n++}
                        style={{ top: `${top}%`, height: `${height}%` }}
                      />
                    </li>
                  );
                })}
              </ol>
            </div>
          );
        })}
      </div>

      <div className="tt-agenda" data-testid="day-agenda">
        <nav aria-label="Choose a day">
          <ul>
            {days.map((d) => (
              <li key={d}>
                <Link
                  href={dayHref(d)}
                  scroll={false}
                  aria-current={d === shownDay ? "page" : undefined}
                  aria-label={weekdayName(d)}
                >
                  {weekdayName(d).slice(0, 3)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <h3 className="tt-agenda-day">{weekdayName(shownDay)}</h3>
        {onDay.length === 0 ? (
          <p className="text-ink-quiet">
            No classes on {weekdayName(shownDay)}.
          </p>
        ) : (
          <ol>
            {onDay.map((c, i) => (
              <li key={c.id}>
                <ClassBlock c={c} index={i} readOnly={readOnly} />
              </li>
            ))}
          </ol>
        )}
        {!readOnly && (
          <Link
            href={addHref(shownDay, "09:00")}
            scroll={false}
            className="tt-add-day"
          >
            Add a class on {weekdayName(shownDay)}
          </Link>
        )}
      </div>
    </div>
  );
}
