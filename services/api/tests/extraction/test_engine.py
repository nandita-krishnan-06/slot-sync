"""Extraction against every fixture (Task 027b, decision D8).

- Supported tuning layouts must meet the bar: at least 90% of classes fully
  correct and no wrong field without a flag.
- Layouts outside milestone 10 must not produce wrong rows (decision D7).
- Held-out layouts are a measurement. They must still be safe; a failure
  there means moving the fixture to tuning before fixing the code, and
  writing a new held-out one (fixtures/README.md).

Run with `-s` to see the score table.
"""

import pytest

from tests.extraction.engine import run
from tests.extraction.scoring import load_cases, meets_bar, private_cases, report

TUNING = [c for kind in ("images", "text") for c in load_cases(kind, "tuning")]
HELDOUT = [c for kind in ("images", "text") for c in load_cases(kind, "heldout")]


@pytest.mark.parametrize(
    "case", [c for c in TUNING if c.supported], ids=lambda c: c.name
)
def test_supported_layouts_meet_the_bar(case):
    proposal, s = run(case)
    assert meets_bar(s), report([(f"{case.name} ({proposal.layout})", s)])


@pytest.mark.parametrize(
    "case", [c for c in TUNING if not c.supported], ids=lambda c: c.name
)
def test_unsupported_layouts_return_nothing_rather_than_wrong_rows(case):
    proposal, s = run(case)
    assert proposal.layout == "not_recognised" and proposal.classes == []
    assert proposal.words_read > 0  # the student is told text was found
    assert s.unflagged_wrong == 0


def test_heldout_layouts_are_safe():
    rows = [(f"{c.name} ({run(c)[0].layout})", run(c)[1]) for c in HELDOUT]
    print("\n" + report(rows))
    assert all(s.unflagged_wrong == 0 for _, s in rows), report(rows)


@pytest.mark.skipif(not private_cases(), reason="SLOTSYNC_PRIVATE_FIXTURES not set")
def test_private_samples_are_safe():
    """Real photos carry OCR slips that OCR itself is sure of ("NEWACADEMIC"),
    which no flag can catch, so on real samples the bar is decision D8's
    core: no wrong time without a flag. Text slips stay in the report."""
    rows = [(c.name, run(c)[1]) for c in private_cases()]
    print("\n" + report(rows))
    assert all(s.unflagged_wrong_time == 0 for _, s in rows), report(rows)
