"use server";

import { redirect } from "next/navigation";
import { publicEnv } from "@/lib/env";
import { normalizeUsername, type Result } from "@/lib/people";
import { normalizeGroupId } from "@/lib/groups";
import {
  clearGroupVisibility,
  clearOverride,
  isVisibility,
  setDefaultVisibility,
  setGroupVisibility,
  setOverride,
} from "@/lib/privacy";
import { isPhotoAudience, setPhotoVisibility } from "@/lib/photos";
import { getViewer } from "@/lib/session";

const PAGE = "/settings/privacy";

async function token(): Promise<string | null> {
  const viewer = await getViewer();
  if (viewer.state === "signed-out") redirect(`/sign-in?next=${PAGE}`);
  return viewer.state === "ready" ? viewer.accessToken : null;
}

function finish(
  result: Result<unknown> | null,
  saved: string,
  page: string = PAGE,
): never {
  if (result?.ok) redirect(`${page}?notice=${saved}`);
  if (result?.reason === "unauthorized") redirect(`/sign-in?next=${page}`);
  if (result?.reason === "rejected") {
    if (result.code === "profile_required") redirect("/onboarding");
    if (result.code === "no_relationship" || result.code === "person_not_found")
      redirect(`${page}?notice=no_relationship`);
    if (result.code === "group_not_found")
      redirect(`${page}?notice=group_not_found`);
  }
  redirect(`${page}?notice=unavailable`);
}

/** Saves the global default: full timetable or availability only. */
export async function saveDefaultAction(formData: FormData) {
  const level = formData.get("default_visibility");
  const accessToken = await token();
  if (!isVisibility(level) || !accessToken) finish(null, "");
  finish(
    await setDefaultVisibility(publicEnv().apiBaseUrl, accessToken, level),
    "default_saved",
  );
}

/** Saves one person's setting; "default" removes their override. */
export async function saveOverrideAction(formData: FormData) {
  const username = normalizeUsername(formData.get("username"));
  const choice = formData.get("choice");
  const accessToken = await token();
  if (!username || !accessToken) finish(null, "");
  const api = publicEnv().apiBaseUrl;
  if (choice === "default") {
    const result = await clearOverride(api, accessToken, username);
    // Already on the default is the outcome the person asked for.
    const alreadyDefault =
      !result.ok &&
      result.reason === "rejected" &&
      result.code === "override_not_found";
    finish(alreadyDefault ? { ok: true, value: null } : result, "person_saved");
  }
  if (!isVisibility(choice)) finish(null, "");
  finish(await setOverride(api, accessToken, username, choice), "person_saved");
}

/**
 * Saves what one group sees; "default" lets it inherit the default again.
 * Used on this page and on the group's own page (`from=group`).
 */
export async function saveGroupVisibilityAction(formData: FormData) {
  const groupId = normalizeGroupId(formData.get("group"));
  const choice = formData.get("choice");
  const page =
    groupId && formData.get("from") === "group" ? `/groups/${groupId}` : PAGE;
  const accessToken = await token();
  if (!groupId || !accessToken) finish(null, "", page);
  const api = publicEnv().apiBaseUrl;
  if (choice === "default") {
    finish(
      await clearGroupVisibility(api, accessToken, groupId),
      "group_saved",
      page,
    );
  }
  if (!isVisibility(choice)) finish(null, "", page);
  finish(
    await setGroupVisibility(api, accessToken, groupId, choice),
    "group_saved",
    page,
  );
}

/** Saves who sees the caller's profile photo (Task 033 decision D3). */
export async function savePhotoVisibilityAction(formData: FormData) {
  const audience = formData.get("photo_visibility");
  const accessToken = await token();
  if (!isPhotoAudience(audience) || !accessToken) finish(null, "");
  finish(
    await setPhotoVisibility(publicEnv().apiBaseUrl, accessToken, audience),
    "photo_saved",
  );
}
