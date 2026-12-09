"""Integrity of the committed extraction fixtures (Task 027a).

Each truth file must describe a week the milestone 9 save would accept, so
that a perfect extraction can always be saved unchanged.
"""

import pytest

from app.timetable.rules import overlapping_pairs
from app.timetable.schemas import ClassesUpdate
from tests.extraction.scoring import (
    FIXTURES,
    KINDS,
    PRIVATE_ENV,
    SPLITS,
    load_cases,
    private_cases,
    report,
    score,
)

ALL = [case for kind in KINDS for split in SPLITS for case in load_cases(kind, split)]
MAGIC = {".png": b"\x89PNG\r\n\x1a\n", ".jpg": b"\xff\xd8\xff"}


def test_every_set_has_fixtures_and_names_are_unique():
    for kind in KINDS:
        for split in SPLITS:
            assert load_cases(kind, split), f"{kind}/{split} is empty"
    names = [c.path.name for c in ALL]
    assert len(names) == len(set(names))


def test_every_fixture_file_is_listed_in_a_truth_file():
    listed = {c.path for c in ALL}
    on_disk = {
        p
        for p in FIXTURES.rglob("*")
        if p.is_file() and p.name not in {"truth.json", "README.md", ".gitattributes"}
    }
    assert on_disk == listed


@pytest.mark.parametrize("case", ALL, ids=lambda c: c.name)
def test_truth_is_a_week_the_milestone_9_save_accepts(case):
    body = ClassesUpdate.model_validate(
        {
            "base_version": 0,
            "classes": [
                {k: v for k, v in c.items() if k != "subject_accept"}
                for c in case.classes
            ],
        }
    )
    assert overlapping_pairs([c.slot for c in body.classes]) == []


@pytest.mark.parametrize(
    "case", [c for c in ALL if c.kind == "images"], ids=lambda c: c.name
)
def test_images_are_real_png_or_jpeg(case):
    assert case.path.read_bytes().startswith(MAGIC[case.path.suffix])


@pytest.mark.parametrize(
    "case", [c for c in ALL if c.kind == "text"], ids=lambda c: c.name
)
def test_text_fixtures_are_utf8_with_unix_line_endings(case):
    raw = case.path.read_bytes()
    raw.decode("utf-8")
    assert b"\r" not in raw, "check .gitattributes: fixtures must keep LF endings"


def test_harness_scores_every_truth_file_as_perfect():
    rows = [(c.name, score(c.classes, c.classes)) for c in ALL]
    assert all(s.accuracy == 1.0 and s.unflagged_wrong == 0 for _, s in rows), report(
        rows
    )


def test_private_fixtures_are_off_unless_configured(monkeypatch):
    monkeypatch.delenv(PRIVATE_ENV, raising=False)
    assert private_cases() == []
