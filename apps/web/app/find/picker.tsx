"use client";

import { useMemo, useState } from "react";
import type { SearchPeople } from "@/lib/find";
import { BUTTON_SMALL, HEADING, HINT } from "@/components/ui";
import { MagneticField } from "@/components/field/magnetic-field";

const FOCUS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";
const SMALL = BUTTON_SMALL;

/**
 * Who to search with (FIND-01). Plain checkboxes inside the search form, so
 * picking works without JavaScript; the group buttons need it.
 *
 * Picking a group ticks its members here, in the browser, at the moment of
 * picking. The search then names those people, so a member who joins or
 * leaves later never changes a search without the requester seeing it
 * (plan D2, AC-16). Picked people the requester can no longer search with
 * stay ticked and listed until they are unticked explicitly (PRIV-04).
 */
export function Picker({
  data,
  selected,
  includeMe,
  unavailable,
}: {
  data: SearchPeople;
  selected: string[];
  includeMe: boolean;
  unavailable: string[];
}) {
  const [picked, setPicked] = useState<Set<string>>(() => new Set(selected));
  const offered = new Set(data.people.map((p) => p.username));
  const stranded = selected.filter((u) => !offered.has(u));
  const groupName = new Map(data.groups.map((g) => [g.id, g.name]));

  // The Field draws picked people by their place in the list, so each
  // keeps one colour while others come and go. Decorative only.
  const fieldIds = useMemo(
    () =>
      data.people
        .map((person, index) => (picked.has(person.username) ? index + 1 : 0))
        .filter((id) => id > 0),
    [data.people, picked],
  );

  function toggle(username: string, on: boolean) {
    setPicked((current) => {
      const next = new Set(current);
      if (on) next.add(username);
      else next.delete(username);
      return next;
    });
  }

  function pickGroup(members: string[]) {
    setPicked((current) => new Set([...current, ...members]));
  }

  return (
    <fieldset className="space-y-4">
      <legend className={HEADING}>Who</legend>
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_14rem] md:items-start md:gap-6">
        {data.people.length > 0 && (
          <figure className="mx-auto w-full max-w-sm md:sticky md:top-20 md:order-last">
            <MagneticField ids={fieldIds} />
            <figcaption className={`${HINT} text-center`}>
              A picture of who you&apos;ve picked. It doesn&apos;t show when
              anyone is free.
            </figcaption>
          </figure>
        )}
        <div className="min-w-0 space-y-4">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="me"
              value="1"
              defaultChecked={includeMe}
              className={FOCUS}
            />
            <span>You ({data.me.display_name})</span>
          </label>

          {stranded.length > 0 && (
            <div className="space-y-2 rounded-r-control border-l-4 border-warning bg-warning-surface px-4 py-3">
              <p className="font-medium">
                Picked, but you can&apos;t search with them now
              </p>
              <ul className="space-y-1">
                {stranded.map((username) => (
                  <li key={username}>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        name="with"
                        value={username}
                        checked={picked.has(username)}
                        onChange={(e) => toggle(username, e.target.checked)}
                        className={FOCUS}
                      />
                      <span>
                        @{username}
                        {unavailable.includes(username)
                          ? " (not available)"
                          : ""}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <p className="text-sm">Untick them to search without them.</p>
            </div>
          )}

          {data.groups.length > 0 && (
            <div className="space-y-2">
              <p className="font-medium">Your groups</p>
              <ul className="flex flex-wrap gap-2">
                {data.groups.map((group) => (
                  <li key={group.id}>
                    <button
                      type="button"
                      onClick={() => pickGroup(group.members)}
                      disabled={group.members.length === 0}
                      className={SMALL}
                      aria-label={`Pick everyone in ${group.name} (${group.members.length})`}
                    >
                      Pick everyone in {group.name} ({group.members.length})
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {data.people.length === 0 ? (
            <p className="text-ink-quiet">
              Nobody to search with yet. Add friends or join a group, or search
              your own time.
            </p>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium">People</p>
                <button
                  type="button"
                  onClick={() => setPicked(new Set())}
                  className={SMALL}
                >
                  Clear people
                </button>
              </div>
              <ul className="max-h-80 space-y-1 overflow-y-auto rounded-control border border-line bg-raised p-3">
                {data.people.map((person) => {
                  const via = person.group_ids
                    .map((id) => groupName.get(id))
                    .filter(Boolean);
                  return (
                    <li key={person.username}>
                      <label className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          name="with"
                          value={person.username}
                          checked={picked.has(person.username)}
                          onChange={(e) =>
                            toggle(person.username, e.target.checked)
                          }
                          className={`mt-1 ${FOCUS}`}
                        />
                        <span>
                          {person.display_name}{" "}
                          <span className="text-ink-quiet">
                            @{person.username}
                          </span>
                          <span className="block text-sm text-ink-quiet">
                            {[person.friend ? "Friend" : null, ...via]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </div>
      <p aria-live="polite" className={HINT}>
        {picked.size === 1 ? "1 person picked" : `${picked.size} people picked`}
        {picked.size > 50 ? ". Pick at most 50." : ""}
      </p>
    </fieldset>
  );
}
