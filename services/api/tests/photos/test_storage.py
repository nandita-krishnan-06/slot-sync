"""The Storage client's requests, checked against a recording transport.

These pin down what the client sends; the integration tests run it against
the real local Supabase Storage.
"""

import json

import httpx
import pytest

from app.photos.storage import (
    REUSE_MARGIN_SECONDS,
    SIGNED_URL_SECONDS,
    PhotoStorage,
    StorageUnavailable,
)

BASE = "http://127.0.0.1:54321"


class Recorder:
    def __init__(self, responses):
        self.requests: list[httpx.Request] = []
        self.responses = list(responses)

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        return self.responses.pop(0)


def make(responses, key="sb_secret_example", clock=lambda: 0.0):
    recorder = Recorder(responses)
    storage = PhotoStorage(
        BASE,
        key,
        "profile-photos",
        transport=httpx.MockTransport(recorder),
        clock=clock,
    )
    return storage, recorder


def test_new_secret_key_goes_only_in_apikey_header():
    storage, rec = make([httpx.Response(200, json={})])
    storage.upload("u/a.webp", b"x")
    sent = rec.requests[0]
    assert sent.headers["apikey"] == "sb_secret_example"
    assert "authorization" not in sent.headers
    assert sent.url == f"{BASE}/storage/v1/object/profile-photos/u/a.webp"
    assert sent.headers["content-type"] == "image/webp"
    assert sent.headers["x-upsert"] == "false"


def test_legacy_service_role_jwt_is_also_a_bearer_token():
    storage, rec = make([httpx.Response(200, json={})], key="eyJhbGciOi.example.sig")
    storage.upload("u/a.webp", b"x")
    assert rec.requests[0].headers["authorization"] == "Bearer eyJhbGciOi.example.sig"


def test_signed_urls_are_absolute_and_reused_while_fresh():
    now = [0.0]
    answer = [
        {
            "path": "u/a.webp",
            "signedURL": "/object/sign/profile-photos/u/a.webp?token=t1",
            "error": None,
        }
    ]
    storage, rec = make(
        [httpx.Response(200, json=answer), httpx.Response(200, json=answer)],
        clock=lambda: now[0],
    )
    first = storage.signed_urls(["u/a.webp"])
    assert first == {
        "u/a.webp": f"{BASE}/storage/v1/object/sign/profile-photos/u/a.webp?token=t1"
    }
    assert json.loads(rec.requests[0].content) == {
        "expiresIn": SIGNED_URL_SECONDS,
        "paths": ["u/a.webp"],
    }
    now[0] = SIGNED_URL_SECONDS - REUSE_MARGIN_SECONDS - 1
    assert storage.signed_urls(["u/a.webp"]) == first
    assert len(rec.requests) == 1  # served from the cache
    now[0] = SIGNED_URL_SECONDS - REUSE_MARGIN_SECONDS + 1
    storage.signed_urls(["u/a.webp"])
    assert len(rec.requests) == 2  # too close to expiry: signed again


def test_unsignable_paths_are_left_out():
    answer = [
        {
            "path": "u/gone.webp",
            "signedURL": None,
            "error": "Either the object does not exist",
        }
    ]
    storage, _ = make([httpx.Response(200, json=answer)])
    assert storage.signed_urls(["u/gone.webp"]) == {}


def test_delete_forgets_cached_url():
    sign = [{"path": "u/a.webp", "signedURL": "/object/sign/x?token=1", "error": None}]
    storage, rec = make(
        [
            httpx.Response(200, json=sign),
            httpx.Response(200, json=[]),
            httpx.Response(200, json=sign),
        ]
    )
    storage.signed_urls(["u/a.webp"])
    storage.delete(["u/a.webp"])
    assert json.loads(rec.requests[1].content) == {"prefixes": ["u/a.webp"]}
    storage.signed_urls(["u/a.webp"])
    assert len(rec.requests) == 3


def test_errors_never_include_the_key():
    storage, _ = make(
        [httpx.Response(400, json={"message": "bad"})], key="sb_secret_TOPSECRET"
    )
    with pytest.raises(StorageUnavailable) as exc:
        storage.upload("u/a.webp", b"x")
    assert "TOPSECRET" not in str(exc.value)


def test_ensure_bucket_creates_a_private_webp_only_bucket():
    storage, rec = make([httpx.Response(404, json={}), httpx.Response(200, json={})])
    assert storage.ensure_bucket() is True
    body = json.loads(rec.requests[1].content)
    assert body["public"] is False
    assert body["allowed_mime_types"] == ["image/webp"]
    assert body["file_size_limit"] == 256 * 1024
