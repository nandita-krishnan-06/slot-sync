"""Private busy blocks (Task 029d; TT-05, AC-11, AC-28, NFR-02).

The label of a block must never reach anyone but its owner: not another
user's response, not the shared timetable, not an error body, not a log.
"""

import logging
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from tests.integration.test_person_timetable_api import befriend, with_timetable

pytestmark = pytest.mark.integration

PATH = "/api/v1/me/busy-blocks"
SECRET = "Therapy appointment"


def code(response) -> str:
    return response.json()["detail"]["code"]


def today(zone: str = "Asia/Kolkata") -> date:
    return datetime.now(ZoneInfo(zone)).date()


def instant(text: str) -> datetime:
    return datetime.fromisoformat(text)


def block(first, start, last, end, **extra) -> dict:
    return {
        "start_date": str(first),
        "start": start,
        "end_date": str(last),
        "end": end,
    } | extra


def add(client, person, body):
    return client.post(PATH, headers=person.headers, json=body)


@pytest.fixture
def asha(make_person):
    return make_person()


@pytest.fixture
def ravi(make_person):
    return make_person("Ravi Iyer")


def test_add_list_change_and_delete(client, asha):
    on = today() + timedelta(days=3)
    added = add(client, asha, block(on, "15:00", on, "16:30", label=f" {SECRET} "))
    assert added.status_code == 201
    body = added.json()
    assert body["label"] == SECRET
    assert body["timezone"] == "Asia/Kolkata"  # no semester: the default zone
    assert (body["start"], body["end"]) == ("15:00", "16:30")
    assert instant(body["starts_at"]) == datetime(
        on.year, on.month, on.day, 9, 30, tzinfo=UTC
    )
    assert client.get(PATH, headers=asha.headers).json() == [body]

    changed = client.put(
        f"{PATH}/{body['id']}",
        headers=asha.headers,
        json=block(on, "15:00", on, "17:00"),
    )
    assert changed.status_code == 200
    assert changed.json()["end"] == "17:00" and changed.json()["label"] is None

    assert (
        client.delete(f"{PATH}/{body['id']}", headers=asha.headers).status_code == 204
    )
    assert client.get(PATH, headers=asha.headers).json() == []


def test_default_zone_is_the_active_semesters(client, asha):
    client.post(
        "/api/v1/me/semesters",
        headers=asha.headers,
        json={"year": 1, "term": 1, "timezone": "Europe/London"},
    )
    on = today("Europe/London") + timedelta(days=3)
    body = add(client, asha, block(on, "09:00", on, "10:00")).json()
    assert body["timezone"] == "Europe/London"


def test_blocks_may_run_overnight_and_over_days(client, asha):
    on = today() + timedelta(days=2)
    overnight = add(client, asha, block(on, "22:00", on + timedelta(days=1), "02:00"))
    assert overnight.status_code == 201
    trip = add(client, asha, block(on, "00:00", on + timedelta(days=30), "24:00"))
    assert trip.status_code == 201
    listed = client.get(PATH, headers=asha.headers).json()
    assert [b["id"] for b in listed] == [trip.json()["id"], overnight.json()["id"]]


@pytest.mark.parametrize(
    ("start_offset", "start", "end_offset", "end"),
    [
        (2, "10:00", 2, "10:00"),  # empty
        (2, "10:00", 1, "11:00"),  # ends before it starts
        (2, "24:00", 3, "01:00"),
        (2, "00:00", 34, "00:00"),  # more than 31 days
    ],
)
def test_invalid_blocks_are_refused(client, asha, start_offset, start, end_offset, end):
    response = add(
        client,
        asha,
        block(
            today() + timedelta(days=start_offset),
            start,
            today() + timedelta(days=end_offset),
            end,
        ),
    )
    assert response.status_code == 422


def test_dates_stay_within_a_year_of_today(client, asha):
    old = today() - timedelta(days=400)
    assert code(add(client, asha, block(old, "09:00", old, "10:00"))) == (
        "date_too_far_back"
    )
    far = today() + timedelta(days=400)
    assert code(add(client, asha, block(far, "09:00", far, "10:00"))) == (
        "date_too_far_ahead"
    )


def second_sunday_of_march(year: int) -> date:
    day = date(year, 3, 8)
    return day + timedelta(days=(6 - day.weekday()) % 7)


def first_sunday_of_november(year: int) -> date:
    day = date(year, 11, 1)
    return day + timedelta(days=(6 - day.weekday()) % 7)


def test_daylight_saving_never_shrinks_a_block(client, asha):
    """New York: 02:30 is skipped in March and 01:30 repeats in November.

    The start takes its earliest reading and the end its latest (D9).
    """
    spring = second_sunday_of_march(today().year + 1)
    if spring > today() + timedelta(days=360):
        spring = second_sunday_of_march(today().year)
    body = add(
        client,
        asha,
        block(spring, "02:30", spring, "04:00", timezone="America/New_York"),
    ).json()
    # 02:30 read with the pre-jump offset (EST, -5) is 07:30 UTC; with the
    # post-jump offset (EDT, -4) it is 06:30 UTC. The earlier one wins.
    assert instant(body["starts_at"]) == datetime(
        spring.year, spring.month, spring.day, 6, 30, tzinfo=UTC
    )

    autumn = first_sunday_of_november(today().year)
    if autumn <= today():
        autumn = first_sunday_of_november(today().year + 1)
    body = add(
        client,
        asha,
        block(autumn, "00:30", autumn, "01:30", timezone="America/New_York"),
    ).json()
    # 01:30 happens at 05:30 UTC (EDT) and again at 06:30 UTC (EST).
    assert instant(body["ends_at"]) == datetime(
        autumn.year, autumn.month, autumn.day, 6, 30, tzinfo=UTC
    )


def test_nobody_else_can_see_or_change_a_block(client, asha, ravi):
    """AC-11 and AC-28: same 404 as a missing block, and no label anywhere."""
    on = today() + timedelta(days=3)
    mine = add(client, asha, block(on, "15:00", on, "16:00", label=SECRET)).json()
    responses = [
        client.get(PATH, headers=ravi.headers),
        client.put(
            f"{PATH}/{mine['id']}",
            headers=ravi.headers,
            json=block(on, "09:00", on, "10:00"),
        ),
        client.delete(f"{PATH}/{mine['id']}", headers=ravi.headers),
    ]
    assert responses[0].json() == []
    for response in responses[1:]:
        assert response.status_code == 404
        assert code(response) == "busy_block_not_found"
    for response in responses:
        assert SECRET not in response.text
        assert mine["id"] not in response.text
    assert client.get(PATH, headers=asha.headers).json() == [mine]


def test_shared_timetable_never_shows_blocks(client, asha, ravi):
    """AC-11: even a friend with full academic visibility sees no block."""
    with_timetable(client, asha)
    befriend(client, asha, ravi)
    on = today() + timedelta(days=3)
    add(client, asha, block(on, "15:00", on, "16:00", label=SECRET))
    shared = client.get(
        f"/api/v1/people/{asha.username}/timetable", headers=ravi.headers
    )
    assert shared.status_code == 200
    assert shared.json()["visibility"] == "full"
    assert SECRET not in shared.text
    assert "15:00" not in shared.text


def test_errors_do_not_echo_private_text(client, asha):
    on = today() + timedelta(days=3)
    too_long = SECRET + " " + "x" * 80
    response = add(client, asha, block(on, "15:00", on, "16:00", label=too_long))
    assert response.status_code == 422
    assert SECRET not in response.text
    assert response.json()["detail"][0]["loc"] == ["body", "label"]

    # Other routes keep FastAPI's usual detail, input included.
    other = client.post(
        "/api/v1/me/semesters", headers=asha.headers, json={"year": 9, "term": 1}
    )
    assert other.status_code == 422
    assert "input" in other.json()["detail"][0]


def test_logs_do_not_contain_labels(client, asha, caplog):
    caplog.set_level(logging.DEBUG)
    on = today() + timedelta(days=3)
    body = add(client, asha, block(on, "15:00", on, "16:00", label=SECRET)).json()
    client.get(PATH, headers=asha.headers)
    client.put(
        f"{PATH}/{body['id']}",
        headers=asha.headers,
        json=block(on, "15:00", on, "15:00", label=SECRET),
    )
    assert SECRET not in caplog.text


def test_at_most_500_blocks(client, asha, app_conn):
    user_id = app_conn.execute(
        "SELECT user_id FROM app.profiles WHERE username = %s", (asha.username,)
    ).fetchone()[0]
    app_conn.execute(
        "INSERT INTO app.busy_blocks (user_id, starts_at, ends_at, timezone) "
        "SELECT %s, date_trunc('day', now()) + n * interval '1 hour', "
        "date_trunc('day', now()) + n * interval '1 hour' + interval '30 minutes', "
        "'UTC' FROM generate_series(1, 500) AS n",
        (user_id,),
    )
    on = today() + timedelta(days=3)
    response = add(client, asha, block(on, "15:00", on, "16:00"))
    assert response.status_code == 409
    assert code(response) == "too_many_busy_blocks"


def test_blocks_need_a_profile(client, new_user):
    headers = new_user()
    assert client.get(PATH, headers=headers).status_code == 403
