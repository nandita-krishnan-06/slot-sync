"""Free Right Now through HTTP (Task 031b).

GET /api/v1/availability/now with the API clock pinned to next Monday in
Kolkata. Covers AC-20 (both fixtures), the Home parts of AC-10 and AC-29,
eligibility (accepted friends only, blocks, availability-only friends),
ordering, the next check time and the rate limit.
"""

from datetime import UTC, date, datetime, timedelta

import pytest

from app.discovery import service
from tests.integration.test_availability_facts import BASE, Student, at, monday
from tests.integration.test_search_api import befriend, group_with, ok

pytestmark = pytest.mark.integration

NOW = "/api/v1/availability/now"


def z(moment: datetime) -> str:
    """An instant as the API writes it."""
    return moment.astimezone(UTC).isoformat().replace("+00:00", "Z")


@pytest.fixture
def clock(client):
    """Set the API's clock: clock(day, "10:00") or clock(datetime)."""

    def set_to(day: date | datetime, hhmm: str | None = None) -> datetime:
        moment = day if isinstance(day, datetime) else at(day, hhmm or "00:00")
        client.app.dependency_overrides[service.now_utc] = lambda: moment
        return moment

    yield set_to
    client.app.dependency_overrides.pop(service.now_utc, None)


def look(client, person) -> dict:
    return ok(client.get(NOW, headers=person.headers))


def names(data: dict) -> list[str]:
    return [f["username"] for f in data["free"]]


def test_needs_a_token_and_a_profile(client, new_user):
    assert client.get(NOW).status_code == 401
    response = client.get(NOW, headers=new_user())
    assert response.status_code == 403
    assert response.json()["detail"]["code"] == "profile_required"


def test_no_friends(client, make_person, clock):
    viewer = make_person()
    clock(monday(), "10:00")
    data = look(client, viewer)
    assert data == {
        "observed_at": z(at(monday(), "10:00")),
        "friend_count": 0,
        "free": [],
        "next_check_at": None,
    }


def test_ac20_friend_free_until_the_next_class(client, make_person, clock):
    """Busy until 10:00, free until a class at 10:15. A group-only member
    who is free all day is never shown."""
    viewer, friend, member = make_person("V"), make_person("F"), make_person("G")
    befriend(client, viewer, friend)
    group_with(client, viewer, member)
    Student(client, friend).week((1, "09:00", "10:00"), (1, "10:15", "11:00"))
    Student(client, member).week()
    day = monday()

    clock(day, "09:30")
    data = look(client, viewer)
    assert data["free"] == []
    assert data["friend_count"] == 1
    assert data["next_check_at"] == z(at(day, "10:00"))

    clock(day, "10:00")
    data = look(client, viewer)
    assert data["free"] == [
        {
            "username": friend.username,
            "display_name": "F",
            "free_until": z(at(day, "10:15")),
            "reason": "busy",
        }
    ]
    assert data["next_check_at"] == z(at(day, "10:15"))
    assert member.username not in str(data)

    clock(day, "10:15")
    assert look(client, viewer)["free"] == []


def test_ac20_coverage_boundary_then_reconfirmed(client, make_person, clock):
    """Coverage ends at 10:10 (an exam period whose exams aren't confirmed):
    the reason says so, and the friend drops out at 10:10. Confirming an
    empty exam list restores the friend on the next look."""
    viewer, friend = make_person("V"), make_person("F")
    befriend(client, viewer, friend)
    them = Student(client, friend)
    them.week((1, "09:00", "10:00"))
    day = monday()
    period = them.exam_period(day, "10:10", day, "12:00")

    clock(day, "10:00")
    (shown,) = look(client, viewer)["free"]
    assert (shown["free_until"], shown["reason"]) == (
        z(at(day, "10:10")),
        "coverage_end",
    )

    clock(day, "10:10")
    assert look(client, viewer)["free"] == []

    them.exams(period, confirm=True)
    (shown,) = look(client, viewer)["free"]
    assert shown["username"] == friend.username
    # After the period the regular week resumes: no class until 09:00 the
    # following Monday.
    assert (shown["free_until"], shown["reason"]) == (
        z(at(monday(2), "09:00")),
        "busy",
    )


def test_only_friends_without_blocks_and_never_labels(client, make_person, clock):
    viewer = make_person("V")
    limited, blocker, no_timetable, stranger = (
        make_person("Limited"),
        make_person("Blocker"),
        make_person("Nobody"),
        make_person("Stranger"),
    )
    for person in (limited, blocker, no_timetable):
        befriend(client, viewer, person)
    client.patch(
        "/api/v1/me/privacy",
        headers=limited.headers,
        json={"default_visibility": "availability"},
    )
    for person in (limited, blocker, stranger):
        Student(client, person).week((2, "09:00", "10:00"))
    client.put(f"/api/v1/blocks/{viewer.username}", headers=blocker.headers)

    clock(monday(), "10:00")
    data = look(client, viewer)
    assert names(data) == [limited.username]  # availability-only still counts
    assert data["friend_count"] == 2  # limited and no_timetable
    body = str(data)
    for hidden in (blocker.username, stranger.username, no_timetable.username):
        assert hidden not in body
    assert "Physics" not in body


def test_ac10_cancellation_and_holiday_on_home(client, make_person, clock):
    viewer, friend = make_person("V"), make_person("F")
    befriend(client, viewer, friend)
    them = Student(client, friend)
    (physics,) = them.week((1, "10:00", "11:00"))
    first, second, third = monday(1), monday(2), monday(3)
    them.call("PUT", f"{BASE}/{them.sid}/cancellations/{physics}/{first}")
    them.call(
        "POST",
        f"{BASE}/{them.sid}/holidays",
        json={"first_day": str(second), "last_day": str(second)},
    )

    for day in (first, second):
        clock(day, "10:30")
        assert names(look(client, viewer)) == [friend.username]
    clock(third, "10:30")
    assert look(client, viewer)["free"] == []


def test_ac29_deleted_class_and_private_block_on_home(client, make_person, clock):
    viewer, friend = make_person("V"), make_person("F")
    befriend(client, viewer, friend)
    them = Student(client, friend)
    day = monday()
    them.block(day, "10:15", "10:30")
    them.week((1, "10:00", "11:00"))
    them.week(confirm=False)  # class deleted, replacement unfinished

    clock(day, "10:00")
    assert look(client, viewer)["free"] == []  # Unknown never qualifies

    them.week((1, "11:00", "12:00"))
    (shown,) = look(client, viewer)["free"]
    assert (shown["free_until"], shown["reason"]) == (z(at(day, "10:15")), "busy")
    assert "Private" not in str(look(client, viewer))  # the block's label

    clock(day, "10:30")
    (shown,) = look(client, viewer)["free"]
    assert shown["free_until"] == z(at(day, "11:00"))


def test_longest_remaining_first_then_name(client, make_person, clock):
    viewer = make_person("V")
    soon, later_b, later_a = make_person("Soon"), make_person("Bea"), make_person("Al")
    for person in (soon, later_b, later_a):
        befriend(client, viewer, person)
    Student(client, soon).week((1, "11:00", "12:00"))
    Student(client, later_b).week((1, "13:00", "14:00"))
    Student(client, later_a).week((1, "13:00", "14:00"))

    clock(monday(), "10:00")
    data = look(client, viewer)
    assert names(data) == [later_a.username, later_b.username, soon.username]
    assert data["next_check_at"] == z(at(monday(), "11:00"))


def test_next_check_is_at_least_a_minute_away(client, make_person, clock):
    viewer, friend = make_person("V"), make_person("F")
    befriend(client, viewer, friend)
    Student(client, friend).week((1, "10:15", "11:00"))
    moment = clock(at(monday(), "10:14") + timedelta(seconds=30))
    data = look(client, viewer)
    assert data["free"][0]["free_until"] == z(at(monday(), "10:15"))
    assert data["next_check_at"] == z(moment + timedelta(minutes=1))


def test_checks_are_rate_limited_per_person(client, make_person, monkeypatch):
    from app.discovery import router

    monkeypatch.setattr(router, "now_limiter", router.RateLimiter(2, 60))
    a, b = make_person(), make_person()
    assert client.get(NOW, headers=a.headers).status_code == 200
    assert client.get(NOW, headers=a.headers).status_code == 200
    refused = client.get(NOW, headers=a.headers)
    assert refused.status_code == 429
    assert refused.json()["detail"]["code"] == "rate_limited"
    assert 1 <= int(refused.headers["retry-after"]) <= 60
    assert client.get(NOW, headers=b.headers).status_code == 200
