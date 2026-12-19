# React Bits components

Fetched from the React Bits registry (https://reactbits.dev, by David Haz),
TypeScript + CSS variant, with the plugin's `rb-add.mjs`. They are not
written by hand. To update one, fetch it again and reapply the SlotSync
edits listed below.

Licence: MIT with Commons Clause. Using the components inside SlotSync is
fine; selling the components themselves is not.

| Component  | Used for (Task 037a)                                     | SlotSync edits                                                                           |
| ---------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| CursorGrid | The grid that lights up under the cursor behind pages    | Prettier formatting; one `eslint-disable` comment for the props ref the frame loop reads |
| ClickSpark | Small sparks where you click inside a page               | Prettier formatting                                                                      |
| MetaBalls  | Find a time: one merging bubble per picked person (037b) | See below                                                                                |

CursorGrid and ClickSpark are loaded and switched off by `components/ambient/`,
which follows the Motion setting (lib/motion.ts). Neither knows about that
setting itself.

MetaBalls (Task 037b) is loaded by `app/find/people-field.tsx`, which pauses
it when things may not move. SlotSync edits, all marked `SlotSync` in the
file:

- `colors`: one ball per entry, each drawn in its own colour (a `uTints`
  uniform the shader averages by each ball's weight).
- `active`: which balls show. A ball grows in or shrinks away instead of
  appearing at once; hidden balls take no part in the physics.
- `ballRadius`: one size for every ball, varied by about 15%.
- When `paused`, every ball rests at its place, fully grown or gone, so the
  still picture still shows who is picked.
- Prettier formatting, `const` for a variable that is never reassigned, and
  one `eslint-disable` comment for the props ref the frame loop reads.
