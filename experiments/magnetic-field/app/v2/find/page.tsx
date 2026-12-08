"use client";
import { useState } from "react";
import { useGround } from "../shell";
import { initialQuery, resultFor } from "../model";
import { Picker } from "../picker";
import { timeText } from "../../home/fixtures";
export default function Find() {
  const g = useGround(),
    [q, setQ] = useState(initialQuery),
    [view, setView] = useState("List"),
    [submitted, submit] = useState(""),
    key = JSON.stringify([
      g.selected,
      g.scenario,
      g.book,
      g.minute,
      q,
      g.snapshot.stale,
    ]),
    result =
      submitted === key
        ? resultFor(
            g.selected,
            g.snapshot.eligibleIds,
            g.scenario === "stale" && !g.snapshot.stale
              ? "complete"
              : g.scenario,
            g.book,
            q,
            g.minute,
          )
        : null;
  const [previous, setPrevious] = useState(key);
  if (previous !== key) {
    setPrevious(key);
    submit("");
  }
  return (
    <>
      <div className="cg-heading">
        <div>
          <p className="cg-eyebrow">Shared time</p>
          <h1 tabIndex={-1}>
            Find a Slot<span>.</span>
          </h1>
        </div>
      </div>
      <div className="find-layout">
        <div>
          <h2>Who’s included?</h2>
          <Picker />
        </div>
        <div className="find-form">
          <h2>Search window</h2>
          <div className="cg-segment">
            {["Day", "Week", "Custom"].map((period) => (
              <button
                key={period}
                aria-pressed={q.period === period}
                onClick={() =>
                  setQ({
                    ...q,
                    period,
                    start: initialQuery.start,
                    end: period === "Week" ? "2026-12-13" : initialQuery.end,
                  })
                }
              >
                {period}
              </button>
            ))}
          </div>
          <div className="cg-fields">
            {q.period === "Custom" ? (
              <>
                <label>
                  Start date
                  <input
                    type="date"
                    value={q.start}
                    onChange={(e) => setQ({ ...q, start: e.target.value })}
                  />
                </label>
                <label>
                  End date
                  <input
                    type="date"
                    value={q.end}
                    onChange={(e) => setQ({ ...q, end: e.target.value })}
                  />
                </label>
              </>
            ) : (
              <p className="cg-rule">
                {q.period === "Week"
                  ? "7–13 December 2026"
                  : "Monday, 7 December 2026"}
              </p>
            )}
            <label>
              Minimum duration
              <select
                value={q.minimum}
                onChange={(e) => setQ({ ...q, minimum: +e.target.value })}
              >
                {[15, 30, 60, 90, 120].map((n) => (
                  <option value={n} key={n}>
                    {n} minutes
                  </option>
                ))}
              </select>
            </label>
            <label>
              Preferred hours
              <select
                value={q.window}
                onChange={(e) => setQ({ ...q, window: e.target.value })}
              >
                {[
                  "Any time",
                  "Morning · 09:00–12:00",
                  "Afternoon · 12:00–17:00",
                ].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          </div>
          <button className="cg-primary" onClick={() => submit(key)}>
            Find common time ↗
          </button>
        </div>
      </div>
      <section className="result">
        <div className="cg-between">
          <h2>Results</h2>
          <div className="cg-segment">
            {["List", "Calendar"].map((v) => (
              <button
                key={v}
                aria-pressed={v === view}
                onClick={() => setView(v)}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
        <div role="status" key={submitted + view}>
          {result ? (
            <>
              <p>{result.message}</p>
              {result.span && (
                <>
                  <strong>{result.span.map(timeText).join("–")}</strong> · Mon 7
                  Dec · IST
                  {view === "Calendar" && (
                    <div className="cal-result">
                      <i
                        style={{
                          left: ((result.span[0] - 540) / 480) * 100 + "%",
                          width:
                            ((result.span[1] - result.span[0]) / 480) * 100 +
                            "%",
                        }}
                      />
                      <span>09:00</span>
                      <span>17:00</span>
                    </div>
                  )}
                </>
              )}
            </>
          ) : (
            <p>Choose participants and a search window.</p>
          )}
        </div>
      </section>
    </>
  );
}
