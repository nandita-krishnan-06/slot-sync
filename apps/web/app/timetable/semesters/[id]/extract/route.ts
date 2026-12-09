import { NextResponse, type NextRequest } from "next/server";
import { publicEnv } from "@/lib/env";
import {
  extractFromImage,
  IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  type ImportResult,
} from "@/lib/extraction";
import { getViewer } from "@/lib/session";
import { normalizeSemesterId } from "@/lib/timetable";

/**
 * Forwards a timetable image to the API (Task 027d). This is a route
 * handler rather than a server action because server actions accept at most
 * 1 MB, and raising that limit would raise it for every action in the app.
 *
 * The browser never sees the access token: this handler adds it. Route
 * handlers get no automatic CSRF check, so the same check server actions
 * use is done here: the request's Origin must be this site. The image is
 * held in memory only while it is forwarded (decision D4).
 */

const json = (result: ImportResult, status = 200) =>
  NextResponse.json(result, {
    status,
    headers: { "Cache-Control": "no-store" },
  });

function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

async function readCapped(
  request: NextRequest,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const declared = Number(request.headers.get("content-length"));
  if (declared > MAX_IMAGE_BYTES) return null;
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_IMAGE_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export async function POST(
  request: NextRequest,
  ctx: RouteContext<"/timetable/semesters/[id]/extract">,
) {
  if (!sameOrigin(request)) return json({ ok: false, code: "invalid" }, 403);
  const id = normalizeSemesterId((await ctx.params).id);
  if (!id) return json({ ok: false, code: "semester_not_found" }, 404);

  const viewer = await getViewer();
  if (viewer.state === "signed-out")
    return json({ ok: false, code: "unauthorized" }, 401);
  if (viewer.state === "unavailable")
    return json({ ok: false, code: "unavailable" }, 503);

  const image = await readCapped(request);
  if (!image) return json({ ok: false, code: "too_large" }, 413);
  // The API reads the type from the bytes; this only picks a header.
  const declared = request.headers.get("content-type") ?? "";
  const contentType = (IMAGE_TYPES as readonly string[]).includes(declared)
    ? declared
    : "application/octet-stream";
  const result = await extractFromImage(
    publicEnv().apiBaseUrl,
    viewer.accessToken,
    id,
    image,
    contentType,
  );
  return json(result);
}
