import Link from "next/link";
import type { CSSProperties } from "react";
import { Avatar } from "@/components/avatar";
import { publicEnv } from "@/lib/env";
import { photoUrl } from "@/lib/photos";
import { describeGroup, listGroups } from "@/lib/groups";
import { FaceStack } from "@/app/people/face";
import { listFriendRequests } from "@/lib/people";
import { requireProfileAnd } from "@/lib/session";
import { getMyDay, listExamPeriods, periodsNeedingExams } from "@/lib/exams";
import { todayIn } from "@/lib/schedule-changes";
import { getFreeNow } from "@/lib/free-now";
import { DEFAULT_TIMEZONE, getMyTimetable, readinessOf } from "@/lib/timetable";
import { firstName } from "@/lib/find-colors";
import { dateLine, instantNow } from "@/lib/home-status";
import { FreeNow } from "./free-now";
import { Headline } from "./headline";
import { NextSteps } from "./next-steps";
import { DayNotes, Today } from "./today";
import { HEADING, TITLE } from "@/components/ui";
import "@/app/people/people.css";
import "./home.css";

export const metadata = { title: "Home · SlotSync" };
// Signed-in pages are rendered per request and never cached or shared.
export const dynamic = "force-dynamic";

const LINK =
  "text-link underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

function PlusIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

/**
 * Home (Task 037c, milestone 19 approved design): one sentence about right now and
 * the Find a time button, what needs you, today as a picture with the list
 * folded under it, then who's free now and your groups side by side.
 */
export default async function HomePage() {
  // Waiting friend requests get a card of their own; if the count cannot
  // be loaded the People destination in the navigation still works.
  const api = publicEnv().apiBaseUrl;
  const { gate, data } = await requireProfileAnd("/home", (token) =>
    Promise.all([
      listFriendRequests(api, token),
      listGroups(api, token),
      getMyTimetable(api, token),
      getMyDay(api, token),
      getFreeNow(api, token),
    ]),
  );
  const [requests, groups, timetable, day, freeNow] = data ?? [
    null,
    null,
    null,
    null,
    null,
  ];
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

  if (gate.state === "unavailable") {
    return (
      <main className="px-5 py-10 sm:py-14">
        <div className="mx-auto max-w-2xl space-y-6">
          <h1 className={TITLE}>Home</h1>
          <p role="alert">
            We could not load your account right now.{" "}
            <a href="/home" className={LINK}>
              Try again
            </a>
          </p>
        </div>
      </main>
    );
  }

  const myDay = day?.ok ? day.value : null;
  const zone = myDay?.timezone ?? semester?.timezone ?? DEFAULT_TIMEZONE;
  // The Free Right Now answer's instant when there is one, so the headline,
  // the canvas and the list all speak about the same moment.
  const nowMs = freeNow?.ok
    ? Date.parse(freeNow.value.observed_at)
    : instantNow();
  const first = firstName(gate.profile.display_name);

  return (
    <main className="home px-4 pt-4 pb-16 sm:px-8 sm:pt-8">
      <header className="home-hero">
        <div className="min-w-0">
          <p className="home-hello">
            <Avatar
              size={36}
              src={photoUrl(gate.profile.photo_url, publicEnv().supabaseUrl)}
            />
            <span>
              {dateLine(nowMs, zone)}, hi {first}
            </span>
          </p>
          <Headline
            day={myDay}
            initialNowMs={nowMs}
            greeting={`Hi, ${first}`}
          />
        </div>
        <Link href="/find" className="home-find">
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M12 3v4M12 17v4M3 12h4M17 12h4M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6" />
          </svg>
          Find a time
        </Link>
      </header>

      <NextSteps
        timetable={timetable && !timetable.ok ? "failed" : "ok"}
        semester={semester}
        readiness={readiness}
        examPeriods={examPrompts.length}
        requests={waiting}
      />

      {myDay && <DayNotes day={myDay} />}
      {day && !day.ok && (
        <p role="alert" className="home-panel">
          We couldn&apos;t load today&apos;s schedule.{" "}
          <a href="/home" className={LINK}>
            Try again
          </a>
        </p>
      )}

      <FreeNow
        initial={freeNow?.ok ? freeNow.value : null}
        timeZone={zone}
        day={myDay}
        list={myDay ? <Today day={myDay} /> : null}
      />

      <section aria-labelledby="groups-heading" className="home-panel">
        <div className="home-panel-head">
          <h2 id="groups-heading" className={HEADING}>
            Your groups
          </h2>
          {groups?.ok && groups.value.length > 0 && (
            <Link href="/groups" className="home-chip">
              All groups
            </Link>
          )}
        </div>
        {groups && !groups.ok ? (
          <p role="alert">
            We couldn&apos;t load your groups.{" "}
            <a href="/home" className={LINK}>
              Try again
            </a>
          </p>
        ) : groups && groups.value.length > 0 ? (
          <ul className="home-groups" data-testid="home-groups">
            {groups.value.map((group, i) => (
              <li key={group.id} style={{ "--i": i } as CSSProperties}>
                <Link href={`/groups/${group.id}`} className="home-group">
                  <FaceStack group={group} size={32} />
                  <strong>{group.name}</strong>
                  <span>{describeGroup(group)}</span>
                </Link>
              </li>
            ))}
            <li style={{ "--i": groups.value.length } as CSSProperties}>
              <Link href="/groups?new=1" className="home-group home-group-new">
                <PlusIcon />
                New group
              </Link>
            </li>
          </ul>
        ) : (
          <div className="home-empty">
            <p>A group lets you find a time with the same people in one tap.</p>
            <Link href="/groups?new=1" className="home-chip">
              <PlusIcon />
              New group
            </Link>
          </div>
        )}
      </section>
    </main>
  );
}
