import { useState, type CSSProperties, type ReactNode } from "react";
import {
  bounds,
  day,
  durationText,
  nameOf,
  position,
  timeText,
  type Snapshot,
  type Span,
} from "./fixtures";

type Friend = Snapshot["friends"][number];
const style = (start: number, length: number) =>
  ({ "--start": start + "%", "--length": length + "%" }) as CSSProperties;

function Mark({
  span,
  domain,
  tone,
  children,
}: {
  span: Span;
  domain: Span;
  tone: string;
  children?: ReactNode;
}) {
  const placed = bounds(span, domain);
  if (!placed) return null;
  return (
    <div
      className={"tc-interval " + tone}
      style={style(placed[0], placed[1] - placed[0])}
      data-start={span[0]}
      data-end={span[1]}
      title={timeText(span[0]) + "–" + timeText(span[1])}
    >
      {children}
    </div>
  );
}

function Scale({
  domain,
  now,
  ruler = false,
}: {
  domain: Span;
  now: number;
  ruler?: boolean;
}) {
  const ticks = Array.from(
    { length: 9 },
    (_, index) => 540 + 60 * index,
  ).filter((minute) => minute >= domain[0] && minute <= domain[1]);
  return (
    <div className={"tc-scale" + (ruler ? " tc-ruler" : "")} aria-hidden="true">
      {ticks.map((minute) => (
        <span
          key={minute}
          className="tc-tick"
          style={style(position(minute, domain), 0)}
        >
          {ruler && Math.abs(minute - now) >= 33 && (
            <span className={minute === domain[1] ? "tc-last-tick" : undefined}>
              {timeText(minute)}
            </span>
          )}
        </span>
      ))}
      <span
        className="tc-now-line"
        style={style(position(now, domain), 0)}
        data-now={now}
      >
        {ruler && <b>{timeText(now)}</b>}
      </span>
    </div>
  );
}

function PersonalMarks({
  snapshot,
  domain,
  now,
}: {
  snapshot: Snapshot;
  domain: Span;
  now: number;
}) {
  return (
    <>
      {snapshot.free.map(({ span }) => (
        <Mark
          key={span[0]}
          span={span}
          domain={domain}
          tone={
            snapshot.currentFree?.span === span
              ? "tc-gap tc-current-gap"
              : "tc-gap"
          }
        >
          {span[1] - span[0] >= 32 && (
            <span>{span[1] - span[0] >= 60 ? "Confirmed free" : "Free"}</span>
          )}
        </Mark>
      ))}
      {snapshot.classes.map(({ span, title, room }) => (
        <Mark
          key={span[0]}
          span={span}
          domain={domain}
          tone={
            snapshot.currentClass?.span === span
              ? "tc-class tc-current-class"
              : "tc-class"
          }
        >
          <strong>{title}</strong>
          <span>{room}</span>
          <small>
            {timeText(span[0])}–{timeText(span[1])}
          </small>
        </Mark>
      ))}
      {(!snapshot.coverage || snapshot.coverage[1] < domain[1]) && (
        <Mark
          span={[snapshot.coverage?.[1] ?? domain[0], domain[1]]}
          domain={domain}
          tone="tc-unknown"
        >
          <span>{snapshot.coverage ? "Outside coverage" : "Unconfirmed"}</span>
        </Mark>
      )}
      {snapshot.coverage && snapshot.coverage[0] > domain[0] && (
        <Mark
          span={[domain[0], snapshot.coverage[0]]}
          domain={domain}
          tone="tc-unknown"
        >
          <span>Unknown</span>
        </Mark>
      )}
      <Scale now={now} domain={domain} />
    </>
  );
}

function FriendMarks({
  friend,
  domain,
  now,
  compact = false,
}: {
  friend: Friend;
  domain: Span;
  now: number;
  compact?: boolean;
}) {
  return (
    <>
      {friend.window && (
        <Mark
          span={friend.window.span}
          domain={domain}
          tone={
            "tc-friend tc-person-" +
            friend.id +
            (friend.state === "stale" ? " tc-stale" : "")
          }
        >
          {compact ? (
            <>
              <span>
                {nameOf(friend.id)
                  .split(" ")
                  .map((word) => word[0])
                  .join("")}
              </span>
              <span>{timeText(friend.window.span[1])}</span>
            </>
          ) : (
            <span>
              {friend.state === "stale" ? "Stale · until " : "Until "}
              {timeText(friend.window.span[1])}
            </span>
          )}
        </Mark>
      )}
      <Scale domain={domain} now={now} />
    </>
  );
}

function FriendLabel({
  friend,
  now,
  selected,
  select,
}: {
  friend: Friend;
  now: number;
  selected: boolean;
  select: () => void;
}) {
  const name = nameOf(friend.id);
  const initials = name
    .split(" ")
    .map((word) => word[0])
    .join("");
  const end = friend.window?.span[1];
  const detail =
    friend.state === "busy"
      ? "Busy now"
      : friend.state === "unknown"
        ? "Availability unknown"
        : friend.state === "unavailable"
          ? "Refresh unavailable"
          : friend.state === "stale" && end !== undefined
            ? "Stale · was free until " + timeText(end)
            : end !== undefined
              ? durationText(end - now) + " left · until " + timeText(end)
              : "";
  return (
    <div className={"tc-friend-label tc-person-" + friend.id}>
      <span className="tc-avatar" aria-hidden="true">
        {initials}
      </span>
      <div tabIndex={-1}>
        <strong>{name}</strong>
        <small>{detail}</small>
        {friend.state === "free" && friend.window?.boundary === "coverage" && (
          <small>Coverage ends</small>
        )}
      </div>
      {(friend.state === "free" || selected) && (
        <button
          type="button"
          className="tc-person-add"
          aria-label={(selected ? "Remove " : "Select ") + name}
          aria-pressed={selected}
          onClick={(event) => {
            if (friend.state !== "free") {
              (
                event.currentTarget.previousElementSibling as HTMLElement
              )?.focus();
            }
            select();
          }}
        >
          {selected ? "✓" : "+"}
        </button>
      )}
    </div>
  );
}

export function Canvas({
  snapshot,
  now,
  selected,
  select,
  retry,
  refreshing,
}: {
  snapshot: Snapshot;
  now: number;
  selected: readonly number[];
  select: (id: number) => void;
  retry: () => void;
  refreshing: boolean;
}) {
  const [scope, setScope] = useState<"Day" | "From now">("Day");
  const domain: Span = scope === "Day" ? day : [now, day[1]];
  const plotted = snapshot.friends.filter(({ window }) => window);
  const count = snapshot.friends.filter(({ state }) => state === "free").length;
  return (
    <section className="tc-canvas" aria-labelledby="tc-canvas-title">
      <header className="tc-canvas-head">
        <div>
          <p className="tc-kicker">YOUR DAY</p>
          <h2 id="tc-canvas-title">Time Canvas</h2>
        </div>
        <fieldset className="iq-segment-field tc-range">
          <legend className="tc-sr">Timeline range</legend>
          <div className="iq-segments">
            {(["Day", "From now"] as const).map((option) => (
              <label key={option}>
                <input
                  type="radio"
                  name="timeline-range"
                  checked={scope === option}
                  onChange={() => setScope(option)}
                />
                <span className="iq-segment-face">
                  <span>{option}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </header>
      <div className="tc-sr">
        <h3>Today’s timetable</h3>
        {snapshot.classes.length > 0 ? (
          <ul>
            {snapshot.classes.map(({ title, room, span }) => (
              <li key={title}>
                {title}, {room}, {timeText(span[0])} to {timeText(span[1])}
              </li>
            ))}
          </ul>
        ) : (
          <p>No classes today.</p>
        )}
        {snapshot.free.length > 0 && (
          <p>
            Confirmed free intervals:{" "}
            {snapshot.free
              .map(({ span }) => timeText(span[0]) + " to " + timeText(span[1]))
              .join(", ")}
            .
          </p>
        )}
        {snapshot.coverage ? (
          <p>
            Timetable coverage {timeText(snapshot.coverage[0])} to{" "}
            {timeText(snapshot.coverage[1])}.
          </p>
        ) : (
          <p>Timetable unconfirmed. Gaps are unknown.</p>
        )}
      </div>
      <div className="tc-horizontal" data-testid="horizontal-canvas">
        <div className="tc-canvas-row tc-ruler-row" aria-hidden="true">
          <div className="tc-axis-label">
            IST <span>· UTC+05:30</span>
          </div>
          <Scale domain={domain} now={now} ruler />
        </div>
        <div className="tc-canvas-row tc-personal-row">
          <div className="tc-lane-name">
            <strong>Your timetable</strong>
            <span>
              {snapshot.coverage ? "Today’s classes" : "Needs confirmation"}
            </span>
          </div>
          <div className="tc-track tc-personal-track" aria-hidden="true">
            <PersonalMarks snapshot={snapshot} domain={domain} now={now} />
          </div>
        </div>
      </div>
      <div
        className="tc-vertical"
        data-testid="vertical-canvas"
        aria-hidden="true"
      >
        <div className="tc-vertical-labels">
          <span>IST</span>
          <strong>Your timetable</strong>
          <strong>{plotted.length ? "Friends" : ""}</strong>
        </div>
        <div className="tc-vertical-plot">
          <Scale domain={domain} now={now} ruler />
          <div className="tc-vertical-personal tc-personal-track">
            <PersonalMarks snapshot={snapshot} domain={domain} now={now} />
          </div>
          <div className="tc-vertical-friends">
            {plotted.map((friend) => (
              <div
                className={"tc-vertical-friend tc-person-" + friend.id}
                key={friend.id}
              >
                <FriendMarks
                  friend={friend}
                  domain={domain}
                  now={now}
                  compact
                />
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="tc-friends-title">
        <h3>Free Right Now</h3>
        <p>
          {snapshot.stale
            ? "Last checked at " + timeText(snapshot.observed!) + " IST"
            : count > 0
              ? "Confirmed from schedules"
              : "No confirmed free windows"}
        </p>
      </div>
      {snapshot.stale && (
        <div className="tc-notice" role="status">
          <p>
            Couldn’t refresh availability. Only the last checked windows are
            shown.
          </p>
          <button type="button" disabled={refreshing} onClick={retry}>
            {refreshing ? "Refreshing…" : "Retry refresh"}
          </button>
        </div>
      )}
      {snapshot.refresh === "revoked" && (
        <div className="tc-notice" role="status">
          <p>A friend’s availability access was removed.</p>
        </div>
      )}
      {snapshot.friends.length === 0 && (
        <p className="tc-friend-empty">
          Add a mutual friend to see when they’re confirmed free.
        </p>
      )}
      {snapshot.friends.length > 0 && (
        <ul className="tc-friend-list">
          {snapshot.friends.map((friend) => (
            <li className="tc-canvas-row" key={friend.id}>
              <FriendLabel
                friend={friend}
                now={now}
                selected={selected.includes(friend.id)}
                select={() => select(friend.id)}
              />
              <div className="tc-track tc-desktop-friend" aria-hidden="true">
                <FriendMarks friend={friend} domain={domain} now={now} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="tc-key" aria-hidden="true">
        <span className="tc-key-class">Class</span>
        <span className="tc-key-free">Confirmed free</span>
        <span className="tc-key-unknown">Unknown</span>
      </div>
    </section>
  );
}
