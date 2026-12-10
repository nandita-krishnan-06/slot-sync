import Link from "next/link";
import { redirect } from "next/navigation";
import { CARD, FOCUS, LINK, PRIMARY } from "@/app/people/ui";
import { publicEnv } from "@/lib/env";
import {
  DURATIONS,
  findHref,
  INVALID_MESSAGES,
  listNames,
  parseFindQuery,
  PRESETS,
  searchAvailability,
  getSearchPeople,
  toSearchBody,
  type FindQuery,
  type SearchOutcome,
} from "@/lib/find";
import { normalizeGroupId } from "@/lib/groups";
import { requireProfile } from "@/lib/session";
import { listTimezones } from "@/lib/timetable";
import { Picker } from "./picker";
import { Results } from "./results";

export const metadata = { title: "Find a time · SlotSync" };
// Signed-in pages are rendered per request and never cached or shared.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const INPUT = `rounded border border-slate-500 px-2 py-1 ${FOCUS}`;

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-12 text-slate-950 sm:py-20">
      <div className="mx-auto max-w-3xl space-y-6">
        <p>
          <Link href="/home" className={LINK}>
            Back to Home
          </Link>
        </p>
        <h1 className="text-3xl font-semibold">Find a time</h1>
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
          className="space-y-2 rounded border border-red-800 bg-red-50 p-4"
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
        <p role="alert" className="rounded border border-red-800 bg-red-50 p-4">
          {INVALID_MESSAGES[outcome.code] ?? INVALID_MESSAGES.invalid}
        </p>
      );
    case "rate_limited":
      return (
        <p
          role="alert"
          className="rounded border border-amber-700 bg-amber-50 p-4"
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
          className="rounded border border-amber-700 bg-amber-50 p-4"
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

  const api = publicEnv().apiBaseUrl;
  const [people, zones, outcome] = await Promise.all([
    getSearchPeople(api, gate.accessToken),
    listTimezones(api, gate.accessToken),
    query.run
      ? searchAvailability(api, gate.accessToken, toSearchBody(query))
      : Promise.resolve(null),
  ]);
  if (outcome && !outcome.ok && outcome.reason === "unauthorized") {
    redirect(`/sign-in?next=${encodeURIComponent(findHref(query))}`);
  }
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

  // "Find a time with this group" links pick the group's members now, as
  // if the group button had been pressed.
  let selected = query.people;
  const groupId = normalizeGroupId(
    Array.isArray(params.group) ? params.group[0] : params.group,
  );
  const group = people.value.groups.find((g) => g.id === groupId);
  if (group && !query.run) {
    selected = [...new Set([...selected, ...group.members])];
  }
  const timezone =
    query.timezone ??
    (outcome?.ok ? outcome.value.timezone : people.value.timezone);
  const zoneNames = zones.ok ? zones.value : [timezone];
  const customMinimum = !DURATIONS.some((d) => d.value === query.minimum);

  return (
    <Shell>
      <p className="text-slate-700">
        Pick people and a range. SlotSync shows the times when everyone picked
        is confirmed free. A missing part of anyone&apos;s timetable is never
        counted as free.
      </p>

      <form method="get" action="/find" className={`${CARD} space-y-6`}>
        <input type="hidden" name="run" value="1" />
        {query.sort !== "earliest" && (
          <input type="hidden" name="sort" value={query.sort} />
        )}
        {query.view !== "list" && (
          <input type="hidden" name="view" value={query.view} />
        )}
        <Picker
          // A new key resets the ticks whenever the address changes them.
          key={`${selected.join(",")}|${query.includeMe}`}
          data={people.value}
          selected={selected}
          includeMe={query.includeMe}
          unavailable={
            outcome && !outcome.ok && outcome.reason === "denied"
              ? outcome.usernames
              : []
          }
        />

        <fieldset className="space-y-3">
          <legend className="text-lg font-semibold">When</legend>
          <label className="flex flex-col gap-1">
            <span className="font-medium">Dates</span>
            <select name="range" defaultValue={query.preset} className={INPUT}>
              {PRESETS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap gap-4">
            <label className="flex flex-col">
              <span className="font-medium">From</span>
              <input
                type="date"
                name="from"
                defaultValue={query.startDate ?? undefined}
                className={INPUT}
              />
            </label>
            <label className="flex flex-col">
              <span className="font-medium">To</span>
              <input
                type="date"
                name="to"
                defaultValue={query.endDate ?? undefined}
                className={INPUT}
              />
            </label>
            <label className="flex flex-col">
              <span className="font-medium">Start time (optional)</span>
              <input
                type="time"
                name="start"
                step={60}
                defaultValue={query.startTime ?? undefined}
                className={INPUT}
              />
            </label>
            <label className="flex flex-col">
              <span className="font-medium">End time (optional)</span>
              <input
                type="time"
                name="end"
                step={60}
                defaultValue={query.endTime ?? undefined}
                className={INPUT}
              />
            </label>
          </div>
          <p className="text-sm text-slate-700">
            From, To and the times apply to Choose dates. Searches cover at most
            31 days, and never time that has already passed.
          </p>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-lg font-semibold">How long</legend>
          <div className="flex flex-wrap gap-4">
            <label className="flex flex-col">
              <span className="font-medium">At least</span>
              <select
                name="min"
                defaultValue={customMinimum ? 60 : query.minimum}
                className={INPUT}
              >
                {DURATIONS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col">
              <span className="font-medium">Or minutes (5 to 1440)</span>
              <input
                type="number"
                name="minc"
                min={5}
                max={1440}
                step={1}
                defaultValue={customMinimum ? query.minimum : undefined}
                className={INPUT}
              />
            </label>
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-lg font-semibold">
            Time of day (optional)
          </legend>
          <div className="flex flex-wrap gap-4">
            <label className="flex flex-col">
              <span className="font-medium">Between</span>
              <input
                type="time"
                name="fs"
                step={60}
                defaultValue={query.filterStart ?? undefined}
                className={INPUT}
              />
            </label>
            <label className="flex flex-col">
              <span className="font-medium">And</span>
              <input
                type="time"
                name="fe"
                step={60}
                defaultValue={query.filterEnd ?? undefined}
                className={INPUT}
              />
            </label>
            <label className="flex flex-col">
              <span className="font-medium">Time zone</span>
              <select name="tz" defaultValue={timezone} className={INPUT}>
                {zoneNames.map((zone) => (
                  <option key={zone} value={zone}>
                    {zone}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="text-sm text-slate-700">
            Leave the times empty to search the whole day. An end before the
            start runs past midnight, such as 22:00 to 02:00.
          </p>
        </fieldset>

        <button type="submit" className={PRIMARY}>
          Find times
        </button>
      </form>

      {outcome && !outcome.ok && (
        <SearchProblem outcome={outcome} query={query} />
      )}
      {outcome?.ok && <Results result={outcome.value} query={query} />}
    </Shell>
  );
}
