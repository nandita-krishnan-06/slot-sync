"""Safe image loading for extraction (Task 027b, decision D3).

An uploaded file is untrusted. This module accepts only PNG, JPEG and WebP,
judged from the file's first bytes rather than its name or declared type,
refuses images whose pixel count could exhaust memory when decoded (a
"decompression bomb": a tiny file that expands to gigabytes), turns phone
photos upright using their orientation tag, and shrinks large images.

Nothing here writes to disk: the bytes arrive in memory and leave as a
NumPy array (decision D4).
"""

import io
import warnings

import numpy as np
from PIL import Image, ImageOps

MAX_BYTES = 8 * 1024 * 1024
MAX_PIXELS = 40_000_000
MAX_SIDE = 2400  # OCR gains nothing from more; time and memory grow with area

_SIGNATURES = {
    "png": (b"\x89PNG\r\n\x1a\n",),
    "jpeg": (b"\xff\xd8\xff",),
}


class ImageRejected(ValueError):
    """The upload cannot be used. `code` is safe to show; it never contains
    any of the file's content."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


def sniff(data: bytes) -> str | None:
    """'png', 'jpeg' or 'webp' from the magic bytes, else None."""
    for kind, sigs in _SIGNATURES.items():
        if any(data.startswith(s) for s in sigs):
            return kind
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return None


def load_image(data: bytes) -> np.ndarray:
    """Decode an upload into an upright RGB array, at most MAX_SIDE pixels
    on its longer side. Raises ImageRejected."""
    if len(data) > MAX_BYTES:
        raise ImageRejected("too_large", "The image is larger than 8 MB.")
    kind = sniff(data)
    if kind is None:
        raise ImageRejected("unsupported_type", "Upload a PNG, JPEG or WebP image.")
    try:
        with warnings.catch_warnings():
            # Pillow warns, then errors, past its own pixel limit; ours is lower
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            img = Image.open(io.BytesIO(data), formats=[kind.upper()])
            # The header gives the size without decoding the pixels.
            if img.width * img.height > MAX_PIXELS:
                raise ImageRejected(
                    "too_many_pixels", "The image has more than 40 megapixels."
                )
            img = ImageOps.exif_transpose(img)
            img = img.convert("RGB")
    except ImageRejected:
        raise
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError,
            Image.DecompressionBombWarning) as exc:  # fmt: skip
        raise ImageRejected("unreadable", "The image could not be read.") from exc
    if max(img.size) > MAX_SIDE:
        img.thumbnail((MAX_SIDE, MAX_SIDE), Image.Resampling.LANCZOS)
    return np.asarray(img)
