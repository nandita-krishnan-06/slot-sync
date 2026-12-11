import Link from "next/link";
import { Calendar } from "./calendar";
import { Share } from "./share";
import {
  describeWindow,
  durationText,
  findHref,
  listNames,
  names,
  sortWindows,
  windowMinutes,
  type FindQuery,
  type SearchResult,
  type Sort,
  type View,
} from "@/lib/find";

const FOCUS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";
const LINK = `text-blue-800 underline ${FOCUS}`;

/** "Riya's timetable doesn't", "Your timetable doesn't", "Riya's and Omar's timetables don't". */
export function whoseTimetables(people: string[]): string {
  const owners = people.map((name) => (name === "you" ? "your" : `${name}'s`));
  const subject = listNames(owners);
  const capital = subject.charAt(0).toUpperCase() + subject.slice(1);
  return people.length === 1
    ? `${capital} timetable doesn't`
    : `${capital} timetables don't`;
}

function Explanation({ result }: { result: SearchResult }) {
  const unknown = names(result, result.unknown_participants);
  const includesMe = result.participants.some(
    (p) => p.me && result.unknown_participants.includes(p.username),
  );
  const fixMine = includesMe && (
    <>
      {" "}
      <Link href="/timetable" className={LINK}>
        Check your timetable
      </Link>
    </>
  );
  const minimum = durationText(result.minimum_minutes);
  switch (result.outcome) {
    case "windows":
      return null;
    case "windows_with_incomplete_coverage":
      return (
        <p>
          There may be more. {whoseTimetables(unknown)} cover all of this range,
          and SlotSync never guesses that missing time is free.{fixMine}
        </p>
      );
    case "insufficient_information":
      return (
        <p>
          Not enough information yet. {whoseTimetables(unknown)} cover enough of
          this range to confirm a free {minimum}.{fixMine}
        </p>
      );
    case "no_match":
      return result.unknown_present ? (
        <p>
          No time is possible: even if every missing part of a timetable were
          free, nobody&apos;s free time lines up for {minimum}.
        </p>
      ) : (
        <p>
          No time works: there is no stretch of {minimum} when everyone is free.
        </p>
      );
  }
}

function ViewLinks({ query }: { query: FindQuery }) {
  const options: { value: View; label: string }[] = [
    { value: "list", label: "List" },
    { value: "calendar", label: "List and calendar" },
  ];
  return (
    <nav aria-label="View" className="flex flex-wrap gap-3 text-sm">
      <span className="font-medium">Show:</span>
      {options.map((option) =>
        option.value === query.view ? (
          <span
            key={option.value}
            aria-current="true"
            className="font-semibold"
          >
            {option.label}
          </span>
        ) : (
          <Link
            key={option.value}
            href={findHref({ ...query, view: option.value, week: 0 })}
            className={LINK}
          >
            {option.label}
          </Link>
        ),
      )}
    </nav>
  );
}

function SortLinks({ query }: { query: FindQuery }) {
  const options: { value: Sort; label: string }[] = [
    { value: "earliest", label: "Earliest first" },
    { value: "longest", label: "Longest first" },
  ];
  return (
    <nav aria-label="Sort times" className="flex flex-wrap gap-3 text-sm">
      <span className="font-medium">Sort:</span>
      {options.map((option) =>
        option.value === query.sort ? (
          <span
            key={option.value}
            aria-current="true"
            className="font-semibold"
          >
            {option.label}
          </span>
        ) : (
          <Link
            key={option.value}
            href={findHref({ ...query, sort: option.value })}
            className={LINK}
          >
            {option.label}
          </Link>
        ),
      )}
    </nav>
  );
}

export function Results({
  result,
  query,
}: {
  result: SearchResult;
  query: FindQuery;
}) {
  const everyone = result.participants.map((p) =>
    p.me ? "you" : p.display_name,
  );
  const windows = sortWindows(result.windows, query.sort);
  return (
    <section aria-labelledby="results-heading" className="space-y-4">
      <h2 id="results-heading" className="text-xl font-semibold">
        {windows.length === 0
          ? "No times found"
          : windows.length === 1
            ? "1 time when everyone is free"
            : `${windows.length} times when everyone is free`}
      </h2>
      <p className="text-sm text-slate-700">
        For {listNames(everyone)}, at least{" "}
        {durationText(result.minimum_minutes)}, times in {result.timezone}.
      </p>
      <Explanation result={result} />
      <ViewLinks query={query} />
      {query.view === "calendar" && <Calendar result={result} query={query} />}
      {windows.length > 0 && (
        <>
          {query.view === "calendar" && (
            <h3 className="text-lg font-semibold">List</h3>
          )}
          <SortLinks query={query} />
          <ol className="space-y-2">
            {windows.map((window) => (
              <li
                key={window.start}
                id={`w-${Date.parse(window.start)}`}
                className="rounded border border-slate-300 bg-white p-3"
              >
                <span className="font-medium">
                  {describeWindow(window, result.timezone)}
                </span>{" "}
                <span className="text-slate-700">
                  ({durationText(windowMinutes(window))})
                </span>
              </li>
            ))}
          </ol>
          <Share result={result} />
        </>
      )}
    </section>
  );
}
