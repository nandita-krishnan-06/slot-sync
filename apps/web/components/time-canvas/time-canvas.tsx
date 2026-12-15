"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { watchAmbient } from "@/lib/ambient";
import { Engraving } from "./engraving";
import type { MyDay } from "@/lib/exams";
import type { FreeFriend } from "@/lib/free-now";
import { todayIn } from "@/lib/schedule-changes";
import {
  clockText,
  domainFor,
  friendLanes,
  itemSpan,
  minuteOfDay,
  personalMarks,
  place,
  position,
  ticks,
  type Mark,
  type Span,
} from "@/lib/time-canvas";
import { HEADING, HINT, SECTION } from "@/components/ui";
import "./time-canvas.css";

/** Friends drawn as lanes; the rest are in the Free right now list. */
export const MAX_FRIEND_LANES = 5;

const at = (a: number, b: number) =>
  ({ "--a": `${a}%`, "--b": `${b}%` }) as CSSProperties;

function Ticks({
  domain,
  now = null,
  labels,
}: {
  domain: Span;
  now?: number | null;
  labels?: boolean;
}) {
  // Long days are labelled every two hours; no label crowds the time now.
  const every = domain[1] - domain[0] > 8 * 60 ? 120 : 60;
  return ticks(domain).map((minute) => {
    const p = position(minute, domain);
    const label =
      labels &&
      minute % every === 0 &&
      (now === null || Math.abs(minute - now) >= 40);
    return (
      <span key={minute} className="tc-tick" style={at(p, p)}>
        {label && <span>{clockText(minute)}</span>}
      </span>
    );
  });
}

function Now({
  now,
  domain,
  label,
}: {
  now: number | null;
  domain: Span;
  label?: boolean;
}) {
  if (now === null || now < domain[0] || now > domain[1]) return null;
  const p = position(now, domain);
  return (
    <span
      className="tc-now"
      style={at(p, p)}
      data-testid={label ? "tc-now" : undefined}
    >
      {label && <b>{clockText(Math.floor(now))}</b>}
    </span>
  );
}

function PersonalMark({ mark, domain }: { mark: Mark; domain: Span }) {
  const placed = place(mark.span, domain);
  if (!placed) return null;
  const time = `${clockText(mark.span[0])}–${clockText(mark.span[1])}`;
  let className = `tc-mark tc-${mark.kind}`;
  if (mark.kind === "free" && mark.current) className += " tc-current";
  const off = "off" in mark ? mark.off : null;
  if (off) className += " tc-off";
  return (
    <div
      className={className}
      style={at(placed[0], placed[1])}
      data-kind={mark.kind}
      data-start={mark.span[0]}
      data-end={mark.span[1]}
      title={`${mark.label} ${time}`}
    >
      <span>{mark.label}</span>
      {off && <span>{off}</span>}
      {mark.kind === "free" && mark.current && <span>Now</span>}
      {mark.kind === "free" && mark.current && <Engraving />}
    </div>
  );
}

/**
 * Home's Time Canvas (Task 034f, plan D6): today on one axis, with your
 * timetable and the friends Free Right Now says are free. It is a picture
 * of the lists below it, which stay the readable source, so the drawing is
 * hidden from assistive technology. Unknown and stale are told apart by
 * pattern and by words, never by colour alone.
 */
export function TimeCanvas({
  day,
  nowMs,
  free,
  stale,
  checkedAt,
}: {
  day: MyDay;
  /** The current instant, from the Free Right Now clock; null if unknown. */
  nowMs: number | null;
  /** Friends free at nowMs; empty when the answer can't be shown. */
  free: readonly FreeFriend[];
  /** The Free Right Now answer couldn't be refreshed. */
  stale: boolean;
  /** 'HH:MM' of that answer, for the stale label. */
  checkedAt: string | null;
}) {
  const tz = day.timezone;
  // Whole minutes, so the server and the browser draw the same picture.
  const now =
    nowMs !== null && todayIn(tz, new Date(nowMs)) === day.date
      ? Math.floor(minuteOfDay(nowMs, tz))
      : null;
  const domain = domainFor(day.items.map(itemSpan), now);
  const marks = personalMarks(day, domain, now);
  const friends =
    now === null || nowMs === null
      ? []
      : friendLanes(free, nowMs, now, tz, stale);
  const shown = friends.slice(0, MAX_FRIEND_LANES);
  const hasUnknown = marks.some((m) => m.kind === "unknown");
  const plot = useRef<HTMLDivElement>(null);
  useEffect(() => (plot.current ? watchAmbient(plot.current) : undefined), []);

  return (
    <section
      aria-labelledby="canvas-heading"
      className={`space-y-3 ${SECTION}`}
      data-testid="time-canvas"
    >
      <h2 id="canvas-heading" className={HEADING}>
        Your day
      </h2>
      <p className={HINT}>
        A picture of today in {tz}. The lists below say the same in words.
      </p>
      <div
        ref={plot}
        className="tc-plot"
        aria-hidden="true"
        data-ambient="stopped"
      >
        <div className="tc-lane tc-lane-ruler">
          <span className="tc-lane-name" />
          <div className="tc-track">
            <Ticks domain={domain} now={now} labels />
            <Now now={now} domain={domain} label />
          </div>
        </div>
        <div className="tc-lane" data-testid="tc-you">
          <span className="tc-lane-name font-semibold">You</span>
          <div className="tc-track">
            <Ticks domain={domain} />
            {marks.map((mark) => (
              <PersonalMark
                key={`${mark.kind}-${mark.span[0]}-${mark.span[1]}-${mark.label}`}
                mark={mark}
                domain={domain}
              />
            ))}
            <Now now={now} domain={domain} />
          </div>
        </div>
        {shown.map((friend) => {
          const placed = place(friend.span, domain);
          return (
            <div
              className="tc-lane"
              key={friend.username}
              data-testid="tc-friend"
            >
              <span className="tc-lane-name" title={friend.name}>
                <span className="md:hidden">{friend.initials}</span>
                <span className="max-md:hidden">{friend.name}</span>
              </span>
              <div className="tc-track">
                <Ticks domain={domain} />
                {placed && (
                  <div
                    className={`tc-mark tc-friend${friend.stale ? " tc-stale" : ""}`}
                    style={at(placed[0], placed[1])}
                    data-start={friend.span[0]}
                    data-end={friend.span[1]}
                    data-stale={friend.stale || undefined}
                  >
                    {friend.stale && (
                      <span>
                        Last checked{checkedAt ? ` ${checkedAt}` : ""}
                      </span>
                    )}
                    <span>{friend.until}</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {friends.length > shown.length && (
        <p className={HINT}>
          {friends.length - shown.length} more free friends are in the list
          below.
        </p>
      )}
      <ul
        className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-quiet"
        aria-hidden="true"
      >
        <li>
          <span className="tc-key-swatch tc-class" />
          Class
        </li>
        <li>
          <span className="tc-key-swatch tc-free" />
          Free
        </li>
        {hasUnknown && (
          <li>
            <span className="tc-key-swatch tc-unknown" />
            Unknown (timetable not confirmed)
          </li>
        )}
        {shown.length > 0 && (
          <li>
            <span
              className={`tc-key-swatch tc-friend${stale ? " tc-stale" : ""}`}
            />
            {stale ? "Friend free, not refreshed" : "Friend free"}
          </li>
        )}
      </ul>
    </section>
  );
}
