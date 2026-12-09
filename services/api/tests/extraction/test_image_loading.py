"""Untrusted image uploads (Task 027b, decision D3)."""

import io

import pytest
from PIL import Image

from app.extraction.image import MAX_BYTES, MAX_SIDE, ImageRejected, load_image, sniff


def encode(img: Image.Image, fmt: str, **kw) -> bytes:
    buf = io.BytesIO()
    img.save(buf, fmt, **kw)
    return buf.getvalue()


def rejected(data: bytes) -> str:
    with pytest.raises(ImageRejected) as err:
        load_image(data)
    return err.value.code


def test_png_jpeg_and_webp_are_accepted():
    img = Image.new("RGB", (40, 20), "white")
    for fmt, kind in (("PNG", "png"), ("JPEG", "jpeg"), ("WEBP", "webp")):
        data = encode(img, fmt)
        assert sniff(data) == kind
        assert load_image(data).shape == (20, 40, 3)


def test_the_type_comes_from_the_bytes_not_the_name():
    assert rejected(b"<svg xmlns='http://www.w3.org/2000/svg'/>") == "unsupported_type"
    assert rejected(encode(Image.new("RGB", (8, 8)), "GIF")) == "unsupported_type"
    assert rejected(b"%PDF-1.7\n") == "unsupported_type"


def test_a_broken_file_with_a_png_signature_is_unreadable():
    assert rejected(b"\x89PNG\r\n\x1a\n" + b"\x00" * 64) == "unreadable"


def test_files_over_8_mb_are_refused_before_decoding():
    assert rejected(b"\x89PNG\r\n\x1a\n" + b"\x00" * MAX_BYTES) == "too_large"


def test_decompression_bombs_are_refused_from_the_header():
    # 8000 x 6000 = 48 megapixels in a file of a few kilobytes
    data = encode(Image.new("1", (8000, 6000)), "PNG")
    assert len(data) < 100_000
    assert rejected(data) == "too_many_pixels"


def test_phone_photos_are_turned_upright():
    img = Image.new("RGB", (60, 30), "white")
    exif = Image.Exif()
    exif[0x0112] = 6  # orientation: rotate 90 degrees clockwise to view
    assert load_image(encode(img, "JPEG", exif=exif)).shape == (60, 30, 3)


def test_large_images_are_shrunk():
    data = encode(Image.new("RGB", (3600, 1200), "white"), "PNG")
    assert load_image(data).shape == (MAX_SIDE // 3, MAX_SIDE, 3)


def _ruled_grid(skip_rule: bool) -> bytes:
    """Two days, three periods; Monday's first two cells hold different
    classes. With skip_rule, the line between them is missing."""
    from PIL import ImageDraw, ImageFont

    font = ImageFont.load_default(size=22)
    img = Image.new("RGB", (900, 330), "white")
    d = ImageDraw.Draw(img)
    x0, y0, lw, cw, hh, ch = 20, 20, 160, 230, 70, 110
    times = ["09:00 - 09:50", "09:50 - 10:40", "10:50 - 11:40"]
    d.rectangle([x0, y0, x0 + lw + 3 * cw, y0 + hh + 2 * ch], outline="black", width=2)
    for i, t in enumerate(times):
        d.text((x0 + lw + i * cw + 40, y0 + 22), t, font=font, fill="black")
    for i in range(4):
        x = x0 + lw + i * cw if i else x0 + lw
        top = y0 + hh if (skip_rule and i == 1) else y0
        d.line(
            [x, y0, x, y0 + hh]
            if (skip_rule and i == 1)
            else [x, top, x, y0 + hh + 2 * ch],
            fill="black",
            width=2,
        )
    for r, day in enumerate(["Monday", "Tuesday"]):
        y = y0 + hh + r * ch
        d.line([x0, y, x0 + lw + 3 * cw, y], fill="black", width=2)
        d.text((x0 + 20, y + 40), day, font=font, fill="black")
    cells = {
        (0, 0): ("CS101", "LH-1"),
        (0, 1): ("MA101", "LH-2"),
        (1, 2): ("PH101", "LH-3"),
    }
    for (r, c), (sub, room) in cells.items():
        x, y = x0 + lw + c * cw, y0 + hh + r * ch
        d.text((x + 80, y + 25), sub, font=font, fill="black")
        d.text((x + 85, y + 60), room, font=font, fill="black")
    return encode(img, "PNG")


def test_a_missing_line_between_two_classes_is_flagged_not_trusted():
    from app.extraction.service import extract_image

    clean = extract_image(_ruled_grid(skip_rule=False))
    assert [(c.weekday, c.start, c.subject, c.classroom) for c in clean.classes] == [
        (1, 540, "CS101", "LH-1"),
        (1, 590, "MA101", "LH-2"),
        (2, 650, "PH101", "LH-3"),
    ]
    broken = extract_image(_ruled_grid(skip_rule=True))
    merged = [c for c in broken.classes if c.weekday == 1 and c.end - c.start > 50]
    # without the line the two cells read as one class; the student is told to check
    assert merged and all("merged_span" in c.flags for c in merged)
