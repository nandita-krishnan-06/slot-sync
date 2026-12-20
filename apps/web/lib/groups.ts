import { isRecord, type ApiSchemas } from "@/lib/api";
import { call } from "@/lib/people";

export type GroupSummary = ApiSchemas["GroupSummary"];
export type GroupDetail = ApiSchemas["GroupDetail"];
export type GroupMember = ApiSchemas["GroupMemberOut"];
export type GroupFace = ApiSchemas["GroupFace"];
export type Role = GroupSummary["my_role"];

const ROLES: readonly Role[] = ["owner", "member"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Group ids go into URL paths, so only a well-formed UUID is ever sent. */
export function normalizeGroupId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const id = raw.trim().toLowerCase();
  return UUID.test(id) ? id : null;
}

/** The same rule the API applies, so the form can explain it up front. */
export const GROUP_NAME_MAX = 60;

/** "4 members, you own it": the line under a group's name on its card. */
export function describeGroup(
  group: Pick<GroupSummary, "member_count" | "my_role">,
): string {
  const n = group.member_count;
  const count = `${n} ${n === 1 ? "member" : "members"}`;
  return group.my_role === "owner" ? `${count}, you own it` : count;
}

const isRole = (value: unknown): value is Role => ROLES.includes(value as Role);

function parseFace(value: unknown): GroupFace | null {
  if (!isRecord(value)) return null;
  const { username, display_name } = value;
  if (typeof username !== "string" || typeof display_name !== "string")
    return null;
  return { username, display_name };
}

function parseSummary(value: unknown): GroupSummary | null {
  if (!isRecord(value)) return null;
  const { id, name, my_role, member_count, joined_at } = value;
  if (normalizeGroupId(id) === null || typeof name !== "string") return null;
  if (!isRole(my_role) || typeof member_count !== "number") return null;
  if (typeof joined_at !== "string") return null;
  // An API from before the faces (Task 037e) sends none: the card then
  // shows only the count.
  const raw = value.preview ?? [];
  if (!Array.isArray(raw)) return null;
  const preview: GroupFace[] = [];
  for (const item of raw) {
    const face = parseFace(item);
    if (!face) return null;
    preview.push(face);
  }
  return { id: id as string, name, my_role, member_count, joined_at, preview };
}

export function parseGroups(value: unknown): GroupSummary[] | null {
  if (!Array.isArray(value)) return null;
  const groups: GroupSummary[] = [];
  for (const item of value) {
    const group = parseSummary(item);
    if (!group) return null;
    groups.push(group);
  }
  return groups;
}

function parseMember(value: unknown): GroupMember | null {
  if (!isRecord(value)) return null;
  const { username, display_name, role, joined_at } = value;
  if (typeof username !== "string" || typeof display_name !== "string")
    return null;
  if (!isRole(role) || typeof joined_at !== "string") return null;
  return { username, display_name, role, joined_at };
}

export function parseGroup(value: unknown): GroupDetail | null {
  if (!isRecord(value) || !Array.isArray(value.members)) return null;
  const { id, name, my_role, created_at } = value;
  if (normalizeGroupId(id) === null || typeof name !== "string") return null;
  if (!isRole(my_role) || typeof created_at !== "string") return null;
  const members: GroupMember[] = [];
  for (const item of value.members) {
    const member = parseMember(item);
    if (!member) return null;
    members.push(member);
  }
  return { id: id as string, name, my_role, created_at, members };
}

const none = () => true as const;
const groupPath = (id: string) => `/api/v1/groups/${encodeURIComponent(id)}`;

export function listGroups(
  api: string,
  token: string,
  fetchImpl?: typeof fetch,
) {
  return call(api, token, "/api/v1/groups", parseGroups, {}, fetchImpl);
}

export function getGroup(
  api: string,
  token: string,
  id: string,
  fetchImpl?: typeof fetch,
) {
  return call(api, token, groupPath(id), parseGroup, {}, fetchImpl);
}

export function createGroup(
  api: string,
  token: string,
  name: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    "/api/v1/groups",
    parseGroup,
    { method: "POST", body: { name } },
    fetchImpl,
  );
}

export function renameGroup(
  api: string,
  token: string,
  id: string,
  name: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    groupPath(id),
    parseGroup,
    { method: "PATCH", body: { name } },
    fetchImpl,
  );
}

export function deleteGroup(
  api: string,
  token: string,
  id: string,
  fetchImpl?: typeof fetch,
) {
  return call(api, token, groupPath(id), none, { method: "DELETE" }, fetchImpl);
}

export function leaveGroup(
  api: string,
  token: string,
  id: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `${groupPath(id)}/leave`,
    none,
    { method: "POST" },
    fetchImpl,
  );
}

export function transferOwnership(
  api: string,
  token: string,
  id: string,
  username: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `${groupPath(id)}/transfer`,
    parseGroup,
    { method: "POST", body: { username } },
    fetchImpl,
  );
}

export function removeMember(
  api: string,
  token: string,
  id: string,
  username: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `${groupPath(id)}/members/${encodeURIComponent(username)}`,
    none,
    { method: "DELETE" },
    fetchImpl,
  );
}
