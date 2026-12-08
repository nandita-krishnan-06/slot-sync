"use client";
import { useRef, useState, useEffect, type CSSProperties } from "react";
import Link from "next/link";
import {
  day,
  position,
  groups,
  nameOf,
  scenarios,
  scenarioKeys,
  timeText,
  type Scenario,
} from "../home/fixtures";
import { useGround } from "./shell";
import { Engraving } from "./engraving";
import { Atlas } from "./atlas";
import { Icon } from "./symbols";
import { Score } from "./score";
import { Picker } from "./picker";
export default function Home() {
  const g = useGround(),
    s = g.snapshot,
    [zoom, setZoom] = useState(false),
    [tray, setTray] = useState(false),
    dlg = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (tray) dlg.current?.showModal();
  }, [tray]);
  const free = g.book.original && g.book.confirmed ? s.currentFree : undefined,
    minutes = free ? free.span[1] - g.minute : 0,
    current = g.book.entries.find(
      (e) => e.weekday === 0 && e.start <= g.minute && g.minute < e.end,
    );
  const status = s.stale
    ? "Last observed"
    : free
      ? "Your free time"
      : current
        ? "In class"
        : g.book.confirmed
          ? "Your timetable"
          : "Setup";
  return (
    <>
      <div className="cg-heading">
        <div>
          <p className="cg-eyebrow">Monday, 7 December · IST</p>
          <h1 tabIndex={-1}>
            Time score<span>.</span>
          </h1>
        </div>
        <div className="home-tools">
          <button className="cg-primary" onClick={() => setTray(true)}>
            Find a Slot <Icon kind="arrow" />
          </button>
          <div className="cg-segment" aria-label="Time range">
            {["Day", "From now"].map((v, i) => (
              <button
                key={v}
                aria-pressed={zoom === !!i}
                onClick={() => setZoom(!!i)}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
      </div>
      <section className="score-sheet" aria-label="Day score">
        <div
          className="score-lead"
          data-window={!!free}
          style={
            {
              "--anchor":
                position(
                  g.minute,
                  zoom && g.minute < day[1] ? [g.minute, day[1]] : day,
                ) + "%",
            } as CSSProperties
          }
        >
          <div className="lead-type">
            <p className="cg-eyebrow">
              <i className="inkdot" />
              {status}
            </p>
            <h2>
              {free ? (
                <>
                  {minutes >= 60 && (
                    <>
                      {Math.floor(minutes / 60)}
                      <small>h</small>
                    </>
                  )}
                  {(minutes % 60 > 0 || minutes < 60) && (
                    <>
                      {minutes % 60}
                      <small>min</small>
                    </>
                  )}
                </>
              ) : current ? (
                current.title
              ) : g.book.confirmed ? (
                "Day at a glance"
              ) : (
                "Review your day"
              )}
            </h2>
            <p>
              {free
                ? (s.stale
                    ? "Previously free until "
                    : free.boundary === "coverage"
                      ? "Coverage ends at "
                      : "Free until ") + timeText(free.span[1])
                : current
                  ? "Until " + timeText(current.end)
                  : "Confirmed free time is unavailable."}
            </p>
          </div>
          <Engraving zoom={zoom} />
          <div className="lead-art" aria-hidden="true">
            <Atlas
              phase={Number(zoom) + Number(!!free) + g.selected.length - 1}
            />
          </div>
          <div className="lead-clock-wrap">
            <div className="lead-clock">
              <span className="cg-eyebrow">Now · IST</span>
              <strong>{timeText(g.minute)}</strong>
            </div>
          </div>
        </div>
        <Score zoom={zoom} />
        <div className="score-key">
          <span>Academic interval</span>
          <span>Your free window</span>
          <span>Friend’s window</span>
        </div>
      </section>
      <section className="cg-lower">
        <div>
          <p className="cg-eyebrow">Free right now</p>
          <h2>People on your score</h2>
          <div className="person-lines">
            {s.friends.map((f) => (
              <button
                aria-pressed={g.selected.includes(f.id)}
                key={f.id}
                onClick={() => g.select(f.id)}
              >
                <span>{nameOf(f.id)}</span>
                <small>
                  {f.window
                    ? (s.stale
                        ? "Last observed " +
                          timeText(s.observed ?? g.minute) +
                          " · until "
                        : f.window.boundary === "coverage"
                          ? "Coverage to "
                          : "Free until ") + timeText(f.window.span[1])
                    : f.state}
                </small>
                <b>{g.selected.includes(f.id) ? "✓" : "+"}</b>
              </button>
            ))}
            {!s.friends.length && (
              <Link href="/v2/people" prefetch={false}>
                Find a friend by username ↗
              </Link>
            )}
          </div>
        </div>
        <div className="cg-search-entry">
          <Icon kind="find" />
          <h2>Find a Slot</h2>
          <p>{g.selected.length} selected for a shared-time search</p>
          <button className="cg-primary" onClick={() => setTray(true)}>
            Choose participants <Icon kind="arrow" />
          </button>
          <Link prefetch={false} href="/v2/people?view=groups">
            Your groups · {groups.length} ↗
          </Link>
        </div>
      </section>
      <details className="cg-details">
        <summary>Timetable & setup</summary>
        <p>
          {g.book.confirmed
            ? "Timetable confirmed"
            : "Timetable needs confirmation"}
        </p>
        <Link href="/v2/timetable">Review timetable ↗</Link> ·{" "}
        <Link href="/v2/onboarding">Profile setup ↗</Link>
        <ul>
          {g.book.entries
            .filter((e) => e.weekday === 0)
            .map((e) => (
              <li key={e.id}>
                {timeText(e.start)}–{timeText(e.end)} · {e.title} · {e.room}
              </li>
            ))}
        </ul>
      </details>
      <details className="cg-details">
        <summary>Prototype controls</summary>
        <div className="cg-fields">
          <label>
            Scenario
            <select
              value={g.scenario}
              onChange={(e) => g.loadScenario(e.target.value as Scenario)}
            >
              {scenarioKeys.map((k) => (
                <option value={k} key={k}>
                  {scenarios[k].label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Clock · {timeText(g.minute)}
            <input
              type="range"
              min="540"
              max="1020"
              value={g.minute}
              onChange={(e) => g.setMinute(+e.target.value)}
            />
          </label>
          {s.stale && <button onClick={g.refresh}>Retry refresh</button>}
        </div>
      </details>
      <dialog className="cg-dialog" ref={dlg} onClose={() => setTray(false)}>
        <div className="cg-between">
          <h2>Participants</h2>
          <button
            aria-label="Close participants"
            onClick={() => dlg.current?.close()}
          >
            ×
          </button>
        </div>
        {tray && <Picker />}
        <Link className="cg-primary" prefetch={false} href="/v2/find">
          Open Find a Slot <Icon kind="arrow" />
        </Link>
      </dialog>
    </>
  );
}
