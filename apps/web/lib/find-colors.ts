import type { SearchPeople } from "@/lib/find";

/**
 * One Common Ground hue per person on the Find page (Task 037b), so their
 * avatar, metaball and ribbon match. You are always blue; everyone else
 * keeps the hue of their place in the picker's list, so nobody's colour
 * changes when others are picked or unpicked. Colour is never the only
 * cue: avatars carry initials and ribbons carry names.
 */
export const HUES = ["blue", "coral", "lavender", "sand", "sage"] as const;
export type Hue = (typeof HUES)[number];

export function hueFor(username: string, data: SearchPeople): Hue {
  if (username === data.me.username) return HUES[0];
  const index = data.people.findIndex((p) => p.username === username);
  return friendHue(Math.max(index, 0));
}

/** The hue of the friend at `index` in a list where you are not shown. */
export function friendHue(index: number): Hue {
  return HUES[(index + 1) % HUES.length];
}

/** "Meera Das" gives "MD"; "rohan" gives "RO". */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/**
 * A person's hue on People (Task 037e): the same on every visit, from
 * their username, since that list has no fixed order to take it from.
 */
export function personHue(username: string): Hue {
  let hash = 0;
  for (const ch of username) hash = (hash * 31 + ch.codePointAt(0)!) >>> 0;
  return HUES[hash % HUES.length];
}
