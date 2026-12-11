import Link from "next/link";
import { signOut } from "@/app/auth/actions";
import { Avatar } from "@/components/avatar";
import { NotificationsLink } from "@/components/notifications-link";
import { publicEnv } from "@/lib/env";
import { photoUrl } from "@/lib/photos";
import { listGroups } from "@/lib/groups";
import { listFriendRequests } from "@/lib/people";
import { requireProfile } from "@/lib/session";
import { getMyDay, listExamPeriods, periodsNeedingExams } from "@/lib/exams";
import { todayIn } from "@/lib/schedule-changes";
import { getFreeNow } from "@/lib/free-now";
import { getUnreadCount } from "@/lib/notifications";
import { DEFAULT_TIMEZONE, getMyTimetable, readinessOf } from "@/lib/timetable";
import { FreeNow } from "./free-now";
import { Today } from "./today";

export const metadata = { title: "Home · SlotSync" };
// Signed-in pages are rendered per request and never cached or shared.
export const dynamic = "force-dynamic";

const PRIMARY_LINK =
  "inline-block rounded bg-blue-800 px-3 py-1.5 font-medium text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";
const LINK =
  "text-blue-800 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";

export default async function HomePage() {
  const gate = await requireProfile("/home");
  // The People link shows how many requests are waiting; if the count cannot
  // be loaded the link still works, so the failure is not shown here.
  const api = publicEnv().apiBaseUrl;
  const [requests, groups, timetable, day, freeNow, unread] =
    gate.state === "ready"
      ? await Promise.all([
          listFriendRequests(api, gate.accessToken),
          listGroups(api, gate.accessToken),
          getMyTimetable(api, gate.accessToken),
          getMyDay(api, gate.accessToken),
          getFreeNow(api, gate.accessToken),
          getUnreadCount(api, gate.accessToken),
        ])
      : [null, null, null, null, null, null];
  const waiting = requests?.ok ? requests.value.incoming.length : 0;
  const semester = timetable?.ok ? timetable.value.semester : null;
  const readiness = readinessOf(semester);
  // Exam periods still to come whose exam list isn't confirmed. If they
  // can't be loaded the prompt is simply left out; /timetable shows them.
  const periods =
    gate.state === "ready" && semester
      ? await listExamPeriods(api, gate.accessToken, semester.id)
      : null;
  const examPrompts =
    periods?.ok && semester
      ? periodsNeedingExams(periods.value, todayIn(semester.timezone))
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
              <Avatar
                size={56}
                src={photoUrl(gate.profile.photo_url, publicEnv().supabaseUrl)}
              />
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
            <p>
              <NotificationsLink initial={unread?.ok ? unread.value : null} />
            </p>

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
                {examPrompts.length > 0 && (
                  <li data-testid="setup-exams">
                    <span className="font-medium">Exams:</span>{" "}
                    {examPrompts.length === 1
                      ? "an exam period"
                      : `${examPrompts.length} exam periods`}{" "}
                    not confirmed yet.{" "}
                    <Link href="/timetable/exams" className={LINK}>
                      Add and confirm your exams
                    </Link>
                  </li>
                )}
              </ol>
            </section>

            <p>
              <Link href="/find" className={PRIMARY_LINK}>
                Find a time
              </Link>{" "}
              <span className="text-slate-700">
                when friends or a group are all free.
              </span>
            </p>

            <FreeNow
              initial={freeNow?.ok ? freeNow.value : null}
              timeZone={semester?.timezone ?? DEFAULT_TIMEZONE}
            />

            {day?.ok ? (
              <Today day={day.value} />
            ) : day ? (
              <p role="alert">
                We couldn&apos;t load today&apos;s schedule.{" "}
                <a href="/home" className={LINK}>
                  Try again
                </a>
              </p>
            ) : null}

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
