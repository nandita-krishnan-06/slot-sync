import Link from "next/link";
import {
  CARD,
  DANGER,
  first,
  FOCUS,
  LINK,
  PRIMARY,
  SECONDARY,
} from "@/app/people/ui";
import { publicEnv } from "@/lib/env";
import {
  describePeriod,
  listExamPeriods,
  periodTiming,
  type ExamTimetable,
} from "@/lib/exams";
import {
  listCancellations,
  listHolidays,
  todayIn,
} from "@/lib/schedule-changes";
import { requireProfile } from "@/lib/session";
import {
  DEFAULT_TIMEZONE,
  getMyTimetable,
  listSemesters,
  listTimezones,
  TERMS,
  weekdayIn,
  YEARS,
  type Semester,
} from "@/lib/timetable";
import {
  changeTimezoneAction,
  confirmAction,
  createSemesterAction,
  deleteSemesterAction,
  endSemesterAction,
} from "./actions";
import { ScheduleChanges } from "./changes";
import { TimetableEditor } from "./editor";
import {
  Readiness,
  readDay,
  readView,
  TimetableNotice,
  TimetableViews,
} from "./ui";

export const metadata = { title: "Timetable · SlotSync" };
// Signed-in pages are rendered per request and never cached or shared.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const SELECT = `rounded border border-slate-500 px-2 py-1 ${FOCUS}`;

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-12 text-slate-950 sm:py-20">
      <div className="mx-auto max-w-5xl space-y-6">
        <p>
          <Link href="/home" className={LINK}>
            Back to Home
          </Link>
        </p>
        <h1 className="text-3xl font-semibold">Timetable</h1>
        {children}
      </div>
    </main>
  );
}

function TimezoneSelect({
  timezones,
  value,
  label,
}: {
  timezones: string[];
  value: string;
  label: string;
}) {
  const options = timezones.includes(value) ? timezones : [value, ...timezones];
  return (
    <label className="flex flex-col">
      <span className="font-medium">{label}</span>
      <select name="timezone" defaultValue={value} className={SELECT}>
        {options.map((zone) => (
          <option key={zone} value={zone}>
            {zone}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Year and term pickers: first year, second semester is 1-2. */
function NumberFields({ suggested }: { suggested?: [number, number] }) {
  return (
    <>
      <label className="flex flex-col">
        <span className="font-medium">Year</span>
        <select
          name="year"
          defaultValue={suggested?.[0] ?? 1}
          className={SELECT}
        >
          {YEARS.map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col">
        <span className="font-medium">Semester in that year</span>
        <select
          name="term"
          defaultValue={suggested?.[1] ?? 1}
          className={SELECT}
        >
          {TERMS.map((term) => (
            <option key={term} value={term}>
              {term}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

/** The number after `semester`: 1-1 -> 1-2, 1-2 -> 2-1. */
function nextNumber(semester: Semester): [number, number] {
  if (semester.term < 2) return [semester.year, semester.term + 1];
  return [Math.min(semester.year + 1, 6), 1];
}

function PastSemesters({ semesters }: { semesters: Semester[] }) {
  const past = semesters.filter((s) => s.status === "ended");
  if (past.length === 0) return null;
  return (
    <section aria-labelledby="past-heading" className={CARD}>
      <h2 id="past-heading" className="text-lg font-semibold">
        Past semesters
      </h2>
      <ul className="space-y-1" data-testid="past-semesters">
        {past.map((s) => (
          <li key={s.id}>
            <Link href={`/timetable/semesters/${s.id}`} className={LINK}>
              Semester {s.number}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ExamsSummary({
  periods,
  today,
}: {
  periods: ExamTimetable[] | null;
  today: string;
}) {
  return (
    <section aria-labelledby="exams-heading" className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="exams-heading" className="text-lg font-semibold">
          Exams
        </h2>
        <Link href="/timetable/exams" className={SECONDARY}>
          Manage exams
        </Link>
      </div>
      {periods === null ? (
        <p role="alert">We couldn&apos;t load your exam periods.</p>
      ) : periods.length === 0 ? (
        <p className="text-slate-700">
          No exam periods. Add one before exams start: during it your regular
          classes are set aside and only exams count.
        </p>
      ) : (
        <ul className="space-y-1" data-testid="exam-periods">
          {periods.map(({ period, exams }) => (
            <li key={period.id}>
              <span className="font-medium">{describePeriod(period)}</span>
              {": "}
              {exams.length} {exams.length === 1 ? "exam" : "exams"},{" "}
              {period.ready
                ? "confirmed complete"
                : periodTiming(period, today) === "past"
                  ? "never confirmed"
                  : "not confirmed yet"}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default async function TimetablePage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const gate = await requireProfile("/timetable");
  const params = await searchParams;

  if (gate.state === "unavailable") {
    return (
      <Shell>
        <p role="alert">
          We could not load your account right now.{" "}
          <Link href="/timetable" className={LINK}>
            Try again
          </Link>
        </p>
      </Shell>
    );
  }

  const api = publicEnv().apiBaseUrl;
  const [mine, semesters, zones] = await Promise.all([
    getMyTimetable(api, gate.accessToken),
    listSemesters(api, gate.accessToken),
    listTimezones(api, gate.accessToken),
  ]);
  const notice = <TimetableNotice code={first(params.notice)} />;

  if (!mine.ok) {
    return (
      <Shell>
        {notice}
        <p role="alert">
          We couldn&apos;t load your timetable.{" "}
          <Link href="/timetable" className={LINK}>
            Try again
          </Link>
        </p>
      </Shell>
    );
  }

  const timezones = zones.ok ? zones.value : [DEFAULT_TIMEZONE];
  const allSemesters = semesters.ok ? semesters.value : [];
  const { semester, classes } = mine.value;

  if (!semester) {
    const last = allSemesters[0];
    return (
      <Shell>
        {notice}
        <section aria-labelledby="start-heading" className={CARD}>
          <h2 id="start-heading" className="text-lg font-semibold">
            Start a semester
          </h2>
          <p className="text-slate-700">
            Choose your semester&apos;s number, such as 1-2 for first year,
            second semester. It stays active until you end it or start the next
            one.
          </p>
          <form action={createSemesterAction} className="space-y-4">
            <div className="flex flex-wrap gap-4">
              <NumberFields suggested={last ? nextNumber(last) : undefined} />
              <TimezoneSelect
                timezones={timezones}
                value={last?.timezone ?? DEFAULT_TIMEZONE}
                label="Time zone of your classes"
              />
            </div>
            <button type="submit" className={PRIMARY}>
              Start semester
            </button>
          </form>
        </section>
        <PastSemesters semesters={allSemesters} />
      </Shell>
    );
  }

  const editing = first(params.edit) === "1";
  const confirming = first(params.confirm);
  const today = weekdayIn(semester.timezone, new Date());
  const [cancellations, holidays, examPeriods] = editing
    ? [null, null, null]
    : await Promise.all([
        listCancellations(api, gate.accessToken, semester.id),
        listHolidays(api, gate.accessToken, semester.id),
        listExamPeriods(api, gate.accessToken, semester.id),
      ]);
  const localToday = todayIn(semester.timezone);
  const periods = examPeriods?.ok ? examPeriods.value : null;
  const examsAhead = (periods ?? []).filter(
    (p) => periodTiming(p.period, localToday) !== "past",
  );

  return (
    <Shell>
      {notice}
      <section aria-labelledby="semester-heading" className={CARD}>
        <h2
          id="semester-heading"
          className="text-xl font-semibold"
          data-testid="semester-number"
        >
          Semester {semester.number}
        </h2>
        <p className="text-slate-700">Times are in {semester.timezone}.</p>
        <Readiness semester={semester} />
        {!semester.ready && !editing && (
          <form action={confirmAction} className="space-y-2">
            <input type="hidden" name="semester" value={semester.id} />
            <input type="hidden" name="revision" value={semester.revision} />
            {classes.length === 0 && (
              <p className="text-slate-700">
                You have no classes. Confirm only if you genuinely have none
                this semester.
              </p>
            )}
            <button type="submit" className={PRIMARY}>
              {classes.length === 0
                ? "Confirm I have no classes"
                : "Confirm my timetable is complete"}
            </button>
          </form>
        )}
      </section>

      {editing ? (
        <section aria-labelledby="edit-heading" className={CARD}>
          <h2 id="edit-heading" className="sr-only">
            Edit your timetable
          </h2>
          <TimetableEditor
            semesterId={semester.id}
            baseVersion={semester.version}
            classes={classes}
          />
        </section>
      ) : (
        <section aria-labelledby="classes-heading" className={CARD}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="classes-heading" className="text-lg font-semibold">
              Weekly classes
            </h2>
            <Link href="/timetable?edit=1" className={SECONDARY}>
              Edit classes
            </Link>
          </div>
          <TimetableViews
            classes={classes}
            view={readView(first(params.view))}
            day={readDay(first(params.day), today)}
            basePath="/timetable"
          />
        </section>
      )}

      {!editing && (
        <ScheduleChanges
          semesterId={semester.id}
          classes={classes}
          cancellations={cancellations?.ok ? cancellations.value : null}
          holidays={holidays?.ok ? holidays.value : null}
          today={localToday}
        />
      )}

      {!editing && <ExamsSummary periods={periods} today={localToday} />}

      <section aria-labelledby="settings-heading" className={CARD}>
        <h2 id="settings-heading" className="text-lg font-semibold">
          Semester settings
        </h2>

        <form
          action={changeTimezoneAction}
          className="flex flex-wrap items-end gap-3"
        >
          <input type="hidden" name="semester" value={semester.id} />
          <input type="hidden" name="base_version" value={semester.version} />
          <TimezoneSelect
            timezones={timezones}
            value={semester.timezone}
            label="Time zone"
          />
          <button type="submit" className={SECONDARY}>
            Save time zone
          </button>
        </form>
        <p className="text-sm text-slate-700">
          Classes keep their times when the zone changes, and your timetable
          will need confirming again.
        </p>

        <div className="space-y-2 border-t border-slate-200 pt-3">
          <h3 className="font-semibold">Start next semester</h3>
          <p className="text-sm text-slate-700">
            Ends semester {semester.number} now and starts an empty one.
            Semester {semester.number} stays read-only in Past semesters.
          </p>
          <form
            action={createSemesterAction}
            className="flex flex-wrap items-end gap-3"
          >
            <input type="hidden" name="end_current" value="1" />
            <input type="hidden" name="timezone" value={semester.timezone} />
            <NumberFields suggested={nextNumber(semester)} />
            <button type="submit" className={SECONDARY}>
              Start next semester
            </button>
          </form>
        </div>

        <div className="space-y-2 border-t border-slate-200 pt-3">
          <h3 className="font-semibold">End or delete</h3>
          {confirming === "end" ? (
            <form action={endSemesterAction} className="space-y-2">
              <input type="hidden" name="semester" value={semester.id} />
              <p>
                End semester {semester.number}? It becomes read-only and you can
                start a new one.
              </p>
              {examsAhead.length > 0 && (
                <p role="alert" data-testid="end-exams-warning">
                  You have{" "}
                  {examsAhead.length === 1
                    ? "an exam period"
                    : `${examsAhead.length} exam periods`}{" "}
                  still to come or happening now. Once the semester ends, they
                  no longer count, and you can&apos;t edit them.
                </p>
              )}
              <div className="flex gap-3">
                <button type="submit" className={DANGER}>
                  Yes, end semester
                </button>
                <Link href="/timetable" className={LINK}>
                  Cancel
                </Link>
              </div>
            </form>
          ) : confirming === "delete" ? (
            <form action={deleteSemesterAction} className="space-y-2">
              <input type="hidden" name="semester" value={semester.id} />
              <p>
                Delete semester {semester.number} and all its classes? This
                can&apos;t be undone.
              </p>
              <div className="flex gap-3">
                <button type="submit" className={DANGER}>
                  Yes, delete semester
                </button>
                <Link href="/timetable" className={LINK}>
                  Cancel
                </Link>
              </div>
            </form>
          ) : (
            <p className="flex gap-4">
              <Link href="/timetable?confirm=end" className={LINK}>
                End semester
              </Link>
              <Link href="/timetable?confirm=delete" className={LINK}>
                Delete semester
              </Link>
            </p>
          )}
        </div>
      </section>

      <PastSemesters semesters={allSemesters} />
    </Shell>
  );
}
