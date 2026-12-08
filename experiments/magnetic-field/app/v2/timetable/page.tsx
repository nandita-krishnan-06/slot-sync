"use client";
import { useState, useSyncExternalStore } from "react";
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import { useGround } from "../shell";
import { validateEntry, type Entry } from "../model";
import { timeText } from "../../home/fixtures";
const days = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
function minutes(value: string) {
  if (!value) return NaN;
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}
const narrow = "(max-width:740px)";
function onViewportChange(notify: () => void) {
  const m = matchMedia(narrow);
  m.addEventListener("change", notify);
  return () => m.removeEventListener("change", notify);
}
export default function Timetable() {
  const g = useGround(),
    reduce = useReducedMotion(),
    [override, setView] = useState(""),
    [day, setDay] = useState(0),
    [draft, setDraft] = useState<Entry | null>(null),
    [error, setError] = useState("");
  const mobile = useSyncExternalStore(
    onViewportChange,
    () => matchMedia(narrow).matches,
    () => false,
  );
  const view = override || (mobile ? "Day" : "Week");
  const add = () => {
    setError("");
    setDraft({
      id: Math.max(0, ...g.book.entries.map((e) => e.id)) + 1,
      weekday: day,
      title: "",
      room: "",
      start: 540,
      end: 600,
    });
  };
  const edit = (patch: Partial<Entry>) => {
    if (!draft) return;
    setDraft({ ...draft, ...patch });
    setError("");
    if (
      ("start" in patch || "end" in patch || "weekday" in patch) &&
      g.book.confirmed
    )
      g.setBook({ ...g.book, confirmed: false });
  };
  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const msg = validateEntry(draft, g.book.entries);
    if (msg) {
      setError(msg);
      return;
    }
    const old = g.book.entries.find((i) => i.id === draft.id),
      same =
        old &&
        old.start === draft.start &&
        old.end === draft.end &&
        old.weekday === draft.weekday;
    g.setBook({
      entries: [...g.book.entries.filter((i) => i.id !== draft.id), draft],
      confirmed: !!same && g.book.confirmed,
      original: !!same && g.book.original,
    });
    setDraft(null);
  }
  const low = Math.min(540, ...g.book.entries.map((e) => e.start)),
    high = Math.max(1020, ...g.book.entries.map((e) => e.end));
  return (
    <>
      <div className="cg-heading">
        <div>
          <p className="cg-eyebrow">7–13 December 2026</p>
          <h1 tabIndex={-1}>
            Timetable<span>.</span>
          </h1>
        </div>
        <button className="cg-primary" onClick={add}>
          + Add class
        </button>
      </div>
      <div className="book" data-view={override}>
        <div className="cg-between">
          <div className="cg-segment">
            {["Day", "Week"].map((v) => (
              <button
                key={v}
                className={"view-" + v}
                aria-pressed={view === v}
                onClick={() => setView(v)}
              >
                {v}
              </button>
            ))}
          </div>
          <p className="book-status">
            {g.book.confirmed
              ? "✓ Confirmed timetable"
              : "○ Needs confirmation"}
          </p>
        </div>
        <div className="book-week">
          <div className="book-scale">
            <span>{timeText(low)}</span>
            <span>{timeText(high)}</span>
          </div>
          {days.map((d, i) => (
            <div className="week-line" key={d}>
              <button
                className="week-name"
                onClick={() => {
                  setView("Day");
                  setDay(i);
                }}
              >
                {d.slice(0, 3)}
              </button>
              <div className="week-track">
                {g.book.entries
                  .filter((e) => e.weekday === i)
                  .map((e) => (
                    <button
                      key={e.id}
                      title={
                        e.title +
                        " " +
                        timeText(e.start) +
                        "–" +
                        timeText(e.end)
                      }
                      onClick={() => {
                        setError("");
                        setDraft(e);
                      }}
                      style={{
                        left: ((e.start - low) / (high - low)) * 100 + "%",
                        width: ((e.end - e.start) / (high - low)) * 100 + "%",
                      }}
                    >
                      {e.title}
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </div>
        <div className="book-day">
          <label>
            Day of week
            <select value={day} onChange={(e) => setDay(+e.target.value)}>
              {days.map((d, i) => (
                <option value={i} key={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>
          <LayoutGroup>
            <ul className="agenda">
              {g.book.entries
                .filter((e) => e.weekday === day)
                .sort((a, b) => a.start - b.start)
                .map((e) => (
                  <motion.li layout={!reduce} key={e.id}>
                    <button
                      onClick={() => {
                        setDraft(e);
                        setError("");
                      }}
                    >
                      <time>
                        {timeText(e.start)}–{timeText(e.end)}
                      </time>
                      <strong>{e.title}</strong>
                      <span>{e.room} ↗</span>
                    </button>
                  </motion.li>
                ))}
            </ul>
          </LayoutGroup>
          {!g.book.entries.some((e) => e.weekday === day) && (
            <p>No classes entered for {days[day]}.</p>
          )}
        </div>
        {draft && (
          <form className="cg-editor" onSubmit={save}>
            <h2>
              {g.book.entries.some((e) => e.id === draft.id)
                ? "Edit class"
                : "Add class"}
            </h2>
            <div className="cg-fields">
              <label>
                Subject
                <input
                  autoFocus
                  required
                  value={draft.title}
                  onChange={(e) => edit({ title: e.target.value })}
                />
              </label>
              <label>
                Classroom
                <input
                  required
                  value={draft.room}
                  onChange={(e) => edit({ room: e.target.value })}
                />
              </label>
              <label>
                Weekday
                <select
                  value={draft.weekday}
                  onChange={(e) => edit({ weekday: +e.target.value })}
                >
                  {days.map((d, i) => (
                    <option key={d} value={i}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
              {(["start", "end"] as const).map((k) => (
                <label key={k}>
                  {k === "start" ? "Start time" : "End time"}
                  <input
                    required
                    type="time"
                    value={Number.isFinite(draft[k]) ? timeText(draft[k]) : ""}
                    onChange={(e) => edit({ [k]: minutes(e.target.value) })}
                  />
                </label>
              ))}
            </div>
            <p role="alert">{error}</p>
            <div className="cg-actions">
              <button className="cg-primary">Save class</button>
              <button type="button" onClick={() => setDraft(null)}>
                Cancel
              </button>
              {g.book.entries.some((e) => e.id === draft.id) && (
                <button
                  type="button"
                  onClick={() => {
                    g.setBook({
                      confirmed: false,
                      original: false,
                      entries: g.book.entries.filter((e) => e.id !== draft.id),
                    });
                    setDraft(null);
                  }}
                >
                  Remove class
                </button>
              )}
            </div>
          </form>
        )}
        <div className="cg-confirm">
          <p>
            {g.book.confirmed
              ? "Your current timetable is confirmed."
              : "Review every class before confirming this timetable."}
          </p>
          <button
            disabled={!!draft || g.book.confirmed}
            onClick={() => g.setBook({ ...g.book, confirmed: true })}
          >
            {g.book.entries.length
              ? "Confirm timetable"
              : "Confirm empty timetable"}
          </button>
        </div>
      </div>
    </>
  );
}
