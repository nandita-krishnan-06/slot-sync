"""Extraction request and response shapes (Task 027c, decision D11).

Rows use the milestone 9 class fields, so the web editor can load them as
unsaved classes without translation, plus `flags` for review.
"""

from typing import get_args

from pydantic import BaseModel, ConfigDict, Field

from app.extraction.model import Flag, Layout, Proposal
from app.extraction.text import MAX_CHARS
from app.timetable.rules import format_hhmm


class TextIn(BaseModel):
    """Body of POST /api/v1/me/semesters/{id}/extract-text."""

    model_config = ConfigDict(extra="forbid")

    text: str = Field(min_length=1, max_length=MAX_CHARS)


class ProposedClassOut(BaseModel):
    weekday: int
    start: str
    end: str
    subject: str | None
    classroom: str | None
    flags: list[Flag]


class ExtractionOut(BaseModel):
    """A proposal to review. Nothing has been saved."""

    layout: Layout
    classes: list[ProposedClassOut]
    words_read: int

    @classmethod
    def of(cls, proposal: Proposal) -> "ExtractionOut":
        order = list(get_args(Flag))
        return cls(
            layout=proposal.layout,
            words_read=proposal.words_read,
            classes=[
                ProposedClassOut(
                    weekday=c.weekday,
                    start=format_hhmm(c.start),
                    end=format_hhmm(c.end),
                    subject=c.subject,
                    classroom=c.classroom,
                    flags=sorted(c.flags, key=order.index),
                )
                for c in proposal.classes
            ],
        )
