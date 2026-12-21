"""Extraction endpoints (Task 027c): proposals, denial paths, limits, privacy."""

import base64
import io
import json
import logging
import threading
import time
from pathlib import Path

import pytest
from PIL import Image

from app.core.config import get_settings
from app.extraction import limits
from app.extraction import service as extraction

pytestmark = pytest.mark.integration

BASE = "/api/v1/me/semesters"
FIXTURES = Path(__file__).resolve().parents[1] / "extraction" / "fixtures"
IMAGE = FIXTURES / "images" / "tuning" / "f5_dark_app_list.png"
PASTED = (
    "Monday\n"
    "9:00-9:50 Data Structures - LH-101\n"
    "Tuesday\n"
    "11:00-12:30 Probability (B-210)\n"
)


def code(response) -> str:
    return response.json()["detail"]["code"]


def start_semester(client, person) -> dict:
    response = client.post(BASE, headers=person.headers, json={"year": 1, "term": 1})
    assert response.status_code == 201
    return response.json()["semester"]


def post_image(client, person, sid, data: bytes, media="image/png"):
    return client.post(
        f"{BASE}/{sid}/extract",
        headers=person.headers | {"Content-Type": media},
        content=data,
    )


def post_text(client, person, sid, text=PASTED):
    return client.post(
        f"{BASE}/{sid}/extract-text", headers=person.headers, json={"text": text}
    )


WORDS = [
    {"text": "Monday", "box": [10, 10, 90, 30], "score": 0.99},
    {
        "text": "9:00-9:50 Data Structures - LH-101",
        "box": [10, 40, 380, 60],
        "score": 0.98,
    },
    {"text": "Tuesday", "box": [10, 80, 90, 100], "score": 0.99},
    {
        "text": "11:00-12:30 Probability (B-210)",
        "box": [10, 110, 360, 130],
        "score": 0.97,
    },
]


def words_body(image: bytes | None = None, width=400, height=150, words=None) -> dict:
    return {
        "image": base64.b64encode(image or png(width, height)).decode(),
        "width": width,
        "height": height,
        "words": WORDS if words is None else words,
    }


def post_words(client, person, sid, body=None):
    return client.post(
        f"{BASE}/{sid}/extract-words",
        headers=person.headers,
        json=words_body() if body is None else body,
    )


def png(width=40, height=40) -> bytes:
    out = io.BytesIO()
    Image.new("RGB", (width, height), "white").save(out, format="PNG")
    return out.getvalue()


@pytest.fixture(autouse=True)
def fresh_limits():
    for limiter in (limits.image_limiter, limits.text_limiter, limits.words_limiter):
        limiter.reset()
    yield
    for limiter in (limits.image_limiter, limits.text_limiter, limits.words_limiter):
        limiter.reset()


@pytest.fixture
def asha(make_person):
    return make_person()


@pytest.fixture
def sid(client, asha):
    return start_semester(client, asha)["id"]


# Proposals


def test_pasted_text_becomes_a_proposal_and_nothing_is_saved(client, asha, sid):
    before = client.get("/api/v1/me/timetable", headers=asha.headers).json()
    response = post_text(client, asha, sid)
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    body = response.json()
    assert body["layout"] == "list"
    assert body["classes"] == [
        {
            "weekday": 1,
            "start": "09:00",
            "end": "09:50",
            "subject": "Data Structures",
            "classroom": "LH-101",
            "flags": [],
        },
        {
            "weekday": 2,
            "start": "11:00",
            "end": "12:30",
            "subject": "Probability",
            "classroom": "B-210",
            "flags": [],
        },
    ]
    after = client.get("/api/v1/me/timetable", headers=asha.headers).json()
    assert after == before
    assert after["classes"] == []


def test_a_photo_becomes_a_proposal(client, asha, sid):
    truth = json.loads((IMAGE.parent / "truth.json").read_text())
    expected = next(c for c in truth["cases"] if c["file"] == IMAGE.name)["classes"]
    response = post_image(client, asha, sid, IMAGE.read_bytes())
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    got = [(c["weekday"], c["start"], c["end"]) for c in response.json()["classes"]]
    assert got == [(c["weekday"], c["start"], c["end"]) for c in expected]


def test_an_unrecognised_layout_proposes_nothing(client, asha, sid):
    response = post_text(client, asha, sid, "Notes from Tuesday's lecture.")
    assert response.status_code == 200
    assert response.json()["layout"] == "not_recognised"
    assert response.json()["classes"] == []

    blank = post_image(client, asha, sid, png())
    assert blank.status_code == 200
    assert blank.json() == {"layout": "not_recognised", "classes": [], "words_read": 0}


def test_the_declared_content_type_is_not_trusted(client, asha, sid):
    response = post_image(
        client, asha, sid, IMAGE.read_bytes(), media="application/octet-stream"
    )
    assert response.status_code == 200
    assert response.json()["classes"]


# Denial paths


def test_requires_sign_in(client, sid):
    assert client.post(f"{BASE}/{sid}/extract", content=png()).status_code == 401
    assert (
        client.post(f"{BASE}/{sid}/extract-text", json={"text": PASTED}).status_code
        == 401
    )


def test_requires_a_profile(client, new_user, sid):
    headers = new_user()
    response = client.post(
        f"{BASE}/{sid}/extract-text", headers=headers, json={"text": PASTED}
    )
    assert response.status_code == 403
    assert code(response) == "profile_required"


def test_someone_elses_semester_is_not_found(client, make_person, sid):
    other = make_person("Ravi Iyer")
    for response in (
        post_text(client, other, sid),
        post_image(client, other, sid, png()),
    ):
        assert response.status_code == 404
        assert code(response) == "semester_not_found"


def test_an_unknown_semester_is_not_found(client, asha):
    missing = "00000000-0000-4000-8000-000000000000"
    assert code(post_text(client, asha, missing)) == "semester_not_found"


def test_an_ended_semester_is_read_only(client, asha, sid):
    assert client.post(f"{BASE}/{sid}/end", headers=asha.headers).status_code == 200
    for response in (
        post_text(client, asha, sid),
        post_image(client, asha, sid, png()),
    ):
        assert response.status_code == 409
        assert code(response) == "semester_ended"


# Upload checks


def test_an_oversized_upload_is_refused(client, asha, sid):
    response = post_image(
        client, asha, sid, b"\x89PNG\r\n\x1a\n" + bytes(8 * 1024 * 1024)
    )
    assert response.status_code == 413
    assert code(response) == "too_large"


def test_an_oversized_upload_without_a_length_is_cut_off(client, asha, sid):
    def chunks():
        yield b"\x89PNG\r\n\x1a\n"
        for _ in range(40):  # 40 MB if read to the end
            yield bytes(1024 * 1024)

    response = client.post(
        f"{BASE}/{sid}/extract",
        headers=asha.headers | {"Content-Type": "image/png"},
        content=chunks(),
    )
    assert response.status_code == 413
    assert code(response) == "too_large"


def test_too_many_pixels_is_refused(client, asha, sid):
    response = post_image(client, asha, sid, png(8000, 6000))
    assert response.status_code == 413
    assert code(response) == "too_many_pixels"


def test_a_file_that_is_not_an_image_is_refused(client, asha, sid):
    response = post_image(client, asha, sid, b"%PDF-1.7 not an image")
    assert response.status_code == 415
    assert code(response) == "unsupported_type"
    empty = post_image(client, asha, sid, b"")
    assert empty.status_code == 415


def test_a_damaged_image_is_refused(client, asha, sid):
    response = post_image(client, asha, sid, png()[:60])
    assert response.status_code == 422
    assert code(response) == "unreadable"


def test_pasted_text_has_a_size_limit(client, asha, sid):
    assert post_text(client, asha, sid, "x" * 20_001).status_code == 422
    assert post_text(client, asha, sid, "").status_code == 422
    extra = client.post(
        f"{BASE}/{sid}/extract-text",
        headers=asha.headers,
        json={"text": PASTED, "save": True},
    )
    assert extra.status_code == 422


# Limits


def test_image_reading_can_be_switched_off(client, asha, sid, monkeypatch):
    monkeypatch.setattr(get_settings(), "extraction_images", False)
    response = post_image(client, asha, sid, IMAGE.read_bytes())
    assert response.status_code == 503
    assert code(response) == "extraction_unavailable"
    # Pasted text is unaffected.
    assert post_text(client, asha, sid).status_code == 200


def test_image_rate_limit(client, asha, sid, monkeypatch):
    monkeypatch.setattr(limits.image_limiter, "limit", 2)
    for _ in range(2):
        assert post_image(client, asha, sid, png()).status_code == 200
    refused = post_image(client, asha, sid, png())
    assert refused.status_code == 429
    assert code(refused) == "rate_limited"
    assert 0 < int(refused.headers["retry-after"]) <= 3600
    # The text limit is separate.
    assert post_text(client, asha, sid).status_code == 200


def test_text_rate_limit_is_per_person(client, make_person, monkeypatch):
    monkeypatch.setattr(limits.text_limiter, "limit", 1)
    asha, ravi = make_person(), make_person("Ravi Iyer")
    asha_sid = start_semester(client, asha)["id"]
    ravi_sid = start_semester(client, ravi)["id"]
    assert post_text(client, asha, asha_sid).status_code == 200
    assert post_text(client, asha, asha_sid).status_code == 429
    assert post_text(client, ravi, ravi_sid).status_code == 200


def test_busy_when_every_ocr_slot_is_taken(client, asha, sid, monkeypatch):
    monkeypatch.setattr(limits, "ocr_slots", threading.BoundedSemaphore(1))
    limits.ocr_slots.acquire()
    response = post_image(client, asha, sid, png())
    assert response.status_code == 503
    assert code(response) == "extraction_busy"
    assert response.headers["retry-after"] == "5"


def test_slow_extraction_times_out_and_keeps_its_slot(client, asha, sid, monkeypatch):
    finished = threading.Event()

    def slow(data):
        time.sleep(0.5)
        finished.set()
        raise AssertionError("never returned to the caller")

    slots = threading.BoundedSemaphore(1)
    monkeypatch.setattr(limits, "ocr_slots", slots)
    monkeypatch.setattr(limits, "OCR_TIMEOUT_SECONDS", 0.1)
    monkeypatch.setattr(extraction, "extract_image", slow)
    response = post_image(client, asha, sid, png())
    assert response.status_code == 503
    assert code(response) == "extraction_timeout"
    # The job is still running, so its slot is still taken...
    assert not finished.is_set()
    assert slots.acquire(blocking=False) is False
    # ...until it ends.
    assert finished.wait(5)
    time.sleep(0.05)
    assert slots.acquire(blocking=False) is True


# Privacy


def test_logs_hold_no_timetable_text(client, asha, sid, caplog):
    caplog.set_level(logging.DEBUG)
    assert post_text(client, asha, sid).status_code == 200
    assert post_image(client, asha, sid, IMAGE.read_bytes()).status_code == 200
    assert post_image(client, asha, sid, b"not an image").status_code == 415
    logged = "\n".join(r.getMessage() for r in caplog.records)
    assert "extraction kind=text outcome=ok" in logged
    assert "extraction kind=image outcome=ok" in logged
    assert "extraction kind=image outcome=unsupported_type" in logged
    truth = json.loads((IMAGE.parent / "truth.json").read_text())
    words = {"Data Structures", "LH-101", "Probability", "B-210"}
    for case in truth["cases"]:
        if case["file"] == IMAGE.name:
            for row in case["classes"]:
                words.add(row["subject"])
                if row.get("classroom"):
                    words.add(row["classroom"])
    for word in words:
        assert word not in logged


# Words read in the browser (Task 038b)

PROPOSED = [
    {
        "weekday": 1,
        "start": "09:00",
        "end": "09:50",
        "subject": "Data Structures",
        "classroom": "LH-101",
        "flags": [],
    },
    {
        "weekday": 2,
        "start": "11:00",
        "end": "12:30",
        "subject": "Probability",
        "classroom": "B-210",
        "flags": [],
    },
]


def test_words_from_the_browser_become_a_proposal_and_nothing_is_saved(
    client, asha, sid
):
    before = client.get("/api/v1/me/timetable", headers=asha.headers).json()
    response = post_words(client, asha, sid)
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    body = response.json()
    assert body["layout"] == "list"
    assert body["classes"] == PROPOSED
    after = client.get("/api/v1/me/timetable", headers=asha.headers).json()
    assert after == before
    assert after["classes"] == []


def test_word_boxes_are_scaled_to_the_image_sent(client, asha, sid):
    # Boxes measured on a full-size image; the copy sent is half as wide.
    doubled = [w | {"box": [v * 2 for v in w["box"]]} for w in WORDS]
    body = words_body(png(400, 150), width=800, height=300, words=doubled)
    response = post_words(client, asha, sid, body)
    assert response.status_code == 200
    assert response.json()["classes"] == PROPOSED


def test_words_work_while_server_image_reading_is_off(client, asha, sid, monkeypatch):
    monkeypatch.setattr(get_settings(), "extraction_images", False)
    assert post_words(client, asha, sid).status_code == 200


def test_words_need_sign_in_a_profile_and_an_open_semester_of_your_own(
    client, make_person, new_user, asha, sid
):
    url = f"{BASE}/{sid}/extract-words"
    assert client.post(url, json=words_body()).status_code == 401
    no_profile = client.post(url, headers=new_user(), json=words_body())
    assert code(no_profile) == "profile_required"
    other = post_words(client, make_person("Ravi Iyer"), sid)
    assert other.status_code == 404
    assert code(other) == "semester_not_found"
    assert client.post(f"{BASE}/{sid}/end", headers=asha.headers).status_code == 200
    assert code(post_words(client, asha, sid)) == "semester_ended"


@pytest.mark.parametrize(
    "change",
    [
        {"width": 0},
        {"height": 10_001},
        {"words": [{"text": "", "box": [0, 0, 1, 1], "score": 0.5}]},
        {"words": [{"text": "x" * 201, "box": [0, 0, 1, 1], "score": 0.5}]},
        {"words": [{"text": "x", "box": [5, 0, 1, 1], "score": 0.5}]},
        {"words": [{"text": "x", "box": [0, 0, 1], "score": 0.5}]},
        {"words": [{"text": "x", "box": [0, 0, 1, 1], "score": 1.5}]},
        {"words": [{"text": "x", "box": [0, 0, 900, 10], "score": 0.5}]},
        {"words": [{"text": "x", "box": [0, 0, 1, 1], "score": 0.5}] * 3001},
        {"save": True},
    ],
)
def test_word_bodies_are_checked(client, asha, sid, change):
    assert post_words(client, asha, sid, words_body() | change).status_code == 422


def test_words_with_a_broken_body_are_refused(client, asha, sid):
    response = client.post(
        f"{BASE}/{sid}/extract-words",
        headers=asha.headers | {"Content-Type": "application/json"},
        content=b"{not json",
    )
    assert response.status_code == 422


def test_words_with_an_image_that_is_not_base64_are_refused(client, asha, sid):
    response = post_words(client, asha, sid, words_body() | {"image": "%%%%not-base64"})
    assert response.status_code == 422
    assert code(response) == "unreadable"


def test_words_with_a_file_that_is_not_an_image_are_refused(client, asha, sid):
    response = post_words(client, asha, sid, words_body(b"%PDF-1.7 not an image"))
    assert response.status_code == 415
    assert code(response) == "unsupported_type"


def test_words_with_too_many_pixels_are_refused(client, asha, sid):
    body = words_body(png(8000, 6000), width=400, height=150)
    response = post_words(client, asha, sid, body)
    assert response.status_code == 413
    assert code(response) == "too_many_pixels"


def test_an_oversized_words_body_is_cut_off(client, asha, sid):
    response = client.post(
        f"{BASE}/{sid}/extract-words",
        headers=asha.headers | {"Content-Type": "application/json"},
        content=b'{"image": "' + b"A" * (20 * 1024 * 1024) + b'"}',
    )
    assert response.status_code == 413
    assert code(response) == "too_large"


def test_words_rate_limit_is_separate(client, asha, sid, monkeypatch):
    monkeypatch.setattr(limits.words_limiter, "limit", 1)
    assert post_words(client, asha, sid).status_code == 200
    refused = post_words(client, asha, sid)
    assert refused.status_code == 429
    assert code(refused) == "rate_limited"
    assert post_text(client, asha, sid).status_code == 200


def test_words_logs_hold_no_timetable_text(client, asha, sid, caplog):
    caplog.set_level(logging.DEBUG)
    assert post_words(client, asha, sid).status_code == 200
    logged = "\n".join(r.getMessage() for r in caplog.records)
    assert "extraction kind=words outcome=ok" in logged
    for word in ("Data Structures", "LH-101", "Probability", "B-210", "Monday"):
        assert word not in logged
