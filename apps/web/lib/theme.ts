/**
 * Light, dark or the device's setting (Task 034 plan D3).
 *
 * The choice lives in a cookie on this device, so the server can put the
 * right data-theme on <html> before anything paints: no flash, no inline
 * script and no database change. The switch itself arrives with the
 * application shell (034b).
 *
 * Until every page uses the Common Ground tokens (034c to 034e), the
 * default stays light: pages that still use fixed slate and white classes
 * would otherwise turn into light islands on a dark page. Task 034e
 * changes DEFAULT_THEME to "system".
 */
export const THEME_COOKIE = "slotsync-theme";

export const THEMES = ["light", "dark", "system"] as const;
export type Theme = (typeof THEMES)[number];

export const DEFAULT_THEME: Theme = "light";

/** Reads the cookie value, falling back to the default for anything else. */
export function parseTheme(value: string | undefined | null): Theme {
  return THEMES.includes(value as Theme) ? (value as Theme) : DEFAULT_THEME;
}

/** One year, the longest a browser is asked to keep this preference. */
export const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
