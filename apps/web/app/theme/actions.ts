"use server";

import { cookies } from "next/headers";
import { MOTION_COOKIE, parseMotion } from "@/lib/motion";
import { THEME_COOKIE, THEME_COOKIE_MAX_AGE, parseTheme } from "@/lib/theme";

/**
 * Saves the Light, Dark or System choice on this device (Task 034 plan
 * D3). It is a plain form post, so it works without JavaScript; setting a
 * cookie in a server action re-renders the current page with the new
 * data-theme. Anything other than the three choices is stored as the
 * default.
 */
export async function setTheme(formData: FormData): Promise<void> {
  const theme = parseTheme(String(formData.get("theme") ?? ""));
  (await cookies()).set(THEME_COOKIE, theme, {
    path: "/",
    maxAge: THEME_COOKIE_MAX_AGE,
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
}

/**
 * Saves the Motion setting, Match device, On or Off (Task 037a, plan D4),
 * on this device, stored like the theme. A plain form post, so it works
 * without JavaScript.
 */
export async function setMotion(formData: FormData): Promise<void> {
  const motion = parseMotion(String(formData.get("motion") ?? ""));
  (await cookies()).set(MOTION_COOKIE, motion, {
    path: "/",
    maxAge: THEME_COOKIE_MAX_AGE,
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
}
