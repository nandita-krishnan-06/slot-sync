# React Bits components

Fetched from the React Bits registry (https://reactbits.dev, by David Haz),
TypeScript + CSS variant, with the plugin's `rb-add.mjs`. They are not
written by hand. To update one, fetch it again and reapply the SlotSync
edits listed below.

Licence: MIT with Commons Clause. Using the components inside SlotSync is
fine; selling the components themselves is not.

| Component  | Used for (Task 037a)                                  | SlotSync edits                                                                           |
| ---------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| CursorGrid | The grid that lights up under the cursor behind pages | Prettier formatting; one `eslint-disable` comment for the props ref the frame loop reads |
| ClickSpark | Small sparks where you click inside a page            | Prettier formatting                                                                      |

Both are loaded and switched off by `components/ambient/`, which follows the
Motion setting (lib/motion.ts). Neither knows about that setting itself.
