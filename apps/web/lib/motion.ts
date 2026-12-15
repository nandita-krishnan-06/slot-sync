/**
 * Pause motion (Task 034h, plan D9).
 *
 * Like the theme, the choice lives in a cookie on this device, so the
 * server puts data-motion on <html> before anything paints. "paused" stops
 * the ambient layer (the Home engraving), makes the Magnetic Field jump to
 * rest, and stops every other animation and transition, the same as the
 * device's reduced-motion setting.
 */
export const MOTION_COOKIE = "slotsync-motion";

export const MOTIONS = ["on", "paused"] as const;
export type Motion = (typeof MOTIONS)[number];

export const DEFAULT_MOTION: Motion = "on";

/** Reads the cookie value, falling back to the default for anything else. */
export function parseMotion(value: string | undefined | null): Motion {
  return MOTIONS.includes(value as Motion) ? (value as Motion) : DEFAULT_MOTION;
}

/** Whether motion is paused on this page, by the switch. */
export function motionPaused(root: HTMLElement): boolean {
  return root.dataset.motion === "paused";
}
