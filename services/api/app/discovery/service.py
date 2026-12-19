"""Common availability search (Task 030b).

One search, in order:
1. Validate the request and read the inputs that need no database.
2. Start a read-only REPEATABLE READ transaction, so the access checks and
   the schedule facts all come from one snapshot (plan decision D3). A
   friendship ended between the two steps cannot mix two moments.
3. Resolve the usernames and decide access for everyone at once
   (`decide_many`). If anyone picked is unknown, unrelated or blocked in
   either direction, refuse the whole search with one code for every
   reason: results for fewer people than were picked are never returned
   (AC-05, AC-16).
4. Load everyone's facts and run the engine.

Only usernames, display names, windows and outcomes leave this module.
"""

import uuid
from collections import defaultdict
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import and_, or_, select, text
from sqlalchemy.orm import Session, aliased

from app.availability.intervals import Interval
from app.availability.load import load_person_facts
from app.availability.localtime import wall_to_instant, zone
from app.availability.model import PersonFacts, Status
from app.availability.search import SearchRequest, find_windows
from app.availability.timeline import person_timeline
from app.discovery.query import (
    QueryError,
    RangeSpec,
    minimum_duration,
    search_window,
    time_filter,
)
from app.discovery.schemas import (
    DailyRangeIn,
    GroupOption,
    LaneOut,
    Participant,
    PersonOption,
    SearchIn,
    SearchOut,
    SearchPeopleOut,
    WindowOut,
)
from app.groups.models import Group, GroupMember
from app.privacy.service import decide_many
from app.profiles.models import Profile
from app.relationships.models import ACCEPTED, Friendship
from app.relationships.service import error
from app.timetable.models import DEFAULT_TIMEZONE, Semester
from app.timetable.rules import format_hhmm, parse_hhmm


def now_utc() -> datetime:
    return datetime.now(UTC)


def _snapshot(db: Session) -> None:
    """Begin a read-only transaction that sees one moment throughout.

    The request's session may already be in a transaction (loading the
    caller's profile), and PostgreSQL only accepts SET TRANSACTION as a
    transaction's first statement, so end that one first. It wrote nothing.
    """
    db.rollback()
    db.execute(text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY"))


def display_zone(db: Session, me: uuid.UUID) -> str:
    """The active semester's zone, else the default for Indian universities."""
    zone_name = db.scalar(
        select(Semester.timezone).where(
            Semester.user_id == me, Semester.ended_at.is_(None)
        )
    )
    return zone_name or DEFAULT_TIMEZONE


def _refuse(code: str):
    return error(422, code)


def search(db: Session, me: Profile, body: SearchIn, now: datetime) -> SearchOut:
    if not body.people and not body.include_me:
        raise _refuse("empty_selection")
    try:
        minimum = minimum_duration(body.minimum_minutes)
        ranges = [(parse_hhmm(r.start), parse_hhmm(r.end)) for r in body.time_filter]
        custom = body.preset == "custom"
        spec = RangeSpec(
            preset=body.preset,
            start_date=body.start_date if custom else None,
            end_date=body.end_date if custom else None,
            start_minute=parse_hhmm(body.start_time)
            if custom and body.start_time
            else 0,
            end_minute=parse_hhmm(body.end_time) if custom and body.end_time else 1440,
        )
    except QueryError as refused:
        raise _refuse(refused.code) from None

    _snapshot(db)
    zone_name = body.timezone or display_zone(db, me.user_id)
    try:
        window = search_window(spec, zone_name, now)
        constraint = time_filter(ranges, zone_name)
    except QueryError as refused:
        raise _refuse(refused.code) from None

    # Usernames are matched case-insensitively and merged (AC-14). Each
    # one that does not resolve to someone the caller may see is reported
    # as sent, once, without saying why.
    wanted: dict[str, str] = {}
    for sent in body.people:
        wanted.setdefault(sent.strip().lower(), sent)
    profiles = {
        p.username: p
        for p in db.scalars(select(Profile).where(Profile.username.in_(wanted)))
    }
    decisions = decide_many(db, [p.user_id for p in profiles.values()], me.user_id)
    unavailable = [
        sent
        for key, sent in wanted.items()
        if key not in profiles or not decisions[profiles[key].user_id].allowed
    ]
    if unavailable:
        raise error_with_people(unavailable)

    selected: dict[uuid.UUID, Profile] = {p.user_id: p for p in profiles.values()}
    if body.include_me:
        selected[me.user_id] = me

    loaded = load_person_facts(db, selected.keys(), window)
    # Someone with no semester at all has no facts: Unknown throughout.
    # Never leave them out of the calculation (AC-15, decision 003).
    facts = {user_id: loaded.get(user_id, PersonFacts((), ())) for user_id in selected}
    result = find_windows(facts, SearchRequest(window, minimum, constraint))
    # The snapshot ends when the request's session closes.

    participants = sorted(
        selected.values(),
        key=lambda p: (p.user_id != me.user_id, p.display_name.casefold(), p.username),
    )
    lanes: list[LaneOut] = []
    if body.lanes_day is not None:
        tz = zone(zone_name)
        start = max(wall_to_instant(body.lanes_day, 0, tz), window.start)
        end = min(
            wall_to_instant(body.lanes_day + timedelta(days=1), 0, tz), window.end
        )
        part = Interval(start, end) if start < end else None
        for p in participants:
            segments = person_timeline(facts[p.user_id], part) if part else []
            lanes.append(
                LaneOut(
                    username=p.username,
                    free=[
                        WindowOut(start=s.interval.start, end=s.interval.end)
                        for s in segments
                        if s.status is Status.FREE
                    ],
                    unknown=[
                        WindowOut(start=s.interval.start, end=s.interval.end)
                        for s in segments
                        if s.status is Status.UNKNOWN
                    ],
                )
            )
    return SearchOut(
        outcome=result.outcome.value,
        unknown_present=result.unknown_present,
        windows=[WindowOut(start=w.start, end=w.end) for w in result.windows],
        participants=[
            Participant(
                username=p.username,
                display_name=p.display_name,
                me=p.user_id == me.user_id,
            )
            for p in participants
        ],
        unknown_participants=sorted(
            selected[user_id].username for user_id in result.unknown_participants
        ),
        unknown_spans=[
            WindowOut(start=s.start, end=s.end) for s in result.unknown_spans
        ],
        searched=WindowOut(start=window.start, end=window.end),
        timezone=zone_name,
        minimum_minutes=body.minimum_minutes,
        time_filter=[
            DailyRangeIn(start=format_hhmm(start), end=format_hhmm(end))
            for start, end in ranges
        ],
        generated_at=now,
        lanes_day=body.lanes_day,
        lanes=lanes,
    )


def error_with_people(usernames: list[str]) -> HTTPException:
    return HTTPException(
        status_code=403,
        detail={"code": "participants_unavailable", "usernames": usernames},
    )


def people(db: Session, me: Profile) -> SearchPeopleOut:
    """Everyone the caller may search with, and their groups (D10)."""
    friends = {
        high if low == me.user_id else low
        for low, high in db.execute(
            select(Friendship.user_low_id, Friendship.user_high_id).where(
                Friendship.status == ACCEPTED,
                or_(
                    Friendship.user_low_id == me.user_id,
                    Friendship.user_high_id == me.user_id,
                ),
            )
        )
    }
    mine = aliased(GroupMember)
    theirs = aliased(GroupMember)
    groups = {
        group.id: group
        for group in db.scalars(
            select(Group).join(
                mine, and_(mine.group_id == Group.id, mine.user_id == me.user_id)
            )
        )
    }
    group_members: dict[uuid.UUID, list[uuid.UUID]] = defaultdict(list)
    for group_id, user_id in db.execute(
        select(theirs.group_id, theirs.user_id).where(
            theirs.group_id.in_(groups), theirs.user_id != me.user_id
        )
    ):
        group_members[group_id].append(user_id)

    candidates = friends | {u for members in group_members.values() for u in members}
    decisions = decide_many(db, candidates, me.user_id)
    allowed = {user_id for user_id, d in decisions.items() if d.allowed}
    profiles = {
        p.user_id: p
        for p in db.scalars(select(Profile).where(Profile.user_id.in_(allowed)))
    }
    groups_of: dict[uuid.UUID, list[uuid.UUID]] = defaultdict(list)
    for group_id in sorted(groups, key=lambda g: (groups[g].name.casefold(), str(g))):
        for user_id in group_members[group_id]:
            if user_id in profiles:
                groups_of[user_id].append(group_id)

    def by_name(p: Profile):
        return (p.display_name.casefold(), p.username)

    return SearchPeopleOut(
        me=Participant(username=me.username, display_name=me.display_name, me=True),
        timezone=display_zone(db, me.user_id),
        people=[
            PersonOption(
                username=p.username,
                display_name=p.display_name,
                friend=p.user_id in friends,
                group_ids=groups_of[p.user_id],
            )
            for p in sorted(profiles.values(), key=by_name)
        ],
        groups=[
            GroupOption(
                id=group.id,
                name=group.name,
                members=[
                    profiles[u].username
                    for u in sorted(
                        (u for u in group_members[group.id] if u in profiles),
                        key=lambda u: by_name(profiles[u]),
                    )
                ],
            )
            for group in sorted(
                groups.values(), key=lambda g: (g.name.casefold(), str(g.id))
            )
        ],
    )
