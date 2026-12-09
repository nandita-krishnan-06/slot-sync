import Link from "next/link";
import { signOut } from "@/app/auth/actions";
import { Avatar } from "@/components/avatar";
import { publicEnv } from "@/lib/env";
import { listGroups } from "@/lib/groups";
import { listFriendRequests } from "@/lib/people";
import { requireProfile } from "@/lib/session";
import {
  classesOn,
  getMyTimetable,
  readinessOf,
  weekdayIn,
  weekdayName,
} from "@/lib/timetable";

export const metadata = { title: "Home · SlotSync" };
// Signed-in pages are rendered per request and never cached or shared.
export const dynamic = "force-dynamic";

const LINK =
  "text-blue-800 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";

export default async function HomePage() {
  const gate = await requireProfile("/home");
  // The People link shows how many requests are waiting; if the count cannot
  // be loaded the link still works, so the failure is not shown here.
  const [requests, groups, timetable] =
    gate.state === "ready"
      ? await Promise.all([
          listFriendRequests(publicEnv().apiBaseUrl, gate.accessToken),
          listGroups(publicEnv().apiBaseUrl, gate.accessToken),
          getMyTimetable(publicEnv().apiBaseUrl, gate.accessToken),
        ])
      : [null, null, null];
  const waiting = requests?.ok ? requests.value.incoming.length : 0;
  const semester = timetable?.ok ? timetable.value.semester : null;
  const readiness = readinessOf(semester);
  // Today in the semester's own time zone: a class on "Monday" means Monday
  // where the classes happen, wherever the person is reading.
  const todayWeekday = semester ? weekdayIn(semester.timezone, new Date()) : 1;
  const todaysClasses =
    timetable?.ok && semester
      ? classesOn(timetable.value.classes, todayWeekday)
      : [];

  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-12 text-slate-950 sm:py-20">
      <div className="mx-auto max-w-lg space-y-6">
        {gate.state === "unavailable" ? (
          <>
            <h1 className="text-3xl font-semibold">Home</h1>
            <p role="alert">
              We could not load your account right now.{" "}
              <a href="/home" className={LINK}>
                Try again
              </a>
            </p>
          </>
        ) : (
          <>
            <header className="flex items-center gap-4">
              <Avatar size={56} />
              <div>
                <h1 className="text-3xl font-semibold">
                  Hi, {gate.profile.display_name}
                </h1>
                <p className="text-slate-700">
                  <span data-testid="username">@{gate.profile.username}</span>
                  {" · "}
                  {gate.profile.university.name}
                </p>
              </div>
            </header>

            <section
              aria-labelledby="setup-heading"
              className="space-y-3 rounded-lg border border-slate-300 bg-white p-5"
            >
              <h2 id="setup-heading" className="text-lg font-semibold">
                Your setup
              </h2>
              <ol className="space-y-2">
                <li>
                  <span className="font-medium">Profile:</span> done
                </li>
                <li>
                  <span className="font-medium">Privacy:</span> friends see your
                  full timetable unless you choose otherwise in{" "}
                  <Link href="/settings/privacy" className={LINK}>
                    Privacy settings
                  </Link>
                  .
                </li>
                <li data-testid="setup-timetable">
                  <span className="font-medium">Timetable:</span>{" "}
                  {timetable && !timetable.ok ? (
                    <>
                      we couldn&apos;t load it.{" "}
                      <a href="/home" className={LINK}>
                        Try again
                      </a>
                    </>
                  ) : readiness === "confirmed" ? (
                    <>
                      semester {semester?.number}, confirmed complete.{" "}
                      <Link href="/timetable" className={LINK}>
                        View timetable
                      </Link>
                    </>
                  ) : readiness === "not_confirmed" ? (
                    <>
                      semester {semester?.number}, not confirmed yet.{" "}
                      <Link href="/timetable" className={LINK}>
                        Finish and confirm your timetable
                      </Link>
                    </>
                  ) : (
                    <>
                      not started.{" "}
                      <Link href="/timetable" className={LINK}>
                        Add your timetable
                      </Link>
                    </>
                  )}
                </li>
              </ol>
            </section>

            {semester && (
              <section
                aria-labelledby="today-heading"
                className="space-y-3 rounded-lg border border-slate-300 bg-white p-5"
              >
                <h2 id="today-heading" className="text-lg font-semibold">
                  Today, {weekdayName(todayWeekday)}
                </h2>
                {todaysClasses.length === 0 ? (
                  <p className="text-slate-700">No regular classes today.</p>
                ) : (
                  <ol className="space-y-1" data-testid="today-classes">
                    {todaysClasses.map((c) => (
                      <li key={c.id}>
                        <span className="font-medium">
                          {c.start}–{c.end}
                        </span>{" "}
                        {c.subject}
                        {c.classroom && ` · ${c.classroom}`}
                      </li>
                    ))}
                  </ol>
                )}
                <p className="text-sm text-slate-700">
                  From your regular weekly timetable, in {semester.timezone}.
                  Cancellations and exams come in a later update.
                </p>
              </section>
            )}

            <section
              aria-labelledby="groups-heading"
              className="space-y-3 rounded-lg border border-slate-300 bg-white p-5"
            >
              <h2 id="groups-heading" className="text-lg font-semibold">
                Your groups
              </h2>
              {groups && !groups.ok ? (
                <p role="alert">
                  We couldn&apos;t load your groups.{" "}
                  <a href="/home" className={LINK}>
                    Try again
                  </a>
                </p>
              ) : groups && groups.value.length > 0 ? (
                <ul className="space-y-1" data-testid="home-groups">
                  {groups.value.map((group) => (
                    <li key={group.id}>
                      <Link href={`/groups/${group.id}`} className={LINK}>
                        {group.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-slate-700">
                  You&apos;re not in any groups yet.
                </p>
              )}
              <p>
                <Link href="/groups" className={LINK}>
                  See all groups or create one
                </Link>
              </p>
            </section>

            <ul className="space-y-2">
              <li>
                <Link href="/people" className={LINK}>
                  People
                  {waiting > 0 &&
                    ` (${waiting} friend ${waiting === 1 ? "request" : "requests"} waiting)`}
                </Link>
              </li>
              <li>
                <Link href="/profile" className={LINK}>
                  View or edit your profile
                </Link>
              </li>
            </ul>
          </>
        )}
        <form action={signOut}>
          <button
            type="submit"
            className="rounded border border-slate-500 px-4 py-2 font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            Sign out
          </button>
        </form>
      </div>
    </main>
  );
}
