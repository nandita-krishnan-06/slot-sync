"""Request and response bodies for common availability search (Task 030b).

Responses carry only windows, outcomes and names (plan decision D8): there
is no field that could hold a subject, classroom, busy-block label or the
reason someone's time is Unknown, so availability-only and full viewers
get the same answer (AC-06, AC-11).

Lanes (Task 037b) add each picked person's Free and Unknown time for one
local day, for the Find page's ribbons. They hold no more than a search
with that person alone already gives (its windows are their Free time and
its unknown spans their Unknown time), and nothing that says why.
"""

import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from app.discovery.query import (
    MAX_FILTER_RANGES,
    MAX_MINIMUM,
    MIN_MINIMUM,
    Preset,
)
from app.timetable.schemas import ClockTime, TimeZoneName

MAX_PEOPLE = 50  # besides the requester (D13: the group cap)

Outcome = Literal[
    "windows",
    "windows_with_incomplete_coverage",
    "insufficient_information",
    "no_match",
]


class DailyRangeIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    start: ClockTime
    end: ClockTime


class SearchIn(BaseModel):
    """Body of POST /api/v1/availability/search."""

    model_config = ConfigDict(extra="forbid")

    # Usernames as picked. A group is expanded into usernames in the browser
    # when it is picked, so later membership changes never change who is
    # searched without the requester knowing (D2, AC-16).
    people: list[Annotated[str, Field(min_length=1, max_length=64)]] = Field(
        default=[], max_length=MAX_PEOPLE
    )
    include_me: bool = True
    preset: Preset = "next_7_days"
    start_date: date | None = None  # custom only
    end_date: date | None = None  # custom only
    start_time: ClockTime | None = None  # custom only, on start_date
    end_time: ClockTime | None = None  # custom only, on end_date
    # The display zone. Defaults to the requester's active semester's zone,
    # else Asia/Kolkata.
    timezone: TimeZoneName | None = None
    minimum_minutes: int = Field(default=60, ge=MIN_MINIMUM, le=MAX_MINIMUM)
    time_filter: list[DailyRangeIn] = Field(default=[], max_length=MAX_FILTER_RANGES)
    # A local day in the display zone. When given, the answer carries each
    # participant's Free and Unknown time on that day, cut to the searched
    # time (Task 037b). A day outside the search gives empty lanes.
    lanes_day: date | None = None


class WindowOut(BaseModel):
    """A half-open span of UTC instants."""

    start: datetime
    end: datetime


class Participant(BaseModel):
    username: str
    display_name: str
    me: bool = False


class LaneOut(BaseModel):
    """One participant's day: Free and Unknown spans; the rest is Busy."""

    username: str
    free: list[WindowOut]
    unknown: list[WindowOut]


class SearchOut(BaseModel):
    outcome: Outcome
    # Unknown time lies somewhere in the searched time, even where it could
    # not matter: lets the page say "no qualifying window is possible"
    # rather than a plain "no match".
    unknown_present: bool
    windows: list[WindowOut]  # earliest first
    participants: list[Participant]  # everyone searched, requester first
    # Usernames of the people whose Unknown time could hold or extend a
    # window (D7). Never why.
    unknown_participants: list[str]
    # Where that Unknown time lies, unnamed, for calendar shading.
    unknown_spans: list[WindowOut]
    searched: WindowOut  # the exact instants searched, after cutting at now
    timezone: str
    minimum_minutes: int
    time_filter: list[DailyRangeIn]
    generated_at: datetime
    lanes_day: date | None = None
    lanes: list[LaneOut] = []  # in participant order; empty without lanes_day


class PersonOption(BaseModel):
    """Someone the requester may search with."""

    username: str
    display_name: str
    friend: bool
    group_ids: list[uuid.UUID]


class GroupOption(BaseModel):
    id: uuid.UUID
    name: str
    # Members the requester may search with, by username, without the
    # requester (D10: people with a block either way are not offered).
    members: list[str]


class SearchPeopleOut(BaseModel):
    """Body of GET /api/v1/availability/people: what the picker offers."""

    me: Participant
    timezone: str  # the default display zone
    people: list[PersonOption]  # by display name
    groups: list[GroupOption]  # by name


# --- Free Right Now (Task 031b) ----------------------------------------------


class FreeFriendOut(BaseModel):
    """A friend known free at `observed_at`, and until when (NOW-02)."""

    username: str
    display_name: str
    free_until: datetime
    # busy: a commitment starts. coverage_end: their confirmed timetable stops
    # here, which says nothing about a commitment. horizon: free for at least
    # the 7-day look-ahead.
    reason: Literal["busy", "coverage_end", "horizon"]


class FreeNowOut(BaseModel):
    """Body of GET /api/v1/availability/now.

    Remaining time is not sent: the browser counts it from `observed_at`
    (plan D9). Friends who are Busy or Unknown are only counted.
    """

    observed_at: datetime
    friend_count: int  # friends whose schedule the caller may read
    free: list[FreeFriendOut]
    # The earliest moment any of those friends' status changes, at least a
    # minute away, or null if none changes within the look-ahead.
    next_check_at: datetime | None
