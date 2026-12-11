import { NextResponse, type NextRequest } from "next/server";
import { publicEnv } from "@/lib/env";
import { MAX_PHOTO_BYTES, uploadPhoto, type PhotoCode } from "@/lib/photos";
import { getViewer } from "@/lib/session";
import { sameOrigin } from "@/lib/upload";

/**
 * Receives the profile photo form and forwards the image to the API
 * (Task 033b). A route handler, not a server action, because server
 * actions accept at most 1 MB. A plain form post works without JavaScript;
 * the answer is a redirect back to /profile with a notice.
 *
 * The browser never sees the access token: this handler adds it.
 */

// Room for the multipart boundaries and headers around the file.
const MAX_FORM_BYTES = MAX_PHOTO_BYTES + 64 * 1024;

function back(request: NextRequest, notice: "saved" | PhotoCode) {
  const url = new URL(`/profile?photo=${notice}#photo`, request.url);
  return NextResponse.redirect(url, {
    status: 303,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  const viewer = await getViewer();
  if (viewer.state === "signed-out") {
    return NextResponse.redirect(
      new URL("/sign-in?next=/profile", request.url),
      303,
    );
  }
  if (viewer.state === "unavailable") return back(request, "unavailable");

  // Browsers always send a length with a form post; refuse anything else
  // before reading, so an oversized upload is never held in memory.
  const declared = Number(request.headers.get("content-length"));
  if (!Number.isFinite(declared) || declared <= 0) {
    return back(request, "no_file");
  }
  if (declared > MAX_FORM_BYTES) return back(request, "too_large");

  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("photo");
  } catch {
    return back(request, "no_file");
  }
  if (!(file instanceof File) || file.size === 0) {
    return back(request, "no_file");
  }
  if (file.size > MAX_PHOTO_BYTES) return back(request, "too_large");

  const bytes = new Uint8Array(await file.arrayBuffer());
  const result = await uploadPhoto(
    publicEnv().apiBaseUrl,
    viewer.accessToken,
    bytes,
    file.type,
  );
  if (!result.ok && result.code === "unauthorized") {
    return NextResponse.redirect(
      new URL("/sign-in?next=/profile", request.url),
      303,
    );
  }
  return back(request, result.ok ? "saved" : result.code);
}
