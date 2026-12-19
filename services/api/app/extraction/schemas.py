"""Extraction request and response shapes (Task 027c, decision D11).

Rows use the milestone 9 class fields, so the web editor can load them as
unsaved classes without translation, plus `flags` for review.
"""

import math
from typing import Annotated, get_args

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.extraction.model import Flag, Layout, Proposal
from app.extraction.text import MAX_CHARS
from app.timetable.rules import format_hhmm


class TextIn(BaseModel):
    """Body of POST /api/v1/me/semesters/{id}/extract-text."""

    model_config = ConfigDict(extra="forbid")

    text: str = Field(min_length=1, max_length=MAX_CHARS)


# Words read in the browser (Task 038b). Generous for a dense week: the
# private samples have 150 to 700 words.
MAX_WORDS = 3000
MAX_WORD_CHARS = 200
MAX_SIDE_PX = 10_000
# The browser sends a shrunk grayscale copy; base64 adds a third.
MAX_IMAGE_BASE64 = 4 * 1024 * 1024 * 4 // 3 + 4
MAX_WORDS_BODY = MAX_IMAGE_BASE64 + MAX_WORDS * (MAX_WORD_CHARS + 200)


class WordIn(BaseModel):
    """One line of text the browser read, with its box in the coordinate
    space given by WordsIn.width and WordsIn.height."""

    model_config = ConfigDict(extra="forbid")

    text: str = Field(min_length=1, max_length=MAX_WORD_CHARS)
    box: Annotated[list[float], Field(min_length=4, max_length=4)]
    score: float = Field(ge=0, le=1)

    @model_validator(mode="after")
    def _box(self) -> "WordIn":
        x0, y0, x1, y1 = self.box
        if not all(math.isfinite(v) for v in self.box):
            raise ValueError("box must be finite numbers")
        if x0 > x1 or y0 > y1 or min(self.box) < 0:
            raise ValueError("box must be [x0, y0, x1, y1] with x0<=x1, y0<=y1")
        return self


class WordsIn(BaseModel):
    """Body of POST /api/v1/me/semesters/{id}/extract-words."""

    model_config = ConfigDict(extra="forbid")

    image: str = Field(
        min_length=8,
        max_length=MAX_IMAGE_BASE64,
        description="Base64 of a PNG, JPEG or WebP copy of the image, at most "
        "4 MB. The layout reader uses its table lines.",
    )
    width: int = Field(ge=1, le=MAX_SIDE_PX)
    height: int = Field(ge=1, le=MAX_SIDE_PX)
    words: list[WordIn] = Field(max_length=MAX_WORDS)

    @model_validator(mode="after")
    def _inside(self) -> "WordsIn":
        # A little slack: detectors draw boxes slightly past the edge.
        for word in self.words:
            _, _, x1, y1 = word.box
            if x1 > self.width * 1.05 or y1 > self.height * 1.05:
                raise ValueError("a word box lies outside the image")
        return self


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
