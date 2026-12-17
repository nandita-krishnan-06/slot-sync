import type { components } from "@/lib/api-types";

/** Response shapes generated from the API's OpenAPI schema (npm run gen:api). */
export type ApiSchemas = components["schemas"];
type MeResponse = ApiSchemas["MeResponse"];
export type Profile = ApiSchemas["ProfileResponse"];
export type University = ApiSchemas["UniversityOut"];
export type ProfileCreate = ApiSchemas["ProfileCreate"];

export type Me = { id: string; createdAt: string; profile: Profile | null };

export type MeResult =
  | { ok: true; me: Me }
  | { ok: false; reason: "unauthorized" | "unavailable" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIMEOUT_MS = 8000;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Checks the fields the UI relies on; the API is a separate trust boundary. */
export function parseProfile(body: unknown): Profile | null {
  if (!isRecord(body)) return null;
  const { username, display_name, university } = body;
  if (typeof username !== "string" || typeof display_name !== "string")
    return null;
  if (!isRecord(university) || typeof university.name !== "string") return null;
  return body as Profile;
}

function parseMe(body: unknown): Me | null {
  if (!isRecord(body)) return null;
  // Keyed by the generated type, so renaming a field in the API breaks the
  // type check here instead of failing silently at runtime.
  const {
    id,
    created_at: createdAt,
    profile,
  } = body as Partial<Record<keyof MeResponse, unknown>>;
  if (typeof id !== "string" || !UUID.test(id)) return null;
  if (typeof createdAt !== "string" || Number.isNaN(Date.parse(createdAt)))
    return null;
  if (profile === null || profile === undefined) {
    return { id, createdAt, profile: null };
  }
  const parsed = parseProfile(profile);
  return parsed ? { id, createdAt, profile: parsed } : null;
}

export function request(
  apiBaseUrl: string,
  path: string,
  accessToken: string,
  fetchImpl: typeof fetch,
  init: { method?: string; body?: unknown } = {},
): Promise<Response> {
  return fetchImpl(new URL(path, apiBaseUrl), {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
      ...(init.body !== undefined
        ? { "Content-Type": "application/json" }
        : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    // Every response belongs to one signed-in person: never cache it.
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

/** Calls GET /api/v1/me with the user's access token. */
export async function fetchMe(
  apiBaseUrl: string,
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<MeResult> {
  let response: Response;
  try {
    response = await request(apiBaseUrl, "/api/v1/me", accessToken, fetchImpl);
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  if (response.status === 401) return { ok: false, reason: "unauthorized" };
  if (!response.ok) return { ok: false, reason: "unavailable" };
  const me = parseMe(await response.json().catch(() => null));
  return me ? { ok: true, me } : { ok: false, reason: "unavailable" };
}

export type UniversitiesResult =
  | { ok: true; universities: University[] }
  | { ok: false; reason: "unauthorized" | "unavailable" };

export async function searchUniversities(
  apiBaseUrl: string,
  accessToken: string,
  query: string,
  fetchImpl: typeof fetch = fetch,
  limit = 10,
): Promise<UniversitiesResult> {
  const params = new URLSearchParams({
    q: query.slice(0, 100),
    limit: String(limit),
  });
  let response: Response;
  try {
    response = await request(
      apiBaseUrl,
      `/api/v1/universities?${params}`,
      accessToken,
      fetchImpl,
    );
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  if (response.status === 401) return { ok: false, reason: "unauthorized" };
  if (!response.ok) return { ok: false, reason: "unavailable" };
  const body: unknown = await response.json().catch(() => null);
  if (!Array.isArray(body)) return { ok: false, reason: "unavailable" };
  const universities = body.filter(
    (u): u is University =>
      isRecord(u) &&
      typeof u.id === "string" &&
      UUID.test(u.id) &&
      typeof u.name === "string",
  );
  return { ok: true, universities };
}

export type ProfileField =
  | "display_name"
  | "username"
  | "university"
  | "degree"
  | "department"
  | "graduation_year";

export type SaveProfileResult =
  | { ok: true; profile: Profile }
  | { ok: false; reason: "exists" | "unauthorized" | "unavailable" }
  | {
      ok: false;
      reason: "invalid";
      fieldErrors: Partial<Record<ProfileField, string>>;
    };

const FIELD_FOR_LOC: Record<string, ProfileField> = {
  display_name: "display_name",
  username: "username",
  university_id: "university",
  custom_university: "university",
  degree: "degree",
  department: "department",
  graduation_year: "graduation_year",
};

/** Turns the API's 409 and 422 bodies into messages for form fields. */
export function fieldErrorsFrom(
  status: number,
  body: unknown,
): Partial<Record<ProfileField, string>> {
  const detail = isRecord(body) ? body.detail : undefined;
  if (isRecord(detail)) {
    if (detail.code === "username_taken")
      return { username: "That username is taken. Try another." };
    if (detail.code === "unknown_university")
      return { university: "Choose a university from the list again." };
  }
  const errors: Partial<Record<ProfileField, string>> = {};
  if (status === 422 && Array.isArray(detail)) {
    for (const item of detail) {
      if (!isRecord(item) || !Array.isArray(item.loc)) continue;
      const field = FIELD_FOR_LOC[String(item.loc[item.loc.length - 1])];
      // A model-level error (loc ends at "body") concerns the university pair.
      const target: ProfileField = field ?? "university";
      const message =
        typeof item.msg === "string"
          ? item.msg.replace(/^Value error, /, "")
          : "Invalid value";
      errors[target] ??= message.charAt(0).toUpperCase() + message.slice(1);
    }
  }
  return errors;
}

/** POST /api/v1/me/profile: called once, when onboarding finishes. */
export async function createProfile(
  apiBaseUrl: string,
  accessToken: string,
  body: ProfileCreate,
  fetchImpl: typeof fetch = fetch,
): Promise<SaveProfileResult> {
  let response: Response;
  try {
    response = await request(
      apiBaseUrl,
      "/api/v1/me/profile",
      accessToken,
      fetchImpl,
      { method: "POST", body },
    );
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  const json: unknown = await response.json().catch(() => null);
  if (response.status === 401) return { ok: false, reason: "unauthorized" };
  if (response.status === 409 || response.status === 422) {
    const detail = isRecord(json) ? json.detail : undefined;
    if (isRecord(detail) && detail.code === "profile_exists")
      return { ok: false, reason: "exists" };
    const fieldErrors = fieldErrorsFrom(response.status, json);
    if (Object.keys(fieldErrors).length > 0)
      return { ok: false, reason: "invalid", fieldErrors };
    return { ok: false, reason: "unavailable" };
  }
  if (!response.ok) return { ok: false, reason: "unavailable" };
  const profile = parseProfile(json);
  return profile ? { ok: true, profile } : { ok: false, reason: "unavailable" };
}

export type ProfileUpdate = ApiSchemas["ProfileUpdate"];

/** PATCH /api/v1/me/profile: edit the caller's own profile. */
export async function updateProfile(
  apiBaseUrl: string,
  accessToken: string,
  body: ProfileUpdate,
  fetchImpl: typeof fetch = fetch,
): Promise<SaveProfileResult> {
  let response: Response;
  try {
    response = await request(
      apiBaseUrl,
      "/api/v1/me/profile",
      accessToken,
      fetchImpl,
      { method: "PATCH", body },
    );
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  const json: unknown = await response.json().catch(() => null);
  if (response.status === 401) return { ok: false, reason: "unauthorized" };
  if (response.status === 422) {
    const fieldErrors = fieldErrorsFrom(response.status, json);
    if (Object.keys(fieldErrors).length > 0)
      return { ok: false, reason: "invalid", fieldErrors };
  }
  if (!response.ok) return { ok: false, reason: "unavailable" };
  const profile = parseProfile(json);
  return profile ? { ok: true, profile } : { ok: false, reason: "unavailable" };
}

export type AccountLookup = "exists" | "missing" | "unknown";

/**
 * Whether a SlotSync account uses this email (POST /api/v1/accounts/lookup).
 * No sign-in needed. Any failure, including a sleeping API or the rate
 * limit, gives "unknown" so callers fall back to their generic message.
 */
export async function lookupAccount(
  apiBaseUrl: string,
  email: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 8000,
): Promise<AccountLookup> {
  try {
    const response = await fetchImpl(
      new URL("/api/v1/accounts/lookup", apiBaseUrl),
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email }),
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
      },
    );
    if (!response.ok) return "unknown";
    const body: unknown = await response.json().catch(() => null);
    if (!isRecord(body) || typeof body.exists !== "boolean") return "unknown";
    return body.exists ? "exists" : "missing";
  } catch {
    return "unknown";
  }
}
