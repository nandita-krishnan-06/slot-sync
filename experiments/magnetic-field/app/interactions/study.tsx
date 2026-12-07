"use client";

import Link from "next/link";
import { MotionConfig, motion } from "motion/react";
import { useState } from "react";
import { OverlayStudy, Stamp } from "../identity/graphics";
import { SoftJoin } from "../identity/soft-join";
import { ActionStudies } from "./actions";
import { ContinuousTabs, layoutSettle, Navigation, Segments } from "./controls";
import { MotionPreference, useReducedMotion } from "./motion-preference";
import { ParticipantStudy } from "./participants";

const schedule = [
  {
    id: 1,
    day: "Monday",
    time: "09:00",
    course: "Data Structures",
    place: "Room B-204",
    detail: "Lecture",
  },
  {
    id: 2,
    day: "Monday",
    time: "11:00",
    course: "Interaction Design",
    place: "Studio 2",
    detail: "Workshop",
  },
  {
    id: 3,
    day: "Monday",
    time: "14:00",
    course: "Applied Mathematics",
    place: "Room C-102",
    detail: "Tutorial",
  },
  {
    id: 4,
    day: "Tuesday",
    time: "10:00",
    course: "Computer Networks",
    place: "Room B-108",
    detail: "Lecture",
  },
  {
    id: 5,
    day: "Tuesday",
    time: "13:00",
    course: "Design Research",
    place: "Studio 1",
    detail: "Seminar",
  },
] as const;

function TimetableStudy() {
  const [view, setView] = useState<"Day" | "Week">("Day");
  const [day, setDay] = useState<"Monday" | "Tuesday">("Monday");
  const [sorted, setSorted] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const reduced = useReducedMotion();
  const days = view === "Day" ? [day] : (["Monday", "Tuesday"] as const);
  return (
    <section
      id="timetable"
      aria-labelledby="iq-timetable"
      className="iq-station"
    >
      <header className="iq-station-head">
        <div>
          <p className="iq-overline">View switching</p>
          <h2 id="iq-timetable">Your timetable</h2>
        </div>
        <Segments
          label="Timetable view"
          options={["Day", "Week"] as const}
          value={view}
          choose={setView}
        />
      </header>
      <div className="iq-toolbar">
        {view === "Day" && (
          <Segments
            label="Schedule day"
            options={["Monday", "Tuesday"] as const}
            value={day}
            choose={setDay}
          />
        )}
        <div className="iq-toolbar-actions">
          <button
            className="iq-small-action"
            type="button"
            aria-pressed={sorted}
            onClick={() => setSorted(!sorted)}
          >
            Sort by course
          </button>
          <button
            className="iq-small-action"
            type="button"
            aria-pressed={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            Expanded details
          </button>
        </div>
      </div>
      {days.map((label) => {
        const visible = schedule.filter((entry) => entry.day === label);
        if (sorted) visible.sort((a, b) => a.course.localeCompare(b.course));
        return (
          <div key={label} className="iq-agenda-group">
            <h3>{label}</h3>
            <ul aria-label={label + " timetable"} className="iq-agenda">
              {visible.map((entry) => (
                <motion.li
                  key={entry.id}
                  layout={reduced ? false : "position"}
                  transition={layoutSettle}
                >
                  <time>{entry.time}</time>
                  <span>
                    <strong>{entry.course}</strong>
                    {expanded && (
                      <small>
                        {entry.detail} · {entry.place}
                      </small>
                    )}
                  </span>
                  {!expanded && <span className="iq-room">{entry.place}</span>}
                </motion.li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}

function FindStudy() {
  const [view, setView] = useState<"List" | "Calendar">("List");
  return (
    <section id="find" aria-labelledby="iq-find" className="iq-station">
      <header className="iq-station-head">
        <div>
          <p className="iq-overline">Example search view</p>
          <h2 id="iq-find">Find a Slot</h2>
        </div>
        <Segments
          label="Slot view"
          options={["List", "Calendar"] as const}
          value={view}
          choose={setView}
        />
      </header>
      {view === "List" ? (
        <div className="iq-slot-list" aria-label="Example slot list">
          <strong>12:00–14:00</strong>
          <span>Example slot · Monday</span>
        </div>
      ) : (
        <div className="iq-calendar" aria-label="Example slot calendar">
          <div className="iq-axis" aria-hidden="true">
            <span>11:00</span>
            <span>12:00</span>
            <span>13:00</span>
            <span>14:00</span>
            <span>15:00</span>
          </div>
          <div className="iq-calendar-track">
            <p>Monday · 12:00–14:00</p>
          </div>
        </div>
      )}
      <ActionStudies />
    </section>
  );
}

function PeopleStudy({ dark }: { dark: boolean }) {
  const [tab, setTab] = useState<"Friends" | "Groups" | "Requests">("Friends");
  return (
    <section id="people" aria-labelledby="iq-people" className="iq-station">
      <header className="iq-station-head">
        <div>
          <p className="iq-overline">Continuous tabs</p>
          <h2 id="iq-people">People</h2>
        </div>
      </header>
      <ContinuousTabs
        label="People views"
        tabs={["Friends", "Groups", "Requests"] as const}
        value={tab}
        choose={setTab}
        panels={{
          Friends: <p>Choose people from the sample roster below.</p>,
          Groups: (
            <details className="iq-group">
              <summary>
                Studio group <span>3 members</span>
              </summary>
              <ul>
                <li>Aditi Rao</li>
                <li>Farah Khan</li>
                <li>Kavya Shah</li>
              </ul>
            </details>
          ),
          Requests: <p>No pending requests in this fixture.</p>,
        }}
      />
      <ParticipantStudy theme={dark ? "dark" : "light"} />
    </section>
  );
}

export function InteractionStudy() {
  const [dark, setDark] = useState(false);
  return (
    <MotionConfig reducedMotion="user">
      <MotionPreference>
        <main className="iq" data-theme={dark ? "dark" : "light"}>
          <div className="iq-wrap">
            <header className="iq-mast">
              <Link
                href="/identity"
                prefetch={false}
                className="iq-brand"
                aria-label="SlotSync identity study"
              >
                <Stamp mark="pinch" ink="mono" size={43} />
                <SoftJoin className="iq-wordmark" />
              </Link>
              <div>
                <Link href="/" prefetch={false}>
                  Magnetic Field
                </Link>
                <button
                  type="button"
                  aria-pressed={dark}
                  onClick={() => setDark(!dark)}
                >
                  Dark mode
                </button>
              </div>
            </header>
            <div className="iq-board">
              <aside className="iq-rail">
                <Navigation />
              </aside>
              <div className="iq-specimens">
                <section
                  id="overview"
                  className="iq-intro"
                  aria-labelledby="iq-title"
                >
                  <p className="iq-overline">Common Ground laboratory</p>
                  <h1 id="iq-title">Controls &amp; continuity</h1>
                  <p>
                    Synthetic fixtures for testing navigation, timetable views
                    and selection.
                  </p>
                  <details className="iq-reveal">
                    <summary>Timetable setup</summary>
                    <div className="iq-reveal-body">
                      <p>
                        Add your classes, then confirm your timetable when it’s
                        complete.
                      </p>
                      <div className="iq-reveal-art">
                        <OverlayStudy />
                      </div>
                    </div>
                  </details>
                </section>
                <TimetableStudy />
                <FindStudy />
                <PeopleStudy dark={dark} />
              </div>
            </div>
          </div>
        </main>
      </MotionPreference>
    </MotionConfig>
  );
}
