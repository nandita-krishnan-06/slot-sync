import { isRecord, type ApiSchemas } from "@/lib/api";
import { call } from "@/lib/people";

export type Privacy = ApiSchemas["PrivacyOut"];
export type PersonPrivacy = ApiSchemas["PersonPrivacy"];
export type Visibility = Privacy["default_visibility"];
type Reason = PersonPrivacy["reason"];

const LEVELS: readonly Visibility[] = ["full", "availability"];
const REASONS: readonly Reason[] = [
  "self",
  "blocked",
  "no_relationship",
  "override",
  "group",
  "default",
];

export function isVisibility(value: unknown): value is Visibility {
  return LEVELS.includes(value as Visibility);
}

function parsePerson(value: unknown): PersonPrivacy | null {
  if (!isRecord(value)) return null;
  const { username, display_name, friend, override, effective, reason } = value;
  if (typeof username !== "string" || typeof display_name !== "string")
    return null;
  if (typeof friend !== "boolean") return null;
  if (override !== null && !isVisibility(override)) return null;
  if (effective !== null && !isVisibility(effective)) return null;
  if (!REASONS.includes(reason as Reason)) return null;
  return {
    username,
    display_name,
    friend,
    override,
    effective,
    reason: reason as Reason,
  };
}

export function parsePrivacy(value: unknown): Privacy | null {
  if (!isRecord(value) || !isVisibility(value.default_visibility)) return null;
  if (!Array.isArray(value.people)) return null;
  const people: PersonPrivacy[] = [];
  for (const item of value.people) {
    const person = parsePerson(item);
    if (!person) return null;
    people.push(person);
  }
  return { default_visibility: value.default_visibility, people };
}

export const LEVEL_LABEL: Record<Visibility, string> = {
  full: "Full timetable",
  availability: "Availability only",
};

/** One plain sentence saying what this person sees of you, and why. */
export function explain(person: PersonPrivacy): string {
  const name = person.display_name;
  if (person.effective === null) {
    return person.reason === "blocked"
      ? `${name} sees nothing: one of you has blocked the other.`
      : `${name} sees nothing: you are not friends. Your setting for them is kept but has no effect.`;
  }
  const what =
    person.effective === "full"
      ? "your full timetable, including subjects and classrooms"
      : "only when you are free or busy";
  const why =
    person.reason === "override"
      ? "you chose this for them"
      : person.reason === "group"
        ? "of a group you share"
        : "of your default";
  return `${name} sees ${what}, because ${why}.`;
}

const PATH = "/api/v1/me/privacy";
const user = (username: string) =>
  `${PATH}/overrides/${encodeURIComponent(username)}`;

export function getPrivacy(api: string, token: string, f?: typeof fetch) {
  return call(api, token, PATH, parsePrivacy, {}, f);
}

export function setDefaultVisibility(
  api: string,
  token: string,
  level: Visibility,
  f?: typeof fetch,
) {
  return call(
    api,
    token,
    PATH,
    parsePrivacy,
    { method: "PATCH", body: { default_visibility: level } },
    f,
  );
}

export function setOverride(
  api: string,
  token: string,
  username: string,
  level: Visibility,
  f?: typeof fetch,
) {
  return call(
    api,
    token,
    user(username),
    parsePrivacy,
    { method: "PUT", body: { visibility: level } },
    f,
  );
}

export function clearOverride(
  api: string,
  token: string,
  username: string,
  f?: typeof fetch,
) {
  return call(
    api,
    token,
    user(username),
    parsePrivacy,
    { method: "DELETE" },
    f,
  );
}
