import { NextResponse, type NextRequest } from "next/server";
import { publicEnv } from "@/lib/env";
import {
  extractFromWords,
  MAX_WORDS_BODY_BYTES,
  type ImportResult,
} from "@/lib/extraction";
import { getViewer } from "@/lib/session";
import { normalizeSemesterId } from "@/lib/timetable";
import { readCapped, sameOrigin } from "@/lib/upload";

/**
 * Forwards the words the student's browser read, with a shrunk copy of the
 * image, to the API (Task 038c). Same shape as the image route next door:
 * this handler adds the access token and checks the Origin, and the body
 * is held in memory only while it is forwarded. The API checks its fields.
 */

const json = (result: ImportResult, status = 200) =>
  NextResponse.json(result, {
    status,
    headers: { "Cache-Control": "no-store" },
  });

export async function POST(
  request: NextRequest,
  ctx: RouteContext<"/timetable/semesters/[id]/extract-words">,
) {
  if (!sameOrigin(request)) return json({ ok: false, code: "invalid" }, 403);
  const id = normalizeSemesterId((await ctx.params).id);
  if (!id) return json({ ok: false, code: "semester_not_found" }, 404);

  const viewer = await getViewer();
  if (viewer.state === "signed-out")
    return json({ ok: false, code: "unauthorized" }, 401);
  if (viewer.state === "unavailable")
    return json({ ok: false, code: "unavailable" }, 503);

  const body = await readCapped(request, MAX_WORDS_BODY_BYTES);
  if (!body) return json({ ok: false, code: "too_large" }, 413);
  const result = await extractFromWords(
    publicEnv().apiBaseUrl,
    viewer.accessToken,
    id,
    body,
  );
  return json(result);
}
