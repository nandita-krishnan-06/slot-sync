"""Common availability search through HTTP (Task 030b).

PRD acceptance cases built through the real API, searched through
POST /api/v1/availability/search: AC-05, 06, 07, 11, 13, 14, 15, 16 (the
server part), 17, 19, 28, 31 and 36, plus every refusal. Dates are next
week's, because a semester starts when it is created; the fixture display
zone is Asia/Kolkata unless a case says otherwise.
"""

import uuid
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import text

from app.discovery import service
from tests.integration.test_availability_facts import Student, at, monday

pytestmark = pytest.mark.integration

SEARCH = "/api/v1/availability/search"
PEOPLE = "/api/v1/availability/people"


def befriend(client, a, b) -> None:
    client.post(
        "/api/v1/friend-requests", headers=a.headers, json={"username": b.username}
    )
    accepted = client.post(
        f"/api/v1/friend-requests/{a.username}/accept", headers=b.headers
    )
    assert accepted.status_code == 200, accepted.text


def group_with(client, owner, *people, name="Study circle") -> str:
    group_id = client.post(
        "/api/v1/groups", headers=owner.headers, json={"name": name}
    ).json()["id"]
    token = client.get(
        f"/api/v1/groups/{group_id}/invites", headers=owner.headers
    ).json()[0]["token"]
    for person in people:
        joined = client.post(
            "/api/v1/invites/accept", headers=person.headers, json={"token": token}
        )
        assert joined.status_code == 200, joined.text
    return group_id


def ask(
    client,
    person,
    people=(),
    *,
    day: date | None = None,
    start="00:00",
    end="24:00",
    end_day: date | None = None,
    minimum=30,
    **extra,
):
    """Search a custom range on `day` (next Monday by default)."""
    day = day or monday()
    body = {
        "people": [p if isinstance(p, str) else p.username for p in people],
        "preset": "custom",
        "start_date": str(day),
        "end_date": str(end_day or day),
        "start_time": start,
        "end_time": end,
        "timezone": "Asia/Kolkata",
        "minimum_minutes": minimum,
        **extra,
    }
    return client.post(SEARCH, headers=person.headers, json=body)


def ok(response) -> dict:
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    return response.json()


def span(day: date, start: str, end: str, end_day: date | None = None) -> dict:
    """A window as the API writes it: UTC instants."""

    def utc(d: date, hhmm: str) -> str:
        if hhmm == "24:00":
            d, hhmm = d + timedelta(days=1), "00:00"
        return at(d, hhmm).astimezone(UTC).isoformat().replace("+00:00", "Z")

    return {"start": utc(day, start), "end": utc(end_day or day, end)}


def windows(data: dict) -> list[dict]:
    return data["windows"]


# --- Who may search -----------------------------------------------------------


def test_search_needs_a_token_and_a_profile(client, new_user):
    assert client.post(SEARCH, json={}).status_code == 401
    assert client.get(PEOPLE).status_code == 401
    response = client.post(SEARCH, headers=new_user(), json={})
    assert response.status_code == 403
    assert response.json()["detail"]["code"] == "profile_required"


def test_ac28_alone_with_no_relationships(client, make_person):
    """Anyone can search their own time without any relationship."""
    asha = make_person("Asha")
    Student(client, asha).week()  # a confirmed, empty timetable
    data = ok(ask(client, asha, start="09:00", end="10:00"))
    assert windows(data) == [span(monday(), "09:00", "10:00")]
    assert data["outcome"] == "windows"
    assert data["participants"] == [
        {"username": asha.username, "display_name": "Asha", "me": True}
    ]


def test_ac07_unconfirmed_timetable_gives_no_window(client, make_person):
    asha = make_person()
    me = Student(client, asha)
    me.week(confirm=False)
    data = ok(ask(client, asha, start="09:00", end="10:00"))
    assert windows(data) == []
    assert data["outcome"] == "insufficient_information"
    assert data["unknown_participants"] == [asha.username]

    me.week(confirm=True)
    data = ok(ask(client, asha, start="09:00", end="10:00"))
    assert windows(data) == [span(monday(), "09:00", "10:00")]


def test_ac31_exact_intersection_and_one_minute_more(client, make_person):
    a, b = make_person("A"), make_person("B")
    befriend(client, a, b)
    Student(client, a).week((1, "12:00", "13:00"))
    Student(client, b).week((1, "10:00", "11:00"))

    data = ok(ask(client, a, [b], start="10:00", end="13:00", minimum=60))
    assert windows(data) == [span(monday(), "11:00", "12:00")]
    assert [p["username"] for p in data["participants"]] == [a.username, b.username]

    data = ok(ask(client, a, [b], start="10:00", end="13:00", minimum=61))
    assert windows(data) == []
    assert (data["outcome"], data["unknown_present"]) == ("no_match", False)


def test_ac17_windows_around_an_unknown_hour(client, make_person):
    a, b, c = make_person("A"), make_person("B"), make_person("C")
    befriend(client, a, b)
    befriend(client, a, c)
    day = monday()
    Student(client, a).week()
    Student(client, c).week()
    bee = Student(client, b)
    bee.week()
    bee.exam_period(day, "11:00", day, "12:00")  # exams not yet confirmed

    data = ok(ask(client, a, [b, c], start="10:00", end="13:00", minimum=30))
    assert windows(data) == [
        span(day, "10:00", "11:00"),
        span(day, "12:00", "13:00"),
    ]
    assert data["outcome"] == "windows_with_incomplete_coverage"
    assert data["unknown_participants"] == [b.username]
    assert data["unknown_spans"] == [span(day, "11:00", "12:00")]


def test_ac19_no_possible_match_insufficient_information_no_match(client, make_person):
    a, b = make_person("A"), make_person("B")
    befriend(client, a, b)
    me = Student(client, a)
    me.week((1, "10:20", "10:40"))  # B has no timetable: Unknown throughout

    data = ok(ask(client, a, [b], start="10:00", end="11:00", minimum=45))
    assert windows(data) == []
    assert (data["outcome"], data["unknown_present"]) == ("no_match", True)

    me.week()
    data = ok(ask(client, a, [b], start="10:00", end="11:00", minimum=45))
    assert data["outcome"] == "insufficient_information"
    assert data["unknown_participants"] == [b.username]

    Student(client, b).week((1, "10:00", "11:00"))
    data = ok(ask(client, a, [b], start="10:00", end="11:00", minimum=45))
    assert (data["outcome"], data["unknown_present"]) == ("no_match", False)


def test_ac13_zones_meet_on_one_timeline(client, make_person):
    """A in UTC and B in Kolkata are both free 20:00 to 21:00 UTC on Monday,
    which a requester displaying Asia/Kolkata searches as Tuesday 01:00 to
    03:00. The window comes back as UTC instants, unchanged."""
    a, b = make_person("A"), make_person("B")
    befriend(client, a, b)
    response = client.post(
        "/api/v1/me/semesters",
        headers=a.headers,
        json={"year": 1, "term": 1, "timezone": "UTC"},
    )
    assert response.status_code == 201, response.text
    semester = response.json()["semester"]
    put = client.put(
        f"/api/v1/me/semesters/{semester['id']}/classes",
        headers=a.headers,
        json={
            "base_version": semester["version"],
            "confirm": True,
            "classes": [
                {"weekday": 1, "start": "00:00", "end": "20:00", "subject": "Lab"}
            ],
        },
    )
    assert put.status_code == 200, put.text
    Student(client, b).week((2, "02:30", "04:00"))

    day = monday()
    tuesday = day + timedelta(days=1)
    data = ok(ask(client, a, [b], day=tuesday, start="01:00", end="03:00"))
    utc_day = datetime(day.year, day.month, day.day, tzinfo=UTC)
    assert windows(data) == [
        {
            "start": (utc_day + timedelta(hours=20)).isoformat().replace("+00:00", "Z"),
            "end": (utc_day + timedelta(hours=21)).isoformat().replace("+00:00", "Z"),
        }
    ]
    assert windows(data) == [span(tuesday, "01:30", "02:30")]
    assert data["timezone"] == "Asia/Kolkata"


def test_ac36_overnight_window_and_coverage_ending_at_midnight(client, make_person):
    a, b = make_person("A"), make_person("B")
    befriend(client, a, b)
    day = monday()
    tuesday = day + timedelta(days=1)
    Student(client, a).week()
    bee = Student(client, b)
    bee.week()

    data = ok(
        ask(client, a, [b], start="23:45", end="00:30", end_day=tuesday, minimum=45)
    )
    assert windows(data) == [span(day, "23:45", "00:30", tuesday)]

    # B's confirmed coverage now ends at midnight: unconfirmed exams follow.
    bee.exam_period(tuesday, "00:00", tuesday, "24:00")
    data = ok(
        ask(client, a, [b], start="23:45", end="00:30", end_day=tuesday, minimum=45)
    )
    assert windows(data) == []
    assert data["outcome"] == "insufficient_information"


# --- Selection ----------------------------------------------------------------


def test_ac14_one_identity_however_often_it_is_picked(client, make_person):
    a, b = make_person("A"), make_person("B")
    befriend(client, a, b)
    group_with(client, a, b)
    Student(client, a).week()
    Student(client, b).week()
    picked = [b.username, b.username.upper(), f" {b.username} ", a.username]
    data = ok(ask(client, a, picked, start="09:00", end="10:00"))
    assert [p["username"] for p in data["participants"]] == [a.username, b.username]


def test_requester_can_deselect_themselves(client, make_person):
    a, b = make_person("A"), make_person("B")
    befriend(client, a, b)
    Student(client, b).week()  # A has no timetable but is not searched
    data = ok(ask(client, a, [b], start="09:00", end="10:00", include_me=False))
    assert [p["username"] for p in data["participants"]] == [b.username]
    assert windows(data) == [span(monday(), "09:00", "10:00")]


def test_empty_selection_is_refused(client, make_person):
    a = make_person()
    response = ask(client, a, [], include_me=False)
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "empty_selection"


def test_ac15_member_with_incomplete_timetable_stays_selected(client, make_person):
    owner, ready, new = make_person("O"), make_person("R"), make_person("N")
    group_with(client, owner, ready, new)
    Student(client, owner).week()
    Student(client, ready).week()  # N has no timetable at all
    data = ok(ask(client, owner, [ready, new], start="09:00", end="10:00"))
    assert {p["username"] for p in data["participants"]} == {
        owner.username,
        ready.username,
        new.username,
    }
    assert windows(data) == []
    assert data["outcome"] == "insufficient_information"
    assert data["unknown_participants"] == [new.username]


# --- Authorisation ------------------------------------------------------------


def unavailable(response) -> list[str]:
    assert response.status_code == 403, response.text
    detail = response.json()["detail"]
    assert detail["code"] == "participants_unavailable"
    return detail["usernames"]


def test_ac05_block_denies_search_both_ways(client, make_person):
    a, b = make_person("A"), make_person("B")
    befriend(client, a, b)
    group_with(client, a, b)
    Student(client, a).week()
    Student(client, b).week()
    assert ok(ask(client, a, [b], start="09:00", end="10:00"))["windows"]

    assert client.put(f"/api/v1/blocks/{a.username}", headers=b.headers).is_success
    assert unavailable(ask(client, a, [b], start="09:00", end="10:00")) == [b.username]
    assert unavailable(ask(client, b, [a], start="09:00", end="10:00")) == [a.username]


def test_ac16_access_lost_before_the_search_returns_nothing(client, make_person):
    """No search returns results for fewer people than were picked."""
    a, b, c = make_person("A"), make_person("B"), make_person("C")
    befriend(client, a, b)
    befriend(client, a, c)
    for person in (a, b, c):
        Student(client, person).week()
    assert len(ok(ask(client, a, [b, c]))["participants"]) == 3

    removed = client.delete(f"/api/v1/friends/{c.username}", headers=a.headers)
    assert removed.status_code == 204, removed.text
    response = ask(client, a, [b, c])
    assert unavailable(response) == [c.username]
    assert "windows" not in response.text


def test_every_reason_gets_the_same_refusal(client, make_person):
    a, friend, stranger, blocker = (
        make_person("A"),
        make_person("F"),
        make_person("S"),
        make_person("X"),
    )
    befriend(client, a, friend)
    group_with(client, blocker, a)
    client.put(f"/api/v1/blocks/{a.username}", headers=blocker.headers)
    picked = [friend.username, stranger.username, "nobody_has_this", blocker.username]
    assert unavailable(ask(client, a, picked)) == picked[1:]


def test_ac06_ac11_same_answer_for_every_visibility_and_nothing_private(
    client, make_person
):
    owner = make_person("Owner")
    full, limited = make_person("Full"), make_person("Limited")
    befriend(client, owner, full)
    befriend(client, owner, limited)
    client.put(
        f"/api/v1/me/privacy/overrides/{limited.username}",
        headers=owner.headers,
        json={"visibility": "availability"},
    )
    me = Student(client, owner)
    me.week((1, "10:00", "11:00"))  # subject "Physics"
    me.block(monday(), "12:00", "12:30")  # label "Private"
    me.block(monday(), "12:15", "13:00")

    answers = []
    for viewer in (full, limited):
        response = ask(
            client,
            viewer,
            [owner],
            include_me=False,
            start="09:00",
            end="14:00",
            lanes_day=str(monday()),
        )
        data = ok(response)
        for private in ("Physics", "Private", "busy_block", "subject", "label"):
            assert private not in response.text
        data.pop("generated_at")
        answers.append(data)
    assert answers[0] == answers[1]
    assert answers[0]["windows"] == [
        span(monday(), "09:00", "10:00"),
        span(monday(), "11:00", "12:00"),
        span(monday(), "13:00", "14:00"),
    ]
    assert answers[0]["lanes"] == [
        {"username": owner.username, "free": answers[0]["windows"], "unknown": []}
    ]


# --- Inputs -------------------------------------------------------------------


@pytest.mark.parametrize(
    ("change", "code"),
    [
        ({"start_date": "2020-01-06", "end_date": "2020-01-07"}, "range_in_past"),
        ({"end_date": None}, "invalid_range"),
        ({"start_time": "10:00", "end_time": "09:00"}, "invalid_range"),
    ],
)
def test_range_refusals(client, make_person, change, code):
    a = make_person()
    body = {"preset": "custom", "start_date": str(monday()), "end_date": str(monday())}
    body.update(change)
    response = client.post(SEARCH, headers=a.headers, json=body)
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == code


def test_too_long_a_range_is_refused(client, make_person):
    a = make_person()
    response = ask(client, a, end_day=monday() + timedelta(days=62))
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "range_too_long"


@pytest.mark.parametrize(
    "change",
    [
        {"people": ["x"] * 51},
        {"minimum_minutes": 4},
        {"minimum_minutes": 1441},
        {"timezone": "Mars/Olympus"},
        {"time_filter": [{"start": "09:00", "end": "18:00"}] * 5},
        {"time_filter": [{"start": "9am", "end": "18:00"}]},
        {"preset": "fortnight"},
        {"surprise": True},
    ],
)
def test_invalid_bodies(client, make_person, change):
    a = make_person()
    assert client.post(SEARCH, headers=a.headers, json=change).status_code == 422


def test_time_filter_that_starts_and_ends_together_is_refused(client, make_person):
    a = make_person()
    response = ask(client, a, time_filter=[{"start": "09:00", "end": "09:00"}])
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "invalid_time_filter"


def test_time_filter_clips_windows(client, make_person):
    a = make_person()
    Student(client, a).week()
    data = ok(
        ask(client, a, minimum=60, time_filter=[{"start": "09:00", "end": "10:00"}])
    )
    assert windows(data) == [span(monday(), "09:00", "10:00")]
    assert data["time_filter"] == [{"start": "09:00", "end": "10:00"}]


# --- Lanes (Task 037b) -----------------------------------------------------------


def test_lanes_show_each_persons_free_and_unknown_time_on_one_day(client, make_person):
    a, b, c = make_person("A"), make_person("B"), make_person("C")
    befriend(client, a, b)
    befriend(client, a, c)
    day = monday()
    Student(client, a).week((1, "10:00", "11:00"))
    bee = Student(client, b)
    bee.week((1, "12:00", "13:00"))
    bee.exam_period(day, "15:00", day, "16:00")  # exams not yet confirmed
    # C has no timetable at all: Unknown all day, never left out.

    data = ok(
        ask(
            client,
            a,
            [b, c],
            start="09:00",
            end="18:00",
            end_day=day + timedelta(days=1),
            lanes_day=str(day),
        )
    )
    assert data["lanes_day"] == str(day)
    lanes = {lane["username"]: lane for lane in data["lanes"]}
    assert [lane["username"] for lane in data["lanes"]] == [
        p["username"] for p in data["participants"]
    ]
    whole = span(day, "09:00", "24:00")
    assert lanes[a.username] == {
        "username": a.username,
        "free": [span(day, "09:00", "10:00"), span(day, "11:00", "24:00")],
        "unknown": [],
    }
    assert lanes[b.username]["free"] == [
        span(day, "09:00", "12:00"),
        span(day, "13:00", "15:00"),
        span(day, "16:00", "24:00"),
    ]
    assert lanes[b.username]["unknown"] == [span(day, "15:00", "16:00")]
    assert lanes[c.username] == {"username": c.username, "free": [], "unknown": [whole]}


def test_lanes_are_empty_without_a_day_or_outside_the_search(client, make_person):
    a = make_person()
    Student(client, a).week()
    data = ok(ask(client, a))
    assert (data["lanes_day"], data["lanes"]) == (None, [])
    outside = str(monday() + timedelta(days=3))
    data = ok(ask(client, a, lanes_day=outside))
    assert data["lanes"] == [{"username": a.username, "free": [], "unknown": []}]


def test_lanes_day_must_be_a_date(client, make_person):
    a = make_person()
    assert ask(client, a, lanes_day="Monday").status_code == 422


@pytest.fixture
def fixed_now(client):
    """Pins the API's clock to next Monday 10:17:42 in Kolkata."""
    day = monday()
    moment = datetime(day.year, day.month, day.day, 4, 47, 42, tzinfo=UTC)
    client.app.dependency_overrides[service.now_utc] = lambda: moment
    yield moment
    client.app.dependency_overrides.pop(service.now_utc, None)


def test_presets_use_the_semester_zone_by_default(client, make_person, fixed_now):
    a = make_person()
    data = ok(client.post(SEARCH, headers=a.headers, json={"preset": "today"}))
    assert data["timezone"] == "Asia/Kolkata"  # no semester yet
    day = monday()
    assert data["searched"] == {
        "start": span(day, "10:17", "10:18")["start"],
        "end": span(day, "00:00", "24:00")["end"],
    }
    assert data["generated_at"] == fixed_now.isoformat().replace("+00:00", "Z")

    client.post(
        "/api/v1/me/semesters",
        headers=a.headers,
        json={"year": 1, "term": 1, "timezone": "Europe/London"},
    )
    data = ok(client.post(SEARCH, headers=a.headers, json={}))
    assert data["timezone"] == "Europe/London"
    assert data["minimum_minutes"] == 60  # the default
    searched_days = (
        datetime.fromisoformat(data["searched"]["end"]) - fixed_now
    ) / timedelta(days=1)
    assert 6 < searched_days < 7  # next 7 days, today counted

    data = ok(
        client.post(SEARCH, headers=a.headers, json={"preset": "through_next_month"})
    )
    first = (day.replace(day=1) + timedelta(days=32)).replace(day=1)
    after_next = (first + timedelta(days=32)).replace(day=1)
    assert datetime.fromisoformat(data["searched"]["end"]) == datetime(
        after_next.year,
        after_next.month,
        after_next.day,
        tzinfo=ZoneInfo("Europe/London"),
    )


# --- Snapshot and picker --------------------------------------------------------


def test_search_reads_one_snapshot(client):
    with client.app.state.session_factory() as db:
        db.execute(text("SELECT 1"))  # an earlier transaction, as in a request
        service._snapshot(db)
        assert db.scalar(text("SHOW transaction_isolation")) == "repeatable read"
        assert db.scalar(text("SHOW transaction_read_only")) == "on"


def test_picker_offers_only_people_you_may_search_with(client, make_person):
    a = make_person("Asha")
    friend, member, blocker, outsider = (
        make_person("Farah"),
        make_person("Meera"),
        make_person("Xavier"),
        make_person("Omar"),
    )
    befriend(client, a, friend)
    group_id = group_with(client, a, member, blocker, friend, name="Lab partners")
    client.put(f"/api/v1/blocks/{a.username}", headers=blocker.headers)

    data = ok(client.get(PEOPLE, headers=a.headers))
    assert data["me"] == {"username": a.username, "display_name": "Asha", "me": True}
    assert data["timezone"] == "Asia/Kolkata"
    assert data["people"] == [
        {
            "username": friend.username,
            "display_name": "Farah",
            "friend": True,
            "group_ids": [group_id],
        },
        {
            "username": member.username,
            "display_name": "Meera",
            "friend": False,
            "group_ids": [group_id],
        },
    ]
    assert data["groups"] == [
        {
            "id": group_id,
            "name": "Lab partners",
            "members": [friend.username, member.username],
        }
    ]
    assert outsider.username not in str(data)
    assert uuid.UUID(group_id)


def test_searches_are_rate_limited_per_person(client, make_person, monkeypatch):
    from app.discovery import router

    limiter = router.RateLimiter(2, 60)
    monkeypatch.setattr(router, "search_limiter", limiter)
    a, b = make_person(), make_person()
    assert ask(client, a).status_code == 200
    assert ask(client, a).status_code == 200
    refused = ask(client, a)
    assert refused.status_code == 429
    assert refused.json()["detail"]["code"] == "rate_limited"
    assert 1 <= int(refused.headers["retry-after"]) <= 60
    assert ask(client, b).status_code == 200  # per person
