"""Profile photos against the real database and local Supabase Storage
(Task 033a; plan decisions D1 to D5).

Tests marked `storage` also need SUPABASE_URL and SUPABASE_SECRET_KEY for
the local Supabase project (exported in CI). Without them they fail in CI
and are skipped elsewhere.
"""

import io
import os

import httpx
import pytest
from PIL import Image

from app.core.config import get_settings
from app.photos import router as photos_router
from app.photos import service as photos
from app.photos.storage import PhotoStorage

pytestmark = pytest.mark.integration


def code(response) -> str:
    return response.json()["detail"]["code"]


def png(color="teal", size=(320, 240)) -> bytes:
    out = io.BytesIO()
    Image.new("RGB", size, color).save(out, format="PNG")
    return out.getvalue()


def upload(client, person, data: bytes):
    return client.put(
        "/api/v1/me/photo",
        headers=person.headers | {"Content-Type": "image/png"},
        content=data,
    )


def befriend(client, a, b) -> None:
    sent = client.post(
        "/api/v1/friend-requests", headers=a.headers, json={"username": b.username}
    )
    assert sent.status_code == 201
    accepted = client.post(
        f"/api/v1/friend-requests/{a.username}/accept", headers=b.headers
    )
    assert accepted.status_code == 200


def share_group(client, owner, *people) -> None:
    group_id = client.post(
        "/api/v1/groups", headers=owner.headers, json={"name": "Photo circle"}
    ).json()["id"]
    token = client.get(
        f"/api/v1/groups/{group_id}/invites", headers=owner.headers
    ).json()[0]["token"]
    for person in people:
        joined = client.post(
            "/api/v1/invites/accept", headers=person.headers, json={"token": token}
        )
        assert joined.status_code == 200


def set_audience(client, person, audience: str):
    return client.put(
        "/api/v1/me/privacy/photo",
        headers=person.headers,
        json={"photo_visibility": audience},
    )


def seen_url(client, viewer, owner) -> str | None:
    response = client.get(f"/api/v1/people/{owner.username}", headers=viewer.headers)
    assert response.status_code == 200
    return response.json()["photo_url"]


@pytest.fixture(autouse=True)
def fresh_limiter():
    photos_router.upload_limiter.reset()
    yield
    photos_router.upload_limiter.reset()


# Without Storage --------------------------------------------------------------


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", "/api/v1/me/photo"),
        ("PUT", "/api/v1/me/photo"),
        ("DELETE", "/api/v1/me/photo"),
        ("PUT", "/api/v1/me/privacy/photo"),
    ],
)
def test_endpoints_need_a_token_and_a_profile(client, new_user, method, path):
    assert client.request(method, path).status_code == 401
    assert client.request(method, path, headers=new_user()).status_code == 403


def test_photo_visibility_defaults_to_friends_and_can_change(client, make_person):
    asha = make_person()
    privacy = client.get("/api/v1/me/privacy", headers=asha.headers).json()
    assert privacy["photo_visibility"] == "friends"
    assert privacy["default_visibility"] == "full"

    changed = set_audience(client, asha, "everyone")
    assert changed.status_code == 200
    assert changed.json()["photo_visibility"] == "everyone"
    # Setting the photo audience leaves the schedule default as it was.
    assert changed.json()["default_visibility"] == "full"

    client.patch(
        "/api/v1/me/privacy",
        headers=asha.headers,
        json={"default_visibility": "availability"},
    )
    after = client.get("/api/v1/me/privacy", headers=asha.headers).json()
    assert after["photo_visibility"] == "everyone"
    assert after["default_visibility"] == "availability"


@pytest.mark.parametrize("body", [{"photo_visibility": "groups"}, {}, {"x": 1}])
def test_photo_visibility_rejects_unknown_values(client, make_person, body):
    asha = make_person()
    response = client.put("/api/v1/me/privacy/photo", headers=asha.headers, json=body)
    assert response.status_code == 422


def test_no_photo_means_null_everywhere(client, make_person):
    asha, ben = make_person(), make_person()
    assert client.get("/api/v1/me/photo", headers=asha.headers).json() == {
        "photo_url": None,
        "photo_visibility": "friends",
    }
    assert (
        client.get("/api/v1/me", headers=asha.headers).json()["profile"]["photo_url"]
        is None
    )
    assert seen_url(client, ben, asha) is None
    removed = client.delete("/api/v1/me/photo", headers=asha.headers)
    assert removed.status_code == 404
    assert code(removed) == "photo_not_found"


@pytest.mark.parametrize(
    ("data", "status", "expected"),
    [
        (b"GIF89a" + b"\0" * 64, 415, "unsupported_type"),
        (png()[:80], 422, "unreadable"),
        (b"\x89PNG\r\n\x1a\n" + b"\0" * (5 * 1024 * 1024), 413, "too_large"),
    ],
)
def test_bad_uploads_are_refused_before_storage(
    client, make_person, data, status, expected
):
    asha = make_person()
    response = upload(client, asha, data)
    assert response.status_code == status
    assert code(response) == expected


def test_uploads_are_rate_limited(client, make_person):
    asha = make_person()
    for _ in range(10):
        upload(client, asha, b"not an image")
    limited = upload(client, asha, b"not an image")
    assert limited.status_code == 429
    assert code(limited) == "rate_limited"
    assert int(limited.headers["Retry-After"]) > 0


# With Storage -----------------------------------------------------------------


@pytest.fixture
def storage() -> PhotoStorage:
    settings = get_settings()
    if settings.supabase_secret_key is None:
        if os.environ.get("CI"):
            pytest.fail("SUPABASE_SECRET_KEY must be set for photo tests in CI")
        pytest.skip("needs local Supabase Storage (SUPABASE_SECRET_KEY)")
    from app.photos.storage import get_storage

    store = get_storage(settings)
    store.ensure_bucket()
    return store


def files_of(storage: PhotoStorage, person_id: str) -> list[str]:
    return [p for p in storage.list_paths() if p.startswith(f"{person_id}/")]


def user_id(app_conn, person) -> str:
    row = app_conn.execute(
        "SELECT user_id FROM app.profiles WHERE username = %s", (person.username,)
    ).fetchone()
    return str(row[0])


def test_upload_stores_a_clean_square_webp(client, make_person, storage, app_conn):
    asha = make_person()
    original = io.BytesIO()
    exif = Image.Exif()
    exif[0x010F] = "SyntheticCam"
    Image.new("RGB", (800, 600), "orange").save(
        original, format="JPEG", exif=exif.tobytes()
    )
    response = client.put(
        "/api/v1/me/photo",
        headers=asha.headers | {"Content-Type": "image/jpeg"},
        content=original.getvalue(),
    )
    assert response.status_code == 200, response.text
    assert response.headers["Cache-Control"] == "no-store"
    url = response.json()["photo_url"]
    assert url and "/storage/v1/object/sign/" in url

    fetched = httpx.get(url)
    assert fetched.status_code == 200
    stored = Image.open(io.BytesIO(fetched.content))
    assert stored.format == "WEBP" and stored.size == (256, 256)
    assert b"SyntheticCam" not in fetched.content

    me = client.get("/api/v1/me", headers=asha.headers).json()
    assert me["profile"]["photo_url"] == url  # cached signature, same URL
    assert len(files_of(storage, user_id(app_conn, asha))) == 1


def test_bucket_is_private(client, make_person, storage, app_conn):
    asha = make_person()
    assert upload(client, asha, png()).status_code == 200
    (path,) = files_of(storage, user_id(app_conn, asha))
    base = get_settings().supabase_url
    public = httpx.get(f"{base}/storage/v1/object/public/{storage.bucket}/{path}")
    assert public.status_code >= 400
    anonymous = httpx.get(f"{base}/storage/v1/object/{storage.bucket}/{path}")
    assert anonymous.status_code >= 400


def test_replacing_keeps_one_file_and_removing_deletes_it(
    client, make_person, storage, app_conn
):
    asha = make_person()
    me = user_id(app_conn, asha)
    first = upload(client, asha, png("red")).json()["photo_url"]
    second = upload(client, asha, png("blue")).json()["photo_url"]
    assert first != second
    files = files_of(storage, me)
    assert len(files) == 1
    version = app_conn.execute(
        "SELECT version FROM app.profile_photos WHERE user_id = %s", (me,)
    ).fetchone()[0]
    assert version == 2

    removed = client.delete("/api/v1/me/photo", headers=asha.headers)
    assert removed.status_code == 200
    assert removed.json()["photo_url"] is None
    assert files_of(storage, me) == []
    assert httpx.get(second).status_code >= 400


@pytest.mark.parametrize(
    ("audience", "friend", "co_member", "stranger"),
    [
        ("everyone", True, True, True),
        ("friends", True, False, False),
        ("no_one", False, False, False),
    ],
)
def test_who_sees_the_photo(
    client, make_person, storage, audience, friend, co_member, stranger
):
    owner, pal, member, outsider = (make_person() for _ in range(4))
    befriend(client, owner, pal)
    share_group(client, owner, member)
    assert upload(client, owner, png()).status_code == 200
    assert set_audience(client, owner, audience).status_code == 200

    assert (seen_url(client, pal, owner) is not None) is friend
    assert (seen_url(client, member, owner) is not None) is co_member
    assert (seen_url(client, outsider, owner) is not None) is stranger
    # The owner always sees their own photo.
    assert client.get("/api/v1/me/photo", headers=owner.headers).json()["photo_url"]


@pytest.mark.parametrize("blocker", ["owner", "viewer"])
def test_a_block_hides_the_photo_whatever_the_setting(
    client, make_person, storage, blocker
):
    owner, viewer = make_person(), make_person()
    befriend(client, owner, viewer)
    upload(client, owner, png())
    set_audience(client, owner, "everyone")
    assert seen_url(client, viewer, owner) is not None

    if blocker == "owner":
        client.put(f"/api/v1/blocks/{viewer.username}", headers=owner.headers)
        # The blocked person cannot even find the owner.
        found = client.get(f"/api/v1/people/{owner.username}", headers=viewer.headers)
        assert found.status_code == 404
    else:
        client.put(f"/api/v1/blocks/{owner.username}", headers=viewer.headers)
        assert seen_url(client, viewer, owner) is None


def test_account_deletion_leaves_a_file_the_sweep_removes(
    client, make_person, storage, app_conn
):
    asha = make_person()
    me = user_id(app_conn, asha)
    upload(client, asha, png())
    app_conn.execute("DELETE FROM app.users WHERE id = %s", (me,))
    assert (
        app_conn.execute(
            "SELECT count(*) FROM app.profile_photos WHERE user_id = %s", (me,)
        ).fetchone()[0]
        == 0
    )
    assert len(files_of(storage, me)) == 1

    session = client.app.state.session_factory()
    try:
        # Too young for the default margin: kept.
        _, orphans = photos.sweep(session, storage, min_age_seconds=3600)
        assert not any(o.startswith(f"{me}/") for o in orphans)
        _, orphans = photos.sweep(session, storage, min_age_seconds=0)
    finally:
        session.close()
    assert any(o.startswith(f"{me}/") for o in orphans)
    assert files_of(storage, me) == []


def test_deleting_the_account_deletes_the_photo_file(
    client, make_person, storage, app_conn
):
    """Task 039 plan D5: the file goes at once, not only at the next sweep."""
    from app.accounts import deletion

    asha = make_person()
    me = user_id(app_conn, asha)
    assert upload(client, asha, png()).status_code == 200
    assert len(files_of(storage, me)) == 1

    class Fake:
        def delete_user(self, uid) -> None:
            # What 052's trigger does when Auth deletes the user.
            app_conn.execute("DELETE FROM app.users WHERE id = %s", (uid,))

    client.app.dependency_overrides[deletion._auth_admin] = Fake
    try:
        deleted = client.request(
            "DELETE",
            "/api/v1/me",
            headers=asha.headers,
            json={"confirm_username": asha.username},
        )
    finally:
        client.app.dependency_overrides.pop(deletion._auth_admin, None)
    assert deleted.status_code == 204, deleted.text
    assert files_of(storage, me) == []
