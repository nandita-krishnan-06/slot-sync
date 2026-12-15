# Design system: Common Ground

How the SlotSync web app looks and moves, and where each piece lives. The direction is Common Ground, chosen by the owner in design exploration (milestone 4) and built into the app in milestone 17 (Task 034, [decisions 115 to 122](DECISIONS.md)). The exploration itself stays on the `experiment/magnetic-field` branch, which is never merged. Production code copied from it names the commit it came from (`722c201`).

Read this before changing styling. The rules that protect people come first: contrast, focus, colour-independent cues and motion control are tested, and a change that breaks them fails CI.

## Principles

- **Functional first.** Styling never changes what a page does, its API calls, its permissions or its text alternatives.
- **Say it in words.** Availability, status and selection are never shown by colour alone. Unknown is hatched and labelled, stale is dashed and labelled, cancelled is struck through and labelled, the current page is underlined as well as marked.
- **Native elements.** Buttons, links, inputs, checkboxes and forms are the browser's own, styled with shared class strings, so forms work without JavaScript ([decision 115](DECISIONS.md)).
- **Quiet surfaces.** Sections are separated by hairlines, not boxed in cards. Callouts use a left rule. Small radii only.
- **Motion is optional.** Nothing important depends on movement. Reduced motion and Pause motion give still equivalents everywhere.

## Tokens

All colours are CSS custom properties in [`apps/web/app/globals.css`](apps/web/app/globals.css), named `--cg-*`, with a light set, a dark set and a copy of the dark set for "Match device". Tailwind v4 maps them to utilities through `@theme inline`, so components write `bg-paper`, `text-ink`, `border-line`, `bg-accent` and so on, never palette classes such as `slate-500`.

| Role | Tokens | Use |
| --- | --- | --- |
| Surfaces | `paper`, `sheet`, `raised` | Page, recessed areas, inputs and lifted rows |
| Text | `ink`, `ink-quiet`, `link` | Body text, secondary text, links |
| Lines and controls | `line`, `control`, `focus` | Hairlines, control borders (3:1), focus rings |
| Actions | `accent`, `accent-hover`, `on-accent` | The one main action of a form or page |
| Status | `danger`, `success`, `warning` and their `-surface` | Callouts and states, always with words |
| Hue anchors | `coral`, `blue`, `indigo`, `sage`, `lavender`, `sand` | Shapes only (fills, marks, the Field), never text |
| Rail | `rail`, `on-rail`, `on-rail-quiet` | The dark navigation rail |

[`lib/tokens.test.ts`](apps/web/lib/tokens.test.ts) reads the CSS and checks every allowed pairing against WCAG 2.2 AA in both themes: 4.5:1 for text, 3:1 for control boundaries and focus. Add a pairing there before a component uses it. Keep each colour declaration on one line, because the test parses the file. The Time Canvas fills, which mix a hue into `raised`, have their own check in [`components/time-canvas/contrast.test.ts`](apps/web/components/time-canvas/contrast.test.ts).

Type, radius and motion scales sit beside the colours: `text-title` and `text-hero`, `radius-control` (0.375rem) and `radius-surface`, `ease-fluid`, `duration-quick` (140 ms) and `duration-settle` (320 ms).

## Type

Two self-hosted OFL fonts through `next/font/local`, with their licences in [`apps/web/app/fonts/`](apps/web/app/fonts):

- **Manrope** for everything people read and operate.
- **Fraunces**, subset by [`scripts/subset-fonts.py`](apps/web/scripts/subset-fonts.py) to Latin-1 and the axes in use (opsz 36 to 144, SOFT 50, WONK 1, weights 400 to 800), only for page titles (`TITLE`), large numerals and the wordmark. It is not preloaded.

No font is fetched from a third party at run time.

## Theme and motion choices

- **Theme:** Light, Dark or Match device (the default), saved in the httpOnly cookie `slotsync-theme` by a server action. The root layout puts `data-theme` on `<html>`, so the first paint is right with no script ([`lib/theme.ts`](apps/web/lib/theme.ts), [`components/theme-switch.tsx`](apps/web/components/theme-switch.tsx)).
- **Pause motion:** a toggle beside the theme switch, saved in `slotsync-motion` and rendered as `data-motion` ([`lib/motion.ts`](apps/web/lib/motion.ts), [`components/motion-switch.tsx`](apps/web/components/motion-switch.tsx)). Paused, the global rule in `globals.css` stops every animation and transition exactly as `prefers-reduced-motion: reduce` does.

Both are plain forms with `aria-pressed` on the chosen button, and work without JavaScript.

## Components

| Piece | Where | Notes |
| --- | --- | --- |
| Control styles | [`components/ui/styles.ts`](apps/web/components/ui/styles.ts) | `BUTTON`, `BUTTON_SECONDARY`, `BUTTON_DANGER`, `BUTTON_SMALL`, `INPUT`, `CHECK`, `LINK`, `TITLE`, `HEADING`, `SECTION`, `FOCUS` and more, as class strings for native elements |
| Callout | [`components/ui/callout.tsx`](apps/web/components/ui/callout.tsx) | Error (`role="alert"`), success, warning and info with a left rule |
| Brand | [`components/brand/`](apps/web/components/brand) | Soft Join wordmark and the three-lobed counterform, as outlined SVG paths |
| Shell | [`components/app-shell.tsx`](apps/web/components/app-shell.tsx), [`primary-nav.tsx`](apps/web/components/primary-nav.tsx) | Dark rail from the md breakpoint, bottom bar on phones. A coral marker travels to the current page (`aria-current` and an underline carry the meaning). Signed-out pages use [`public-frame.tsx`](apps/web/components/public-frame.tsx) |
| Time Canvas | [`components/time-canvas/`](apps/web/components/time-canvas), [`lib/time-canvas.ts`](apps/web/lib/time-canvas.ts) | Home's day on one axis ([decision 119](DECISIONS.md)) |
| Magnetic Field | [`components/field/`](apps/web/components/field), [`lib/field/`](apps/web/lib/field) | Find a Slot's picture of who is picked ([decision 120](DECISIONS.md)) |
| Icons | [`components/icons.tsx`](apps/web/components/icons.tsx) | Line icons from the V2 prototype, always decorative |

## Signature components

**Time Canvas (Home).** Today on one axis in the semester's zone: your classes, exams and commitments, the gaps between them, the gap you're in now, and one lane per friend Free Right Now lists, from now to their free-until. A gap is Free only when the timetable (and the exam list in an exam period) is confirmed, otherwise it is Unknown. The drawing is `aria-hidden`; the Free right now and Today lists below it stay the readable source. Horizontal from the md breakpoint, vertical on phones, from the same markup.

**Magnetic Field (Find a Slot).** One soft shape per picked person, up to six, springing together with the owner-approved Common Ground tuning: SVG metaballs, Translucent Overlap at 85%, stiffness 130, damping 14, mass 1.65, attraction 0.80, convergence 0.70, bridge 0.42, cursor 3%, entry 1.55, exit 1.65, stretch 1.30. These values are frozen in `COMMON_GROUND` and a test fails if they change; change them only with the owner's approval. The Field is decorative and never stands for shared free time: it is `aria-hidden` and captioned "It doesn't show when anyone is free".

## Motion

No motion library ([decision 121](DECISIONS.md)). Everything is CSS, SVG, `requestAnimationFrame` and React's `<ViewTransition>`.

- **Responsive motion:** button and input transitions, the rail marker, Time Canvas marks arriving, the Field reacting to picks and to a fine pointer, and a page cross-fade on navigation.
- **Ambient motion** (continuous, unrequested) exists in one place: the engraving in the free gap you're in now on Home. [`lib/ambient.ts`](apps/web/lib/ambient.ts) lets it run only while the page is visible, the canvas is on screen, the device allows motion and Pause motion is off.
- The Field's loop runs only while shapes move. It stops when settled, hidden, offscreen or unmounted, and jumps to rest under reduced motion or Pause motion.

## Verification

| Check | How | Gates CI |
| --- | --- | --- |
| Token and fill contrast | Vitest (`tokens.test.ts`, `contrast.test.ts`) | Yes |
| Accessibility | [`e2e/a11y.spec.ts`](apps/web/e2e/a11y.spec.ts): axe-core on the main signed-out and signed-in pages in both themes, failing on serious or critical WCAG 2.2 A and AA violations | Yes |
| Motion controls | `e2e/theme.spec.ts`, `lib/ambient.test.ts`, `lib/field/controller.test.ts` | Yes |
| Size budget | `npm run size`: no route's first-load JavaScript more than 30 KB above [its size before milestone 17](apps/web/scripts/bundle-baseline.json) (45 KB for `/find`), fonts at most 120 KB | Yes |
| Screenshots | `npm run screenshots` (local stack running): light and dark at 1280, 768 and 390 px into `apps/web/screenshots/`, for review on each PR | No, by design |

Axe finds only part of what matters. Keyboard-only runs, screen reader checks and a design review on real devices belong to milestone 18.
