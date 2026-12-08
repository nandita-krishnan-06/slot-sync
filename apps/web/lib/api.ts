import type { components } from "@/lib/api-types";

/** Response shapes generated from the API's OpenAPI schema (npm run gen:api). */
export type ApiSchemas = components["schemas"];
type MeResponse = ApiSchemas["MeResponse"];

export type Me = { id: string; createdAt: string };

export type MeResult =
  | { ok: true; me: Me }
  | { ok: false; reason: "unauthorized" | "unavailable" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseMe(body: unknown): Me | null {
  if (typeof body !== "object" || body === null) return null;
  // Keyed by the generated type, so renaming a field in the API breaks the
  // type check here instead of failing silently at runtime.
  const { id, created_at: createdAt } = body as Partial<
    Record<keyof MeResponse, unknown>
  >;
  if (typeof id !== "string" || !UUID.test(id)) return null;
  if (typeof createdAt !== "string" || Number.isNaN(Date.parse(createdAt)))
    return null;
  return { id, createdAt };
}

/**
 * Calls GET /api/v1/me with the user's access token. Never caches: the
 * response belongs to one signed-in person.
 */
export async function fetchMe(
  apiBaseUrl: string,
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<MeResult> {
  let response: Response;
  try {
    response = await fetchImpl(new URL("/api/v1/me", apiBaseUrl), {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  if (response.status === 401) return { ok: false, reason: "unauthorized" };
  if (!response.ok) return { ok: false, reason: "unavailable" };
  const me = parseMe(await response.json().catch(() => null));
  return me ? { ok: true, me } : { ok: false, reason: "unavailable" };
}
