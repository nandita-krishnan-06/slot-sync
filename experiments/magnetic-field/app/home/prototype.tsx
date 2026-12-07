"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { selection, toggle } from "../../field/fixtures";
import type { Theme } from "../../field/materials";
import { Glyph } from "../interactions/controls";
import { MotionPreference } from "../interactions/motion-preference";
import { Canvas } from "./canvas";
import {
  dateLabel,
  day,
  durationText,
  groups,
  readFixture,
  scenarioKeys,
  scenarios,
  timeText,
  timezone,
  viewer,
  year,
  type Scenario,
  type Snapshot,
} from "./fixtures";
import { HomePanel, type Panel } from "./panel";

const locations = [
  { kind: "timetable", title: "Timetable" },
  { kind: "find", title: "Find a Slot" },
  { kind: "people", title: "People" },
] as const;

function SymbolIcon({ kind }: { kind: "bell" | "sun" | "moon" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {kind === "bell" ? (
        <path d="M18 9a6 6 0 0 0-12 0v4l-2 3h16l-2-3zm-8 10a2 2 0 0 0 4 0" />
      ) : kind === "moon" ? (
        <path d="M20.5 14A8.5 8.5 0 0 1 10 3.5 8.5 8.5 0 1 0 20.5 14Z" />
      ) : (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2m0-14-2 2M7 17l-2 2" />
        </>
      )}
    </svg>
  );
}

function Hero({
  snapshot,
  now,
  quantity,
  open,
  clockArt,
}: {
  snapshot: Snapshot;
  now: number;
  quantity: number;
  open: (panel: Panel, opener: HTMLElement) => void;
  clockArt: ReactNode;
}) {
  const coverageEnded = snapshot.coverage && now >= snapshot.coverage[1];
  const tag = snapshot.currentClass
    ? "IN CLASS NOW"
    : snapshot.currentFree
      ? "YOUR FREE TIME"
      : "TODAY’S TIMETABLE";
  const title =
    snapshot.currentClass?.title ??
    (snapshot.currentFree
      ? durationText(snapshot.currentFree.span[1] - now)
      : !snapshot.coverage
        ? "Finish your timetable"
        : coverageEnded
          ? "Coverage ended"
          : "Availability unknown");
  const subtitle = snapshot.currentClass
    ? "Room " +
      snapshot.currentClass.room +
      " · until " +
      timeText(snapshot.currentClass.span[1]) +
      (snapshot.laterFree
        ? " · Next free at " + timeText(snapshot.laterFree.span[0])
        : "")
    : snapshot.currentFree
      ? "Confirmed free until " +
        timeText(snapshot.currentFree.span[1]) +
        (snapshot.currentFree.boundary === "coverage" ? " · coverage ends" : "")
      : !snapshot.coverage
        ? "Confirm your timetable to establish when you’re free."
        : "There’s no confirmed free interval for the current time.";
  return (
    <section className="tc-hero" aria-labelledby="tc-hero-title">
      <div className="tc-hero-story">
        <p className="tc-kicker">{tag}</p>
        <h1
          id="tc-hero-title"
          className={
            snapshot.currentFree && !snapshot.currentClass ? "tc-duration" : ""
          }
        >
          {title}
        </h1>
        <p className="tc-hero-summary">{subtitle}</p>
        {!snapshot.coverage && (
          <button
            type="button"
            className="tc-text-action"
            onClick={(event) =>
              open({ kind: "timetable" }, event.currentTarget)
            }
          >
            Review timetable <span aria-hidden="true">↗</span>
          </button>
        )}
      </div>
      <div className="tc-hero-side">
        <div className="tc-clock">
          <div className="tc-clock-art" aria-hidden="true">
            {clockArt}
          </div>
          <div className="tc-clock-face">
            <span className="tc-kicker">
              <i /> NOW
            </span>
            <time dateTime={"2026-12-07T" + timeText(now) + ":00+05:30"}>
              {timeText(now)}
            </time>
            <small>India Standard Time</small>
          </div>
        </div>
        <button
          type="button"
          className="tc-primary tc-hero-button"
          onClick={(event) => open({ kind: "find" }, event.currentTarget)}
        >
          <span>Find a Slot</span>
          {quantity > 1 && <small>{quantity} selected</small>}
          <span aria-hidden="true">↗</span>
        </button>
      </div>
    </section>
  );
}

function FixtureControls({
  scenario,
  now,
  change,
  clock,
}: {
  scenario: Scenario;
  now: number;
  change: (scenario: Scenario) => void;
  clock: (value: number) => void;
}) {
  return (
    <details className="tc-fixtures">
      <summary>Prototype controls</summary>
      <div className="tc-fixture-controls">
        <div className="tc-fixture-control">
          <label htmlFor="tc-scenario">Scenario</label>
          <select
            id="tc-scenario"
            value={scenario}
            onChange={(event) => change(event.currentTarget.value as Scenario)}
          >
            {scenarioKeys.map((key, index) => (
              <option value={key} key={key}>
                {index + 1}. {scenarios[key].label}
              </option>
            ))}
          </select>
        </div>
        <div className="tc-fixture-control">
          <label htmlFor="tc-clock">Synthetic clock</label>
          <input
            id="tc-clock"
            type="time"
            value={timeText(now)}
            min="09:00"
            max="16:59"
            onChange={(event) => {
              const [hours, minutes] = event.currentTarget.value
                .split(":")
                .map(Number);
              if (Number.isFinite(hours + minutes)) clock(hours * 60 + minutes);
            }}
          />
        </div>
        <div className="tc-step">
          <button type="button" onClick={() => clock(now + 1)}>
            +1 min
          </button>
          <button type="button" onClick={() => clock(now + 15)}>
            +15 min
          </button>
        </div>
      </div>
    </details>
  );
}

export function HomePrototype({
  brand,
  clockArt,
}: {
  brand: ReactNode;
  clockArt: ReactNode;
}) {
  const [theme, setTheme] = useState<Theme>("light");
  const [scenario, setScenario] = useState<Scenario>("complete");
  const [now, setNow] = useState<number>(scenarios.complete.now);
  const [refreshed, setRefreshed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState<number[]>([viewer]);
  const [panel, setPanel] = useState<Panel | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (refreshTimer.current !== null) clearTimeout(refreshTimer.current);
    },
    [],
  );
  const snapshot = readFixture(scenario, now, refreshed);
  const select = (id: number) => setSelected((ids) => toggle(ids, id));
  function open(next: Panel, source: HTMLElement) {
    if (!dialog.current?.open) opener.current = source;
    setPanel(next);
  }
  useEffect(() => {
    if (panel && !dialog.current?.open) dialog.current?.showModal();
  }, [panel]);
  function close() {
    setPanel(null);
    opener.current?.focus({ preventScroll: true });
    opener.current = null;
  }
  function change(next: Scenario) {
    if (refreshTimer.current !== null) clearTimeout(refreshTimer.current);
    refreshTimer.current = null;
    setRefreshing(false);
    setRefreshed(false);
    setScenario(next);
    setNow(scenarios[next].now);
  }
  function retry() {
    if (refreshTimer.current !== null) return;
    setRefreshing(true);
    refreshTimer.current = setTimeout(() => {
      refreshTimer.current = null;
      setRefreshing(false);
      setRefreshed(true);
    }, 350);
  }
  return (
    <MotionPreference>
      <div className="tc" id="tc-start" data-theme={theme}>
        <a className="tc-skip" href="#tc-main">
          Skip to Time Canvas
        </a>
        <div className="tc-shell">
          <aside className="tc-rail">
            <a className="tc-brand" href="#tc-start" aria-label="SlotSync Home">
              {brand}
            </a>
            <nav aria-label="Main navigation" className="tc-nav">
              <a href="#tc-start" aria-current="page">
                <Glyph destination="overview" />
                <span>Home</span>
              </a>
              {locations.map(({ kind, title }) => (
                <button
                  type="button"
                  key={kind}
                  aria-haspopup="dialog"
                  onClick={(event) => open({ kind }, event.currentTarget)}
                >
                  <Glyph destination={kind} />
                  <span>{title}</span>
                </button>
              ))}
            </nav>
          </aside>
          <div className="tc-workspace">
            <header className="tc-top">
              <p>
                <time dateTime="2026-12-07">
                  {dateLabel} <span>{year}</span>
                </time>
              </p>
              <div className="tc-utilities">
                <button
                  type="button"
                  aria-label="Dark mode"
                  aria-pressed={theme === "dark"}
                  onClick={() => setTheme(theme === "light" ? "dark" : "light")}
                >
                  <SymbolIcon kind={theme === "light" ? "moon" : "sun"} />
                </button>
                <button
                  type="button"
                  aria-label="Notifications"
                  aria-haspopup="dialog"
                  onClick={(event) =>
                    open({ kind: "notifications" }, event.currentTarget)
                  }
                >
                  <SymbolIcon kind="bell" />
                </button>
                <button
                  type="button"
                  aria-label="Profile"
                  aria-haspopup="dialog"
                  onClick={(event) =>
                    open({ kind: "profile" }, event.currentTarget)
                  }
                  className="tc-profile"
                >
                  <span>RP</span>
                </button>
              </div>
            </header>
            <main id="tc-main" tabIndex={-1}>
              <Hero
                snapshot={snapshot}
                now={now}
                quantity={selected.length}
                open={open}
                clockArt={clockArt}
              />
              <Canvas
                snapshot={snapshot}
                now={now}
                selected={selected}
                select={select}
                retry={retry}
                refreshing={refreshing}
              />
              <section
                className="tc-groups"
                aria-labelledby="tc-groups-heading"
              >
                <h2 id="tc-groups-heading">Your groups</h2>
                <ul>
                  {groups.map((group) => (
                    <li key={group.title}>
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        onClick={(event) =>
                          open({ kind: "group", group }, event.currentTarget)
                        }
                      >
                        <span aria-hidden="true" className="tc-group-initials">
                          {group.initials}
                        </span>
                        <span>
                          <strong>{group.title}</strong>
                          <small>{group.detail}</small>
                        </span>
                        <span aria-hidden="true">↗</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </main>
            <FixtureControls
              scenario={scenario}
              now={now}
              change={change}
              clock={(minute) =>
                setNow(Math.max(day[0], Math.min(minute, day[1] - 1)))
              }
            />
          </div>
        </div>
        <HomePanel
          dialog={dialog}
          panel={panel}
          snapshot={snapshot}
          selected={selected}
          select={select}
          theme={theme}
          onClose={close}
          openGroup={(group) => setPanel({ kind: "group", group })}
          openFind={(ids) => {
            setSelected((current) => selection([...current, ...ids]));
            setPanel({ kind: "find" });
          }}
        />
        <span className="tc-sr">Timezone: {timezone}</span>
      </div>
    </MotionPreference>
  );
}
