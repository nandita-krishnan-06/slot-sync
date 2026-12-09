"""Overlap, change classification and class validation (Task 026c)."""

import pytest
from pydantic import ValidationError

from app.timetable.rules import availability_changed, overlapping_pairs, overlaps
from app.timetable.schemas import MAX_CLASSES, ClassesUpdate, ClassIn

MON, TUE = 1, 2


@pytest.mark.parametrize(
    ("a", "b", "expected"),
    [
        ((MON, 600, 660), (MON, 660, 720), False),  # touching (AC-12)
        ((MON, 600, 660), (MON, 659, 720), True),  # one minute of overlap
        ((MON, 600, 660), (MON, 600, 660), True),  # duplicate
        ((MON, 600, 720), (MON, 630, 660), True),  # contains
        ((MON, 600, 660), (TUE, 600, 660), False),  # another day
        ((MON, 1380, 1440), (TUE, 0, 60), False),  # midnight boundary
    ],
)
def test_overlaps_is_half_open_and_symmetric(a, b, expected):
    assert overlaps(a, b) is expected
    assert overlaps(b, a) is expected


def test_overlapping_pairs_lists_every_conflict():
    slots = [
        (MON, 540, 600),  # 0
        (MON, 570, 630),  # 1 overlaps 0 and 2
        (MON, 600, 660),  # 2 touches 0
        (TUE, 540, 600),  # 3
        (TUE, 540, 600),  # 4 duplicate of 3
    ]
    assert overlapping_pairs(slots) == [(0, 1), (1, 2), (3, 4)]
    assert overlapping_pairs([]) == []


def test_availability_changed_ignores_order_and_labels():
    week = [(MON, 540, 600), (TUE, 600, 660)]
    assert not availability_changed(week, list(reversed(week)))
    assert availability_changed(week, week[:1])  # deleted
    assert availability_changed(week, [(MON, 540, 600), (TUE, 600, 670)])  # moved
    assert availability_changed([], [(MON, 540, 600)])  # added
    assert not availability_changed([], [])
    # A duplicate busy slot is still a different week.
    assert availability_changed(week, [*week, (TUE, 600, 660)])


def make(**overrides) -> dict:
    base = {"weekday": 1, "start": "09:00", "end": "10:00", "subject": "Physics"}
    return base | overrides


def test_class_in_cleans_text():
    item = ClassIn(**make(subject="  Physics ", classroom="  "))
    assert item.subject == "Physics"
    assert item.classroom is None
    assert item.slot == (1, 540, 600)
    assert ClassIn(**make(end="24:00", start="23:00")).slot == (1, 1380, 1440)


@pytest.mark.parametrize(
    "overrides",
    [
        {"weekday": 0},
        {"weekday": 8},
        {"start": "10:00", "end": "09:00"},
        {"start": "10:00", "end": "10:00"},
        {"start": "9:00"},
        {"end": "24:30"},
        {"subject": ""},
        {"subject": "x" * 81},
        {"classroom": "x" * 61},
        {"subject": "Phys\x07ics"},
        {"colour": "red"},
    ],
)
def test_class_in_rejects(overrides):
    with pytest.raises(ValidationError):
        ClassIn(**make(**overrides))


def test_week_size_limit():
    week = [make(weekday=1 + i % 7) for i in range(MAX_CLASSES + 1)]
    with pytest.raises(ValidationError):
        ClassesUpdate(base_version=0, classes=week)
    ClassesUpdate(base_version=0, classes=week[:MAX_CLASSES])
