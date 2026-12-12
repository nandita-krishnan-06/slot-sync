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
import { readCapped, sameOrigin } from "@/lib/upload";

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

  const image = await readCapped(request, MAX_IMAGE_BYTES);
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
