"""Run the extraction engine on a fixture and score it (Task 027b)."""

from app.extraction.model import Proposal
from app.extraction.service import extract_image, extract_text
from app.timetable.rules import format_hhmm
from tests.extraction.scoring import Case, Score, score


def as_rows(proposal: Proposal) -> list[dict]:
    return [
        {
            "weekday": c.weekday,
            "start": format_hhmm(c.start),
            "end": format_hhmm(c.end),
            "subject": c.subject,
            "classroom": c.classroom,
            "flags": sorted(c.flags),
        }
        for c in proposal.classes
    ]


def run(case: Case) -> tuple[Proposal, Score]:
    if case.kind == "text":
        proposal = extract_text(case.path.read_text(encoding="utf-8"))
    else:
        proposal = extract_image(case.path.read_bytes())
    return proposal, score(as_rows(proposal), case.classes)
