# Extraction fixtures (Task 027a)

Synthetic timetables for testing timetable extraction from images and pasted
text (milestone 10). Every subject, course code and room is invented.

| Folder | What it holds |
| --- | --- |
| `images/tuning` | Images the layout reader is developed against: portal grid, phone photo, WhatsApp copy, days as columns, dark-mode app list, code legend, two-line headers, small text with 3-period and batch-split labs, a chat message. Also two layouts outside milestone 10 (period numbers with a separate timing table, a calendar week view), marked `"supported": false` |
| `images/heldout` | Images no code was tuned on: photographed serif grid, colour-filled cells, hour-only headers |
| `text/tuning` | Pasted text the reader is developed against: spreadsheet grid, portal table, message with day headings, CSV export, sheet with `Subject/Room` cells and a LUNCH row |
| `text/heldout` | Pasted text kept back: two header rows, free-form lines, merged cells copied as blanks |

Each folder has a `truth.json` listing every file with the classes it shows,
in the milestone 9 save shape (`weekday` 1 to 7, `start`, `end`, `subject`,
`classroom`). `subject_accept` lists other subjects that count as correct,
such as the full name for a course code. Consecutive cells with the same
class count as one longer class. `"supported": false` marks a layout outside
milestone 10: extraction must return no rows for it rather than wrong ones.

Fixtures that started as held-out and moved to tuning after code changed in
response are listed with the reason in `PROMOTED` in
`scripts/make_extraction_fixtures.py` (text: t8, after its LUNCH row and
`Subject/Room` cells were misread).

## Rules for held-out fixtures

Held-out fixtures measure how extraction does on layouts nobody planned for.
That only works if no code is tuned against them.

- Change the layout reader by looking at tuning failures only.
- Report held-out scores separately. Never merge them into tuning numbers.
- To add a held-out fixture, write it and record its score before changing
  any code in response to it. After that, move it to `tuning` if code is
  changed to handle it, and write a new held-out one.

## Regenerating images

The images are committed, so tests never generate them. To change one, edit
`scripts/make_extraction_fixtures.py`, run it as its docstring shows, and
commit the new images and truth. Text fixtures are edited by hand.

## Real samples

Real timetables are personal data and never go in this public repository.
Put them, with a `truth.json` in the same format, in a folder outside the
repository and set `SLOTSYNC_PRIVATE_FIXTURES` to its path. Tests that use
them skip when the variable is unset.
