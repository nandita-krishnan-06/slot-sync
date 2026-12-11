"use server";

import { redirect } from "next/navigation";
import {
  updateProfile,
  type ProfileField,
  type ProfileUpdate,
} from "@/lib/api";
import { publicEnv } from "@/lib/env";
import { removePhoto } from "@/lib/photos";
import { getViewer } from "@/lib/session";

export type SaveResult =
  | { ok: true }
  | { ok: false; error: string }
  | { ok: false; fieldErrors: Partial<Record<ProfileField, string>> };

const KEYS = [
  "display_name",
  "university_id",
  "custom_university",
  "degree",
  "department",
  "graduation_year",
] as const;

/** Saves the profile editor. The username is not among the forwarded keys,
 *  and the API would refuse it anyway (usernames are permanent). */
export async function saveProfile(input: unknown): Promise<SaveResult> {
  const viewer = await getViewer();
  if (viewer.state === "signed-out") redirect("/sign-in?next=/profile");
  if (viewer.state === "unavailable") {
    return {
      ok: false,
      error: "We couldn't reach SlotSync. Please try again.",
    };
  }
  const source = (typeof input === "object" && input) || {};
  const body = Object.fromEntries(
    KEYS.map((key) => [key, (source as Record<string, unknown>)[key] ?? null]),
  ) as ProfileUpdate;

  const result = await updateProfile(
    publicEnv().apiBaseUrl,
    viewer.accessToken,
    body,
  );
  if (result.ok) return { ok: true };
  if (result.reason === "unauthorized") redirect("/sign-in?next=/profile");
  if (result.reason === "invalid") {
    return { ok: false, fieldErrors: result.fieldErrors };
  }
  return {
    ok: false,
    error: "Your changes couldn't be saved right now. Please try again.",
  };
}

/** Removes the caller's photo, then shows /profile with a notice. */
export async function removePhotoAction(): Promise<never> {
  const viewer = await getViewer();
  if (viewer.state === "signed-out") redirect("/sign-in?next=/profile");
  if (viewer.state === "unavailable")
    redirect("/profile?photo=unavailable#photo");
  const result = await removePhoto(publicEnv().apiBaseUrl, viewer.accessToken);
  if (!result.ok && result.code === "unauthorized") {
    redirect("/sign-in?next=/profile");
  }
  redirect(`/profile?photo=${result.ok ? "removed" : result.code}#photo`);
}
