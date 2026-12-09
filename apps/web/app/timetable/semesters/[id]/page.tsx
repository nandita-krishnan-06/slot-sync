import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CARD, DANGER, first, LINK } from "@/app/people/ui";
import { publicEnv } from "@/lib/env";
import { requireProfile } from "@/lib/session";
import { getSemester, normalizeSemesterId, weekdayIn } from "@/lib/timetable";
import { deleteSemesterAction } from "../../actions";
import { Readiness, readDay, readView, TimetableViews } from "../../ui";

export const metadata = { title: "Past semester · SlotSync" };
export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-12 text-slate-950 sm:py-20">
      <div className="mx-auto max-w-5xl space-y-6">
        <p>
          <Link href="/timetable" className={LINK}>
            Back to Timetable
          </Link>
        </p>
        {children}
      </div>
    </main>
  );
}

/** A semester the owner has ended: read-only, deletable. */
export default async function PastSemesterPage({
  params,
  searchParams,
}: Props) {
  const { id: raw } = await params;
  const id = normalizeSemesterId(raw);
  const gate = await requireProfile(
    `/timetable/semesters/${encodeURIComponent(raw)}`,
  );
  if (!id) notFound();
  const query = await searchParams;

  if (gate.state === "unavailable") {
    return (
      <Shell>
        <p role="alert">
          We could not load your account right now.{" "}
          <Link href={`/timetable/semesters/${id}`} className={LINK}>
            Try again
          </Link>
        </p>
      </Shell>
    );
  }

  const result = await getSemester(
    publicEnv().apiBaseUrl,
    gate.accessToken,
    id,
  );
  if (!result.ok) {
    if (result.reason === "rejected" && result.status === 404) notFound();
    return (
      <Shell>
        <p role="alert">
          We couldn&apos;t load this semester.{" "}
          <Link href={`/timetable/semesters/${id}`} className={LINK}>
            Try again
          </Link>
        </p>
      </Shell>
    );
  }
  const { semester, classes } = result.value;
  // The active semester is edited on the main timetable page.
  if (semester.status === "active") redirect("/timetable");

  const basePath = `/timetable/semesters/${id}`;
  return (
    <Shell>
      <h1 className="text-3xl font-semibold">Semester {semester.number}</h1>
      <p className="text-slate-700">Times are in {semester.timezone}.</p>
      <Readiness semester={semester} />
      <section aria-labelledby="classes-heading" className={CARD}>
        <h2 id="classes-heading" className="text-lg font-semibold">
          Weekly classes
        </h2>
        <TimetableViews
          classes={classes}
          view={readView(first(query.view))}
          day={readDay(
            first(query.day),
            weekdayIn(semester.timezone, new Date()),
          )}
          basePath={basePath}
        />
      </section>
      <section aria-labelledby="delete-heading" className={CARD}>
        <h2 id="delete-heading" className="text-lg font-semibold">
          Delete
        </h2>
        {first(query.confirm) === "delete" ? (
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
              <Link href={basePath} className={LINK}>
                Cancel
              </Link>
            </div>
          </form>
        ) : (
          <Link href={`${basePath}?confirm=delete`} className={LINK}>
            Delete semester
          </Link>
        )}
      </section>
    </Shell>
  );
}
