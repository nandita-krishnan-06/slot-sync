import { isRecord, type ApiSchemas } from "@/lib/api";
import { normalizeGroupId } from "@/lib/groups";
import { call, parsePersonCard } from "@/lib/people";

export type GroupInvite = ApiSchemas["InviteOut"];
export type GroupInvitePreview = ApiSchemas["GroupInvitePreview"];
export type PersonalInvitePreview = ApiSchemas["PersonalInvitePreview"];
export type InvitePreview = GroupInvitePreview | PersonalInvitePreview;
export type GroupInviteAccepted = ApiSchemas["GroupInviteAccepted"];
export type PersonalInviteAccepted = ApiSchemas["PersonalInviteAccepted"];
export type InviteAccepted = GroupInviteAccepted | PersonalInviteAccepted;
export type PersonalInviteCreate = ApiSchemas["PersonalInviteCreate"];
export type PersonalExpiresIn = NonNullable<PersonalInviteCreate["expires_in"]>;
export type InviteCreate = ApiSchemas["InviteCreate"];
export type ExpiresIn = NonNullable<InviteCreate["expires_in"]>;
export type MaxUses = NonNullable<InviteCreate["max_uses"]>;

/** Presets offered when creating a link (decision D3). */
export const EXPIRY_OPTIONS: readonly { value: ExpiresIn; label: string }[] = [
  { value: "1h", label: "1 hour" },
  { value: "1d", label: "1 day" },
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
];
export const USE_OPTIONS: readonly { value: MaxUses | null; label: string }[] =
  [
    { value: null, label: "No limit" },
    { value: 1, label: "1 person" },
    { value: 10, label: "10 people" },
    { value: 50, label: "50 people" },
  ];

const TOKEN = /^[A-Za-z0-9_-]{22}$/;

/** Tokens go into URLs and request bodies, so only the documented shape. */
export function normalizeToken(raw: unknown): string | null {
  return typeof raw === "string" && TOKEN.test(raw) ? raw : null;
}

export function invitePath(token: string): string {
  return `/invite/${token}`;
}

export function inviteUrl(siteUrl: string, token: string): string {
  return new URL(invitePath(token), siteUrl).toString();
}

/** Personal links last longer and may never expire (D3, D9). */
export const PERSONAL_EXPIRY_OPTIONS: readonly {
  value: PersonalExpiresIn | null;
  label: string;
}[] = [
  { value: "30d", label: "30 days" },
  { value: "7d", label: "7 days" },
  { value: "1d", label: "1 day" },
  { value: null, label: "Never" },
];

export function parsePersonalExpiresIn(
  raw: unknown,
): PersonalExpiresIn | null | undefined {
  if (raw === "never") return null;
  const found = PERSONAL_EXPIRY_OPTIONS.find((o) => o.value === raw);
  return found ? found.value : undefined;
}

export function parseExpiresIn(raw: unknown): ExpiresIn | null {
  return EXPIRY_OPTIONS.find((o) => o.value === raw)?.value ?? null;
}

export function parseMaxUses(raw: unknown): MaxUses | null | undefined {
  if (raw === "" || raw === "none") return null;
  const found = USE_OPTIONS.find((o) => String(o.value) === raw);
  return found ? found.value : undefined;
}

const optionalTime = (v: unknown) => v === null || typeof v === "string";
const optionalCount = (v: unknown) => v === null || typeof v === "number";

function parseInvite(value: unknown): GroupInvite | null {
  if (!isRecord(value)) return null;
  const { id, token, expires_at, max_uses, uses, created_at } = value;
  if (normalizeGroupId(id) === null || normalizeToken(token) === null)
    return null;
  if (!optionalTime(expires_at) || !optionalCount(max_uses)) return null;
  if (typeof uses !== "number" || typeof created_at !== "string") return null;
  return {
    id: id as string,
    token: token as string,
    expires_at: expires_at as string | null,
    max_uses: max_uses as number | null,
    uses,
    created_at,
  };
}

export function parseInvites(value: unknown): GroupInvite[] | null {
  if (!Array.isArray(value)) return null;
  const invites: GroupInvite[] = [];
  for (const item of value) {
    const invite = parseInvite(item);
    if (!invite) return null;
    invites.push(invite);
  }
  return invites;
}

function parseGroupPreview(
  value: Record<string, unknown>,
): GroupInvitePreview | null {
  const { group_name, invited_by, expires_at, already_member } = value;
  if (typeof group_name !== "string" || typeof already_member !== "boolean")
    return null;
  if (!optionalTime(expires_at)) return null;
  let inviter: GroupInvitePreview["invited_by"] = null;
  if (invited_by !== null) {
    if (
      !isRecord(invited_by) ||
      typeof invited_by.username !== "string" ||
      typeof invited_by.display_name !== "string"
    )
      return null;
    inviter = {
      username: invited_by.username,
      display_name: invited_by.display_name,
    };
  }
  return {
    kind: "group",
    group_name,
    invited_by: inviter,
    expires_at: expires_at as string | null,
    already_member,
  };
}

export function parsePreview(value: unknown): InvitePreview | null {
  if (!isRecord(value)) return null;
  if (value.kind === "group") return parseGroupPreview(value);
  if (value.kind !== "personal" || !optionalTime(value.expires_at)) return null;
  const person = parsePersonCard(value.person);
  if (!person) return null;
  return {
    kind: "personal",
    person,
    expires_at: value.expires_at as string | null,
  };
}

export function parseAccepted(value: unknown): InviteAccepted | null {
  if (!isRecord(value)) return null;
  if (value.kind === "personal") {
    const person = parsePersonCard(value.person);
    return person ? { kind: "personal", person } : null;
  }
  const { kind, group_id, already_member } = value;
  if (kind !== "group" || normalizeGroupId(group_id) === null) return null;
  if (typeof already_member !== "boolean") return null;
  return { kind: "group", group_id: group_id as string, already_member };
}

/** The signed-in person's own personal link, or null when they have none. */
export function parseOptionalInvite(
  value: unknown,
): { link: GroupInvite | null } | null {
  if (value === null) return { link: null };
  const link = parseInvite(value);
  return link ? { link } : null;
}

const none = () => true as const;
const invitesPath = (groupId: string) =>
  `/api/v1/groups/${encodeURIComponent(groupId)}/invites`;

export function listGroupInvites(
  api: string,
  token: string,
  groupId: string,
  fetchImpl?: typeof fetch,
) {
  return call(api, token, invitesPath(groupId), parseInvites, {}, fetchImpl);
}

export function createGroupInvite(
  api: string,
  token: string,
  groupId: string,
  body: InviteCreate,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    invitesPath(groupId),
    parseInvite,
    { method: "POST", body },
    fetchImpl,
  );
}

export function revokeGroupInvite(
  api: string,
  token: string,
  groupId: string,
  inviteId: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    `${invitesPath(groupId)}/${encodeURIComponent(inviteId)}`,
    none,
    { method: "DELETE" },
    fetchImpl,
  );
}

export function previewInvite(
  api: string,
  token: string,
  inviteToken: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    "/api/v1/invites/preview",
    parsePreview,
    { method: "POST", body: { token: inviteToken } },
    fetchImpl,
  );
}

export function acceptInvite(
  api: string,
  token: string,
  inviteToken: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    "/api/v1/invites/accept",
    parseAccepted,
    { method: "POST", body: { token: inviteToken } },
    fetchImpl,
  );
}

export function getPersonalLink(
  api: string,
  token: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    "/api/v1/me/invite",
    parseOptionalInvite,
    {},
    fetchImpl,
  );
}

export function replacePersonalLink(
  api: string,
  token: string,
  body: PersonalInviteCreate,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    "/api/v1/me/invite",
    parseInvite,
    { method: "POST", body },
    fetchImpl,
  );
}

export function withdrawPersonalLink(
  api: string,
  token: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    "/api/v1/me/invite",
    none,
    { method: "DELETE" },
    fetchImpl,
  );
}
