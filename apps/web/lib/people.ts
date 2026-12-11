import { isRecord, request, type ApiSchemas } from "@/lib/api";

export type PersonCard = ApiSchemas["PersonCard"];
export type Relationship = PersonCard["relationship"];
export type FriendRequest = ApiSchemas["FriendRequestOut"];
export type FriendRequests = ApiSchemas["FriendRequestsOut"];
export type FriendDetails = ApiSchemas["FriendDetails"];
export type Friend = ApiSchemas["FriendOut"];
export type Blocked = ApiSchemas["BlockedOut"];

/** Why a call failed. `code` is the API's error code for 404, 409 and 422. */
export type Failure =
  | { ok: false; reason: "unauthorized" | "unavailable" }
  | { ok: false; reason: "rejected"; status: number; code: string };

export type Result<T> = { ok: true; value: T } | Failure;

const RELATIONSHIPS: readonly Relationship[] = [
  "self",
  "none",
  "outgoing_request",
  "incoming_request",
  "friends",
  "blocked",
];

/** Usernames go into URL paths, so only the documented shape is sent. */
export function normalizeUsername(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim().replace(/^@/, "").toLowerCase();
  return /^[a-z][a-z0-9_]{2,23}$/.test(name) ? name : null;
}

function parseSummary(value: unknown): FriendRequest["person"] | null {
  if (!isRecord(value)) return null;
  const { username, display_name } = value;
  if (typeof username !== "string" || typeof display_name !== "string")
    return null;
  return { username, display_name };
}

const optionalText = (v: unknown) => v === null || typeof v === "string";

function parseDetails(value: unknown): FriendDetails | null | undefined {
  if (value === null || value === undefined) return null;
  if (!isRecord(value) || typeof value.university !== "string")
    return undefined;
  const { university, degree, department, graduation_year } = value;
  if (!optionalText(degree) || !optionalText(department)) return undefined;
  if (graduation_year !== null && typeof graduation_year !== "number")
    return undefined;
  return {
    university,
    degree: degree as string | null,
    department: department as string | null,
    graduation_year,
  };
}

export function parsePersonCard(value: unknown): PersonCard | null {
  const summary = parseSummary(value);
  if (!summary || !isRecord(value)) return null;
  const relationship = value.relationship as Relationship;
  if (!RELATIONSHIPS.includes(relationship)) return null;
  const details = parseDetails(value.details);
  if (details === undefined) return null;
  // Only a photo the viewer may see arrives as a URL (Task 033 D3, D4).
  const photo =
    typeof value.photo_url === "string" ? { photo_url: value.photo_url } : {};
  return { ...summary, relationship, details, ...photo };
}

export function parseBlocked(value: unknown): Blocked[] | null {
  if (!Array.isArray(value)) return null;
  const blocked: Blocked[] = [];
  for (const item of value) {
    const summary = parseSummary(item);
    if (!summary || !isRecord(item) || typeof item.blocked_at !== "string")
      return null;
    blocked.push({ ...summary, blocked_at: item.blocked_at });
  }
  return blocked;
}

export function parseFriends(value: unknown): Friend[] | null {
  if (!Array.isArray(value)) return null;
  const friends: Friend[] = [];
  for (const item of value) {
    const summary = parseSummary(item);
    if (!summary || !isRecord(item) || typeof item.friends_since !== "string")
      return null;
    friends.push({ ...summary, friends_since: item.friends_since });
  }
  return friends;
}

function parseRequests(value: unknown): FriendRequest[] | null {
  if (!Array.isArray(value)) return null;
  const items: FriendRequest[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.created_at !== "string") return null;
    const person = parseSummary(item.person);
    if (!person) return null;
    items.push({ person, created_at: item.created_at });
  }
  return items;
}

export function parseFriendRequests(value: unknown): FriendRequests | null {
  if (!isRecord(value)) return null;
  const incoming = parseRequests(value.incoming);
  const outgoing = parseRequests(value.outgoing);
  return incoming && outgoing ? { incoming, outgoing } : null;
}

export async function call<T>(
  apiBaseUrl: string,
  accessToken: string,
  path: string,
  parse: (body: unknown) => T | null,
  init: { method?: string; body?: unknown } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<Result<T>> {
  let response: Response;
  try {
    response = await request(apiBaseUrl, path, accessToken, fetchImpl, init);
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  if (response.status === 401) return { ok: false, reason: "unauthorized" };
  const body: unknown =
    response.status === 204 ? null : await response.json().catch(() => null);
  if ([403, 404, 409, 422].includes(response.status)) {
    const detail = isRecord(body) ? body.detail : undefined;
    const code =
      isRecord(detail) && typeof detail.code === "string"
        ? detail.code
        : "invalid";
    return { ok: false, reason: "rejected", status: response.status, code };
  }
  if (!response.ok) return { ok: false, reason: "unavailable" };
  const value = parse(body);
  return value === null
    ? { ok: false, reason: "unavailable" }
    : { ok: true, value };
}

const path = (username: string) => encodeURIComponent(username);
const none = () => true as const;

export function lookupPerson(
  api: string,
  token: string,
  username: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `/api/v1/people/${path(username)}`,
    parsePersonCard,
    {},
    fetchImpl,
  );
}

export function listFriendRequests(
  api: string,
  token: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    "/api/v1/friend-requests",
    parseFriendRequests,
    {},
    fetchImpl,
  );
}

export function sendFriendRequest(
  api: string,
  token: string,
  username: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    "/api/v1/friend-requests",
    parsePersonCard,
    { method: "POST", body: { username } },
    fetchImpl,
  );
}

export function acceptFriendRequest(
  api: string,
  token: string,
  username: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `/api/v1/friend-requests/${path(username)}/accept`,
    parsePersonCard,
    { method: "POST" },
    fetchImpl,
  );
}

export function declineFriendRequest(
  api: string,
  token: string,
  username: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `/api/v1/friend-requests/${path(username)}/decline`,
    none,
    { method: "POST" },
    fetchImpl,
  );
}

export function cancelFriendRequest(
  api: string,
  token: string,
  username: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `/api/v1/friend-requests/${path(username)}`,
    none,
    { method: "DELETE" },
    fetchImpl,
  );
}

export function listFriends(
  api: string,
  token: string,
  fetchImpl?: typeof fetch,
) {
  return call(api, token, "/api/v1/friends", parseFriends, {}, fetchImpl);
}

export function removeFriend(
  api: string,
  token: string,
  username: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `/api/v1/friends/${path(username)}`,
    none,
    { method: "DELETE" },
    fetchImpl,
  );
}

export function listBlocked(
  api: string,
  token: string,
  fetchImpl?: typeof fetch,
) {
  return call(api, token, "/api/v1/blocks", parseBlocked, {}, fetchImpl);
}

export function blockPerson(
  api: string,
  token: string,
  username: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `/api/v1/blocks/${path(username)}`,
    none,
    { method: "PUT" },
    fetchImpl,
  );
}

export function unblockPerson(
  api: string,
  token: string,
  username: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `/api/v1/blocks/${path(username)}`,
    none,
    { method: "DELETE" },
    fetchImpl,
  );
}
