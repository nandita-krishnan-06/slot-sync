"""Pure timetable rules (Task 026b)."""

from datetime import UTC, datetime, timedelta, timezone

import pytest
from pydantic import ValidationError

from app.timetable.rules import (
    format_hhmm,
    is_timezone,
    local_weekday,
    parse_hhmm,
    semester_number,
    timezone_names,
)
from app.timetable.schemas import SemesterCreate, SemesterUpdate


@pytest.mark.parametrize(
    ("text", "minutes"),
    [("00:00", 0), ("09:05", 545), ("12:30", 750), ("23:59", 1439), ("24:00", 1440)],
)
def test_parse_and_format_round_trip(text, minutes):
    assert parse_hhmm(text) == minutes
    assert format_hhmm(minutes) == text


@pytest.mark.parametrize(
    "text",
    ["9:00", "09:5", "24:01", "25:00", "12:60", "", "09:00:00", " 09:00", "ab:cd"],
)
def test_parse_rejects_malformed_times(text):
    with pytest.raises(ValueError):
        parse_hhmm(text)


@pytest.mark.parametrize("minutes", [-1, 1441])
def test_format_rejects_out_of_range(minutes):
    with pytest.raises(ValueError):
        format_hhmm(minutes)


def test_semester_number_label():
    assert semester_number(1, 2) == "1-2"


def test_timezone_names():
    names = timezone_names()
    assert list(names) == sorted(names)
    for name in ("Asia/Kolkata", "UTC", "Europe/London", "America/Port-au-Prince"):
        assert is_timezone(name)
    for name in ("Factory", "localtime", "Asia/Mumbai", "", "asia/kolkata"):
        assert not is_timezone(name)


def test_every_offered_name_fits_the_database_shape():
    import re

    shape = re.compile(r"^[A-Za-z][A-Za-z0-9_+/-]{0,63}$")
    assert all(shape.fullmatch(name) for name in timezone_names())


def test_local_weekday_uses_the_semester_zone():
    # Monday 20:00 UTC is already Tuesday 01:30 in India.
    monday_evening_utc = datetime(2027, 1, 11, 20, 0, tzinfo=UTC)
    assert local_weekday("UTC", monday_evening_utc) == 1
    assert local_weekday("Asia/Kolkata", monday_evening_utc) == 2
    # Any aware datetime works; the instant is what matters.
    same_instant = monday_evening_utc.astimezone(timezone(timedelta(hours=-5)))
    assert local_weekday("Asia/Kolkata", same_instant) == 2


def test_local_weekday_refuses_naive_datetimes():
    with pytest.raises(ValueError):
        local_weekday("UTC", datetime(2027, 1, 11, 20, 0))


def test_semester_create_defaults_and_limits():
    body = SemesterCreate(year=1, term=1)
    assert body.timezone == "Asia/Kolkata"
    assert body.end_current is False
    for bad in ({"year": 0, "term": 1}, {"year": 7, "term": 1}, {"year": 1, "term": 5}):
        with pytest.raises(ValidationError):
            SemesterCreate(**bad)
    with pytest.raises(ValidationError):
        SemesterCreate(year=1, term=1, timezone="Mars/Olympus")
    with pytest.raises(ValidationError):
        SemesterCreate(year=1, term=1, name="extra field")


def test_semester_update_needs_a_valid_zone_and_revision():
    SemesterUpdate(timezone="Europe/London", base_version=0)
    with pytest.raises(ValidationError):
        SemesterUpdate(timezone="Nowhere", base_version=0)
    with pytest.raises(ValidationError):
        SemesterUpdate(timezone="UTC", base_version=-1)


def test_fourth_term_is_allowed():
    # Some universities run four terms a year (Task 036c).
    from app.timetable.schemas import SemesterCreate

    assert SemesterCreate(year=1, term=4).term == 4
