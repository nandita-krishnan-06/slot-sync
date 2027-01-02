# Design system: Common Ground

How the SlotSync web app looks and moves, and where each piece lives. The direction is Common Ground, chosen by the owner in design exploration (milestone 4) and built into the app in milestone 17 (Task 034, [decisions 115 to 122](DECISIONS.md)). Milestone 19 (Task 037, [decision 128](DECISIONS.md)) redesigned every screen to feel like an app: cards you tap, sheets that slide in, fewer words and links, and motion throughout. The exploration itself stays on the `experiment/magnetic-field` branch, which is never merged. Production code copied from it names the commit it came from (`722c201`).

Read this before changing styling. The rules that protect people come first: contrast, focus, colour-independent cues and motion control are tested, and a change that breaks them fails CI.

## Principles

- **Functional first.** Styling never changes what a page does, its API calls, its permissions or its text alternatives.
- **Say it in words.** Availability, status and selection are never shown by colour alone. Unknown is hatched and labelled, stale is dashed and labelled, cancelled is struck through and labelled, the current page is underlined as well as marked.
- **Native elements.** Buttons, links, inputs, checkboxes and forms are the browser's own, styled with shared class strings, so forms work without JavaScript ([decision 115](DECISIONS.md)).
- **Tap things, don't read forms.** What you can open or act on is a card with a soft shadow (a friend, a group, a notification, a settings row). A choice is a row of buttons you tap, saved at once, not a dropdown and a Save button. Details open in a sheet over the page instead of a new form. Words are short; a picture (the week board, the day card, the bubbles) comes first and a readable list sits under "Show as list".
- **Buttons, not links.** An action is a button (`pp-primary`, `pp-secondary`, round icon buttons). Underlined text links are kept for moving between pages inside a sentence.
- **Motion is optional.** Nothing important depends on movement. Reduced motion and Motion Off give still equivalents everywhere.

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
- **Theme change:** with motion allowed, the new theme spreads across the page as an ink splash (a view transition with a ragged SVG mask and droplets, `:root[data-ink]` in `globals.css`) before the cookie is saved.
- **Motion:** Match device (the default), On or Off, saved in `slotsync-motion` and rendered as `data-motion` ([`lib/motion.ts`](apps/web/lib/motion.ts), [`components/motion-switch.tsx`](apps/web/components/motion-switch.tsx)). Match device follows `prefers-reduced-motion`. On plays motion even when the device asks for less (for people whose Windows animation setting is off by accident). Off stops every animation and transition, view transitions included, and zeroes animation delays so staggered items never sit invisible. Scripts ask `motionAllowed()` (or `useMotionAllowed()` in [`lib/use-motion.ts`](apps/web/lib/use-motion.ts)) before moving anything.

Both live in Settings, Appearance and Motion (sheets on `/settings`). Both are plain forms with `aria-pressed` on the chosen button, and work without JavaScript.

## Components

| Piece | Where | Notes |
| --- | --- | --- |
| Control styles | [`components/ui/styles.ts`](apps/web/components/ui/styles.ts) | `BUTTON`, `BUTTON_SECONDARY`, `BUTTON_DANGER`, `BUTTON_SMALL`, `INPUT`, `CHECK`, `LINK`, `TITLE`, `HEADING`, `SECTION`, `FOCUS` and more, as class strings for native elements |
| App-screen buttons | [`app/people/people.css`](apps/web/app/people/people.css) | `pp-primary`, `pp-secondary`, `pp-title`, `pp-link`: the pill buttons and headings the redesigned screens share |
| Submit button | [`components/ui/submit-button.tsx`](apps/web/components/ui/submit-button.tsx) | Shows a saving state while its form is sent; passes `name` and `value` through, so one form can hold several choices |
| Sheets | [`app/people/panel.tsx`](apps/web/app/people/panel.tsx), [`app/timetable/sheet.tsx`](apps/web/app/timetable/sheet.tsx) | Native `<dialog>` opened by the address (`?person=`, `?sheet=`, `?new=1`, `?invite=1`), so Back closes it and a link can open it. `pp-panel` slides in from the right, `pp-modal` sits in the middle. The People panel grows from the card you tapped |
| Tap choices | [`app/settings/choices.tsx`](apps/web/app/settings/choices.tsx) | A group of submit buttons with `aria-pressed`, as cards or a segmented bar; a tap saves (privacy levels, defaults) |
| Account menu | [`components/account-menu.tsx`](apps/web/components/account-menu.tsx) | The avatar in the top bar opens an HTML popover with Profile, Settings and Sign out, in place of the old top-bar links |
| Callout | [`components/ui/callout.tsx`](apps/web/components/ui/callout.tsx) | Error (`role="alert"`), success, warning and info with a left rule |
| Brand | [`components/brand/`](apps/web/components/brand) | Soft Join wordmark and the three-lobed counterform, as outlined SVG paths |
| Shell | [`components/app-shell.tsx`](apps/web/components/app-shell.tsx), [`primary-nav.tsx`](apps/web/components/primary-nav.tsx) | Dark rail from the md breakpoint, bottom bar on phones. A coral marker travels to the current page (`aria-current` and an underline carry the meaning). Signed-out pages use [`public-frame.tsx`](apps/web/components/public-frame.tsx): a dark brand panel with drifting colours beside the form, a short band on phones |
| React Bits | [`components/react-bits/`](apps/web/components/react-bits) | CursorGrid, ClickSpark, MetaBalls and GooeyNav, fetched from the registry, never hand-written; SlotSync edits are listed in its README |
| Ambient layer | [`components/ambient/`](apps/web/components/ambient) | Drifting orbs, the cursor grid and click sparks behind every signed-in page |
| Time Canvas | [`components/time-canvas/`](apps/web/components/time-canvas), [`lib/time-canvas.ts`](apps/web/lib/time-canvas.ts) | Home's day on one axis ([decision 119](DECISIONS.md)) |
| People bubbles | [`app/find/people-field.tsx`](apps/web/app/find/people-field.tsx) | Find a time's picture of who is picked (React Bits MetaBalls, [decision 128](DECISIONS.md)) |
| Icons | [`components/icons.tsx`](apps/web/components/icons.tsx) | Line icons from the V2 prototype, always decorative |

## Signature components

**Time Canvas (Home).** Today on one axis in the semester's zone: your classes, exams and commitments, the gaps between them, the gap you're in now, and one lane per friend Free Right Now lists, from now to their free-until. A gap is Free only when the timetable (and the exam list in an exam period) is confirmed, otherwise it is Unknown. The drawing is `aria-hidden`; the Free right now and Today lists below it stay the readable source. Horizontal from the md breakpoint, vertical on phones, from the same markup.

**People bubbles (Find a time).** One solid bubble per picked person, in that person's colour, merging like liquid as people are added (React Bits MetaBalls, WebGL, loaded only on Find). A bubble grows in when someone is picked and shrinks away when they are removed. There is no cursor ball. The bubbles are decorative and never stand for shared free time: they are `aria-hidden`, and the chips and results carry the meaning. They pause when motion is not allowed. The milestone 17 Magnetic Field engine ([decision 120](DECISIONS.md)) is still in `components/field/` and `lib/field/` with its frozen `COMMON_GROUND` tuning, but no page uses it since Task 037b.

**Week board (Timetable).** The week as a grid you tap: an empty slot opens Add, a class opens its sheet. Changes is a month calendar with a day sheet. The Week, Changes and Exams tabs use React Bits GooeyNav.

## Motion

Milestone 19 replaced the milestone 17 rule of almost no motion ([decision 128](DECISIONS.md), amending 121). Everything is still CSS, SVG, canvas, WebGL in two React Bits pieces and React's `<ViewTransition>`. The owner approved the Motion library, loaded lazily, but no screen has needed it yet, so it is not installed.

- **Springs:** `--ease-snap` (580 ms, for toggles and chips), `--ease-soft` (740 ms, for sheets and cards) and `--ease-field` (1520 ms, the Magnetic Field's stiffness 130 and damping 14) are CSS `linear()` curves in `globals.css`.
- **Screen changes:** a page enters with a 450 ms mask wipe (`page-in`); sheets slide or grow in; onboarding steps slide in.
- **Ambient motion** on every signed-in page: three blurred colour orbs drift on 26 to 39 second loops and lean away from the cursor. On computers with a mouse, the React Bits CursorGrid lights the grid under the pointer, except on Find and Timetable, which have their own effect (one WebGL effect per screen). Small sparks appear where you click. [`lib/ambient.ts`](apps/web/lib/ambient.ts) runs continuous loops only while the page is visible.
- **Frequency rule:** controls people use all the time move least; big motion is kept for arriving, opening and confirming.
- Every piece checks the Motion setting. Under Off or Match device with reduced motion, the orbs stand still, the grid is not downloaded, sparks are off and the bubbles pause.

## Verification

| Check | How | Gates CI |
| --- | --- | --- |
| Token and fill contrast | Vitest (`tokens.test.ts`, `contrast.test.ts`) | Yes |
| Accessibility | [`e2e/a11y.spec.ts`](apps/web/e2e/a11y.spec.ts): axe-core on the main signed-out and signed-in pages in both themes, failing on serious or critical WCAG 2.2 A and AA violations | Yes |
| Motion controls | `e2e/theme.spec.ts`, `lib/ambient.test.ts`, `lib/motion.test.ts`. The e2e suite runs with reduced motion by default (`playwright.config.ts`), because WebGL and blur are slow on CI runners; `theme.spec.ts` turns motion on to test it | Yes |
| Size budget | `npm run size`: no route's first-load JavaScript more than 30 KB above [its size before milestone 17](apps/web/scripts/bundle-baseline.json) (45 KB for `/find`), fonts at most 120 KB | Yes |
| Screenshots | `npm run screenshots` (local stack running): light and dark at 1280, 768 and 390 px into `apps/web/screenshots/`, for review on each PR | No, by design |

Axe finds only part of what matters. Keyboard-only runs, screen reader checks and a design review on real devices belong to milestone 18.
