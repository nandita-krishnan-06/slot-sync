"""Groups core (Task 025a): roster access, owner-only actions, leaving."""

import threading
import uuid

import pytest

from app.groups import service

pytestmark = pytest.mark.integration


def code(response) -> str:
    return response.json()["detail"]["code"]


def create(client, person, name="Study circle"):
    return client.post("/api/v1/groups", headers=person.headers, json={"name": name})


def user_id(app_conn, person) -> str:
    row = app_conn.execute(
        "SELECT user_id FROM app.profiles WHERE username = %s", (person.username,)
    ).fetchone()
    return str(row[0])


@pytest.fixture
def add_member(app_conn):
    """Adds a member directly; joining through invitations arrives in 025b."""

    def add(group_id: str, person) -> None:
        app_conn.execute(
            "INSERT INTO app.group_members (group_id, user_id) VALUES (%s, %s)",
            (group_id, user_id(app_conn, person)),
        )

    return add


@pytest.fixture
def trio(client, make_person, add_member):
    """An owner, a member and an outsider, and the owner's group id."""
    owner = make_person("Owner Olu")
    member = make_person("Member Mira")
    outsider = make_person("Outsider Otto")
    group_id = create(client, owner).json()["id"]
    add_member(group_id, member)
    return owner, member, outsider, group_id


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", "/api/v1/groups"),
        ("POST", "/api/v1/groups"),
        ("GET", f"/api/v1/groups/{uuid.uuid4()}"),
        ("PATCH", f"/api/v1/groups/{uuid.uuid4()}"),
        ("DELETE", f"/api/v1/groups/{uuid.uuid4()}"),
        ("POST", f"/api/v1/groups/{uuid.uuid4()}/leave"),
    ],
)
def test_endpoints_need_a_token_and_a_profile(client, new_user, method, path):
    assert client.request(method, path).status_code == 401
    response = client.request(method, path, headers=new_user(), json={"name": "x"})
    assert response.status_code == 403
    assert code(response) == "profile_required"


def test_creator_becomes_owner_and_only_member(client, make_person):
    asha = make_person("Asha Rao")
    response = create(client, asha, "  Physics lab  ")
    assert response.status_code == 201
    assert response.headers["cache-control"] == "no-store"
    group = response.json()
    assert group["name"] == "Physics lab"
    assert group["my_role"] == "owner"
    assert [(m["username"], m["role"]) for m in group["members"]] == [
        (asha.username, "owner")
    ]
    listed = client.get("/api/v1/groups", headers=asha.headers).json()
    assert [(g["id"], g["member_count"], g["my_role"]) for g in listed] == [
        (group["id"], 1, "owner")
    ]


@pytest.mark.parametrize("name", ["", "   ", "x" * 61, "bad\u0007name"])
def test_invalid_names_are_rejected(client, make_person, name):
    assert create(client, make_person(), name).status_code == 422


def test_member_reads_roster_with_owner_first(client, trio):
    owner, member, _, group_id = trio
    group = client.get(f"/api/v1/groups/{group_id}", headers=member.headers).json()
    assert group["my_role"] == "member"
    assert [(m["username"], m["role"]) for m in group["members"]] == [
        (owner.username, "owner"),
        (member.username, "member"),
    ]
    # Roster entries carry nothing beyond the public card (decision 062).
    assert set(group["members"][0]) == {"username", "display_name", "role", "joined_at"}
    listed = client.get("/api/v1/groups", headers=member.headers).json()
    assert [(g["member_count"], g["my_role"]) for g in listed] == [(2, "member")]


@pytest.mark.parametrize(
    ("method", "suffix"),
    [("GET", ""), ("PATCH", ""), ("DELETE", ""), ("POST", "/leave")],
)
def test_outsider_gets_the_same_404_as_a_missing_group(client, trio, method, suffix):
    _, _, outsider, group_id = trio
    real = client.request(
        method,
        f"/api/v1/groups/{group_id}{suffix}",
        headers=outsider.headers,
        json={"name": "Taken over"},
    )
    missing = client.request(
        method,
        f"/api/v1/groups/{uuid.uuid4()}{suffix}",
        headers=outsider.headers,
        json={"name": "Taken over"},
    )
    assert real.status_code == missing.status_code == 404
    assert real.json() == missing.json() == {"detail": {"code": "group_not_found"}}
    assert client.get("/api/v1/groups", headers=outsider.headers).json() == []


def test_member_cannot_rename_or_delete(client, trio):
    owner, member, _, group_id = trio
    renamed = client.patch(
        f"/api/v1/groups/{group_id}", headers=member.headers, json={"name": "Mine"}
    )
    deleted = client.delete(f"/api/v1/groups/{group_id}", headers=member.headers)
    assert renamed.status_code == deleted.status_code == 403
    assert code(renamed) == code(deleted) == "owner_only"
    group = client.get(f"/api/v1/groups/{group_id}", headers=owner.headers).json()
    assert group["name"] == "Study circle"


def test_owner_renames(client, trio):
    owner, member, _, group_id = trio
    response = client.patch(
        f"/api/v1/groups/{group_id}", headers=owner.headers, json={"name": "Exam prep"}
    )
    assert response.status_code == 200
    seen = client.get(f"/api/v1/groups/{group_id}", headers=member.headers).json()
    assert seen["name"] == "Exam prep"


def test_owner_deletes_for_everyone(client, trio, app_conn):
    owner, member, _, group_id = trio
    assert (
        client.delete(f"/api/v1/groups/{group_id}", headers=owner.headers).status_code
        == 204
    )
    assert (
        client.get(f"/api/v1/groups/{group_id}", headers=member.headers).status_code
        == 404
    )
    left = app_conn.execute(
        "SELECT count(*) FROM app.group_members WHERE group_id = %s", (group_id,)
    ).fetchone()
    assert left == (0,)


def test_sole_owner_can_delete(client, make_person):
    asha = make_person()
    group_id = create(client, asha).json()["id"]
    response = client.delete(f"/api/v1/groups/{group_id}", headers=asha.headers)
    assert response.status_code == 204


def test_member_leaves_and_loses_access(client, trio):
    owner, member, _, group_id = trio
    left = client.post(f"/api/v1/groups/{group_id}/leave", headers=member.headers)
    assert left.status_code == 204
    assert (
        client.get(f"/api/v1/groups/{group_id}", headers=member.headers).status_code
        == 404
    )
    roster = client.get(f"/api/v1/groups/{group_id}", headers=owner.headers).json()
    assert [m["username"] for m in roster["members"]] == [owner.username]


def test_owner_cannot_leave(client, trio):
    owner, _, _, group_id = trio
    response = client.post(f"/api/v1/groups/{group_id}/leave", headers=owner.headers)
    assert response.status_code == 409
    assert code(response) == "owner_must_transfer"


def test_blocks_do_not_hide_people_from_a_shared_roster(client, trio):
    owner, member, _, group_id = trio
    assert (
        client.put(
            f"/api/v1/blocks/{member.username}", headers=owner.headers
        ).status_code
        == 204
    )
    roster = client.get(f"/api/v1/groups/{group_id}", headers=member.headers).json()
    assert {m["username"] for m in roster["members"]} == {
        owner.username,
        member.username,
    }
    # The blocker's profile stays hidden from the blocked person (decision 063).
    assert (
        client.get(
            f"/api/v1/people/{owner.username}", headers=member.headers
        ).status_code
        == 404
    )


def test_owned_group_limit(client, make_person, monkeypatch):
    monkeypatch.setattr(service, "MAX_OWNED_GROUPS", 2)
    asha = make_person()
    assert create(client, asha, "One").status_code == 201
    assert create(client, asha, "Two").status_code == 201
    third = create(client, asha, "Three")
    assert third.status_code == 409
    assert code(third) == "group_limit_reached"


def test_concurrent_creation_cannot_pass_the_limit(client, make_person, monkeypatch):
    monkeypatch.setattr(service, "MAX_OWNED_GROUPS", 1)
    asha = make_person()
    barrier = threading.Barrier(2)
    statuses: list[int] = []

    def run(name: str) -> None:
        barrier.wait()
        statuses.append(create(client, asha, name).status_code)

    threads = [threading.Thread(target=run, args=(n,)) for n in ("A", "B")]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(statuses) == [201, 409]
    assert len(client.get("/api/v1/groups", headers=asha.headers).json()) == 1


def test_concurrent_leave_and_delete_do_not_fail(client, trio):
    owner, member, _, group_id = trio
    barrier = threading.Barrier(2)
    results: dict[str, int] = {}

    def run(who: str, request) -> None:
        barrier.wait()
        results[who] = request().status_code

    threads = [
        threading.Thread(
            target=run,
            args=(
                "leave",
                lambda: client.post(
                    f"/api/v1/groups/{group_id}/leave", headers=member.headers
                ),
            ),
        ),
        threading.Thread(
            target=run,
            args=(
                "delete",
                lambda: client.delete(
                    f"/api/v1/groups/{group_id}", headers=owner.headers
                ),
            ),
        ),
    ]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert results["delete"] == 204
    assert results["leave"] in (204, 404)


def test_list_previews_up_to_four_other_members(client, make_person, add_member):
    owner = make_person("Owner Olu")
    names = [f"Member {name}" for name in ("Ana", "Ben", "Cy", "Dee", "Eve")]
    others = [make_person(name) for name in names]
    group_id = create(client, owner).json()["id"]
    solo_id = create(client, owner, "Just me").json()["id"]
    for person in others:
        add_member(group_id, person)

    listed = {
        g["id"]: g for g in client.get("/api/v1/groups", headers=owner.headers).json()
    }
    group = listed[group_id]
    assert group["member_count"] == 6
    preview = group["preview"]
    assert len(preview) == service.PREVIEW_SIZE == 4
    # Only other members, each with nothing beyond the public roster card.
    by_username = {p.username: name for p, name in zip(others, names, strict=True)}
    assert all(
        by_username[face["username"]] == face["display_name"] for face in preview
    )
    assert all(set(face) == {"username", "display_name"} for face in preview)
    assert listed[solo_id]["preview"] == []

    # A member's preview leaves them out and can include the owner.
    seen = client.get("/api/v1/groups", headers=others[0].headers).json()
    usernames = [face["username"] for face in seen[0]["preview"]]
    assert others[0].username not in usernames
    assert len(usernames) == 4
