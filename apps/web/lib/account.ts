import { isRecord, type ApiSchemas } from "@/lib/api";
import { call } from "@/lib/people";

/** Delete my account (Task 039). */
export type DeletionPreview = ApiSchemas["DeletionPreview"];
export type OwnedGroup = ApiSchemas["OwnedGroup"];

function parseOwnedGroup(value: unknown): OwnedGroup | null {
  if (!isRecord(value)) return null;
  const { id, name, heir } = value as Partial<
    Record<keyof OwnedGroup, unknown>
  >;
  if (typeof id !== "string" || typeof name !== "string") return null;
  if (heir === null || heir === undefined) return { id, name, heir: null };
  if (
    !isRecord(heir) ||
    typeof heir.username !== "string" ||
    typeof heir.display_name !== "string"
  )
    return null;
  return {
    id,
    name,
    heir: { username: heir.username, display_name: heir.display_name },
  };
}

export function parseDeletionPreview(body: unknown): DeletionPreview | null {
  if (!isRecord(body)) return null;
  const { username, owned_groups } = body as Partial<
    Record<keyof DeletionPreview, unknown>
  >;
  if (typeof username !== "string" || !Array.isArray(owned_groups)) return null;
  const groups = owned_groups.map(parseOwnedGroup);
  if (groups.some((g) => g === null)) return null;
  return { username, owned_groups: groups as OwnedGroup[] };
}

/** What deleting would do to the groups the caller owns. */
export function getDeletionPreview(
  api: string,
  token: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    "/api/v1/me/deletion",
    parseDeletionPreview,
    {},
    fetchImpl,
  );
}

/**
 * Deletes the caller's account, at once and for good. The API checks that
 * `confirmUsername` is the caller's own username (422
 * `confirmation_mismatch` otherwise).
 */
export function deleteAccount(
  api: string,
  token: string,
  confirmUsername: string,
  fetchImpl?: typeof fetch,
) {
  return call(
    api,
    token,
    "/api/v1/me",
    () => true as const,
    {
      method: "DELETE",
      body: { confirm_username: confirmUsername.slice(0, 64) },
    },
    fetchImpl,
  );
}
