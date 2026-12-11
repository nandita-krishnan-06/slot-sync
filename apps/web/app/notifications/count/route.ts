import { NextResponse } from "next/server";
import { publicEnv } from "@/lib/env";
import { getUnreadCount } from "@/lib/notifications";
import { getViewer } from "@/lib/session";

/**
 * The unread count for the Notifications link's refreshes (Task 032d, plan
 * D10). Like /home/free-now, it reads the session cookie and adds the access
 * token on the server, so the token never reaches browser JavaScript.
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
  const result = await getUnreadCount(
    publicEnv().apiBaseUrl,
    viewer.accessToken,
  );
  if (result.ok) return json({ count: result.value });
  if (result.reason === "unauthorized")
    return json({ code: "unauthorized" }, 401);
  return json({ code: "unavailable" }, 503);
}
