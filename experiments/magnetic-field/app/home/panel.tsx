"use client";

import { useEffect, useRef, useState, type Ref } from "react";
import { FieldStage } from "../field-stage";
import { ContinuousTabs, Segments } from "../interactions/controls";
import { mountField } from "../../field/controller";
import { defaultMaterial, type Theme } from "../../field/materials";
import { presets } from "../../field/simulation";
import { groups, nameOf, timeText, viewer, type Snapshot } from "./fixtures";

export type Panel =
  | { kind: "find" | "timetable" | "people" | "notifications" | "profile" }
  | { kind: "group"; group: (typeof groups)[number] };

const titles = {
  find: "Find a Slot",
  timetable: "Timetable",
  people: "People",
  notifications: "Notifications",
  profile: "Profile",
  group: "Group",
};

function Preview({
  selected,
  theme,
}: {
  selected: readonly number[];
  theme: Theme;
}) {
  const stage = useRef<SVGSVGElement>(null);
  const initial = useRef(selected);
  const field = useRef<ReturnType<typeof mountField> | null>(null);
  useEffect(() => {
    if (!stage.current) return;
    const instance = mountField(
      stage.current,
      [...initial.current],
      presets["Common Ground"],
      () => {},
    );
    field.current = instance;
    return () => {
      instance.dispose();
      field.current = null;
    };
  }, []);
  useEffect(() => {
    field.current?.select([...selected]);
  }, [selected]);
  useEffect(() => {
    field.current?.setAppearance(defaultMaterial, theme);
  }, [theme]);
  return (
    <figure className="tc-field">
      <FieldStage stageRef={stage} />
      <figcaption>Selected participants</figcaption>
    </figure>
  );
}

function SearchPreparation({
  snapshot,
  selected,
  select,
  theme,
}: {
  snapshot: Snapshot;
  selected: readonly number[];
  select: (id: number) => void;
  theme: Theme;
}) {
  const [feedback, setFeedback] = useState<{
    ids: readonly number[];
    message: string;
  } | null>(null);
  const [duration, setDuration] = useState<"30 min" | "60 min">("30 min");
  const prepare = useRef<HTMLButtonElement>(null);
  const roster = [viewer, ...snapshot.eligibleIds];
  const blocked = selected.filter((id) => !roster.includes(id));
  const run = () => {
    const message =
      blocked.length > 0
        ? "Remove the unavailable selection before continuing."
        : selected.length === 0
          ? "Select at least one person."
          : "Selection ready for a " +
            duration +
            " search. Results aren’t available in this prototype.";
    setFeedback({ ids: selected, message });
  };
  return (
    <>
      <p className="tc-panel-sub">Choose who to include in the search.</p>
      <Preview selected={selected} theme={theme} />
      <p className="tc-panel-count" aria-live="polite">
        {selected.length} selected
      </p>
      <ul className="tc-picker">
        {roster.map((id) => (
          <li key={id}>
            <button
              type="button"
              aria-pressed={selected.includes(id)}
              onClick={() => select(id)}
            >
              <span>{nameOf(id)}</span>
              <span aria-hidden="true">
                {selected.includes(id) ? "✓" : "+"}
              </span>
            </button>
          </li>
        ))}
        {blocked.map((id) => (
          <li key={id}>
            <button
              type="button"
              onClick={() => {
                select(id);
                prepare.current?.focus({ preventScroll: true });
              }}
              aria-label="Remove unavailable participant"
            >
              <span>Unavailable participant</span>
              <span aria-hidden="true">×</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="tc-panel-footer">
        <Segments
          label="Minimum duration"
          options={["30 min", "60 min"] as const}
          value={duration}
          choose={(value) => {
            setDuration(value);
            setFeedback(null);
          }}
        />
        <button
          ref={prepare}
          type="button"
          className="tc-primary"
          onClick={run}
        >
          Prepare search <span aria-hidden="true">↗</span>
        </button>
      </div>
      <p className="tc-result" role="status">
        {feedback?.ids === selected ? feedback.message : ""}
      </p>
    </>
  );
}

function People({
  snapshot,
  openGroup,
}: {
  snapshot: Snapshot;
  openGroup: (group: (typeof groups)[number]) => void;
}) {
  const [view, setView] = useState<"Friends" | "Groups" | "Requests">(
    "Friends",
  );
  return (
    <ContinuousTabs
      label="People views"
      tabs={["Friends", "Groups", "Requests"] as const}
      value={view}
      choose={setView}
      panels={{
        Friends:
          snapshot.friends.length > 0 ? (
            <ul className="tc-panel-list">
              {snapshot.friends.map(({ id }) => (
                <li key={id}>{nameOf(id)}</li>
              ))}
            </ul>
          ) : (
            <p>No mutual friends in this sample.</p>
          ),
        Groups: (
          <ul className="tc-panel-list">
            {groups.map((group) => (
              <li key={group.title}>
                <button type="button" onClick={() => openGroup(group)}>
                  {group.title} ↗
                </button>
              </li>
            ))}
          </ul>
        ),
        Requests: <p>No requests in this sample.</p>,
      }}
    />
  );
}

export function HomePanel({
  dialog,
  panel,
  snapshot,
  selected,
  select,
  theme,
  onClose,
  openGroup,
  openFind,
}: {
  dialog: Ref<HTMLDialogElement>;
  panel: Panel | null;
  snapshot: Snapshot;
  selected: readonly number[];
  select: (id: number) => void;
  theme: Theme;
  onClose: () => void;
  openGroup: (group: (typeof groups)[number]) => void;
  openFind: (ids: readonly number[]) => void;
}) {
  const [read, setRead] = useState(false);
  const closeControl = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (panel) closeControl.current?.focus({ preventScroll: true });
  }, [panel]);
  return (
    <dialog
      ref={dialog}
      className="tc-panel"
      aria-labelledby="tc-panel-heading"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <div className="tc-panel-inner">
        <header className="tc-panel-head">
          <div>
            <p className="tc-kicker">
              {panel?.kind === "find"
                ? "SEARCH PREPARATION"
                : "PROTOTYPE PREVIEW"}
            </p>
            <h2 id="tc-panel-heading">
              {panel?.kind === "group"
                ? panel.group.title
                : panel
                  ? titles[panel.kind]
                  : ""}
            </h2>
          </div>
          <form method="dialog">
            <button
              ref={closeControl}
              type="submit"
              className="tc-close"
              aria-label="Close panel"
            >
              ×
            </button>
          </form>
        </header>
        {panel?.kind === "find" && (
          <SearchPreparation
            snapshot={snapshot}
            selected={selected}
            select={select}
            theme={theme}
          />
        )}
        {panel?.kind === "timetable" && (
          <>
            <p className="tc-panel-sub">
              {snapshot.coverage
                ? "Today’s sample timetable"
                : "Review your classes before confirming your timetable."}
            </p>
            {snapshot.classes.length > 0 ? (
              <ul className="tc-panel-list">
                {snapshot.classes.map(({ span, title, room }) => (
                  <li key={title}>
                    <time>
                      {timeText(span[0])}–{timeText(span[1])}
                    </time>{" "}
                    <strong>{title}</strong> · {room}
                  </li>
                ))}
              </ul>
            ) : (
              <p>No classes in this timetable.</p>
            )}
            <p className="tc-panel-sub">
              Timetable editing is outside this preview.
            </p>
          </>
        )}
        {panel?.kind === "people" && (
          <People snapshot={snapshot} openGroup={openGroup} />
        )}
        {panel?.kind === "notifications" && (
          <>
            <ul className="tc-panel-list">
              <li>
                <strong>Timetable setup</strong> · {read ? "Read" : "Unread"}
                <p>Review your timetable before sharing any availability.</p>
              </li>
            </ul>
            <button
              type="button"
              className="tc-small"
              disabled={read}
              onClick={() => setRead(true)}
            >
              {read ? "Marked as read" : "Mark as read"}
            </button>
          </>
        )}
        {panel?.kind === "profile" && (
          <div className="tc-panel-list">
            <p>
              <strong>Reva Patil</strong> · Student
            </p>
            <p>Asia/Kolkata · Current timezone</p>
          </div>
        )}
        {panel?.kind === "group" &&
          (() => {
            const allowed = new Set(snapshot.eligibleIds);
            const members = panel.group.members.filter((id) => allowed.has(id));
            return (
              <>
                <p className="tc-panel-sub">{panel.group.detail}</p>
                <ul className="tc-panel-list">
                  {members.map((id) => (
                    <li key={id}>{nameOf(id)}</li>
                  ))}
                </ul>
                {members.length > 0 ? (
                  <button
                    type="button"
                    className="tc-primary"
                    onClick={() => openFind(members)}
                  >
                    Select group members <span aria-hidden="true">↗</span>
                  </button>
                ) : (
                  <p>No eligible group members in this scenario.</p>
                )}
              </>
            );
          })()}
      </div>
    </dialog>
  );
}
