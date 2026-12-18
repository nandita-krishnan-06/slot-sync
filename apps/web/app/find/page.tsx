import Link from "next/link";
import { redirect } from "next/navigation";
import { publicEnv } from "@/lib/env";
import {
  findHref,
  hasSelection,
  INVALID_MESSAGES,
  listNames,
  parseFindQuery,
  searchAvailability,
  getSearchPeople,
  toSearchBody,
  type FindQuery,
  type SearchOutcome,
} from "@/lib/find";
import {
  addDays,
  chosenDay,
  dayTitle,
  soonest,
  stripDays,
  timeRange,
  todayIn,
} from "@/lib/find-days";
import { normalizeGroupId } from "@/lib/groups";
import { requireProfile } from "@/lib/session";
import { listTimezones } from "@/lib/timetable";
import { LINK, TITLE } from "@/components/ui";
import { FindControls } from "./controls";
import { AllTimes, DayRibbons, DayTimes, Explanation } from "./day-view";
import { FindLive } from "./live";
import "./find.css";

export const metadata = { title: "Find a time · SlotSync" };
// Signed-in pages are rendered per request and never cached or shared.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function Shell({
  children,
  aside,
}: {
  children: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <main className="px-5 py-8 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-5xl space-y-7">
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
          <h1 className={TITLE}>Find a time</h1>
          {aside}
        </div>
        {children}
      </div>
    </main>
  );
}

function SearchProblem({
  outcome,
  query,
}: {
  outcome: Exclude<SearchOutcome, { ok: true }>;
  query: FindQuery;
}) {
  switch (outcome.reason) {
    case "denied": {
      // Nothing was searched: results never cover fewer people than were
      // picked (AC-05, AC-16). The picks stay until the requester changes
      // them, and the link below is that explicit change.
      const without = {
        ...query,
        people: query.people.filter((u) => !outcome.usernames.includes(u)),
      };
      return (
        <div
          role="alert"
          className="space-y-2 rounded-r-control border-l-4 border-danger bg-danger-surface px-4 py-3"
        >
          <p className="font-medium">
            You can&apos;t search with{" "}
            {listNames(outcome.usernames.map((u) => `@${u}`))} right now, so
            nothing was searched.
          </p>
          <p>
            They are still picked below. Untick them, or{" "}
            <Link href={findHref(without)} className={LINK}>
              search without them
            </Link>
            .
          </p>
        </div>
      );
    }
    case "invalid":
      return (
        <p
          role="alert"
          className="rounded-r-control border-l-4 border-danger bg-danger-surface px-4 py-3"
        >
          {INVALID_MESSAGES[outcome.code] ?? INVALID_MESSAGES.invalid}
        </p>
      );
    case "rate_limited":
      return (
        <p
          role="alert"
          className="rounded-r-control border-l-4 border-warning bg-warning-surface px-4 py-3"
        >
          That&apos;s a lot of searches in a minute. Try again in{" "}
          {outcome.retryAfter} seconds.{" "}
          <Link href={findHref(query)} className={LINK}>
            Search again
          </Link>
        </p>
      );
    default:
      return (
        <p
          role="alert"
          className="rounded-r-control border-l-4 border-warning bg-warning-surface px-4 py-3"
        >
          We couldn&apos;t search right now, so no times are shown.{" "}
          <Link href={findHref(query)} className={LINK}>
            Try again
          </Link>
        </p>
      );
  }
}

export default async function FindPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const query = parseFindQuery(params);
  const gate = await requireProfile(findHref(query));
  if (gate.state === "unavailable") {
    return (
      <Shell>
        <p role="alert">
          We could not load your account right now.{" "}
          <Link href={findHref(query)} className={LINK}>
            Try again
          </Link>
        </p>
      </Shell>
    );
  }

  // "Find a time with this group" links pick the group's members now, as
  // if the group button had been pressed.
  const groupId = normalizeGroupId(
    Array.isArray(params.group) ? params.group[0] : params.group,
  );
  const api = publicEnv().apiBaseUrl;
  const people = await getSearchPeople(api, gate.accessToken);
  if (!people.ok) {
    return (
      <Shell>
        <p role="alert">
          We couldn&apos;t load the people you can search with.{" "}
          <Link href={findHref(query)} className={LINK}>
            Try again
          </Link>
        </p>
      </Shell>
    );
  }
  const group = people.value.groups.find((g) => g.id === groupId);
  const picked: FindQuery =
    group && !query.run
      ? {
          ...query,
          people: [...new Set([...query.people, ...group.members])],
        }
      : query;

  // The search runs for whoever is picked, you alone included (AC-28), and
  // carries ribbons for the chosen day; with no day yet, today's.
  const zone = picked.timezone ?? people.value.timezone;
  const lanesDay = picked.day ?? todayIn(zone);
  const [zones, outcome] = await Promise.all([
    listTimezones(api, gate.accessToken),
    hasSelection(picked)
      ? searchAvailability(
          api,
          gate.accessToken,
          toSearchBody(picked, lanesDay),
        )
      : Promise.resolve(null),
  ]);
  if (outcome && !outcome.ok && outcome.reason === "unauthorized") {
    redirect(`/sign-in?next=${encodeURIComponent(findHref(query))}`);
  }

  let result = outcome?.ok ? outcome.value : null;
  const timezone = picked.timezone ?? result?.timezone ?? people.value.timezone;
  const zoneNames = zones.ok ? zones.value : [timezone];
  const days = result ? stripDays(result) : [];
  const day = chosenDay(days, picked.day);
  // The day asked for was not searched (the dates changed): show the first
  // day instead, which needs its ribbons from one more search.
  if (result && result.lanes_day !== day && day) {
    const again = await searchAvailability(
      api,
      gate.accessToken,
      toSearchBody(picked, day),
    );
    if (again.ok) result = again.value;
  }
  const today = days[0]?.date ?? todayIn(timezone);
  // Ribbons are for the day asked for; another day needs another search.
  const ribbonsReady = result !== null && result.lanes_day === day;
  const first = result ? soonest(result) : null;

  return (
    <Shell
      aside={
        first &&
        result &&
        result.participants.length > 1 && (
          <p className="find-soonest">
            <Link
              href={findHref({ ...picked, run: true, day: first.date })}
              scroll={false}
              className="rounded-sm"
            >
              Next time you&apos;re all free:{" "}
              {first.date === today
                ? "today"
                : first.date === addDays(today, 1)
                  ? "tomorrow"
                  : dayTitle(first.date, today)}
              , {timeRange(first.window, result.timezone)}
            </Link>
          </p>
        )
      }
    >
      <FindLive>
        <FindControls
          data={people.value}
          query={picked}
          days={days}
          day={day}
          zoneNames={zoneNames}
          timezone={timezone}
          unavailable={
            outcome && !outcome.ok && outcome.reason === "denied"
              ? outcome.usernames
              : []
          }
        />
        <div className="find-results">
          {!hasSelection(picked) && (
            <p className="find-empty">
              Pick someone, or yourself, to see when you&apos;re free.
            </p>
          )}
          {outcome && !outcome.ok && (
            <SearchProblem outcome={outcome} query={picked} />
          )}
          {result && (
            <>
              {ribbonsReady && (
                <DayRibbons result={result} data={people.value} date={day} />
              )}
              <Explanation result={result} />
              <DayTimes
                result={result}
                days={days}
                date={day}
                today={today}
                query={picked}
              />
              <AllTimes result={result} query={picked} />
            </>
          )}
        </div>
      </FindLive>
    </Shell>
  );
}
