/**
 * The Motion setting (Task 034h, then Task 037a, plan D4).
 *
 * Like the theme, the choice lives in a cookie on this device, so the
 * server puts data-motion on <html> before anything paints. There are
 * three choices:
 *
 * - "system" (Match device, the default) moves unless the device asks for
 *   reduced motion. Windows asks for it when Animation effects is off,
 *   which is why the old Pause button seemed to do nothing.
 * - "on" moves even when the device asks for reduced motion.
 * - "off" stops the ambient layers, makes the Magnetic Field jump to rest
 *   and stops every other animation and transition.
 */
export const MOTION_COOKIE = "slotsync-motion";

export const MOTIONS = ["system", "on", "off"] as const;
export type Motion = (typeof MOTIONS)[number];

export const DEFAULT_MOTION: Motion = "system";

/**
 * Reads the cookie value, falling back to the default for anything else.
 * "paused" is what the old Pause button saved, so it still means off.
 */
export function parseMotion(value: string | undefined | null): Motion {
  if (value === "paused") return "off";
  return MOTIONS.includes(value as Motion) ? (value as Motion) : DEFAULT_MOTION;
}

/** The choice on this page, from data-motion on <html>. */
export function motionChoice(root: HTMLElement): Motion {
  return parseMotion(root.dataset.motion);
}

/**
 * Whether things may move: the choice, and for Match device whether the
 * device asks for reduced motion.
 */
export function motionAllowed(choice: Motion, deviceReduces: boolean): boolean {
  if (choice === "on") return true;
  if (choice === "off") return false;
  return !deviceReduces;
}

export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
