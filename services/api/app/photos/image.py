"""Profile photo processing (Task 033 decision D2).

An upload is untrusted. It is accepted only as PNG, JPEG or WebP judged from
its first bytes, refused before decoding when its header promises more than
MAX_PIXELS (a "decompression bomb"), turned upright from its orientation tag,
reduced to its first frame, cropped to a centred square and re-encoded as a
256 x 256 WebP. Re-encoding keeps pixels only: EXIF, XMP, ICC profiles and
any camera GPS location are dropped, never copied.
"""

import io
import warnings

from PIL import Image, ImageOps

from app.extraction.image import ImageRejected, sniff

MAX_BYTES = 5 * 1024 * 1024
MAX_PIXELS = 40_000_000
SIDE = 256
QUALITY = 80

__all__ = ["MAX_BYTES", "ImageRejected", "process_photo"]


def process_photo(data: bytes) -> bytes:
    """The upload as a square WebP of SIDE pixels. Raises ImageRejected with
    code too_large, unsupported_type, too_many_pixels or unreadable."""
    if len(data) > MAX_BYTES:
        raise ImageRejected("too_large", "The photo is larger than 5 MB.")
    kind = sniff(data)
    if kind is None:
        raise ImageRejected("unsupported_type", "Upload a PNG, JPEG or WebP photo.")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            img = Image.open(io.BytesIO(data), formats=[kind.upper()])
            if img.width * img.height > MAX_PIXELS:
                raise ImageRejected(
                    "too_many_pixels", "The photo has more than 40 megapixels."
                )
            img.seek(0)  # animated PNG or WebP: first frame only
            img = ImageOps.exif_transpose(img)
            img = img.convert("RGB")
            img = ImageOps.fit(img, (SIDE, SIDE), Image.Resampling.LANCZOS)
            out = io.BytesIO()
            img.save(out, format="WEBP", quality=QUALITY, method=4)
    except ImageRejected:
        raise
    except (Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
        # Pillow's own guard can fire while opening, before our check.
        raise ImageRejected(
            "too_many_pixels", "The photo has more than 40 megapixels."
        ) from exc
    except (OSError, ValueError, SyntaxError, EOFError) as exc:
        raise ImageRejected("unreadable", "The photo could not be read.") from exc
    return out.getvalue()
