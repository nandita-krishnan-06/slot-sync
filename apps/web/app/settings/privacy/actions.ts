"use server";

import { redirect } from "next/navigation";
import { publicEnv } from "@/lib/env";
import { normalizeUsername, type Result } from "@/lib/people";
import {
  clearOverride,
  isVisibility,
  setDefaultVisibility,
  setOverride,
} from "@/lib/privacy";
import { getViewer } from "@/lib/session";

const PAGE = "/settings/privacy";

async function token(): Promise<string | null> {
  const viewer = await getViewer();
  if (viewer.state === "signed-out") redirect(`/sign-in?next=${PAGE}`);
  return viewer.state === "ready" ? viewer.accessToken : null;
}

function finish(result: Result<unknown> | null, saved: string): never {
  if (result?.ok) redirect(`${PAGE}?notice=${saved}`);
  if (result?.reason === "unauthorized") redirect(`/sign-in?next=${PAGE}`);
  if (result?.reason === "rejected") {
    if (result.code === "profile_required") redirect("/onboarding");
    if (result.code === "not_friends" || result.code === "person_not_found")
      redirect(`${PAGE}?notice=not_friends`);
  }
  redirect(`${PAGE}?notice=unavailable`);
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
