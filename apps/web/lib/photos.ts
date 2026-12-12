import { isRecord } from "@/lib/api";
import { call, type Result } from "@/lib/people";
import {
  isPhotoAudience,
  parsePrivacy,
  type PhotoAudience,
  type Privacy,
} from "@/lib/privacy";

/**
 * Profile photos (Task 033b). The API processes and stores the photo in a
 * private bucket and hands back signed URLs that expire after an hour
 * (Task 033 decisions D1 to D4). The browser loads those URLs directly; the
 * access token never leaves the server.
 */

export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const UPLOAD_TIMEOUT_MS = 30_000;

export type PhotoCode =
  | "too_large"
  | "too_many_pixels"
  | "unsupported_type"
  | "unreadable"
  | "rate_limited"
  | "photo_storage_unavailable"
  | "photo_not_found"
  | "no_file"
  | "unauthorized"
  | "profile_required"
  | "unavailable";

export type PhotoResult =
  | { ok: true; photoUrl: string | null }
  | { ok: false; code: PhotoCode };

/** What to tell the person after an upload or removal, by result. */
export const PHOTO_NOTICES: Record<
  "saved" | "removed" | PhotoCode,
  { text: string; error: boolean }
> = {
  saved: { text: "Photo saved.", error: false },
  removed: {
    text: "Photo removed. Everyone sees the default picture.",
    error: false,
  },
  too_large: { text: "That photo is larger than 5 MB.", error: true },
  too_many_pixels: {
    text: "That photo is too big (over 40 megapixels). Try a smaller one.",
    error: true,
  },
  unsupported_type: {
    text: "Choose a JPEG, PNG or WebP photo. On an iPhone, a screenshot works.",
    error: true,
  },
  unreadable: {
    text: "We couldn't read that photo. It may be damaged; try another.",
    error: true,
  },
  rate_limited: {
    text: "You've changed your photo a lot this hour. Try again later.",
    error: true,
  },
  photo_storage_unavailable: {
    text: "Photos can't be saved right now. Please try again later.",
    error: true,
  },
  photo_not_found: { text: "You have no photo to remove.", error: true },
  no_file: { text: "Choose a photo first.", error: true },
  unauthorized: { text: "Please sign in again.", error: true },
  profile_required: {
    text: "Finish setting up your profile first.",
    error: true,
  },
  unavailable: {
    text: "We couldn't reach SlotSync. Please try again.",
    error: true,
  },
};

export const AUDIENCE_LABEL: Record<PhotoAudience, string> = {
  everyone: "Everyone",
  friends: "Friends",
  no_one: "No one",
};

export const AUDIENCE_HINT: Record<PhotoAudience, string> = {
  everyone: "Anyone signed in who looks up your username.",
  friends: "Only people you are friends with.",
  no_one: "Only you. Everyone else sees the default picture.",
};

/**
 * A photo URL from the API, kept only if it points at this project's
 * Supabase Storage, so a bad value can never make the page load an image
 * from anywhere else.
 */
export function photoUrl(value: unknown, supabaseUrl: string): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    const base = new URL(supabaseUrl);
    return url.origin === base.origin &&
      url.pathname.startsWith("/storage/v1/object/sign/")
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

const KNOWN = new Set<string>(Object.keys(PHOTO_NOTICES));

async function photoRequest(
  apiBaseUrl: string,
  accessToken: string,
  method: "PUT" | "DELETE",
  body: Uint8Array<ArrayBuffer> | undefined,
  contentType: string | undefined,
  fetchImpl: typeof fetch,
): Promise<PhotoResult> {
  let response: Response;
  try {
    response = await fetchImpl(new URL("/api/v1/me/photo", apiBaseUrl), {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
        ...(contentType ? { "Content-Type": contentType } : {}),
      },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
    });
  } catch {
    return { ok: false, code: "unavailable" };
  }
  if (response.status === 401) return { ok: false, code: "unauthorized" };
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = isRecord(json) ? json.detail : undefined;
    const code =
      isRecord(detail) && typeof detail.code === "string" ? detail.code : "";
    return {
      ok: false,
      code: (KNOWN.has(code) ? code : "unavailable") as PhotoCode,
    };
  }
  if (!isRecord(json)) return { ok: false, code: "unavailable" };
  const url = json.photo_url;
  return { ok: true, photoUrl: typeof url === "string" ? url : null };
}

/** PUT /api/v1/me/photo with the image's bytes. */
export function uploadPhoto(
  apiBaseUrl: string,
  accessToken: string,
  image: Uint8Array<ArrayBuffer>,
  contentType: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PhotoResult> {
  const type = (PHOTO_TYPES as readonly string[]).includes(contentType)
    ? contentType
    : "application/octet-stream"; // the API reads the type from the bytes
  return photoRequest(apiBaseUrl, accessToken, "PUT", image, type, fetchImpl);
}

/** DELETE /api/v1/me/photo. */
export function removePhoto(
  apiBaseUrl: string,
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PhotoResult> {
  return photoRequest(
    apiBaseUrl,
    accessToken,
    "DELETE",
    undefined,
    undefined,
    fetchImpl,
  );
}

/** PUT /api/v1/me/privacy/photo: who sees the caller's photo. */
export function setPhotoVisibility(
  apiBaseUrl: string,
  accessToken: string,
  audience: PhotoAudience,
  fetchImpl: typeof fetch = fetch,
): Promise<Result<Privacy>> {
  return call(
    apiBaseUrl,
    accessToken,
    "/api/v1/me/privacy/photo",
    parsePrivacy,
    { method: "PUT", body: { photo_visibility: audience } },
    fetchImpl,
  );
}

export { isPhotoAudience };
