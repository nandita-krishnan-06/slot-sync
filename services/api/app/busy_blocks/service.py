"""Private busy blocks: the owner's own commitments (Task 029d; TT-05).

Every function here acts for the authenticated owner only. A block id that
belongs to someone else gets the same 404 as one that does not exist, so
ids reveal nothing (Task 029 decision D10). Nothing here logs a label, and
errors carry fixed codes, never the submitted text.
"""

import uuid
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.busy_blocks.models import MAX_BLOCK_DAYS, BusyBlock
from app.busy_blocks.schemas import BusyBlockIn, BusyBlockOut
from app.profiles.models import Profile
from app.timetable.models import DEFAULT_TIMEZONE, Semester
from app.timetable.rules import format_hhmm, parse_hhmm
from app.timetable.service import error

MAX_BLOCKS = 500  # per person (Task 029 decision D9)
MAX_DAYS_AWAY = 366  # how far from today a block may start or end


def _reading(day: date, minute: int, tz: ZoneInfo, *, latest: bool) -> datetime:
    """The instant of a local time. A skipped or repeated time has two
    readings; the start takes the earliest and the end the latest, so a
    block never shrinks (decision 083, Task 029 D9)."""
    naive = datetime.combine(day, time()) + timedelta(minutes=minute)
    readings = [naive.replace(tzinfo=tz, fold=f).astimezone(UTC) for f in (0, 1)]
    return max(readings) if latest else min(readings)


def _local(instant: datetime, tz: ZoneInfo) -> tuple[date, str]:
    local = instant.astimezone(tz)
    return local.date(), format_hhmm(local.hour * 60 + local.minute)


def _out(row: BusyBlock) -> BusyBlockOut:
    tz = ZoneInfo(row.timezone)
    start_date, start = _local(row.starts_at, tz)
    end_date, end = _local(row.ends_at, tz)
    return BusyBlockOut(
        id=row.id,
        start_date=start_date,
        start=start,
        end_date=end_date,
        end=end,
        timezone=row.timezone,
        starts_at=row.starts_at,
        ends_at=row.ends_at,
        label=row.label,
    )


def _zone(db: Session, me: uuid.UUID, body: BusyBlockIn) -> str:
    if body.timezone is not None:
        return body.timezone
    active = db.scalar(
        select(Semester.timezone).where(
            Semester.user_id == me, Semester.ended_at.is_(None)
        )
    )
    return active or DEFAULT_TIMEZONE


def _span(db: Session, body: BusyBlockIn, zone: str) -> tuple[datetime, datetime]:
    tz = ZoneInfo(zone)
    starts_at = _reading(body.start_date, parse_hhmm(body.start), tz, latest=False)
    ends_at = _reading(body.end_date, parse_hhmm(body.end), tz, latest=True)
    if ends_at - starts_at > timedelta(days=MAX_BLOCK_DAYS):
        raise error(422, "block_too_long")
    today = db.scalar(select(func.now())).astimezone(tz).date()
    if body.start_date < today - timedelta(days=MAX_DAYS_AWAY):
        raise error(422, "date_too_far_back")
    if body.end_date > today + timedelta(days=MAX_DAYS_AWAY):
        raise error(422, "date_too_far_ahead")
    return starts_at, ends_at


def _lock_person(db: Session, me: uuid.UUID) -> None:
    # Serialises one person's block writes so the limit holds.
    db.execute(
        select(Profile.user_id)
        .where(Profile.user_id == me)
        .with_for_update(key_share=True)
    )


def _owned(db: Session, me: uuid.UUID, block_id: uuid.UUID) -> BusyBlock:
    row = db.scalar(
        select(BusyBlock).where(BusyBlock.id == block_id, BusyBlock.user_id == me)
    )
    if row is None:
        raise error(404, "busy_block_not_found")
    return row


def list_blocks(db: Session, me: uuid.UUID) -> list[BusyBlockOut]:
    rows = db.scalars(
        select(BusyBlock)
        .where(BusyBlock.user_id == me)
        .order_by(BusyBlock.starts_at, BusyBlock.id)
    )
    return [_out(row) for row in rows]


def add_block(db: Session, me: uuid.UUID, body: BusyBlockIn) -> BusyBlockOut:
    zone = _zone(db, me, body)
    starts_at, ends_at = _span(db, body, zone)
    _lock_person(db, me)
    count = db.scalar(
        select(func.count()).select_from(BusyBlock).where(BusyBlock.user_id == me)
    )
    if count >= MAX_BLOCKS:
        raise error(409, "too_many_busy_blocks")
    row = BusyBlock(
        user_id=me,
        starts_at=starts_at,
        ends_at=ends_at,
        timezone=zone,
        label=body.label,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _out(row)


def replace_block(
    db: Session, me: uuid.UUID, block_id: uuid.UUID, body: BusyBlockIn
) -> BusyBlockOut:
    row = _owned(db, me, block_id)
    zone = _zone(db, me, body)
    row.starts_at, row.ends_at = _span(db, body, zone)
    row.timezone, row.label = zone, body.label
    row.updated_at = func.now()
    db.commit()
    db.refresh(row)
    return _out(row)


def delete_block(db: Session, me: uuid.UUID, block_id: uuid.UUID) -> None:
    db.delete(_owned(db, me, block_id))
    db.commit()
