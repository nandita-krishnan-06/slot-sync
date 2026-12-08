"use client";
import { useId, type CSSProperties } from "react";
import {
  bounds,
  position,
  timeText,
  day,
  nameOf,
  type Span,
} from "../home/fixtures";
import { useGround } from "./shell";
function Ribbon({
  span,
  domain,
  tone,
  label,
}: {
  span: Span;
  domain: Span;
  tone: string;
  label: string;
}) {
  const b = bounds(span, domain),
    id = useId();
  if (!b) return null;
  const d =
    "M0 22C18 22 24 2 46 5S76 31 100 12V32C78 32 62 44 43 36S13 25 0 34Z";
  return (
    <div
      className={"cg-ribbon " + tone}
      role="img"
      aria-label={label + " " + span.map(timeText).join(" to ")}
      style={
        {
          "--start": b[0] + "%",
          "--length": b[1] - b[0] + "%",
        } as CSSProperties
      }
    >
      <svg viewBox="0 0 100 42" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <clipPath id={id}>
            <path d={d} />
          </clipPath>
        </defs>
        <g className="ribbon-paper">
          <path d={d} fill="currentColor" />
          <g
            clipPath={`url(#${id})`}
            fill="none"
            stroke="var(--ink)"
            opacity=".46"
            strokeWidth=".62"
          >
            {Array.from({ length: 8 }, (_, i) => (
              <path
                key={i}
                d={`M0 ${21 + i * 2}C23 ${22 + i} 26 ${-1 + i * 2} 47 ${6 + i * 2}S79 ${35 + i * 1.2} 100 ${12 + i * 2}`}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>
        </g>
      </svg>
    </div>
  );
}
export function Score({ zoom }: { zoom: boolean }) {
  const { snapshot: s, minute, book, selected, select } = useGround(),
    domain: Span = zoom && minute < day[1] ? [minute, day[1]] : day;
  const now = position(minute, domain),
    classes = book.entries.filter((e) => e.weekday === 0);
  const ticks = [
    domain[0],
    ...Array.from({ length: 8 }, (_, i) => 600 + i * 60).filter(
      (t) => t - domain[0] >= 35 && t < domain[1],
    ),
    domain[1],
  ];
  return (
    <div className="score-wrap">
      <div className="score-labels">
        <span>
          Local time <small>IST</small>
        </span>
        <b>Your timetable</b>
        {s.friends.map((f) => (
          <button
            key={f.id}
            aria-pressed={selected.includes(f.id)}
            onClick={() => select(f.id)}
          >
            {nameOf(f.id)} <small>{selected.includes(f.id) ? "✓" : "+"}</small>
          </button>
        ))}
      </div>
      <div
        key={domain.join("-") + s.label}
        className="score-plot"
        style={
          {
            "--now": now + "%",
            "--lanes": s.friends.length + 1,
          } as CSSProperties
        }
      >
        <div className="score-ticks">
          {ticks.map((t) => (
            <span
              key={t}
              style={{ "--pos": position(t, domain) + "%" } as CSSProperties}
            >
              {timeText(t)}
            </span>
          ))}
        </div>
        <div className="score-lanes">
          <div className="score-lane">
            {classes.map((e) => (
              <Ribbon
                key={e.id}
                domain={domain}
                span={[e.start, e.end]}
                tone="academic"
                label={e.title}
              />
            ))}
            {book.original &&
              book.confirmed &&
              s.free.map((w) => (
                <Ribbon
                  key={w.span[0]}
                  domain={domain}
                  span={w.span}
                  tone={s.stale ? "stale" : "personal"}
                  label={s.stale ? "Previous free window" : "Free"}
                />
              ))}
          </div>
          {s.friends.map((f, i) => (
            <div
              className={"score-lane " + (!f.window ? "lane-" + f.state : "")}
              key={f.id}
              data-selected={selected.includes(f.id)}
            >
              {f.window && (
                <Ribbon
                  span={f.window.span}
                  domain={domain}
                  tone={f.state === "stale" ? "stale" : "friend" + (i % 3)}
                  label={nameOf(f.id) + " " + f.state}
                />
              )}
            </div>
          ))}
        </div>
        <i className="score-now" aria-hidden="true">
          <b>{timeText(minute)}</b>
        </i>
      </div>
    </div>
  );
}
