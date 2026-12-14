/**
 * Common Ground control styles (Task 034c, plan D1): class strings for
 * native elements rather than wrapper components, so server and client
 * components share them, forms keep working without JavaScript and every
 * element keeps its own semantics. Colours come from the tokens in
 * app/globals.css, whose pairings lib/tokens.test.ts checks for contrast.
 */

/** A visible focus ring in the focus token, for any focusable element. */
export const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

const BASE_BUTTON = `inline-flex min-h-11 items-center justify-center gap-2 rounded-control px-4 font-semibold transition-[background-color,border-color,color,transform] duration-(--duration-quick) ease-(--ease-fluid) active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS}`;

/** The one main action of a form or page. */
export const BUTTON = `${BASE_BUTTON} bg-accent text-on-accent hover:bg-accent-hover`;

/** Other actions: outlined on the page surface. */
export const BUTTON_SECONDARY = `${BASE_BUTTON} border border-control bg-raised text-ink hover:border-ink hover:bg-sheet`;

/** Destructive actions: outlined in the danger colour, never filled. */
export const BUTTON_DANGER = `${BASE_BUTTON} border border-danger bg-raised text-danger hover:bg-danger-surface`;

/** Smaller buttons inside lists and rows. */
export const BUTTON_SMALL = `inline-flex min-h-9 items-center gap-1.5 rounded-control border border-control bg-raised px-3 text-sm font-semibold text-ink transition-colors duration-(--duration-quick) hover:border-ink hover:bg-sheet ${FOCUS}`;

/** Text, email, password, number, date and time inputs, and selects. */
export const INPUT = `min-h-11 w-full rounded-control border border-control bg-raised px-3 text-ink placeholder:text-ink-quiet transition-colors duration-(--duration-quick) hover:border-ink aria-[invalid=true]:border-danger ${FOCUS}`;

/** Inputs that sit inline with other controls instead of filling the row. */
export const INPUT_INLINE = `min-h-11 rounded-control border border-control bg-raised px-3 text-ink transition-colors duration-(--duration-quick) hover:border-ink ${FOCUS}`;

/** Checkboxes and radios: the accent colour, with a visible focus ring. */
export const CHECK = `size-4 shrink-0 accent-accent ${FOCUS}`;

export const LABEL = "block font-semibold";
export const HINT = "text-sm text-ink-quiet";

/** Inline links in running text. */
export const LINK = `rounded-sm text-link underline decoration-1 underline-offset-[3px] transition-[text-decoration-thickness] hover:decoration-2 ${FOCUS}`;

/** The page title, in the Common Ground display face. */
export const TITLE = "font-display text-title font-semibold text-ink";

/** A section heading inside a page. */
export const HEADING = "text-lg font-bold tracking-tight text-ink";

/**
 * A section of a page: separated by a hairline rather than boxed, since
 * the direction avoids generic card grids and heavy rounded containers.
 */
export const SECTION = "border-t border-line pt-6";
