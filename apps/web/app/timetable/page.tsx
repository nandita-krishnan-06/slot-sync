import Link from "next/link";
import type { ReactNode } from "react";
import { first, LINK } from "@/app/people/ui";
import { imageImportEnabled, publicEnv } from "@/lib/env";
import {
  describePeriod,
  listExamPeriods,
  periodTiming,
  type ExamTimetable,
} from "@/lib/exams";
import {
  listCancellations,
  listHolidays,
  normalizeDate,
  todayIn,
} from "@/lib/schedule-changes";
import { requireProfileAnd } from "@/lib/session";
import {
  DEFAULT_TIMEZONE,
  getMyTimetable,
  listSemesters,
  listTimezones,
  normalizeSemesterId,
  TERMS,
  weekdayIn,
  YEARS,
  type Semester,
} from "@/lib/timetable";
import {
  boardDays,
  monthOf,
  readMonth,
  readTab,
  type Tab,
} from "@/lib/timetable-board";
import {
  changeTimezoneAction,
  confirmAction,
  createSemesterAction,
  deleteSemesterAction,
  endSemesterAction,
} from "./actions";
import { WeekBoard } from "./board";
import { ClassSheetForm } from "./class-sheet";
import { TimetableEditor } from "./editor";
import { ChangesView, DaySheetBody } from "./month";
import { Sheet } from "./sheet";
import { TimetableTabs } from "./tabs";
import { formatDate, readDay, TimetableNotice } from "./ui";
import { SubmitButton } from "@/components/ui/submit-button";
import "./timetable.css";

export const metadata = { title: "Timetable · SlotSync" };
// Signed-in pages are rendered per request and never cached or shared.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const tabHref = (tab: Tab) =>
  tab === "week" ? "/timetable" : `/timetable?tab=${tab}`;

function Shell({ children }: { children: ReactNode }) {
  return <main className="tt px-4 pt-4 pb-16 sm:px-8 sm:pt-8">{children}</main>;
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
    <label className="tt-field">
      <span>{label}</span>
      <select name="timezone" defaultValue={value}>
        {options.map((zone) => (
          <option key={zone} value={zone}>
            {zone}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Year and term as rows of chips: first year, second semester is 1-2. */
function NumberFields({ suggested }: { suggested?: [number, number] }) {
  return (
    <>
      <fieldset className="tt-field">
        <legend>Year</legend>
        <div className="tt-chips">
          {YEARS.map((year) => (
            <label key={year} className="tt-chip">
              <input
                type="radio"
                name="year"
                value={year}
                defaultChecked={year === (suggested?.[0] ?? 1)}
              />
              <span>{year}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="tt-field">
        <legend>Semester in that year</legend>
        <div className="tt-chips">
          {TERMS.map((term) => (
            <label key={term} className="tt-chip">
              <input
                type="radio"
                name="term"
                value={term}
                defaultChecked={term === (suggested?.[1] ?? 1)}
              />
              <span>{term}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}

/** The number after `semester`: 1-1 -> 1-2, 1-4 -> 2-1. */
function nextNumber(semester: Semester): [number, number] {
  if (semester.term < TERMS[TERMS.length - 1])
    return [semester.year, semester.term + 1];
  return [Math.min(semester.year + 1, 6), 1];
}

function ListIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />
    </svg>
  );
}

function PastSemesters({ semesters }: { semesters: Semester[] }) {
  const past = semesters.filter((s) => s.status === "ended");
  if (past.length === 0) return null;
  return (
    <section aria-labelledby="past-heading" className="tt-sheet-block">
      <h3 id="past-heading">Past semesters</h3>
      <ul className="tt-links" data-testid="past-semesters">
        {past.map((s) => (
          <li key={s.id}>
            <Link
              href={`/timetable/semesters/${s.id}`}
              className="tt-secondary"
            >
              Semester {s.number}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "Semester 1-1" and whether it's confirmed, as a pill. Words, not colour. */
function ReadinessPill({ semester }: { semester: Semester }) {
  return (
    <span className="tt-pill" data-ready={semester.ready || undefined}>
      <span data-testid="semester-number">Semester {semester.number}</span>
      <span aria-hidden="true">·</span>
      <span data-testid="readiness">
        {semester.ready ? "Confirmed complete" : "Not confirmed"}
      </span>
    </span>
  );
}

function ExamsView({
  periods,
  today,
}: {
  periods: ExamTimetable[] | null;
  today: string;
}) {
  if (periods === null)
    return (
      <p role="alert" className="tt-card">
        We couldn&apos;t load your exam periods.
      </p>
    );
  if (periods.length === 0)
    return (
      <section className="tt-card tt-empty" aria-labelledby="exams-heading">
        <svg width="120" height="96" viewBox="0 0 120 96" aria-hidden="true">
          <rect
            x="18"
            y="14"
            width="84"
            height="70"
            rx="12"
            fill="var(--cg-sheet)"
          />
          <rect
            x="30"
            y="30"
            width="40"
            height="8"
            rx="4"
            fill="var(--cg-lavender)"
          />
          <rect
            x="30"
            y="46"
            width="60"
            height="8"
            rx="4"
            fill="var(--cg-blue)"
          />
          <rect
            x="30"
            y="62"
            width="30"
            height="8"
            rx="4"
            fill="var(--cg-coral)"
          />
          <circle cx="94" cy="20" r="14" fill="var(--cg-accent)" />
          <path
            d="M88 20h12M94 14v12"
            stroke="var(--cg-on-accent)"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </svg>
        <h2 id="exams-heading">No exams yet</h2>
        <p>
          Add an exam period before exams start. During it your regular classes
          are set aside and only your exams count as busy.
        </p>
        <Link href="/timetable/exams" className="tt-primary">
          Manage exams
        </Link>
      </section>
    );
  return (
    <section className="tt-exams" aria-labelledby="exams-heading">
      <div className="tt-row">
        <h2 id="exams-heading">Exam periods</h2>
        <Link href="/timetable/exams" className="tt-secondary">
          Manage exams
        </Link>
      </div>
      <ul data-testid="exam-periods">
        {periods.map(({ period, exams }, i) => {
          const state = period.ready
            ? "confirmed complete"
            : periodTiming(period, today) === "past"
              ? "never confirmed"
              : "not confirmed yet";
          return (
            <li
              key={period.id}
              className="tt-change"
              data-mark={period.ready ? "ready" : "exam"}
              style={{ "--i": i } as React.CSSProperties}
            >
              <span className="tt-change-icon" aria-hidden="true">
                {exams.length}
              </span>
              <span className="min-w-0 flex-1">
                <strong>{describePeriod(period)}</strong>
                <span>
                  {": "}
                  {exams.length} {exams.length === 1 ? "exam" : "exams"},{" "}
                  {state}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default async function TimetablePage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const api = publicEnv().apiBaseUrl;
  const loaded = await requireProfileAnd("/timetable", (token) =>
    Promise.all([
      getMyTimetable(api, token),
      listSemesters(api, token),
      listTimezones(api, token),
    ]),
  );
  const params = await searchParams;

  if (loaded.state === "unavailable") {
    return (
      <Shell>
        <h1 className="tt-title">Timetable</h1>
        <p role="alert">
          We could not load your account right now.{" "}
          <Link href="/timetable" className={LINK}>
            Try again
          </Link>
        </p>
      </Shell>
    );
  }

  const { gate } = loaded;
  const [mine, semesters, zones] = loaded.data;
  const notice = <TimetableNotice code={first(params.notice)} />;

  if (!mine.ok) {
    return (
      <Shell>
        <h1 className="tt-title">Timetable</h1>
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
        <h1 className="tt-title">Timetable</h1>
        {notice}
        <section aria-labelledby="start-heading" className="tt-card tt-start">
          <h2 id="start-heading">Start a semester</h2>
          <p>
            Pick your semester&apos;s number, such as 1-2 for first year, second
            semester. It stays active until you end it or start the next one.
          </p>
          <form action={createSemesterAction} className="tt-form">
            <NumberFields suggested={last ? nextNumber(last) : undefined} />
            <TimezoneSelect
              timezones={timezones}
              value={last?.timezone ?? DEFAULT_TIMEZONE}
              label="Time zone of your classes"
            />
            <SubmitButton className="tt-primary">Start semester</SubmitButton>
          </form>
        </section>
        {allSemesters.some((s) => s.status === "ended") && (
          <div className="tt-card">
            <PastSemesters semesters={allSemesters} />
          </div>
        )}
      </Shell>
    );
  }

  const editing = first(params.edit) === "1";
  const tab = readTab(first(params.tab));
  const sheet = first(params.sheet);
  const confirming = first(params.confirm);
  const weekday = weekdayIn(semester.timezone, new Date());
  const localToday = todayIn(semester.timezone);
  const needChanges = !editing && (tab === "changes" || sheet === "settings");
  const [cancellations, holidays, examPeriods] = needChanges
    ? await Promise.all([
        listCancellations(api, gate.accessToken, semester.id),
        listHolidays(api, gate.accessToken, semester.id),
        listExamPeriods(api, gate.accessToken, semester.id),
      ])
    : !editing && tab === "exams"
      ? [null, null, await listExamPeriods(api, gate.accessToken, semester.id)]
      : [null, null, null];
  const periods = examPeriods?.ok ? examPeriods.value : null;
  const examsAhead = (periods ?? []).filter(
    (p) => periodTiming(p.period, localToday) !== "past",
  );
  const month = readMonth(first(params.month), monthOf(localToday));
  const base =
    tab === "changes" ? `/timetable?tab=changes&month=${month}` : tabHref(tab);

  // --- The side sheet, if the address opens one ---------------------------
  let sheetTitle: string | null = null;
  let sheetBody: ReactNode = null;
  if (!editing && (sheet === "add" || sheet === "class")) {
    const id = normalizeSemesterId(first(params.id));
    const existing =
      sheet === "class" ? (classes.find((c) => c.id === id) ?? null) : null;
    const day = readDay(first(params.day), weekday);
    const atRaw = first(params.at);
    const at =
      atRaw && /^([01]\d|2[0-3]):[0-5]\d$/.test(atRaw) ? atRaw : "09:00";
    if (sheet === "add" || existing) {
      sheetTitle = existing ? "Change class" : "Add a class";
      const retry =
        sheet === "add"
          ? `/timetable?sheet=add&day=${day}&at=${at}`
          : `/timetable?sheet=class&id=${existing!.id}`;
      sheetBody = (
        <ClassSheetForm
          semesterId={semester.id}
          baseVersion={semester.version}
          existing={existing}
          day={day}
          at={at}
          days={boardDays(classes)}
          retry={retry}
        />
      );
    }
  } else if (!editing && sheet === "day" && tab === "changes") {
    const date = normalizeDate(first(params.date));
    if (date) {
      sheetTitle = new Intl.DateTimeFormat("en-GB", {
        weekday: "long",
        day: "numeric",
        month: "long",
        timeZone: "UTC",
      }).format(new Date(`${date}T12:00:00Z`));
      sheetBody = (
        <DaySheetBody
          date={date}
          classes={classes}
          cancellations={cancellations?.ok ? cancellations.value : []}
          holiday={
            (holidays?.ok ? holidays.value : []).find(
              (h) => h.first_day <= date && date <= h.last_day,
            ) ?? null
          }
          semesterId={semester.id}
        />
      );
    }
  } else if (!editing && sheet === "settings") {
    sheetTitle = "Semester settings";
    sheetBody = (
      <div className="tt-day-sheet">
        <section className="tt-sheet-block" aria-labelledby="zone-heading">
          <h3 id="zone-heading">Time zone</h3>
          <form action={changeTimezoneAction} className="tt-form">
            <input type="hidden" name="semester" value={semester.id} />
            <input type="hidden" name="base_version" value={semester.version} />
            <TimezoneSelect
              timezones={timezones}
              value={semester.timezone}
              label="Time zone"
            />
            <SubmitButton className="tt-secondary">Save time zone</SubmitButton>
          </form>
          <p className="tt-sheet-note">
            Classes keep their times when the zone changes, and your timetable
            will need confirming again.
          </p>
        </section>
        <section className="tt-sheet-block" aria-labelledby="next-heading">
          <h3 id="next-heading">Start next semester</h3>
          <p className="tt-sheet-note">
            Ends semester {semester.number} now and starts an empty one.
            Semester {semester.number} stays read-only in Past semesters.
          </p>
          <form action={createSemesterAction} className="tt-form">
            <input type="hidden" name="end_current" value="1" />
            <input type="hidden" name="timezone" value={semester.timezone} />
            <NumberFields suggested={nextNumber(semester)} />
            <SubmitButton className="tt-secondary">
              Start next semester
            </SubmitButton>
          </form>
        </section>
        <PastSemesters semesters={allSemesters} />
        <section className="tt-sheet-block" aria-labelledby="end-heading">
          <h3 id="end-heading">End or delete</h3>
          {confirming === "end" ? (
            <form action={endSemesterAction} className="tt-form">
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
              <div className="tt-row">
                <SubmitButton className="tt-danger">
                  Yes, end semester
                </SubmitButton>
                <Link
                  href="/timetable?sheet=settings"
                  scroll={false}
                  className="tt-secondary"
                >
                  Cancel
                </Link>
              </div>
            </form>
          ) : confirming === "delete" ? (
            <form action={deleteSemesterAction} className="tt-form">
              <input type="hidden" name="semester" value={semester.id} />
              <p>
                Delete semester {semester.number} and all its classes? This
                can&apos;t be undone.
              </p>
              <div className="tt-row">
                <SubmitButton className="tt-danger">
                  Yes, delete semester
                </SubmitButton>
                <Link
                  href="/timetable?sheet=settings"
                  scroll={false}
                  className="tt-secondary"
                >
                  Cancel
                </Link>
              </div>
            </form>
          ) : (
            <p className="tt-row">
              <Link
                href="/timetable?sheet=settings&confirm=end"
                scroll={false}
                className="tt-secondary"
              >
                End semester
              </Link>
              <Link
                href="/timetable?sheet=settings&confirm=delete"
                scroll={false}
                className="tt-danger"
              >
                Delete semester
              </Link>
            </p>
          )}
        </section>
      </div>
    );
  }
  const sheetOpen = sheetTitle !== null;

  return (
    <Shell>
      <header className="tt-head">
        <h1 className="tt-title">Timetable</h1>
        <ReadinessPill semester={semester} />
        <span className="flex-1" />
        {/* A full page load: the editor reads images in the browser and
            needs its own headers for that (lib/security-headers.ts). */}
        <a href="/timetable?edit=1" className="tt-round-wide">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3M12 4v12M7 9l5-5 5 5" />
          </svg>
          <span className="max-sm:sr-only">Import</span>
        </a>
        <Link
          href="/timetable?sheet=settings"
          scroll={false}
          className="tt-round"
          aria-label="Semester settings"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="3" />
            <path
              d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"
              strokeLinecap="round"
            />
          </svg>
        </Link>
      </header>
      <p className="tt-zone">
        Times are in {semester.timezone}.
        {semester.ready && semester.confirmed_at && (
          <>
            {" "}
            Confirmed on {formatDate(semester.confirmed_at, semester.timezone)}.
          </>
        )}
      </p>
      {!sheetOpen && notice}

      {!semester.ready && !editing && (
        <section className="tt-confirm" aria-labelledby="confirm-heading">
          <div>
            <h2 id="confirm-heading">Is this your whole week?</h2>
            <p>
              Until you confirm it, your free time counts as unknown, including
              when friends look for a time with you.
              {classes.length === 0 &&
                " Confirm with no classes only if you genuinely have none this semester."}
            </p>
          </div>
          <form action={confirmAction}>
            <input type="hidden" name="semester" value={semester.id} />
            <input type="hidden" name="revision" value={semester.revision} />
            <SubmitButton className="tt-primary">
              {classes.length === 0
                ? "Confirm I have no classes"
                : "Confirm my timetable is complete"}
            </SubmitButton>
          </form>
        </section>
      )}

      {editing ? (
        <section aria-labelledby="edit-heading" className="tt-card">
          <div className="tt-row">
            <Link href="/timetable" className="tt-round-wide">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M15 5l-7 7 7 7" />
              </svg>
              Back to the week
            </Link>
          </div>
          <h2 id="edit-heading" className="ed-title">
            Edit as a list
          </h2>
          <TimetableEditor
            semesterId={semester.id}
            baseVersion={semester.version}
            classes={classes}
            imageImport={imageImportEnabled()}
          />
        </section>
      ) : (
        <>
          <TimetableTabs current={tab} />
          <div className="tt-panel" key={tab}>
            {tab === "week" && (
              <section className="tt-card" aria-labelledby="week-heading">
                <h2 id="week-heading" className="sr-only">
                  Weekly classes
                </h2>
                <WeekBoard
                  classes={classes}
                  today={weekday}
                  day={readDay(first(params.day), weekday)}
                />
                <div className="tt-row tt-foot">
                  <p className="tt-hint max-md:hidden">
                    Tap an empty hour to add a class. Tap a class to change it.
                  </p>
                  <Link
                    href={`/timetable?sheet=add&day=${weekday}&at=09:00`}
                    scroll={false}
                    className="tt-secondary tt-add-week"
                  >
                    Add a class
                  </Link>
                  <a href="/timetable?edit=1" className="tt-secondary">
                    <ListIcon />
                    Edit as a list
                  </a>
                </div>
              </section>
            )}
            {tab === "changes" && (
              <ChangesView
                month={month}
                today={localToday}
                classes={classes}
                cancellations={cancellations?.ok ? cancellations.value : null}
                holidays={holidays?.ok ? holidays.value : null}
                semesterId={semester.id}
              />
            )}
            {tab === "exams" && (
              <ExamsView periods={periods} today={localToday} />
            )}
          </div>
        </>
      )}

      {sheetOpen && (
        <Sheet title={sheetTitle!} closeHref={base}>
          {notice}
          {sheetBody}
        </Sheet>
      )}
    </Shell>
  );
}
