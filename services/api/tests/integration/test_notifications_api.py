"""In-app notifications (Task 032c; NOTIF-01, AC-22, PRIV-04, NFR-02).

Delivery happens in the transaction of the change, preferences are checked
there, and every read renders stored references against current state, so
a block, a deleted account or a lost membership shows nothing it shouldn't.
"""

import logging
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from app.notifications import router as notifications_router

pytestmark = pytest.mark.integration

LIST = "/api/v1/notifications"
COUNT = "/api/v1/notifications/unread-count"
PREFS = "/api/v1/me/notification-preferences"
SECRET_LABEL = "Therapy appointment"
SECRET_SUBJECT = "Organic chemistry"


def code(response) -> str:
    return response.json()["detail"]["code"]


def items(client, person) -> list[dict]:
    response = client.get(LIST, headers=person.headers)
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    return response.json()["items"]


def unread(client, person) -> int:
    return client.get(COUNT, headers=person.headers).json()["count"]


def ask(client, sender, recipient):
    response = client.post(
        "/api/v1/friend-requests",
        headers=sender.headers,
        json={"username": recipient.username},
    )
    assert response.status_code == 201, response.text


def accept(client, person, requester):
    response = client.post(
        f"/api/v1/friend-requests/{requester.username}/accept", headers=person.headers
    )
    assert response.status_code == 200, response.text


def join(client, owner, person, group_id) -> None:
    token = client.get(
        f"/api/v1/groups/{group_id}/invites", headers=owner.headers
    ).json()[0]["token"]
    response = client.post(
        "/api/v1/invites/accept", headers=person.headers, json={"token": token}
    )
    assert response.status_code == 200


@pytest.fixture
def asha(make_person):
    return make_person("Asha Rao")


@pytest.fixture
def ravi(make_person):
    return make_person("Ravi Iyer")


# --- Friend requests ---------------------------------------------------------


def test_request_and_acceptance_are_delivered_and_read_state_persists(
    client, asha, ravi
):
    ask(client, asha, ravi)
    [note] = items(client, ravi)
    assert note["event_type"] == "friend_request_received"
    assert note["text"] == "Asha Rao sent you a friend request."
    assert note["respond"] is True and note["read"] is False
    assert note["link"] == "requests" and note["username"] == asha.username
    assert unread(client, ravi) == 1
    assert items(client, asha) == []  # the sender gets nothing

    accept(client, ravi, asha)
    # Answering marks the request read; Asha hears that it was accepted.
    [answered] = items(client, ravi)
    assert answered["read"] is True and answered["respond"] is False
    assert answered["text"].endswith("No longer pending.")
    assert unread(client, ravi) == 0
    [accepted] = items(client, asha)
    assert accepted["event_type"] == "friend_request_accepted"
    assert accepted["text"] == "Ravi Iyer accepted your friend request."
    assert accepted["link"] == "person" and accepted["username"] == ravi.username

    # Read state is stored, and reading twice changes nothing.
    for _ in range(2):
        marked = client.post(f"{LIST}/{accepted['id']}/read", headers=asha.headers)
        assert marked.status_code == 204
    assert items(client, asha)[0]["read"] is True
    assert unread(client, asha) == 0


def test_declined_request_reads_no_longer_pending(client, asha, ravi):
    ask(client, asha, ravi)
    declined = client.post(
        f"/api/v1/friend-requests/{asha.username}/decline", headers=ravi.headers
    )
    assert declined.status_code == 204
    [note] = items(client, ravi)
    assert note["respond"] is False and note["read"] is True
    assert note["text"].endswith("No longer pending.")
    assert items(client, asha) == []  # declining is not announced


def test_cancel_withdraws_the_unread_notification_and_resends_do_not_stack(
    client, asha, ravi
):
    for _ in range(3):
        ask(client, asha, ravi)
        assert len(items(client, ravi)) == 1
        cancelled = client.delete(
            f"/api/v1/friend-requests/{ravi.username}", headers=asha.headers
        )
        assert cancelled.status_code == 204
        assert items(client, ravi) == []
    ask(client, asha, ravi)
    assert unread(client, ravi) == 1


def test_a_read_request_stays_when_cancelled(client, asha, ravi):
    ask(client, asha, ravi)
    [note] = items(client, ravi)
    client.post(f"{LIST}/{note['id']}/read", headers=ravi.headers)
    client.delete(f"/api/v1/friend-requests/{ravi.username}", headers=asha.headers)
    [kept] = items(client, ravi)
    assert kept["respond"] is False and kept["text"].endswith("No longer pending.")


# --- Preferences (AC-22) -----------------------------------------------------


def test_preferences_default_on_and_a_disabled_type_is_not_delivered(
    client, make_person, asha
):
    defaults = client.get(PREFS, headers=asha.headers)
    assert defaults.status_code == 200
    assert set(defaults.json().values()) == {True}

    off = client.put(
        PREFS, headers=asha.headers, json={"friend_request_received": False}
    )
    assert off.status_code == 200
    assert off.json()["friend_request_received"] is False
    assert off.json()["friend_request_accepted"] is True

    # Triggered twice: nothing delivered through the disabled preference.
    first, second = make_person("First Fay"), make_person("Second Sam")
    ask(client, first, asha)
    ask(client, second, asha)
    assert items(client, asha) == []
    assert unread(client, asha) == 0

    # Back on: new ones arrive; the earlier ones are not delivered late.
    client.put(PREFS, headers=asha.headers, json={"friend_request_received": True})
    third = make_person("Third Tia")
    ask(client, third, asha)
    assert [n["username"] for n in items(client, asha)] == [third.username]


def test_preferences_reject_unknown_types(client, asha):
    response = client.put(PREFS, headers=asha.headers, json={"friend_free": False})
    assert response.status_code == 422


# --- Blocking and lost access (PRIV-04) --------------------------------------


@pytest.mark.parametrize("blocker", ["recipient", "actor"])
def test_a_block_either_way_removes_the_pairs_notifications(
    client, asha, ravi, blocker
):
    ask(client, asha, ravi)
    accept(client, ravi, asha)
    assert items(client, asha) and items(client, ravi)

    actor, target = (ravi, asha) if blocker == "recipient" else (asha, ravi)
    blocked = client.put(f"/api/v1/blocks/{target.username}", headers=actor.headers)
    assert blocked.status_code == 204
    assert items(client, asha) == [] and items(client, ravi) == []
    assert unread(client, asha) == 0 and unread(client, ravi) == 0

    # Unblocking brings nothing back.
    client.delete(f"/api/v1/blocks/{target.username}", headers=actor.headers)
    assert items(client, asha) == [] and items(client, ravi) == []


def test_a_blocked_person_cannot_notify(client, asha, ravi, make_person):
    client.put(f"/api/v1/blocks/{asha.username}", headers=ravi.headers)
    response = client.post(
        "/api/v1/friend-requests",
        headers=asha.headers,
        json={"username": ravi.username},
    )
    assert response.status_code == 404
    assert items(client, ravi) == []


def test_a_deleted_account_reads_as_a_former_user(client, asha, ravi, app_conn):
    ask(client, asha, ravi)
    app_conn.execute(
        "DELETE FROM app.users WHERE id = "
        "(SELECT user_id FROM app.profiles WHERE username = %s)",
        (asha.username,),
    )
    [note] = items(client, ravi)
    assert note["text"] == "A former SlotSync user sent you a friend request."
    assert note["link"] is None and note["username"] is None
    assert asha.username not in str(note)


def test_no_private_schedule_detail_reaches_a_notification(client, asha, ravi, caplog):
    caplog.set_level(logging.DEBUG)
    client.post(
        "/api/v1/me/semesters", headers=asha.headers, json={"year": 1, "term": 1}
    )
    on = datetime.now(ZoneInfo("Asia/Kolkata")).date() + timedelta(days=2)
    planted = client.post(
        "/api/v1/me/busy-blocks",
        headers=asha.headers,
        json={
            "start_date": str(on),
            "start": "09:00",
            "end_date": str(on),
            "end": "10:00",
            "label": SECRET_LABEL,
        },
    )
    assert planted.status_code == 201, planted.text
    ask(client, asha, ravi)
    accept(client, ravi, asha)
    for person in (asha, ravi):
        body = client.get(LIST, headers=person.headers).text
        assert SECRET_LABEL not in body and SECRET_SUBJECT not in body
    assert SECRET_LABEL not in caplog.text


# --- Groups ------------------------------------------------------------------


@pytest.fixture
def group(client, make_person):
    owner = make_person("Owner Olu")
    member = make_person("Member Mira")
    other = make_person("Other Omar")
    group_id = client.post(
        "/api/v1/groups", headers=owner.headers, json={"name": "Study circle"}
    ).json()["id"]
    join(client, owner, member, group_id)
    join(client, owner, other, group_id)
    return owner, member, other, group_id


def test_removal_names_the_group_but_not_the_remover(client, group):
    owner, member, other, group_id = group
    removed = client.delete(
        f"/api/v1/groups/{group_id}/members/{member.username}", headers=owner.headers
    )
    assert removed.status_code == 204
    [note] = items(client, member)
    assert note["event_type"] == "group_member_removed"
    assert note["text"] == "You were removed from Study circle."
    assert note["link"] is None and note["group_id"] is None
    assert owner.username not in str(note) and "Olu" not in str(note)
    assert items(client, other) == [] and items(client, owner) == []


def test_deletion_tells_every_other_member(client, group):
    owner, member, other, group_id = group
    deleted = client.delete(f"/api/v1/groups/{group_id}", headers=owner.headers)
    assert deleted.status_code == 204
    for person in (member, other):
        [note] = items(client, person)
        assert note["text"] == "Study circle was deleted."
        assert note["group_id"] is None
    assert items(client, owner) == []


def test_ownership_links_to_the_group_until_the_new_owner_leaves(client, group):
    owner, member, _, group_id = group
    moved = client.post(
        f"/api/v1/groups/{group_id}/transfer",
        headers=owner.headers,
        json={"username": member.username},
    )
    assert moved.status_code == 200
    [note] = items(client, member)
    assert note["text"] == "You are now the owner of Study circle."
    assert note["link"] == "group" and note["group_id"] == group_id

    # Renamed: the live name shows.
    client.patch(
        f"/api/v1/groups/{group_id}", headers=member.headers, json={"name": "Renamed"}
    )
    assert items(client, member)[0]["text"].endswith("Renamed.")

    # Hand it back and leave: the notification names no group and links nowhere.
    client.post(
        f"/api/v1/groups/{group_id}/transfer",
        headers=member.headers,
        json={"username": owner.username},
    )
    left = client.post(f"/api/v1/groups/{group_id}/leave", headers=member.headers)
    assert left.status_code == 204
    [after] = items(client, member)
    assert "Renamed" not in after["text"] and "Study circle" not in after["text"]
    assert after["link"] is None and after["group_id"] is None


def test_preferences_also_govern_group_events(client, group):
    owner, member, _, group_id = group
    client.put(PREFS, headers=member.headers, json={"group_member_removed": False})
    client.delete(
        f"/api/v1/groups/{group_id}/members/{member.username}", headers=owner.headers
    )
    assert items(client, member) == []


# --- Reading, paging and limits ----------------------------------------------


def seed(app_conn, recipient, actor, count: int, start: date | None = None):
    """Rows straight into the table, oldest first, a second apart."""
    app_conn.execute(
        "INSERT INTO app.notifications (recipient_id, event_type, actor_id, created_at) "
        "SELECT r.user_id, 'friend_request_accepted', a.user_id, "
        "now() - make_interval(secs => %s - g) "
        "FROM app.profiles r, app.profiles a, generate_series(1, %s) g "
        "WHERE r.username = %s AND a.username = %s",
        (count + 10, count, recipient.username, actor.username),
    )


def test_pages_newest_first_with_a_cursor(client, asha, ravi, app_conn):
    seed(app_conn, asha, ravi, 35)
    first = client.get(LIST, headers=asha.headers).json()
    assert len(first["items"]) == 30 and first["next_cursor"]
    times = [n["created_at"] for n in first["items"]]
    assert times == sorted(times, reverse=True)
    second = client.get(
        LIST, headers=asha.headers, params={"cursor": first["next_cursor"]}
    ).json()
    assert len(second["items"]) == 5 and second["next_cursor"] is None
    seen = {n["id"] for n in first["items"]} | {n["id"] for n in second["items"]}
    assert len(seen) == 35

    bad = client.get(LIST, headers=asha.headers, params={"cursor": "not-a-cursor"})
    assert bad.status_code == 422 and code(bad) == "invalid_cursor"


def test_read_all_leaves_anything_newer_unread(
    client, asha, ravi, app_conn, make_person
):
    seed(app_conn, asha, ravi, 3)
    newest_seen = items(client, asha)[0]["id"]
    late = make_person("Late Lee")
    ask(client, late, asha)  # arrives after the page was loaded
    done = client.post(
        f"{LIST}/read-all", headers=asha.headers, json={"up_to": newest_seen}
    )
    assert done.status_code == 204
    assert unread(client, asha) == 1
    assert [n["username"] for n in items(client, asha) if not n["read"]] == [
        late.username
    ]


def test_someone_elses_notification_is_not_found(client, asha, ravi):
    ask(client, asha, ravi)
    [note] = items(client, ravi)
    for path, body in (
        (f"{LIST}/{note['id']}/read", None),
        (f"{LIST}/read-all", {"up_to": note["id"]}),
    ):
        response = client.post(path, headers=asha.headers, json=body)
        assert response.status_code == 404
        assert code(response) == "notification_not_found"
    assert items(client, ravi)[0]["read"] is False


def test_each_person_keeps_their_newest_200(client, asha, ravi, app_conn, make_person):
    seed(app_conn, asha, ravi, 205)
    newcomer = make_person("New Nia")
    ask(client, newcomer, asha)
    total = app_conn.execute(
        "SELECT count(*) FROM app.notifications n JOIN app.profiles p "
        "ON p.user_id = n.recipient_id WHERE p.username = %s",
        (asha.username,),
    ).fetchone()
    assert total == (200,)
    assert items(client, asha)[0]["username"] == newcomer.username


def test_reads_are_rate_limited(client, asha, monkeypatch):
    monkeypatch.setattr(
        notifications_router, "read_limiter", notifications_router.RateLimiter(2, 60)
    )
    assert client.get(COUNT, headers=asha.headers).status_code == 200
    assert client.get(LIST, headers=asha.headers).status_code == 200
    limited = client.get(COUNT, headers=asha.headers)
    assert limited.status_code == 429 and code(limited) == "rate_limited"
    assert int(limited.headers["retry-after"]) >= 1


def test_needs_a_signed_in_person(client):
    assert client.get(LIST).status_code == 401
    assert client.get(COUNT).status_code == 401


def test_the_heir_is_notified_when_the_owner_deletes_their_account(
    client, group, app_conn
):
    owner, member, other, group_id = group
    client.put(PREFS, headers=other.headers, json={"group_ownership_received": False})
    app_conn.execute(
        "DELETE FROM app.users WHERE id = "
        "(SELECT user_id FROM app.profiles WHERE username = %s)",
        (owner.username,),
    )
    # Mira joined first, so she inherits; the deleted owner is never named.
    [note] = items(client, member)
    assert note["text"] == "You are now the owner of Study circle."
    assert note["group_id"] == group_id
    assert items(client, other) == []
