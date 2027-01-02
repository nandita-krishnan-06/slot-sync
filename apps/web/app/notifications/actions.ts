"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { publicEnv } from "@/lib/env";
import {
  EVENT_TYPES,
  isNotificationHref,
  isNotificationId,
  markAllRead,
  markRead,
  savePreferences,
  type Preferences,
} from "@/lib/notifications";
import type { Failure } from "@/lib/people";
import { getViewer } from "@/lib/session";

const PAGE = "/notifications";
const SETTINGS = "/settings/notifications";

async function token(page: string): Promise<string | null> {
  const viewer = await getViewer();
  if (viewer.state === "signed-out") redirect(`/sign-in?next=${page}`);
  return viewer.state === "ready" ? viewer.accessToken : null;
}

function failed(result: Failure | null, page: string): never {
  if (result?.reason === "unauthorized") redirect(`/sign-in?next=${page}`);
  if (result?.reason === "rejected") {
    if (result.code === "profile_required") redirect("/onboarding");
    if (result.code === "notification_not_found")
      redirect(`${page}?notice=gone`);
  }
  redirect(`${page}?notice=unavailable`);
}

/**
 * Marks one notification read, then opens its page (plan D11). The page
 * address comes from the form but is accepted only in the shapes the list
 * itself produces, so this cannot become an open redirect.
 */
export async function openNotificationAction(formData: FormData) {
  const id = formData.get("id");
  const href = formData.get("href");
  const accessToken = await token(PAGE);
  if (!isNotificationId(id) || !isNotificationHref(href) || !accessToken)
    failed(null, PAGE);
  const result = await markRead(publicEnv().apiBaseUrl, accessToken, id);
  // Opening still works if marking failed; the page itself checks access.
  if (!result.ok && result.reason === "unauthorized")
    redirect(`/sign-in?next=${PAGE}`);
  redirect(href);
}

export async function markReadAction(formData: FormData) {
  const id = formData.get("id");
  const accessToken = await token(PAGE);
  if (!isNotificationId(id) || !accessToken) failed(null, PAGE);
  const result = await markRead(publicEnv().apiBaseUrl, accessToken, id);
  if (!result.ok) failed(result, PAGE);
  // Re-render the header too, so its unread count drops at once.
  revalidatePath(PAGE);
  redirect(PAGE);
}

/** Marks read everything up to the newest notification on screen (D9). */
export async function markAllReadAction(formData: FormData) {
  const upTo = formData.get("up_to");
  const accessToken = await token(PAGE);
  if (!isNotificationId(upTo) || !accessToken) failed(null, PAGE);
  const result = await markAllRead(publicEnv().apiBaseUrl, accessToken, upTo);
  if (!result.ok) failed(result, PAGE);
  revalidatePath(PAGE);
  redirect(`${PAGE}?notice=all_read`);
}

/** Saves all five switches. An unticked checkbox is absent: that means off. */
export async function savePreferencesAction(formData: FormData) {
  const accessToken = await token(SETTINGS);
  if (!accessToken) failed(null, SETTINGS);
  const prefs = Object.fromEntries(
    EVENT_TYPES.map((event) => [event, formData.get(event) === "on"]),
  ) as Preferences;
  const result = await savePreferences(
    publicEnv().apiBaseUrl,
    accessToken,
    prefs,
  );
  if (!result.ok) failed(result, SETTINGS);
  redirect(`${SETTINGS}?notice=saved`);
}
