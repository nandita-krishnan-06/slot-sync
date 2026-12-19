"""Extraction entry points (Task 027b).

`extract_image` and `extract_text` return a Proposal: classes for the
student to review, never saved here (decisions D4, D5). Both finish with the
same checks, so a pasted week and a photographed week are flagged alike.
"""

from app.extraction import text as text_reader
from app.extraction.clock import EARLIEST, LATEST
from app.extraction.model import Proposal, ProposedClass
from app.timetable.rules import overlapping_pairs
from app.timetable.schemas import MAX_CLASSES


def finish(proposal: Proposal) -> Proposal:
    """Add the checks that look at the whole week (decision D6), and fail
    safe (decision D7): a week the milestone 9 editor cannot hold is
    reported as not recognised rather than shown half-read."""
    classes: list[ProposedClass] = sorted(
        proposal.classes, key=lambda c: (c.weekday, c.start, c.end)
    )
    if len(classes) > MAX_CLASSES:
        return Proposal("not_recognised", [], proposal.words_read)
    for c in classes:
        if c.start < EARLIEST or c.end > LATEST:
            c.flags.add("unusual_time")
    slots = [(c.weekday, c.start, c.end) for c in classes]
    for i, j in overlapping_pairs(slots):
        flag = "duplicate" if slots[i] == slots[j] else "overlap"
        classes[i].flags.add(flag)
        classes[j].flags.add(flag)
    if not classes:
        return Proposal("not_recognised", [], proposal.words_read)
    return Proposal(proposal.layout, classes, proposal.words_read)


def extract_text(text: str) -> Proposal:
    return finish(text_reader.extract_text(text))


def extract_image(data: bytes) -> Proposal:
    """Raises image.ImageRejected for files that cannot be used."""
    from app.extraction import layout
    from app.extraction.image import load_image
    from app.extraction.ocr import deskew, read_phrases

    rgb = deskew(load_image(data))
    phrases = read_phrases(rgb)
    return finish(layout.from_phrases(phrases, rgb))


def extract_words(
    data: bytes, width: int, height: int, words: list[tuple[str, list[float], float]]
) -> Proposal:
    """Lay out words the student's browser read (Task 038b).

    `data` is the image the browser read, used only for its table lines;
    `words` are (text, [x0, y0, x1, y1], score) in a `width` x `height`
    coordinate space, scaled here to the decoded image. The same layout
    reader and checks as server-read images apply. Raises
    image.ImageRejected for files that cannot be used.
    """
    from app.extraction import layout
    from app.extraction.image import load_image
    from app.extraction.model import Phrase

    rgb = load_image(data)
    sx, sy = rgb.shape[1] / width, rgb.shape[0] / height
    phrases = [
        Phrase(text.strip(), x0 * sx, y0 * sy, x1 * sx, y1 * sy, score)
        for text, (x0, y0, x1, y1), score in words
        if text.strip()
    ]
    return finish(layout.from_phrases(phrases, rgb))
