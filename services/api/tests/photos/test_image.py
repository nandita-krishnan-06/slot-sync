"""Photo processing (Task 033 decision D2), with synthetic images only."""

import io
import struct
import zlib

import pytest
from PIL import Image

from app.photos.image import MAX_BYTES, SIDE, ImageRejected, process_photo

GPS_IFD = 0x8825


def encode(img: Image.Image, fmt: str, **kwargs) -> bytes:
    out = io.BytesIO()
    img.save(out, format=fmt, **kwargs)
    return out.getvalue()


def decode(data: bytes) -> Image.Image:
    img = Image.open(io.BytesIO(data))
    img.load()
    return img


@pytest.mark.parametrize("fmt", ["PNG", "JPEG", "WEBP"])
def test_accepted_formats_become_square_webp(fmt):
    out = decode(process_photo(encode(Image.new("RGB", (640, 480), "teal"), fmt)))
    assert out.format == "WEBP"
    assert out.size == (SIDE, SIDE)


def test_non_square_image_is_centre_cropped():
    # Left third red, middle green, right third blue: a centred square crop of
    # a 900 x 300 image keeps only the middle.
    img = Image.new("RGB", (900, 300), "red")
    img.paste(Image.new("RGB", (300, 300), "lime"), (300, 0))
    img.paste(Image.new("RGB", (300, 300), "blue"), (600, 0))
    out = decode(process_photo(encode(img, "PNG"))).convert("RGB")
    r, g, b = out.getpixel((SIDE // 2, SIDE // 2))
    assert g > 200 and r < 60 and b < 60
    r, g, b = out.getpixel((2, SIDE // 2))
    assert g > 200


def test_metadata_including_gps_is_dropped():
    img = Image.new("RGB", (300, 300), "white")
    exif = Image.Exif()
    exif[0x010F] = "SyntheticCam"  # Make
    exif[GPS_IFD] = {1: "N", 2: (12.0, 58.0, 0.0), 3: "E", 4: (77.0, 35.0, 0.0)}
    data = encode(img, "JPEG", exif=exif.tobytes())
    assert b"SyntheticCam" in data
    out = process_photo(data)
    assert b"SyntheticCam" not in out
    assert b"Exif" not in out and b"EXIF" not in out
    assert not decode(out).getexif()


def test_orientation_tag_is_applied():
    # Stored landscape (top half black), tagged "rotate 90 CW" (orientation 6):
    # upright it is portrait with the black half on the right.
    img = Image.new("RGB", (400, 200), "white")
    img.paste(Image.new("RGB", (400, 100), "black"), (0, 0))
    exif = Image.Exif()
    exif[0x0112] = 6
    out = decode(process_photo(encode(img, "JPEG", exif=exif.tobytes()))).convert("L")
    assert out.getpixel((SIDE - 5, SIDE // 2)) < 60
    assert out.getpixel((5, SIDE // 2)) > 200


def test_animated_image_keeps_first_frame():
    frames = [Image.new("RGB", (100, 100), c) for c in ("red", "blue")]
    data = encode(frames[0], "WEBP", save_all=True, append_images=frames[1:])
    out = decode(process_photo(data)).convert("RGB")
    assert getattr(out, "n_frames", 1) == 1
    r, _, b = out.getpixel((50, 50))
    assert r > 200 and b < 60


def test_type_is_read_from_bytes_not_trusted():
    with pytest.raises(ImageRejected) as exc:
        process_photo(b"GIF89a" + b"\0" * 100)
    assert exc.value.code == "unsupported_type"


def test_truncated_image_is_unreadable():
    data = encode(Image.new("RGB", (300, 300), "white"), "PNG")
    with pytest.raises(ImageRejected) as exc:
        process_photo(data[:60])
    assert exc.value.code == "unreadable"


def test_too_large_is_refused_before_decoding():
    with pytest.raises(ImageRejected) as exc:
        process_photo(b"\x89PNG\r\n\x1a\n" + b"\0" * MAX_BYTES)
    assert exc.value.code == "too_large"


def _png_header(width: int, height: int) -> bytes:
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    chunk = b"IHDR" + ihdr
    data = zlib.compress(b"")
    idat = b"IDAT" + data
    return (
        b"\x89PNG\r\n\x1a\n"
        + struct.pack(">I", len(ihdr))
        + chunk
        + struct.pack(">I", zlib.crc32(chunk))
        + struct.pack(">I", len(data))
        + idat
        + struct.pack(">I", zlib.crc32(idat))
    )


@pytest.mark.parametrize("side", [7_000, 20_000])
def test_decompression_bomb_is_refused_from_its_header(side):
    # A tiny file whose header promises 49 or 400 megapixels: the first is
    # caught by our limit, the second already by Pillow's own guard.
    with pytest.raises(ImageRejected) as exc:
        process_photo(_png_header(side, side))
    assert exc.value.code == "too_many_pixels"
