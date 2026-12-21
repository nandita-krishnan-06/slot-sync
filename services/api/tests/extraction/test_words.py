"""Laying out words the student's browser read (Task 038b)."""

import io

import pytest
from PIL import Image

from app.extraction.image import ImageRejected
from app.extraction.service import extract_words

WORDS = [
    ("Monday", [10, 10, 90, 30], 0.99),
    ("9:00-9:50 Data Structures - LH-101", [10, 40, 380, 60], 0.98),
    ("Tuesday", [10, 80, 90, 100], 0.99),
    ("11:00-12:30 Probability (B-210)", [10, 110, 360, 130], 0.97),
]


def png(width=400, height=150) -> bytes:
    out = io.BytesIO()
    Image.new("L", (width, height), 255).save(out, format="PNG")
    return out.getvalue()


def test_words_become_a_proposal():
    proposal = extract_words(png(), 400, 150, WORDS)
    assert proposal.layout == "list"
    assert [
        (c.weekday, c.start, c.end, c.subject, c.classroom) for c in proposal.classes
    ] == [
        (1, 540, 590, "Data Structures", "LH-101"),
        (2, 660, 750, "Probability", "B-210"),
    ]


def test_boxes_are_scaled_to_the_image_sent():
    # The browser read a full-size image but sent a copy half as wide.
    doubled = [(t, [v * 2 for v in box], s) for t, box, s in WORDS]
    assert extract_words(png(), 800, 300, doubled) == extract_words(
        png(), 400, 150, WORDS
    )


def test_blank_words_are_dropped():
    proposal = extract_words(png(), 400, 150, [("   ", [0, 0, 5, 5], 0.9)])
    assert proposal.classes == []


def test_a_file_that_is_not_an_image_is_refused():
    with pytest.raises(ImageRejected) as caught:
        extract_words(b"%PDF-1.7 nope", 400, 150, WORDS)
    assert caught.value.code == "unsupported_type"
