import Link from "next/link";
import {
  durationText,
  findHref,
  listNames,
  names,
  windowMinutes,
  describeWindow,
  sortWindows,
  type FindQuery,
  type Sort,
  type SearchPeople,
  type SearchResult,
} from "@/lib/find";
import { firstName, hueFor, initials } from "@/lib/find-colors";
import {
  dayPicture,
  dayTitle,
  timeRange,
  windowsOn,
  type StripDay,
} from "@/lib/find-days";
import { LINK } from "@/components/ui";
import { Share } from "./share";
import { ShareSheet } from "./share-sheet";

/** "Riya's timetable doesn't", "Your timetable doesn't", "Riya's and Omar's timetables don't". */
export function whoseTimetables(people: string[]): string {
  const owners = people.map((name) => (name === "you" ? "your" : `${name}'s`));
  const subject = listNames(owners);
  const capital = subject.charAt(0).toUpperCase() + subject.slice(1);
  return people.length === 1
    ? `${capital} timetable doesn't`
    : `${capital} timetables don't`;
}

/** Why there are no times, or why there may be more (FIND-04). */
export function Explanation({ result }: { result: SearchResult }) {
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
        <p className="find-note">
          There may be more. {whoseTimetables(unknown)} cover all of this range,
          and SlotSync never guesses that missing time is free.{fixMine}
        </p>
      );
    case "insufficient_information":
      return (
        <p className="find-note">
          Not enough information yet. {whoseTimetables(unknown)} cover enough of
          this range to confirm a free {minimum}.{fixMine}
        </p>
      );
    case "no_match":
      return result.unknown_present ? (
        <p className="find-note">
          No time is possible: even if every missing part of a timetable were
          free, nobody&apos;s free time lines up for {minimum}.
        </p>
      ) : (
        <p className="find-note">
          No time works: there is no stretch of {minimum} when everyone is free.
        </p>
      );
  }
}

/**
 * The chosen day as ribbons (plan D6): one per person, filled where they
 * are free, striped where their time is not known, and an "All free" row
 * glowing where everyone overlaps for long enough. A picture of what the
 * list below says in words, so it is hidden from screen readers.
 */
export function DayRibbons({
  result,
  data,
  date,
}: {
  result: SearchResult;
  data: SearchPeople;
  date: string;
}) {
  const picture = dayPicture(result, date, result.lanes);
  const person = new Map(result.participants.map((p) => [p.username, p]));
  return (
    <figure className="find-ribbons">
      <div className="find-ribbons-grid" aria-hidden="true">
        <span />
        <div className="find-hours">
          {picture.hours.map((h) => (
            <span
              key={h.label}
              style={{ left: `${h.minute}%` }}
              data-edge={
                h.minute <= 0 ? "start" : h.minute >= 100 ? "end" : undefined
              }
            >
              {h.label}
            </span>
          ))}
        </div>
        {picture.lanes.map((lane, index) => {
          const who = person.get(lane.username);
          const name = who?.me
            ? "You"
            : firstName(who?.display_name ?? lane.username);
          const hue = hueFor(lane.username, data);
          return (
            <div key={lane.username} className="contents">
              <span className="find-lane-name">
                <i style={{ background: `var(--cg-${hue})` }}>
                  {initials(who?.display_name ?? lane.username)}
                </i>
                <span>{name}</span>
              </span>
              <div
                className="find-lane"
                style={
                  { "--lane-delay": `${index * 70}ms` } as React.CSSProperties
                }
              >
                {lane.unknown.map((s, i) => (
                  <span
                    key={`u${i}`}
                    className="find-unknown"
                    style={{ left: `${s.left}%`, width: `${s.width}%` }}
                  >
                    {s.width > 30
                      ? "Timetable not finished"
                      : s.width > 12
                        ? "Not known"
                        : ""}
                  </span>
                ))}
                {lane.free.map((s, i) => (
                  <span
                    key={`f${i}`}
                    className="find-free"
                    style={{
                      left: `${s.left}%`,
                      width: `${s.width}%`,
                      background: `var(--cg-${hue})`,
                    }}
                  />
                ))}
              </div>
            </div>
          );
        })}
        <span className="find-lane-name find-all-name">All free</span>
        <div className="find-all">
          {picture.windows.map((w) => (
            <span
              key={w.left}
              className="find-all-window"
              data-short={w.width < 9 || undefined}
              style={{ left: `${w.left}%`, width: `${w.width}%` }}
            >
              {w.width >= 9 ? w.label : w.label.split("–")[0]}
            </span>
          ))}
          {picture.tooShort.map((s) => (
            <span
              key={`s${s.left}`}
              className="find-all-short"
              style={{ left: `${s.left}%`, width: `${s.width}%` }}
            >
              {s.width >= 7 ? "Too short" : ""}
            </span>
          ))}
        </div>
      </div>
      <figcaption className="find-caption">
        Filled bars are free time. Striped means not known yet, which never
        counts as free. Dashed green is time you&apos;re all free that&apos;s
        shorter than you asked for.
      </figcaption>
    </figure>
  );
}

/** The chosen day's times as big rows, each with Share. */
export function DayTimes({
  result,
  days,
  date,
  today,
  query,
}: {
  result: SearchResult;
  days: StripDay[];
  date: string;
  today: string;
  query: FindQuery;
}) {
  const todays = windowsOn(result, date);
  const everyone = listNames(
    result.participants.map((p) => (p.me ? "you" : p.display_name)),
  );
  const title = dayTitle(date, today);
  const next = days.find((d) => d.date > date && d.count > 0);
  return (
    <section aria-labelledby="day-heading" className="space-y-3">
      <h2 id="day-heading" className="text-xl font-bold">
        {todays.length === 0
          ? `${title}: no times`
          : `${title}: ${todays.length} ${todays.length === 1 ? "time works" : "times work"}`}
      </h2>
      {todays.length > 0 ? (
        <ol className="find-rows">
          {todays.map((w) => (
            <li
              key={w.start}
              id={`w-${Date.parse(w.start)}`}
              className="find-row"
            >
              <span className="find-row-time">
                {timeRange(w, result.timezone)}
              </span>
              <span className="find-row-who">
                {capitalise(durationText(windowMinutes(w)))}, {everyone}
              </span>
              <ShareSheet
                result={result}
                window={w}
                label={describeWindow(w, result.timezone)}
              />
            </li>
          ))}
        </ol>
      ) : (
        <p className="find-empty">
          There&apos;s no time on this day when{" "}
          {result.participants.length === 1
            ? "you are"
            : `all ${result.participants.length} of you are`}{" "}
          known to be free for {durationText(result.minimum_minutes)}.{" "}
          {next ? (
            <Link
              href={findHref({ ...query, run: true, day: next.date })}
              className={LINK}
              scroll={false}
            >
              Next day with a time: {dayTitle(next.date, today)}
            </Link>
          ) : (
            "Try a shorter time, or fewer people."
          )}
        </p>
      )}
    </section>
  );
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Every time in the search, folded away (plan D9), sortable, with Share. */
export function AllTimes({
  result,
  query,
}: {
  result: SearchResult;
  query: FindQuery;
}) {
  if (result.windows.length === 0) return null;
  const windows = sortWindows(result.windows, query.sort);
  const options: { value: Sort; label: string }[] = [
    { value: "earliest", label: "Earliest first" },
    { value: "longest", label: "Longest first" },
  ];
  return (
    <details
      className="find-more"
      open={query.sort !== "earliest" || undefined}
    >
      <summary className="find-more-summary">
        Show all {windows.length} {windows.length === 1 ? "time" : "times"} as a
        list
      </summary>
      <div className="find-more-body">
        <nav aria-label="Sort times" className="flex flex-wrap gap-3 text-sm">
          <span className="font-semibold">Sort:</span>
          {options.map((option) =>
            option.value === query.sort ? (
              <span
                key={option.value}
                aria-current="true"
                className="font-bold"
              >
                {option.label}
              </span>
            ) : (
              <Link
                key={option.value}
                href={findHref({ ...query, run: true, sort: option.value })}
                className={LINK}
                scroll={false}
              >
                {option.label}
              </Link>
            ),
          )}
        </nav>
        <ol className="space-y-1">
          {windows.map((w) => (
            <li key={w.start}>
              <span className="font-semibold">
                {describeWindow(w, result.timezone)}
              </span>{" "}
              <span className="text-ink-quiet">
                ({durationText(windowMinutes(w))})
              </span>
            </li>
          ))}
        </ol>
        <Share result={result} />
      </div>
    </details>
  );
}
