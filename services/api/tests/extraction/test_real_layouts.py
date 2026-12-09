"""Layouts found in real timetables (owner's samples, 9 December 2026).

The samples themselves stay out of the repository (they are personal data);
these tests rebuild each layout's shape from synthetic text and boxes.
"""

import numpy as np
import pytest

from app.extraction.cards import from_cards
from app.extraction.cells import is_batch_split
from app.extraction.clock import day_alone
from app.extraction.layout import _hour_columns
from app.extraction.model import Phrase
from app.extraction.service import extract_text
from app.extraction.slots import from_slots
from app.timetable.rules import format_hhmm


def ph(text, x0, y0, x1, y1, conf=1.0):
    return Phrase(text, x0, y0, x1, y1, conf)


def rows(classes):
    return [
        (c.weekday, format_hhmm(c.start), format_hhmm(c.end), c.subject, c.classroom)
        for c in classes
    ]


@pytest.mark.parametrize(
    "text, day",
    [("Thurday", 4), ("Wednsday", 3), ("Fridy", None), ("THUS", 4), ("Frog", None)],
)
def test_misread_day_names(text, day):
    # one letter off a full name is accepted; short words are not guessed
    assert day_alone(text) == day


@pytest.mark.parametrize(
    "subject, split",
    [
        ("CN(G2) PT LAB1 (AB5) PT/DAA(G1) SNS", True),
        ("1. M-DSE-FINANCE-SNB11 2. M-DSE-MARKETING-SNB12", True),
        ("B1: DS LAB / B2: OOP LAB", True),
        ("DL(G1) LAB 1(AB5)", False),
        ("Physics 101", False),
    ],
)
def test_batch_and_choice_cells(subject, split):
    assert is_batch_split(subject) is split


def _card(x, y, code, name, kind, time, place):
    lines = [code, name, kind, time, place]
    return [ph(t, x, y + 12 * i, x + 60, y + 12 * i + 10) for i, t in enumerate(lines)]


def test_cards_take_their_own_times_under_each_day():
    phrases = [
        ph("Monday", 100, 0, 140, 10),
        ph("Tuesday", 200, 0, 240, 10),
        ph("Wednesday", 300, 0, 350, 10),
        ph("17 Aug", 100, 12, 140, 20),
        ph("08:00", 0, 40, 30, 50),  # the hour scale is only a guide
        *_card(
            95,
            30,
            "BIO F311 - L1",
            "GENETICS",
            "Lecture",
            "09:00 - 09:50",
            "Location: TBA",
        ),
        *_card(
            95, 100, "BIO F312 - T1", "BOTANY", "Tutorial", "10:00 - 10:50", "NAB 6101"
        ),
        *_card(
            195,
            30,
            "INSTR F214 - P2",
            "DEVICES",
            "Laboratory",
            "14:00 - 15:50",
            "Location: TBA",
        ),
        *_card(
            295, 30, "BIO F313 - L1", "ZOOLOGY", "Lecture", "11:00 - 11:50", "FD I 1231"
        ),
    ]
    got = from_cards(
        phrases,
        [p for p in phrases if day_alone(p.text)],
        np.full((300, 400, 3), 255, np.uint8),
    )
    assert rows(got) == [
        (1, "09:00", "09:50", "BIO F311 - L1 GENETICS", "TBA"),
        (1, "10:00", "10:50", "BIO F312 - T1 BOTANY", "NAB 6101"),
        (2, "14:00", "15:50", "INSTR F214 - P2 DEVICES", "TBA"),
        (3, "11:00", "11:50", "BIO F313 - L1 ZOOLOGY", "FD I 1231"),
    ]


def test_cards_need_most_of_the_page_to_be_cards():
    phrases = [
        ph("Monday", 100, 0, 140, 10),
        ph("Tuesday", 200, 0, 240, 10),
        ph("09:00 - 09:50", 95, 40, 150, 50),
        *[ph(f"note {i}", 195, 30 + 12 * i, 250, 40 + 12 * i) for i in range(10)],
    ]
    days = [p for p in phrases if day_alone(p.text)]
    assert from_cards(phrases, days, np.full((300, 400, 3), 255, np.uint8)) is None


def _slot_page(lab_end_misread=False):
    xs = [300, 460, 620]
    out = [
        ph("THEORY", 20, 50, 100, 80),
        ph("LAB", 30, 120, 90, 150),
        ph("Start", 160, 35, 220, 65),
        ph("End", 160, 68, 220, 98),
        ph("Start", 160, 102, 220, 132),
        ph("End", 160, 136, 220, 166),
    ]
    theory = [("08:00", "08:50"), ("09:00", "09:50"), ("10:00", "10:50")]
    lab = [
        ("08:00", "08:50"),
        ("08:51", "09:40"),
        ("09:51", "05:40" if lab_end_misread else "10:40"),
    ]
    for x, (a, b), (c, d) in zip(xs, theory, lab, strict=True):
        out += [
            ph(a, x - 30, 35, x + 30, 65),
            ph(b, x - 30, 68, x + 30, 98),
            ph(c, x - 30, 102, x + 30, 132),
            ph(d, x - 30, 136, x + 30, 166),
        ]
    out += [
        ph("MON", 30, 210, 90, 240),
        ph("THEORY", 145, 180, 230, 210),
        ph("LAB", 160, 236, 220, 266),
        ph("TUE", 30, 330, 90, 360),
        ph("THEORY", 145, 300, 230, 330),
        ph("LAB", 160, 356, 220, 386),
        # Monday theory: a registered course in slot 1, bare codes elsewhere
        ph("A1-BEEE309L-TH-", 230, 172, 370, 200),
        ph("TT201-ALL", 260, 195, 340, 222),
        ph("D1", 600, 180, 640, 210),
        # Monday lab: slot 3 registered, so lab timings apply
        ph("L3-BEEE309P-LO-", 550, 230, 690, 258),
        ph("TT515-ALL", 580, 252, 660, 280),
        # Tuesday theory slot 2
        ph("B1-BCSE301L-TH-", 390, 292, 530, 320),
        ph("SJT302-ALL", 420, 315, 500, 342),
        ph("L7", 280, 360, 320, 390),
    ]
    return out


def test_slot_grids_keep_registered_cells_with_their_own_timings():
    assert rows(from_slots(_slot_page())) == [
        (1, "08:00", "08:50", "BEEE309L-TH", "TT201"),
        (1, "09:51", "10:40", "BEEE309P-LO", "TT515"),
        (2, "09:00", "09:50", "BCSE301L-TH", "SJT302"),
    ]


def test_a_misread_slot_timing_is_flagged_not_trusted():
    got = from_slots(_slot_page(lab_end_misread=True))
    lab = next(c for c in got if c.subject == "BEEE309P-LO")
    assert (format_hhmm(lab.start), format_hhmm(lab.end)) == ("09:51", "10:40")
    assert "time_inferred" in lab.flags


def test_pages_without_timing_rows_are_not_slot_grids():
    assert from_slots([ph("Monday", 0, 0, 50, 10), ph("Start", 0, 20, 30, 30)]) is None


def test_hour_only_headers_become_flagged_periods():
    groups = [
        [ph("9.00 AM", 80, 0, 140, 15), ph("I", 100, 18, 110, 30)],
        [ph("10.00AM", 150, 0, 205, 15), ph("II", 170, 18, 185, 30)],
        [ph("12.00", 220, 0, 260, 15), ph("Noon IV", 215, 18, 265, 30)],
        [ph("1.00 PM V", 280, 0, 340, 15)],
    ]
    cols = _hour_columns(groups)
    assert [
        (format_hhmm(r.start), format_hhmm(r.end), r.inferred) for _, r in cols
    ] == [
        ("09:00", "10:00", True),
        ("10:00", "12:00", True),
        ("12:00", "13:00", True),
        ("13:00", "14:00", True),
    ]


def test_period_numbers_alone_are_not_hours():
    groups = [[ph(str(n), 80 + 60 * n, 0, 100 + 60 * n, 15)] for n in range(1, 6)]
    assert _hour_columns(groups) == []


def test_scheduling_export_rows():
    pasted = (
        "Course Code\tVenue\tTime Schedules\tCourse\n"
        "GP-CU-APSA-1014\tT1-S29\tJSGP-THU-11:10-AM-1:10-PM_T1-S29;"
        "JSGP-FRI-11:10-AM-1:10-PM_T1-S25\tApplied Statistics\n"
        "GP-CU-MMOE-1013\tT1-S25\tJSGP-MON-9:00-AM-11:00-AM\tMathematical Methods\n"
    )
    proposal = extract_text(pasted)
    assert proposal.layout == "table_export"
    assert rows(proposal.classes) == [
        (1, "09:00", "11:00", "Mathematical Methods", "T1-S25"),
        (4, "11:10", "13:10", "Applied Statistics", "T1-S29"),
        (5, "11:10", "13:10", "Applied Statistics", "T1-S25"),
    ]
    assert all(not c.flags for c in proposal.classes)


def test_scheduling_export_rows_without_a_header_ask_for_the_subject():
    proposal = extract_text("JSGP-WED-1:20-PM-3:20-PM_T1-S29\tGP-CU-CTEP-1012")
    assert rows(proposal.classes) == [(3, "13:20", "15:20", None, "T1-S29")]
    assert "subject_missing" in proposal.classes[0].flags
