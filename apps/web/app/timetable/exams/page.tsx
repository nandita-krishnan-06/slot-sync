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
  EXAM_PERIOD_MAX_DAYS,
  listExamPeriods,
  MAX_EXAM_PERIODS,
  periodTiming,
  ROOM_MAX,
  type Exam,
  type ExamTimetable,
} from "@/lib/exams";
import { formatDay, todayIn } from "@/lib/schedule-changes";
import { requireProfile } from "@/lib/session";
import { getMyTimetable, SUBJECT_MAX } from "@/lib/timetable";
import { TimetableNotice } from "../ui";
import {
  addExamAction,
  confirmExamsAction,
  createPeriodAction,
  deletePeriodAction,
  removeExamAction,
  updateExamAction,
  updatePeriodAction,
} from "./actions";

export const metadata = { title: "Exams · SlotSync" };
// Signed-in pages are rendered per request and never cached or shared.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const INPUT = `rounded border border-slate-500 px-2 py-1 ${FOCUS}`;
const PATH = "/timetable/exams";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-12 text-slate-950 sm:py-20">
      <div className="mx-auto max-w-3xl space-y-6">
        <p className="flex flex-wrap gap-4">
          <Link href="/home" className={LINK}>
            Back to Home
          </Link>
          <Link href="/timetable" className={LINK}>
            Timetable
          </Link>
        </p>
        <h1 className="text-3xl font-semibold">Exams</h1>
        {children}
      </div>
    </main>
  );
}

function PeriodFields({ period }: { period?: ExamTimetable["period"] }) {
  return (
    <div className="flex flex-wrap gap-4">
      <label className="flex flex-col">
        <span className="font-medium">First day</span>
        <input
          type="date"
          name="start_date"
          required
          defaultValue={period?.start_date}
          className={INPUT}
        />
      </label>
      <label className="flex flex-col">
        <span className="font-medium">From (optional)</span>
        <input
          type="time"
          name="start"
          step={60}
          defaultValue={
            period && period.start !== "00:00" ? period.start : undefined
          }
          className={INPUT}
        />
      </label>
      <label className="flex flex-col">
        <span className="font-medium">Last day</span>
        <input
          type="date"
          name="end_date"
          required
          defaultValue={period?.end_date}
          className={INPUT}
        />
      </label>
      <label className="flex flex-col">
        <span className="font-medium">Until (optional)</span>
        <input
          type="time"
          name="end"
          step={60}
          defaultValue={
            period && period.end !== "24:00" ? period.end : undefined
          }
          className={INPUT}
        />
      </label>
    </div>
  );
}

function ExamFields({
  exam,
  period,
}: {
  exam?: Exam;
  period: ExamTimetable["period"];
}) {
  return (
    <div className="flex flex-wrap gap-4">
      <label className="flex flex-col">
        <span className="font-medium">Exam date</span>
        <input
          type="date"
          name="date"
          required
          min={period.start_date}
          max={period.end_date}
          defaultValue={exam?.date ?? period.start_date}
          className={INPUT}
        />
      </label>
      <label className="flex flex-col">
        <span className="font-medium">Starts</span>
        <input
          type="time"
          name="start"
          required
          step={60}
          defaultValue={exam?.start}
          className={INPUT}
        />
      </label>
      <label className="flex flex-col">
        <span className="font-medium">Ends</span>
        <input
          type="time"
          name="end"
          required
          step={60}
          defaultValue={exam?.end}
          className={INPUT}
        />
      </label>
      <label className="flex flex-col">
        <span className="font-medium">Subject</span>
        <input
          type="text"
          name="subject"
          required
          maxLength={SUBJECT_MAX}
          defaultValue={exam?.subject}
          className={INPUT}
        />
      </label>
      <label className="flex flex-col">
        <span className="font-medium">Room (optional)</span>
        <input
          type="text"
          name="room"
          maxLength={ROOM_MAX}
          defaultValue={exam?.room ?? ""}
          className={INPUT}
        />
      </label>
    </div>
  );
}

function Period({
  item,
  index,
  semesterId,
  today,
  params,
}: {
  item: ExamTimetable;
  index: number;
  semesterId: string;
  today: string;
  params: { edit?: string; editExam?: string; confirm?: string };
}) {
  const { period, exams } = item;
  const timing = periodTiming(period, today);
  const hidden = (
    <>
      <input type="hidden" name="semester" value={semesterId} />
      <input type="hidden" name="period" value={period.id} />
      <input type="hidden" name="base_version" value={period.version} />
    </>
  );
  const heading = `exam-period-${index}`;
  return (
    <section
      aria-labelledby={heading}
      className={CARD}
      data-testid="exam-period"
    >
      <h2 id={heading} className="text-lg font-semibold">
        Exam period: {describePeriod(period)}
      </h2>
      <p className="text-slate-700">
        {timing === "current"
          ? "Happening now. "
          : timing === "upcoming"
            ? "Upcoming. "
            : "Finished. "}
        Your regular classes don&apos;t count during this period; only these
        exams do.
      </p>
      <p data-testid="exam-readiness" className="font-medium">
        {period.ready
          ? "Exams confirmed complete."
          : "Exams not confirmed yet. Until you confirm, others can't rely on your free time during this period."}
      </p>

      {exams.length === 0 ? (
        <p className="text-slate-700">No exams added yet.</p>
      ) : (
        <ol className="space-y-2" data-testid="exams">
          {exams.map((exam) => (
            <li key={exam.id} className="space-y-2">
              <p>
                <span className="font-medium">
                  {formatDay(exam.date)}, {exam.start}–{exam.end}
                </span>{" "}
                {exam.subject}
                {exam.room && ` · ${exam.room}`}
              </p>
              {params.editExam === exam.id ? (
                <form action={updateExamAction} className="space-y-3">
                  {hidden}
                  <input type="hidden" name="exam" value={exam.id} />
                  <ExamFields exam={exam} period={period} />
                  <div className="flex gap-3">
                    <button type="submit" className={PRIMARY}>
                      Save exam
                    </button>
                    <Link href={PATH} className={LINK}>
                      Cancel
                    </Link>
                  </div>
                </form>
              ) : (
                <div className="flex gap-4">
                  <Link
                    href={`${PATH}?exam=${exam.id}`}
                    className={LINK}
                    aria-label={`Edit ${exam.subject} exam`}
                  >
                    Edit
                  </Link>
                  <form action={removeExamAction}>
                    {hidden}
                    <input type="hidden" name="exam" value={exam.id} />
                    <button
                      type="submit"
                      className={LINK}
                      aria-label={`Remove ${exam.subject} exam`}
                    >
                      Remove
                    </button>
                  </form>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}

      <details
        className="space-y-3 border-t border-slate-200 pt-3"
        open={exams.length === 0}
      >
        <summary className={`cursor-pointer font-semibold ${FOCUS}`}>
          Add an exam
        </summary>
        <form action={addExamAction} className="space-y-3 pt-2">
          {hidden}
          <ExamFields period={period} />
          <button type="submit" className={SECONDARY}>
            Add exam
          </button>
        </form>
      </details>

      {!period.ready && (
        <form action={confirmExamsAction} className="space-y-2">
          <input type="hidden" name="semester" value={semesterId} />
          <input type="hidden" name="period" value={period.id} />
          <input type="hidden" name="revision" value={period.revision} />
          <button type="submit" className={PRIMARY}>
            {exams.length === 0
              ? "Confirm I have no exams in this period"
              : "Confirm my exams are complete"}
          </button>
        </form>
      )}

      <div className="space-y-2 border-t border-slate-200 pt-3">
        {params.edit === period.id ? (
          <form action={updatePeriodAction} className="space-y-3">
            {hidden}
            <PeriodFields period={period} />
            <div className="flex gap-3">
              <button type="submit" className={PRIMARY}>
                Save dates
              </button>
              <Link href={PATH} className={LINK}>
                Cancel
              </Link>
            </div>
          </form>
        ) : params.confirm === period.id ? (
          <form action={deletePeriodAction} className="space-y-2">
            {hidden}
            <p>Delete this exam period and all its exams?</p>
            <div className="flex gap-3">
              <button type="submit" className={DANGER}>
                Yes, delete exam period
              </button>
              <Link href={PATH} className={LINK}>
                Cancel
              </Link>
            </div>
          </form>
        ) : (
          <p className="flex gap-4">
            <Link href={`${PATH}?edit=${period.id}`} className={LINK}>
              Change dates
            </Link>
            <Link href={`${PATH}?delete=${period.id}`} className={LINK}>
              Delete exam period
            </Link>
          </p>
        )}
      </div>
    </section>
  );
}

export default async function ExamsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const gate = await requireProfile(PATH);
  const params = await searchParams;

  if (gate.state === "unavailable") {
    return (
      <Shell>
        <p role="alert">
          We could not load your account right now.{" "}
          <Link href={PATH} className={LINK}>
            Try again
          </Link>
        </p>
      </Shell>
    );
  }

  const api = publicEnv().apiBaseUrl;
  const mine = await getMyTimetable(api, gate.accessToken);
  const notice = <TimetableNotice code={first(params.notice)} />;
  const semester = mine.ok ? mine.value.semester : null;

  if (!mine.ok || !semester) {
    return (
      <Shell>
        {notice}
        {!mine.ok ? (
          <p role="alert">
            We couldn&apos;t load your timetable.{" "}
            <Link href={PATH} className={LINK}>
              Try again
            </Link>
          </p>
        ) : (
          <p>
            Start a semester first.{" "}
            <Link href="/timetable" className={LINK}>
              Go to Timetable
            </Link>
          </p>
        )}
      </Shell>
    );
  }

  const periods = await listExamPeriods(api, gate.accessToken, semester.id);
  const today = todayIn(semester.timezone);
  const view = {
    edit: first(params.edit),
    editExam: first(params.exam),
    confirm: first(params.delete),
  };

  return (
    <Shell>
      {notice}
      <p className="text-slate-700">
        Semester {semester.number}. Times are in {semester.timezone}. During an
        exam period your regular classes are set aside and only your exams count
        as busy. Others never see your exam subjects or rooms.
      </p>

      {!periods.ok ? (
        <p role="alert">
          We couldn&apos;t load your exam periods.{" "}
          <Link href={PATH} className={LINK}>
            Try again
          </Link>
        </p>
      ) : (
        <>
          {periods.value.length === 0 && (
            <p className="text-slate-700">No exam periods yet.</p>
          )}
          {periods.value.map((item, index) => (
            <Period
              key={item.period.id}
              item={item}
              index={index}
              semesterId={semester.id}
              today={today}
              params={view}
            />
          ))}
          {periods.value.length < MAX_EXAM_PERIODS && (
            <section aria-labelledby="add-period-heading" className={CARD}>
              <h2 id="add-period-heading" className="text-lg font-semibold">
                Add an exam period
              </h2>
              <p className="text-sm text-slate-700">
                Such as midterms or end-semester exams, up to{" "}
                {EXAM_PERIOD_MAX_DAYS} days. Leave the times empty to cover
                whole days.
              </p>
              <form action={createPeriodAction} className="space-y-3">
                <input type="hidden" name="semester" value={semester.id} />
                <PeriodFields />
                <button type="submit" className={SECONDARY}>
                  Add exam period
                </button>
              </form>
            </section>
          )}
        </>
      )}
    </Shell>
  );
}
