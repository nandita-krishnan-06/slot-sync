"""Time, day and cell readers, and the whole-week checks (Task 027b)."""

import pytest

from app.extraction.cells import is_batch_split, is_break, split_cell, split_line
from app.extraction.clock import day_alone, day_prefix, find_ranges
from app.extraction.service import extract_text
from app.extraction.text import MAX_CHARS


def hm(text):
    return [(r.start, r.end, r.inferred) for r in find_ranges(text)]


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("09:00-09:50", [(540, 590, False)]),
        ("9.20 - 10.10", [(560, 610, False)]),
        ("8:00 to 8:50", [(480, 530, False)]),
        ("11:00 AM – 12:30 PM", [(660, 750, False)]),
        ("9:00 AM to 9:55 AM", [(540, 595, False)]),
        ("2-4 pm", [(840, 960, False)]),  # start takes the end's pm
        ("11 am - 12:30 pm", [(660, 750, False)]),
        ("10:00 am-10:50am", [(600, 650, False)]),
        ("8-8:50", [(480, 530, False)]),
        ("02:00 PM —- 04:00 PM", [(840, 960, False)]),  # OCR doubled the dash
        ("13:20 14:10", [(800, 850, False)]),  # OCR lost the dash
    ],
)
def test_time_ranges(text, expected):
    assert hm(text) == expected


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("2.00 - 2.50", [(840, 890, True)]),  # afternoon, guessed
        ("12.10 - 1.00", [(730, 780, True)]),  # crosses noon, guessed
        ("1.10-2.00", [(790, 840, True)]),
    ],
)
def test_guessed_afternoons_are_marked(text, expected):
    assert hm(text) == expected


@pytest.mark.parametrize(
    "text",
    [
        "B.Tech 2026-27",
        "LH-101",
        "9-10",
        "9 10",
        "Room 204 9:00",
        "23:30-24:50",
        "CS201",
    ],
)
def test_things_that_are_not_ranges(text):
    assert hm(text) == []


def test_a_word_after_a_time_is_not_read_as_pm():
    # "P" of Physics once made this 22:00 to 23:00 (Task 027b, fixture h8)
    assert hm("10.00-11.00 Physics (R14)") == [(600, 660, False)]
    assert hm("9.00-10.00 Physics") == [(540, 600, False)]


def test_days():
    assert [day_alone(t) for t in ("Monday", "*TUESDAY*", "wed", "Thu.", "SAT:", "Data")] == [
        1, 2, 3, 4, 6, None,
    ]  # fmt: skip
    assert day_prefix("Mon: Physics 9-10") == (1, "Physics 9-10")
    assert day_prefix("Wed - Lab 2-4 pm") == (3, "Lab 2-4 pm")
    assert day_prefix("Data Structures - LH-101") is None


@pytest.mark.parametrize(
    ("text", "subject", "room"),
    [
        ("CS201 (LH-101)", "CS201", "LH-101"),
        ("Operating Systems Room 204", "Operating Systems", "Room 204"),
        ("DS (L) F-21", "DS (L)", "F-21"),
        ("Data Structures - LH-101", "Data Structures", "LH-101"),
        ("Digital Logic, A-312", "Digital Logic", "A-312"),
        ("Maths/R12", "Maths", "R12"),
        ("Chemistry (Lab 2)", "Chemistry", "Lab 2"),
        ("Physical Chem in C-102", "Physical Chem", "C-102"),
        ("CS201", "CS201", None),
        ("Soft Skills", "Soft Skills", None),
    ],
)
def test_split_line(text, subject, room):
    assert split_line(text) == (subject, room)


def test_split_cell_drops_faculty_initials():
    assert split_cell(["Machine Learning", "R-401", "(PKS)"]) == (
        "Machine Learning",
        "R-401",
    )
    assert split_cell(["CS201", "LH-101"]) == ("CS201", "LH-101")


def test_batches_and_breaks():
    assert is_batch_split("B1: DS LAB / B2: OOP LAB")
    assert not is_batch_split("Data Structures / Algorithms")
    assert is_break("LUNCH") and is_break(" Break ") and not is_break("Lunch with HOD")


def test_whole_week_checks_flag_unusual_times_overlaps_and_duplicates():
    text = "Monday\n06:00-06:50 Yoga (G-1)\n09:00-10:00 Maths (R12)\n09:30-10:30 Physics (R14)\n"
    text += "Tuesday\n09:00-10:00 Maths (R12)\n09:00-10:00 Maths (R12)\n"
    p = extract_text(text)
    flags = {(c.weekday, c.start, c.subject): c.flags for c in p.classes}
    assert "unusual_time" in flags[(1, 360, "Yoga")]
    assert (
        "overlap" in flags[(1, 540, "Maths")]
        and "overlap" in flags[(1, 570, "Physics")]
    )
    assert all("duplicate" in c.flags for c in p.classes if c.weekday == 2)


def test_text_that_is_not_a_timetable_is_not_recognised():
    p = extract_text("Hi! Can you send me the timetable for next week?")
    assert p.layout == "not_recognised" and p.classes == [] and p.words_read == 10


def test_text_length_is_limited():
    with pytest.raises(ValueError):
        extract_text("x" * (MAX_CHARS + 1))


# A master grid of slot codes copied from a portal table: cells that span
# rows (the day, THEORY beside Start/End) are dropped from the clipboard, so
# a row names only what changes. Codes are made up; the shape is real.
SLOT_GRID = "\n".join(
    "\t".join(row)
    for row in [
        ["THEORY", "Start", "08:00", "09:00", "-", "Lunch", "14:00", "15:00"],
        ["End", "08:50", "09:50", "-", "Lunch", "14:50", "15:50"],
        ["LAB", "Start", "08:00", "08:51", "09:51", "Lunch", "14:00", "14:51"],
        ["End", "08:50", "09:40", "10:40", "Lunch", "14:50", "15:40"],
        ["MON", "THEORY", "A1-CRSE101L-TH-RM101-ALL", "B1", "-", "Lunch", "C2", "D2"],
        ["LAB", "L1", "L2-CRSE102P-LO-LB202-ALL", "L3", "Lunch", "L31", "L32"],
        ["TUE", "THEORY", "E1", "F1", "-", "Lunch", "G2-CRSE103L-ETH-RM303-ALL", "H2"],
        ["LAB", "L7", "L8", "L9", "Lunch", "L37", "L38"],
    ]
)


def test_pasted_slot_grid_uses_the_timings_of_each_kind():
    proposal = extract_text(SLOT_GRID)
    got = [
        (c.weekday, c.start, c.end, c.subject, c.classroom) for c in proposal.classes
    ]
    assert got == [
        (1, 480, 530, "CRSE101L-TH", "RM101"),
        (1, 531, 580, "CRSE102P-LO", "LB202"),  # lab timings, not theory
        (2, 840, 890, "CRSE103L-ETH", "RM303"),
    ]
    # the bare slot codes are not classes
    assert all(c.subject and "-" in c.subject for c in proposal.classes)


def test_pasted_slot_grid_with_empty_cells_for_spanned_labels():
    lines = SLOT_GRID.split("\n")
    lines = [("\t" + ln) if ln.startswith(("End", "LAB\tL")) else ln for ln in lines]
    proposal = extract_text("\n".join(lines))
    assert [(c.weekday, c.start) for c in proposal.classes] == [
        (1, 480),
        (1, 531),
        (2, 840),
    ]
