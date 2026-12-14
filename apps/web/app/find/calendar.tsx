import Link from "next/link";
import { daysIn, piecesByDay, weekPages, type DayPiece } from "@/lib/calendar";
import {
  describeWindow,
  durationText,
  findHref,
  windowMinutes,
  type FindQuery,
  type SearchResult,
} from "@/lib/find";
import { HEADING } from "@/components/ui";

const FOCUS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";
const LINK = `text-link underline ${FOCUS}`;
const HOURS = [0, 6, 12, 18, 24];

function hhmm(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

function dayLabel(date: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(`${date}T00:00:00Z`));
}

const top = (piece: DayPiece) => `${(piece.startMinute / 1440) * 100}%`;
const height = (piece: DayPiece) =>
  `${((piece.endMinute - piece.startMinute) / 1440) * 100}%`;

/**
 * A week of days, each a 24-hour track (plan D12). Free windows are solid
 * blocks with their times written on them; a window crossing midnight is
 * a piece on each day, and every piece links to the same entry in the list
 * below. Possibly-free time that a missing timetable leaves open is drawn
 * with diagonal stripes and the word "Incomplete", never colour alone. On
 * narrow screens the days stack, one after another.
 */
export function Calendar({
  result,
  query,
}: {
  result: SearchResult;
  query: FindQuery;
}) {
  const zone = result.timezone;
  const pages = weekPages(daysIn(result.searched, zone));
  const week = Math.min(query.week, Math.max(pages.length - 1, 0));
  const days = pages[week] ?? [];
  const free = piecesByDay(result.windows, zone);
  const unknown = piecesByDay(result.unknown_spans, zone);

  return (
    <section aria-labelledby="calendar-heading" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="calendar-heading" className={HEADING}>
          Calendar
          {pages.length > 1 ? `, week ${week + 1} of ${pages.length}` : ""}
        </h3>
        {pages.length > 1 && (
          <nav aria-label="Weeks" className="flex gap-3 text-sm">
            {week > 0 ? (
              <Link
                href={findHref({ ...query, week: week - 1 })}
                className={LINK}
              >
                Previous week
              </Link>
            ) : null}
            {week < pages.length - 1 ? (
              <Link
                href={findHref({ ...query, week: week + 1 })}
                className={LINK}
              >
                Next week
              </Link>
            ) : null}
          </nav>
        )}
      </div>
      <p className="flex flex-wrap gap-4 text-sm">
        <span className="flex items-center gap-1">
          <span
            aria-hidden="true"
            className="inline-block h-3 w-5 rounded-sm bg-accent"
          />
          Everyone free
        </span>
        {result.unknown_spans.length > 0 && (
          <span className="flex items-center gap-1">
            <span
              aria-hidden="true"
              className="inline-block h-3 w-5 rounded-sm border border-warning bg-[repeating-linear-gradient(135deg,var(--cg-warning-surface)_0,var(--cg-warning-surface)_3px,var(--cg-raised)_3px,var(--cg-raised)_6px)]"
            />
            Incomplete: someone&apos;s timetable is missing here
          </span>
        )}
      </p>
      <ol className="grid grid-cols-1 gap-3 sm:grid-cols-7 sm:gap-1">
        {days.map((date) => {
          const pieces = free.get(date) ?? [];
          return (
            <li key={date} className="min-w-0">
              <h4 className="text-sm font-medium">{dayLabel(date)}</h4>
              <p className="sr-only">
                {pieces.length === 0
                  ? "No common free time"
                  : `${pieces.length} free ${pieces.length === 1 ? "time" : "times"}`}
              </p>
              <div className="relative h-48 rounded-control border border-line bg-raised sm:h-96">
                {HOURS.slice(1, -1).map((hour) => (
                  <div
                    key={hour}
                    aria-hidden="true"
                    className="absolute inset-x-0 border-t border-dashed border-line"
                    style={{ top: `${(hour / 24) * 100}%` }}
                  >
                    <span className="bg-raised px-0.5 text-[10px] text-ink-quiet">
                      {hour}:00
                    </span>
                  </div>
                ))}
                {(unknown.get(date) ?? []).map((piece) => (
                  <div
                    key={`u-${piece.window.start}`}
                    aria-hidden="true"
                    className="absolute inset-x-1 overflow-hidden rounded-sm border border-warning bg-[repeating-linear-gradient(135deg,var(--cg-warning-surface)_0,var(--cg-warning-surface)_3px,var(--cg-raised)_3px,var(--cg-raised)_6px)] text-[10px] text-ink"
                    style={{ top: top(piece), height: height(piece) }}
                  >
                    Incomplete
                  </div>
                ))}
                {pieces.map((piece) => (
                  <a
                    key={`f-${piece.window.start}-${date}`}
                    href={`#w-${Date.parse(piece.window.start)}`}
                    aria-label={`Everyone free ${describeWindow(piece.window, zone)}, ${durationText(windowMinutes(piece.window))}`}
                    className={`absolute inset-x-1 overflow-hidden rounded-sm bg-accent px-1 text-[11px] leading-tight text-on-accent ${FOCUS}`}
                    style={{
                      top: top(piece),
                      height: height(piece),
                      minHeight: "1.25rem",
                    }}
                  >
                    {hhmm(piece.startMinute)}–{hhmm(piece.endMinute)}
                  </a>
                ))}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
