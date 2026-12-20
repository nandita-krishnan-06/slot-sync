import { isRecord, type ApiSchemas } from "@/lib/api";
import { toMinutes, type DraftClass } from "@/lib/timetable";

/**
 * Timetable import (Task 027d). The API reads a photo or pasted text and
 * returns a proposal; nothing is saved until the person presses Save in the
 * editor (Task 027 decision D5).
 */

export type Proposal = ApiSchemas["ExtractionOut"];
export type ProposedClass = ApiSchemas["ProposedClassOut"];
export type Flag = ProposedClass["flags"][number];

/** The same limits the API applies (decisions D3, D12). */
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_TEXT_CHARS = 20_000;
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
/**
 * Words read in the browser plus a shrunk image (Task 038b/c), as JSON.
 * Vercel functions accept request bodies up to 4.5 MB, so the reader keeps
 * its copy small enough for this (lib/ocr/protocol.ts MAX_SHRUNK_BYTES).
 */
export const MAX_WORDS_BODY_BYTES = 4_400_000;
/** OCR may wait up to 15 s on the server, plus upload time. */
const IMAGE_TIMEOUT_MS = 30_000;
const TEXT_TIMEOUT_MS = 10_000;

/** What each review flag asks the person to check (decision D6). */
export const FLAG_TEXT: Record<Flag, string> = {
  low_confidence: "Some text was hard to read. Check the subject and room.",
  time_inferred: "The time was guessed (for example am or pm). Check it.",
  merged_span: "This may cover more than one period. Check the end time.",
  unusual_time: "The time is outside 07:00 to 21:00. Check it.",
  overlap: "This overlaps another imported class.",
  duplicate: "This looks like a duplicate of another class.",
  subject_missing: "No subject was found. Enter one.",
  batch_split: "This slot is split between groups or batches. Keep only yours.",
  classroom_missing: "No classroom was found.",
};

const FLAGS = Object.keys(FLAG_TEXT) as Flag[];
const LAYOUTS: readonly Proposal["layout"][] = [
  "grid_days_as_rows",
  "grid_days_as_columns",
  "list",
  "table_export",
  "not_recognised",
];

export type ImportFailure = { ok: false; code: string; retryAfter?: number };
export type ImportResult = { ok: true; proposal: Proposal } | ImportFailure;

/** Messages for every failure an import can end with. */
export const IMPORT_ERRORS: Record<string, string> = {
  too_large: "That image is larger than 8 MB. Try a screenshot instead.",
  too_many_pixels:
    "That image has too many pixels. Try a screenshot or a smaller photo.",
  unsupported_type: "Use a PNG, JPEG or WebP image.",
  heic: "This looks like an iPhone HEIC photo. Take a screenshot of it and upload that, or paste the text instead.",
  unreadable: "That image could not be opened. It may be damaged.",
  rate_limited: "You've reached the import limit for now.",
  extraction_busy: "The reader is busy. Try again in a few seconds.",
  extraction_unavailable:
    "Reading images isn't available right now. Paste your timetable's text instead.",
  extraction_timeout:
    "Reading took too long. Try a clearer or smaller image, or paste the text.",
  semester_ended: "This semester has ended, so it can't be changed.",
  semester_not_found: "This semester no longer exists. Reload the page.",
  empty_text: "Paste your timetable first.",
  text_too_long: `Pasted text can be at most ${MAX_TEXT_CHARS.toLocaleString("en")} characters.`,
  no_file: "Choose an image first.",
  reader_unsupported:
    "This browser can't read images. Try an up-to-date Chrome, Edge, Firefox or Safari, or paste the text instead.",
  reader_failed:
    "We couldn't read that image on this device. Try again, use a clearer screenshot, or paste the text instead.",
  invalid: "Something in the request wasn't valid.",
  unavailable: "We couldn't read your timetable right now. Try again.",
};

export function importError(failure: ImportFailure): string {
  const text = IMPORT_ERRORS[failure.code] ?? IMPORT_ERRORS.unavailable;
  if (failure.code !== "rate_limited" || !failure.retryAfter) return text;
  const minutes = Math.max(1, Math.ceil(failure.retryAfter / 60));
  return `${text} Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
}

/** Problems found before anything is sent, or null when the file can go. */
export function checkImageFile(file: {
  name: string;
  type: string;
  size: number;
}) {
  if (/\.hei[cf]$/i.test(file.name) || /^image\/hei[cf]/.test(file.type))
    return "heic";
  if (file.type && !(IMAGE_TYPES as readonly string[]).includes(file.type))
    return "unsupported_type";
  if (file.size > MAX_IMAGE_BYTES) return "too_large";
  if (file.size === 0) return "unreadable";
  return null;
}

// --- Response checks (the API is a separate trust boundary) -------------

function parseProposedClass(value: unknown): ProposedClass | null {
  if (!isRecord(value)) return null;
  const { weekday, start, end, subject, classroom, flags } = value;
  if (typeof weekday !== "number" || weekday < 1 || weekday > 7) return null;
  if (typeof start !== "string" || toMinutes(start) === null) return null;
  if (typeof end !== "string" || toMinutes(end) === null) return null;
  if (subject !== null && typeof subject !== "string") return null;
  if (classroom !== null && typeof classroom !== "string") return null;
  if (!Array.isArray(flags)) return null;
  // Unknown flags from a newer API are dropped rather than shown raw.
  const known = flags.filter((f): f is Flag => FLAGS.includes(f as Flag));
  return { weekday, start, end, subject, classroom, flags: known };
}

export function parseProposal(value: unknown): Proposal | null {
  if (!isRecord(value)) return null;
  const { layout, classes, words_read } = value;
  if (!LAYOUTS.includes(layout as Proposal["layout"])) return null;
  if (typeof words_read !== "number" || !Array.isArray(classes)) return null;
  const parsed: ProposedClass[] = [];
  for (const item of classes) {
    const c = parseProposedClass(item);
    if (!c) return null;
    parsed.push(c);
  }
  return {
    layout: layout as Proposal["layout"],
    classes: parsed,
    words_read,
  };
}

// --- API calls (server side only: they carry the access token) ----------

const REJECTED = [403, 404, 409, 413, 415, 422, 429, 503];

async function toResult(response: Response): Promise<ImportResult> {
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) {
    const proposal = parseProposal(body);
    return proposal
      ? { ok: true, proposal }
      : { ok: false, code: "unavailable" };
  }
  if (response.status === 401) return { ok: false, code: "unauthorized" };
  if (!REJECTED.includes(response.status))
    return { ok: false, code: "unavailable" };
  const detail = isRecord(body) ? body.detail : undefined;
  const code =
    isRecord(detail) && typeof detail.code === "string"
      ? detail.code
      : response.status === 422
        ? "invalid"
        : "unavailable";
  const retry = Number(response.headers.get("retry-after"));
  return Number.isFinite(retry) && retry > 0
    ? { ok: false, code, retryAfter: retry }
    : { ok: false, code };
}

async function send(
  url: URL,
  token: string,
  body: BodyInit,
  contentType: string,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<ImportResult> {
  try {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        "Content-Type": contentType,
      },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    return await toResult(response);
  } catch {
    return { ok: false, code: "unavailable" };
  }
}

const extractPath = (api: string, id: string, suffix: string) =>
  new URL(`/api/v1/me/semesters/${encodeURIComponent(id)}/${suffix}`, api);

export function extractFromImage(
  api: string,
  token: string,
  id: string,
  image: Uint8Array<ArrayBuffer>,
  contentType: string,
  fetchImpl: typeof fetch = fetch,
) {
  return send(
    extractPath(api, id, "extract"),
    token,
    image,
    contentType,
    IMAGE_TIMEOUT_MS,
    fetchImpl,
  );
}

export function extractFromText(
  api: string,
  token: string,
  id: string,
  text: string,
  fetchImpl: typeof fetch = fetch,
) {
  return send(
    extractPath(api, id, "extract-text"),
    token,
    JSON.stringify({ text }),
    "application/json",
    TEXT_TIMEOUT_MS,
    fetchImpl,
  );
}

/** Forwards the browser's JSON as it came: the API checks every field. */
export function extractFromWords(
  api: string,
  token: string,
  id: string,
  body: Uint8Array<ArrayBuffer>,
  fetchImpl: typeof fetch = fetch,
) {
  return send(
    extractPath(api, id, "extract-words"),
    token,
    body,
    "application/json",
    TEXT_TIMEOUT_MS,
    fetchImpl,
  );
}

// --- Into the editor -----------------------------------------------------

/** Proposed classes as unsaved editor rows, keeping their flags. */
export function toImportedDrafts(
  classes: readonly ProposedClass[],
  key: () => string,
): DraftClass[] {
  return classes.map((c) => ({
    key: key(),
    id: null,
    weekday: c.weekday,
    start: c.start,
    end: c.end,
    subject: c.subject ?? "",
    classroom: c.classroom ?? "",
    flags: [...c.flags],
  }));
}
