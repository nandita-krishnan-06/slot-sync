import { NextResponse } from "next/server";
import { publicEnv } from "@/lib/env";
import { getFreeNow } from "@/lib/free-now";
import { getViewer } from "@/lib/session";

/**
 * Free Right Now for Home's refreshes (Task 031d, plan D8). Home renders
 * the first answer on the server; afterwards its client component asks
 * here. This handler reads the session cookie and adds the access token,
 * so the token never reaches browser JavaScript, as with the extraction
 * route. It only reads, so it needs no CSRF check; the browser's same-origin
 * rule stops other sites from reading the answer.
 */

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });

export async function GET() {
  const viewer = await getViewer();
  if (viewer.state === "signed-out") return json({ code: "unauthorized" }, 401);
  if (viewer.state === "unavailable") return json({ code: "unavailable" }, 503);
  const result = await getFreeNow(publicEnv().apiBaseUrl, viewer.accessToken);
  if (result.ok) return json(result.value);
  if (result.reason === "unauthorized")
    return json({ code: "unauthorized" }, 401);
  return json({ code: "unavailable" }, 503);
}
