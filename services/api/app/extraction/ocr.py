"""Optical character recognition with RapidOCR (Task 027b, decisions D1, D2).

RapidOCR runs PaddleOCR's detection and recognition models on ONNX Runtime,
on the CPU. The models ship inside the `rapidocr` wheel, so nothing is
downloaded and no image leaves the server. The engine takes about 0.5 GB of
memory, so it loads once per process, on first use.

OCR finds words and where they are. It does not know what a timetable is:
`layout.py` decides which words are days, times and classes.
"""

import math
import threading

import cv2
import numpy as np

from app.extraction.model import Phrase

_engine = None
_lock = threading.Lock()


def _get_engine():
    global _engine
    with _lock:
        if _engine is None:
            from rapidocr import RapidOCR

            # RapidOCR logs every model path at INFO; keep the API log quiet.
            _engine = RapidOCR(params={"Global.log_level": "warning"})
        return _engine


def deskew(rgb: np.ndarray) -> np.ndarray:
    """Straighten a photo taken at a slight tilt, using the timetable's
    ruled lines. Leaves the image alone when it finds no clear tilt."""
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    edges = cv2.Canny(gray, 50, 150)
    w = gray.shape[1]
    lines = cv2.HoughLinesP(
        edges, 1, np.pi / 720, threshold=200, minLineLength=w // 3, maxLineGap=10
    )
    if lines is None:
        return rgb
    angles = []
    for x1, y1, x2, y2 in lines.reshape(-1, 4):  # OpenCV 4 and 5 differ in shape
        a = math.degrees(math.atan2(y2 - y1, x2 - x1))
        if abs(a) < 15:
            angles.append(a)
    if len(angles) < 3:
        return rgb
    angle = float(np.median(angles))
    if abs(angle) < 0.3:
        return rgb
    h = gray.shape[0]
    m = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1.0)
    return cv2.warpAffine(
        rgb, m, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE
    )


def read_phrases(rgb: np.ndarray) -> list[Phrase]:
    """Words and their boxes, one Phrase per detected text line."""
    result = _get_engine()(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR))
    if result.boxes is None:
        return []
    out = []
    for box, text, score in zip(result.boxes, result.txts, result.scores, strict=True):
        text = text.strip()
        if not text:
            continue
        xs, ys = [p[0] for p in box], [p[1] for p in box]
        out.append(Phrase(text, min(xs), min(ys), max(xs), max(ys), float(score)))
    return out
