import Link from "next/link";
import { FOCUS, LINK } from "@/app/people/ui";
import {
  classesOn,
  toMinutes,
  WEEKDAYS,
  weekdayName,
  type Semester,
  type TimetableClass,
} from "@/lib/timetable";
import { isTimetableNoticeCode, TIMETABLE_NOTICES } from "./notices";
import { HEADING, LABEL } from "@/components/ui";

/** The result of the last timetable action, read from the URL's notice. */
export function TimetableNotice({ code }: { code: string | undefined }) {
  if (!isTimetableNoticeCode(code)) return null;
  const notice = TIMETABLE_NOTICES[code];
  return (
    <p
      role={notice.tone === "error" ? "alert" : "status"}
      data-testid="notice"
      className={
        notice.tone === "error"
          ? "rounded-r-control border-l-4 border-danger bg-danger-surface px-4 py-3"
          : "rounded-r-control border-l-4 border-indigo bg-sheet px-4 py-3"
      }
    >
      {notice.text}
    </p>
  );
}

export function formatDate(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone,
  }).format(new Date(iso));
}

/**
 * Whether the active semester's timetable is confirmed complete. Uses words
 * and a heading, never colour alone, to say which state it is in.
 */
export function Readiness({ semester }: { semester: Semester }) {
  if (semester.status === "ended") {
    return (
      <p
        data-testid="readiness"
        className="rounded-control border border-control bg-sheet p-3"
      >
        <strong>Ended</strong>
        {semester.ended_at &&
          ` on ${formatDate(semester.ended_at, semester.timezone)}`}
        . This semester is read-only.
      </p>
    );
  }
  if (semester.ready) {
    return (
      <p
        data-testid="readiness"
        className="rounded-r-control border-l-4 border-success bg-success-surface px-4 py-3"
      >
        <strong>Confirmed complete</strong>
        {semester.confirmed_at &&
          ` on ${formatDate(semester.confirmed_at, semester.timezone)}`}
        . Changing a class&apos;s day or time will need confirming again;
        subject and classroom edits won&apos;t.
      </p>
    );
  }
  return (
    <p
      data-testid="readiness"
      className="rounded-r-control border-l-4 border-warning bg-warning-surface px-4 py-3"
    >
      <strong>Not confirmed yet.</strong> Until you confirm that your timetable
      is complete, your free time counts as unknown, including when friends look
      for a common slot later.
    </p>
  );
}

export function classLabel(c: TimetableClass): string {
  return `${c.start}–${c.end} ${c.subject}${c.classroom ? ` · ${c.classroom}` : ""}`;
}

const PX_PER_MINUTE = 1;

function gridRange(classes: readonly TimetableClass[]): [number, number] {
  if (classes.length === 0) return [9 * 60, 17 * 60];
  const starts = classes.map((c) => toMinutes(c.start) ?? 0);
  const ends = classes.map((c) => toMinutes(c.end) ?? 0);
  const low = Math.floor(Math.min(...starts) / 60) * 60;
  const high = Math.ceil(Math.max(...ends) / 60) * 60;
  return [low, Math.max(high, low + 60)];
}

/**
 * The week as seven columns, each class placed and sized by its times. Each
 * day is also an ordered list, so screen readers and keyboards get the same
 * content as the picture. Visual styling waits for milestone 17.
 */
export function WeekGrid({
  classes,
  className = "",
}: {
  classes: readonly TimetableClass[];
  className?: string;
}) {
  const [low, high] = gridRange(classes);
  const height = (high - low) * PX_PER_MINUTE;
  return (
    <div className={`overflow-x-auto ${className}`} data-testid="week-grid">
      <div className="grid min-w-[44rem] grid-cols-7 gap-1">
        {WEEKDAYS.map((day, index) => {
          const today = classesOn(classes, index + 1);
          return (
            <section key={day} aria-labelledby={`grid-${day}`}>
              <h3
                id={`grid-${day}`}
                className="border-b border-line pb-1 text-sm font-semibold"
              >
                {day}
              </h3>
              {today.length === 0 ? (
                <p className="pt-2 text-xs text-ink-quiet">No classes</p>
              ) : (
                <ol
                  className="relative rounded-control bg-sheet"
                  style={{ height }}
                >
                  {today.map((c) => {
                    const start = toMinutes(c.start) ?? low;
                    const end = toMinutes(c.end) ?? start;
                    return (
                      <li
                        key={c.id}
                        className="absolute inset-x-0.5 overflow-hidden rounded-control border-l-2 border-accent bg-[color-mix(in_srgb,var(--cg-blue)_28%,var(--cg-raised))] p-1 text-xs leading-tight text-ink"
                        style={{
                          top: (start - low) * PX_PER_MINUTE,
                          height: Math.max((end - start) * PX_PER_MINUTE, 18),
                        }}
                      >
                        <span className={LABEL}>
                          {c.start}–{c.end}
                        </span>
                        <span className="block">{c.subject}</span>
                        {c.classroom && (
                          <span className="block text-ink-quiet">
                            {c.classroom}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** One day at a time, with links to the other days. */
export function DayAgenda({
  classes,
  day,
  hrefFor,
  className = "",
}: {
  classes: readonly TimetableClass[];
  day: number;
  hrefFor: (day: number) => string;
  className?: string;
}) {
  const today = classesOn(classes, day);
  return (
    <div className={`space-y-3 ${className}`} data-testid="day-agenda">
      <nav aria-label="Choose a day">
        <ul className="flex flex-wrap gap-2">
          {WEEKDAYS.map((name, index) => (
            <li key={name}>
              <Link
                href={hrefFor(index + 1)}
                aria-current={index + 1 === day ? "page" : undefined}
                className={`rounded-control border px-2 py-1 text-sm ${FOCUS} ${
                  index + 1 === day
                    ? "border-accent bg-accent-hover font-semibold text-on-accent"
                    : "border-control"
                }`}
              >
                {name.slice(0, 3)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <h3 className={HEADING}>{weekdayName(day)}</h3>
      {today.length === 0 ? (
        <p className="text-ink-quiet">No classes on {weekdayName(day)}.</p>
      ) : (
        <ol className="space-y-2">
          {today.map((c) => (
            <li
              key={c.id}
              className="rounded-control border border-line bg-raised p-3"
            >
              <p className="font-medium">
                {c.start}–{c.end}
              </p>
              <p>{c.subject}</p>
              {c.classroom && <p className="text-ink-quiet">{c.classroom}</p>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export type View = "grid" | "agenda" | "auto";

export function readView(raw: string | undefined): View {
  return raw === "grid" || raw === "agenda" ? raw : "auto";
}

export function readDay(raw: string | undefined, fallback: number): number {
  const day = Number(raw);
  return Number.isInteger(day) && day >= 1 && day <= 7 ? day : fallback;
}

/**
 * The grid on wide screens and the agenda on narrow ones, unless the person
 * picked one with the switch (kept in the URL).
 */
export function TimetableViews({
  classes,
  view,
  day,
  basePath,
}: {
  classes: readonly TimetableClass[];
  view: View;
  day: number;
  basePath: string;
}) {
  const href = (params: Record<string, string>) =>
    `${basePath}?${new URLSearchParams(params)}`;
  return (
    <div className="space-y-3">
      <p className="flex gap-4 text-sm">
        <span className="text-ink-quiet">View:</span>
        <Link
          href={href({ view: "grid" })}
          aria-current={view === "grid" ? "page" : undefined}
          className={LINK}
        >
          Week grid
        </Link>
        <Link
          href={href({ view: "agenda", day: String(day) })}
          aria-current={view === "agenda" ? "page" : undefined}
          className={LINK}
        >
          Day agenda
        </Link>
      </p>
      {view !== "agenda" && (
        <WeekGrid
          classes={classes}
          className={view === "auto" ? "hidden md:block" : ""}
        />
      )}
      {view !== "grid" && (
        <DayAgenda
          classes={classes}
          day={day}
          hrefFor={(d) => href({ view: "agenda", day: String(d) })}
          className={view === "auto" ? "md:hidden" : ""}
        />
      )}
    </div>
  );
}
