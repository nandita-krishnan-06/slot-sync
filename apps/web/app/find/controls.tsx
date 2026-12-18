"use client";

import { useRef, useState } from "react";
import {
  DURATIONS,
  MAX_MINIMUM,
  MAX_PEOPLE,
  MIN_MINIMUM,
  PRESETS,
  toSearchParams,
  type FindQuery,
  type SearchPeople,
} from "@/lib/find";
import { firstName, hueFor, initials, type Hue } from "@/lib/find-colors";
import type { StripDay } from "@/lib/find-days";
import { HINT, INPUT_INLINE } from "@/components/ui";
import { LiveStatus, useLive } from "./live";
import { PeopleField } from "./people-field";

const GROUP_CHIPS = 3; // then "+N more groups" (requirement 3)
const SEARCH_FROM = 9; // show the people filter from this many people

type Form = FindQuery & { minText: string };

function formFrom(query: FindQuery): Form {
  const preset = DURATIONS.some((d) => d.value === query.minimum);
  return { ...query, run: true, minText: preset ? "" : String(query.minimum) };
}

function searchOf(form: Form): string {
  return toSearchParams({ ...form, run: true }).toString();
}

/**
 * Everything you pick on Find a time (Task 037b): who (avatars, groups and
 * the bubbles), which day, how long, and more options in a fold. It is one
 * GET form, so it works without JavaScript; with it, every change searches
 * on its own (live search) and nothing needs a button.
 *
 * The form's state is the source of truth while you pick. When the address
 * changes for another reason (a link such as "search without them"), the
 * form takes the address's values instead. Picking a group ticks its
 * members at that moment, so a later change to the group never changes a
 * search without you seeing it (Task 030 plan D2, AC-16). Picked people
 * you can no longer search with stay ticked until you untick them (PRIV-04).
 */
export function FindControls({
  data,
  query,
  days,
  day,
  zoneNames,
  timezone,
  unavailable,
}: {
  data: SearchPeople;
  query: FindQuery;
  days: StripDay[];
  day: string;
  zoneNames: string[];
  timezone: string;
  unavailable: string[];
}) {
  const live = useLive();
  const [form, setForm] = useState<Form>(() => formFrom({ ...query, day }));
  const [seen, setSeen] = useState(() => searchOf(formFrom(query)));
  const [undo, setUndo] = useState<{ text: string; people: string[] } | null>(
    null,
  );
  const [filter, setFilter] = useState("");
  const moreGroups = useRef<HTMLDivElement>(null);

  // Follow the address when it changes for a reason other than this form.
  const fromAddress = searchOf(formFrom(query));
  if (fromAddress !== seen) {
    setSeen(fromAddress);
    if (!live.sent.includes(fromAddress)) {
      setForm(formFrom({ ...query, day }));
      setUndo(null);
    }
  }

  function change(next: Partial<Form>, delay?: number) {
    const updated = { ...form, ...next };
    setForm(updated);
    live.go(searchOf(updated), delay);
  }

  const picked = new Set(form.people);
  const offered = new Set(data.people.map((p) => p.username));
  const stranded = form.people.filter((u) => !offered.has(u));
  const groupName = new Map(data.groups.map((g) => [g.id, g.name]));
  const count = form.people.length + (form.includeMe ? 1 : 0);

  function toggle(username: string, on: boolean) {
    const people = on
      ? [...form.people, username]
      : form.people.filter((u) => u !== username);
    setUndo(null);
    change({ people });
  }

  function pickGroup(name: string, members: string[]) {
    const people = [...new Set([...form.people, ...members])];
    setUndo({ text: `Added everyone in ${name}.`, people: form.people });
    moreGroups.current?.hidePopover?.();
    change({ people });
  }

  function clear() {
    setUndo({ text: "Cleared everyone.", people: form.people });
    change({ people: [] });
  }

  // The bubbles: you, then everyone offered, each in their own colour.
  const hues: Hue[] = [
    hueFor(data.me.username, data),
    ...data.people.map((p) => hueFor(p.username, data)),
  ];
  const active = [
    form.includeMe,
    ...data.people.map((p) => picked.has(p.username)),
  ];

  const shownPeople = filter.trim()
    ? data.people.filter((p) =>
        `${p.display_name} ${p.username}`
          .toLowerCase()
          .includes(filter.trim().toLowerCase()),
      )
    : data.people;
  const custom = form.preset === "custom";
  // The server shows the first day when the one you had is not searched.
  const shownDay = days.some((d) => d.date === form.day) ? form.day : day;
  const maxDays = days.length ? Math.max(...days.map((d) => d.minutes)) : 0;

  return (
    <form
      method="get"
      action="/find"
      className="find-form"
      onSubmit={(event) => {
        event.preventDefault();
        live.go(searchOf(form), 0);
      }}
    >
      <input type="hidden" name="run" value="1" />

      <section aria-labelledby="who-heading" className="find-who">
        <div className="min-w-0 flex-1 space-y-4">
          <h2 id="who-heading" className="sr-only">
            Who
          </h2>
          {data.people.length >= SEARCH_FROM && (
            <label className="block max-w-sm">
              <span className="sr-only">Find people to pick</span>
              <input
                type="search"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                placeholder="Search people"
                className={`${INPUT_INLINE} w-full`}
              />
            </label>
          )}
          <ul className="find-avatars" aria-label="People">
            <li>
              <Avatar
                name="me"
                value="1"
                checked={form.includeMe}
                onChange={(on) => change({ includeMe: on })}
                hue={hues[0]}
                text={initials(data.me.display_name)}
                label="You"
                fullName={`You (${data.me.display_name})`}
              />
            </li>
            {shownPeople.map((person) => {
              const via = person.group_ids
                .map((id) => groupName.get(id))
                .filter(Boolean);
              return (
                <li key={person.username}>
                  <Avatar
                    name="with"
                    value={person.username}
                    checked={picked.has(person.username)}
                    onChange={(on) => toggle(person.username, on)}
                    hue={hueFor(person.username, data)}
                    text={initials(person.display_name)}
                    label={firstName(person.display_name)}
                    fullName={`${person.display_name}, @${person.username}${
                      person.friend || via.length
                        ? `, ${[person.friend ? "friend" : null, ...via].filter(Boolean).join(", ")}`
                        : ""
                    }`}
                  />
                </li>
              );
            })}
          </ul>
          {data.people.length === 0 && (
            <p className="text-ink-quiet">
              Nobody to search with yet. Add friends or join a group, or find
              your own free time.
            </p>
          )}

          {stranded.length > 0 && (
            <div className="space-y-2 rounded-r-control border-l-4 border-warning bg-warning-surface px-4 py-3">
              <p className="font-semibold">
                Picked, but you can&apos;t search with them now
              </p>
              <ul className="flex flex-wrap gap-3">
                {stranded.map((username) => (
                  <li key={username}>
                    <label className="flex min-h-11 items-center gap-2">
                      <input
                        type="checkbox"
                        name="with"
                        value={username}
                        checked
                        onChange={() => toggle(username, false)}
                        className="size-5 accent-accent"
                      />
                      @{username}
                      {unavailable.includes(username) ? " (not available)" : ""}
                    </label>
                  </li>
                ))}
              </ul>
              <p className="text-sm">Untick them to search without them.</p>
            </div>
          )}

          {(data.groups.length > 0 || data.people.length > 0) && (
            <div className="find-chips">
              {data.groups.slice(0, GROUP_CHIPS).map((group) => (
                <button
                  key={group.id}
                  type="button"
                  className="find-chip"
                  disabled={group.members.length === 0}
                  onClick={() => pickGroup(group.name, group.members)}
                  aria-label={`Pick everyone in ${group.name} (${group.members.length})`}
                >
                  {group.name} ({group.members.length})
                </button>
              ))}
              {data.groups.length > GROUP_CHIPS && (
                <>
                  <button
                    type="button"
                    className="find-chip find-chip-more"
                    popoverTarget="find-more-groups"
                  >
                    +{data.groups.length - GROUP_CHIPS} more groups
                  </button>
                  <div
                    ref={moreGroups}
                    id="find-more-groups"
                    popover="auto"
                    className="find-popover"
                  >
                    <p className="px-3 pt-2 pb-1 text-sm font-bold text-ink-quiet">
                      More groups
                    </p>
                    <ul>
                      {data.groups.slice(GROUP_CHIPS).map((group) => (
                        <li key={group.id}>
                          <button
                            type="button"
                            className="find-popover-item"
                            disabled={group.members.length === 0}
                            onClick={() => pickGroup(group.name, group.members)}
                            aria-label={`Pick everyone in ${group.name} (${group.members.length})`}
                          >
                            <span>{group.name}</span>
                            <span className="text-sm text-ink-quiet">
                              {group.members.length}{" "}
                              {group.members.length === 1 ? "person" : "people"}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                </>
              )}
              {data.people.length > 0 && (
                <button
                  type="button"
                  className="find-chip find-chip-quiet"
                  onClick={clear}
                  disabled={form.people.length === 0}
                >
                  Clear people
                </button>
              )}
            </div>
          )}

          <p aria-live="polite" className={HINT}>
            {undo ? (
              <span className="find-undo">
                {undo.text}{" "}
                <button
                  type="button"
                  className="find-undo-button"
                  onClick={() => {
                    const people = undo.people;
                    setUndo(null);
                    change({ people });
                  }}
                >
                  Undo
                </button>
              </span>
            ) : (
              <>
                {count === 1 ? "1 person picked" : `${count} people picked`}
                {form.people.length > MAX_PEOPLE
                  ? `. Pick at most ${MAX_PEOPLE}.`
                  : ""}
              </>
            )}
          </p>
        </div>
        {data.people.length > 0 && (
          <PeopleField
            hues={hues}
            active={active}
            label={
              count === 0
                ? "Pick people to start"
                : count === 1
                  ? "1 person picked"
                  : `${count} people picked`
            }
          />
        )}
      </section>

      {days.length > 0 && (
        <fieldset className="find-days">
          <legend className="sr-only">Day</legend>
          <div className="find-strip">
            {days.map((d) => (
              <span key={d.date} className="contents">
                {d.month && (
                  <span className="find-month" aria-hidden="true">
                    {d.month}
                  </span>
                )}
                <label
                  className="find-day"
                  data-none={d.count === 0 || undefined}
                >
                  <input
                    type="radio"
                    name="day"
                    value={d.date}
                    checked={shownDay === d.date}
                    onChange={() => change({ day: d.date }, 0)}
                    className="find-hit"
                    aria-label={d.label}
                  />
                  <span className="find-day-dow" aria-hidden="true">
                    {d.short}
                  </span>
                  <span className="find-day-n" aria-hidden="true">
                    {d.n}
                  </span>
                  <span className="find-day-bar" aria-hidden="true">
                    <span
                      style={{
                        width: `${maxDays ? Math.max(8, (d.minutes / maxDays) * 100) : 0}%`,
                      }}
                      hidden={d.count === 0}
                    />
                  </span>
                  <span className="find-day-count" aria-hidden="true">
                    {d.count === 0
                      ? "none"
                      : d.count === 1
                        ? "1 time"
                        : `${d.count} times`}
                  </span>
                </label>
              </span>
            ))}
          </div>
        </fieldset>
      )}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <fieldset className="flex items-center gap-3">
          <legend className="sr-only">At least</legend>
          <span className="text-sm font-bold" aria-hidden="true">
            At least
          </span>
          <span className="find-segments">
            {DURATIONS.map((d) => (
              <label key={d.value} className="find-segment">
                <input
                  type="radio"
                  name="min"
                  value={d.value}
                  checked={form.minText === "" && form.minimum === d.value}
                  onChange={() =>
                    change({ minimum: d.value, minText: "" }, 150)
                  }
                  className="find-hit"
                />
                {d.label}
              </label>
            ))}
          </span>
        </fieldset>
        <LiveStatus />
      </div>

      <details className="find-more">
        <summary className="find-more-summary">More options</summary>
        <div className="find-more-body">
          <fieldset className="space-y-2">
            <legend className="font-semibold">Dates</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {PRESETS.map((p) => (
                <label
                  key={p.value}
                  className="flex min-h-11 items-center gap-2"
                >
                  <input
                    type="radio"
                    name="range"
                    value={p.value}
                    checked={form.preset === p.value}
                    onChange={() => change({ preset: p.value })}
                    className="size-4 accent-accent"
                  />
                  {p.label}
                </label>
              ))}
            </div>
            <div className="flex flex-wrap gap-4">
              <Field label="From">
                <input
                  type="date"
                  name="from"
                  value={form.startDate ?? ""}
                  disabled={!custom}
                  onChange={(e) =>
                    change({ startDate: e.target.value || null })
                  }
                  className={INPUT_INLINE}
                />
              </Field>
              <Field label="To">
                <input
                  type="date"
                  name="to"
                  value={form.endDate ?? ""}
                  disabled={!custom}
                  onChange={(e) => change({ endDate: e.target.value || null })}
                  className={INPUT_INLINE}
                />
              </Field>
              <Field label="Start time (optional)">
                <input
                  type="time"
                  name="start"
                  step={60}
                  value={form.startTime ?? ""}
                  disabled={!custom}
                  onChange={(e) =>
                    change({ startTime: e.target.value || null })
                  }
                  className={INPUT_INLINE}
                />
              </Field>
              <Field label="End time (optional)">
                <input
                  type="time"
                  name="end"
                  step={60}
                  value={form.endTime ?? ""}
                  disabled={!custom}
                  onChange={(e) => change({ endTime: e.target.value || null })}
                  className={INPUT_INLINE}
                />
              </Field>
            </div>
            <p className={HINT}>
              From, To and the times apply to Choose dates. Searches cover at
              most 62 days, and never time that has already passed.
            </p>
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="font-semibold">Time of day</legend>
            <div className="flex flex-wrap gap-4">
              <Field label="Between">
                <input
                  type="time"
                  name="fs"
                  step={60}
                  value={form.filterStart ?? ""}
                  onChange={(e) =>
                    change({ filterStart: e.target.value || null })
                  }
                  className={INPUT_INLINE}
                />
              </Field>
              <Field label="And">
                <input
                  type="time"
                  name="fe"
                  step={60}
                  value={form.filterEnd ?? ""}
                  onChange={(e) =>
                    change({ filterEnd: e.target.value || null })
                  }
                  className={INPUT_INLINE}
                />
              </Field>
            </div>
            <p className={HINT}>
              Leave both empty for the whole day. An end before the start runs
              past midnight, such as 22:00 to 02:00.
            </p>
          </fieldset>

          <div className="flex flex-wrap gap-4">
            <Field
              label={`Or exactly this many minutes (${MIN_MINIMUM} to ${MAX_MINIMUM})`}
            >
              <input
                type="number"
                name="minc"
                min={MIN_MINIMUM}
                max={MAX_MINIMUM}
                step={1}
                value={form.minText}
                onChange={(e) => {
                  const text = e.target.value;
                  const minutes = Number.parseInt(text, 10);
                  const valid =
                    Number.isInteger(minutes) &&
                    minutes >= MIN_MINIMUM &&
                    minutes <= MAX_MINIMUM;
                  if (valid) change({ minText: text, minimum: minutes });
                  else setForm({ ...form, minText: text });
                }}
                className={INPUT_INLINE}
              />
            </Field>
            <Field label="Time zone">
              <select
                name="tz"
                value={form.timezone ?? timezone}
                onChange={(e) => change({ timezone: e.target.value })}
                className={INPUT_INLINE}
              >
                {zoneNames.map((zone) => (
                  <option key={zone} value={zone}>
                    {zone}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </div>
      </details>

      <noscript>
        <button type="submit" className="find-chip">
          Find times
        </button>
      </noscript>
    </form>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-semibold">{label}</span>
      {children}
    </label>
  );
}

/** A person as a round avatar you tap to pick; a real checkbox underneath. */
function Avatar({
  name,
  value,
  checked,
  onChange,
  hue,
  text,
  label,
  fullName,
}: {
  name: string;
  value: string;
  checked: boolean;
  onChange: (on: boolean) => void;
  hue: Hue;
  text: string;
  label: string;
  fullName: string;
}) {
  return (
    <label className="find-avatar" title={fullName}>
      <input
        type="checkbox"
        name={name}
        value={value}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="find-hit"
        aria-label={fullName}
      />
      <span
        className="find-avatar-face"
        style={{ background: `var(--cg-${hue})` }}
        aria-hidden="true"
      >
        {text}
        <span className="find-avatar-tick">
          <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
            <path
              d="M5 12.5l4.5 4.5L19 7.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </span>
      <span className="find-avatar-name" aria-hidden="true">
        {label}
      </span>
    </label>
  );
}
