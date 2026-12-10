"""Semesters and their recurring weekly classes (Task 026, milestone 9).

A recurring class is a rule in wall-clock time, not a list of moments:
"every Monday 09:00 to 10:00 in Asia/Kolkata". It is stored as an ISO weekday
and minutes since local midnight, and the semester holds the IANA time zone
that gives those times meaning. Turning rules into instants is the
availability engine's job (milestone 11), so nothing here stores UTC times.
"""

import uuid
from datetime import date, datetime

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    Text,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ExcludeConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.profiles.models import _trimmed_length

DEFAULT_TIMEZONE = "Asia/Kolkata"
MINUTES_PER_DAY = 1440


def _label(column: str, high: int) -> str:
    """Trimmed, 1..high characters, NFC, no control characters (as profiles)."""
    return (
        _trimmed_length(column, 1, high)
        + f" AND {column} !~ '[[:cntrl:]]' AND {column} IS NFC NORMALIZED"
    )


class Semester(Base):
    """One academic semester, named by its number: year-term, such as 2-1.

    There are no dates (owner decision, 9 December 2026). A semester starts
    when it is created and is active until its owner ends it or starts the
    next one, which sets `ended_at`. The partial unique index lets each
    person have at most one active semester, so the database settles two
    simultaneous "start semester" requests.

    Readiness (TT-03) is a revision counter. Every availability-affecting
    change increases `revision`; confirming records which revision the owner
    declared complete. The timetable is ready exactly when
    `confirmed_revision = revision`, so an edit cannot forget to invalidate
    readiness: changing the timetable is what moves the number.

    `version` increases on every saved change, including subject and
    classroom edits that keep `revision` (and readiness). Writes send the
    version they started from, so a stale browser tab gets 409 instead of
    silently overwriting newer edits (optimistic concurrency).
    """

    __tablename__ = "semesters"
    __table_args__ = (
        CheckConstraint("year BETWEEN 1 AND 6", name="year_range"),
        CheckConstraint("term BETWEEN 1 AND 3", name="term_range"),
        # Shape only. The API checks the name against the tz database, which
        # PostgreSQL cannot do in an immutable CHECK.
        CheckConstraint(
            "timezone ~ '^[A-Za-z][A-Za-z0-9_+/-]{0,63}$'", name="timezone_shape"
        ),
        CheckConstraint(
            "ended_at IS NULL OR ended_at >= started_at", name="ends_after_start"
        ),
        CheckConstraint("revision >= 0", name="revision_non_negative"),
        CheckConstraint("version >= revision", name="version_covers_revision"),
        CheckConstraint(
            "confirmed_revision BETWEEN 0 AND revision", name="confirmed_revision_range"
        ),
        CheckConstraint(
            "(confirmed_revision IS NULL) = (confirmed_at IS NULL)",
            name="confirmation_complete",
        ),
        UniqueConstraint("user_id", "year", "term", name="uq_semesters_user_number"),
        Index(
            "uq_semesters_one_active",
            "user_id",
            unique=True,
            postgresql_where=text("ended_at IS NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid, primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("app.profiles.user_id", ondelete="CASCADE")
    )
    year: Mapped[int] = mapped_column(SmallInteger)
    term: Mapped[int] = mapped_column(SmallInteger)
    timezone: Mapped[str] = mapped_column(
        Text, server_default=text(f"'{DEFAULT_TIMEZONE}'")
    )
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revision: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    version: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    confirmed_revision: Mapped[int | None] = mapped_column(Integer)
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class TimetableClass(Base):
    """One weekly class: ISO weekday, local start and end, subject, classroom.

    Times are minutes since local midnight, half-open [start, end), so a
    class from 10:00 to 11:00 ends where an 11:00 class begins without
    overlapping (AC-12). A class never crosses midnight; it may end at 24:00
    (1440). The exclusion constraint refuses two overlapping classes in one
    semester by placing each class on a single week-long number line
    (weekday * 1440 + minute) and forbidding intersecting ranges. It needs
    the btree_gist extension for the plain equality on semester_id.

    Ids are kept across saves when a class is edited, so date-specific
    cancellations (milestone 12) can refer to a class.
    """

    __tablename__ = "timetable_classes"
    __table_args__ = (
        CheckConstraint("weekday BETWEEN 1 AND 7", name="weekday_range"),
        CheckConstraint(
            f"start_minute >= 0 AND start_minute < end_minute "
            f"AND end_minute <= {MINUTES_PER_DAY}",
            name="minutes_valid",
        ),
        CheckConstraint(_label("subject", 80), name="subject_valid"),
        CheckConstraint(_label("classroom", 60), name="classroom_valid"),
        ExcludeConstraint(
            ("semester_id", "="),
            (
                text(
                    f"int4range(weekday * {MINUTES_PER_DAY} + start_minute, "
                    f"weekday * {MINUTES_PER_DAY} + end_minute)"
                ),
                "&&",
            ),
            name="ex_timetable_classes_no_overlap",
            using="gist",
            # Checked per statement unless a transaction defers it. Saving a
            # week defers it, so two classes can swap times in one save.
            deferrable=True,
            initially="IMMEDIATE",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid, primary_key=True, server_default=text("gen_random_uuid()")
    )
    semester_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("app.semesters.id", ondelete="CASCADE")
    )
    weekday: Mapped[int] = mapped_column(SmallInteger)
    start_minute: Mapped[int] = mapped_column(SmallInteger)
    end_minute: Mapped[int] = mapped_column(SmallInteger)
    subject: Mapped[str] = mapped_column(Text)
    classroom: Mapped[str | None] = mapped_column(Text)


MAX_HOLIDAY_DAYS = 60


class ClassCancellation(Base):
    """One weekly class that does not meet on one local date (TT-04, 015).

    The weekly rule is untouched: the cancellation names the class by id and
    the date in the semester's zone, so renaming or retiming the class on the
    same weekday keeps it. Deleting the class deletes its cancellations, and
    the week save deletes them when the class moves to another weekday
    (Task 029 decision D7). The API checks that the date falls on the class's
    weekday and inside the semester; the primary key makes a repeat harmless.
    Cancellations never change readiness (046).
    """

    __tablename__ = "class_cancellations"

    class_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("app.timetable_classes.id", ondelete="CASCADE"),
        primary_key=True,
    )
    local_date: Mapped[date] = mapped_column(Date, primary_key=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class AcademicHoliday(Base):
    """A personal academic holiday: inclusive local dates with no regular
    classes (TT-04, Task 029 decision D8).

    It belongs to a semester, whose zone gives the dates meaning. It removes
    regular classes only, never exams or private blocks, and keeps coverage,
    so a holiday on a confirmed week is free time. The label is for the
    owner alone; nothing shares it.
    """

    __tablename__ = "academic_holidays"
    __table_args__ = (
        CheckConstraint(
            f"last_day >= first_day AND last_day - first_day < {MAX_HOLIDAY_DAYS}",
            name="days_valid",
        ),
        CheckConstraint(_label("label", 80), name="label_valid"),
        Index("ix_academic_holidays_semester", "semester_id", "first_day"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid, primary_key=True, server_default=text("gen_random_uuid()")
    )
    semester_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("app.semesters.id", ondelete="CASCADE")
    )
    first_day: Mapped[date] = mapped_column(Date)
    last_day: Mapped[date] = mapped_column(Date)
    label: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


# Local dates become a number line of minutes counted from this day, so an
# exclusion constraint can compare wall-clock spans across midnight with
# plain integer ranges (as the week does with weekday * 1440 + minute).
WALL_EPOCH = "DATE '2000-01-01'"
MAX_EXAM_PERIOD_DAYS = 60


def _wall(day: str, minute: str) -> str:
    return f"(({day} - {WALL_EPOCH})::bigint * {MINUTES_PER_DAY} + {minute})"


class ExamPeriod(Base):
    """An exam period of a semester, with its own exam timetable and readiness.

    It runs from `start_date` at `start_minute` to `end_date` at `end_minute`,
    wall-clock time in the semester's zone, half-open; an end of 24:00 (1440)
    closes the last day (Task 029 decisions D2, D3). Inside it, exams replace
    regular classes whether or not they are confirmed (D4). A semester has at
    most 4 periods (API) that never overlap (exclusion constraint).

    Readiness works like a semester's (074, D5): `revision` rises on every
    availability-affecting change (an exam added, removed or moved, the
    period's boundaries, the semester's zone), `confirmed_revision` records
    what the owner confirmed, and `version` counts every saved change for
    optimistic concurrency.
    """

    __tablename__ = "exam_periods"
    __table_args__ = (
        CheckConstraint(
            f"start_minute >= 0 AND start_minute < {MINUTES_PER_DAY}",
            name="start_minute_range",
        ),
        CheckConstraint(
            f"end_minute >= 0 AND end_minute <= {MINUTES_PER_DAY}",
            name="end_minute_range",
        ),
        CheckConstraint(
            f"{_wall('end_date', 'end_minute')} > {_wall('start_date', 'start_minute')}"
            f" AND end_date - start_date <= {MAX_EXAM_PERIOD_DAYS}",
            name="span_valid",
        ),
        CheckConstraint("revision >= 0", name="revision_non_negative"),
        CheckConstraint("version >= revision", name="version_covers_revision"),
        CheckConstraint(
            "confirmed_revision BETWEEN 0 AND revision", name="confirmed_revision_range"
        ),
        CheckConstraint(
            "(confirmed_revision IS NULL) = (confirmed_at IS NULL)",
            name="confirmation_complete",
        ),
        ExcludeConstraint(
            ("semester_id", "="),
            (
                text(
                    f"int8range({_wall('start_date', 'start_minute')}, "
                    f"{_wall('end_date', 'end_minute')})"
                ),
                "&&",
            ),
            name="ex_exam_periods_no_overlap",
            using="gist",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid, primary_key=True, server_default=text("gen_random_uuid()")
    )
    semester_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("app.semesters.id", ondelete="CASCADE")
    )
    start_date: Mapped[date] = mapped_column(Date)
    start_minute: Mapped[int] = mapped_column(SmallInteger)
    end_date: Mapped[date] = mapped_column(Date)
    end_minute: Mapped[int] = mapped_column(SmallInteger)
    revision: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    version: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    confirmed_revision: Mapped[int | None] = mapped_column(Integer)
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Exam(Base):
    """One exam: a local date, half-open local minutes, subject and room.

    Like a class it never crosses midnight and may end at 24:00. Exams of a
    period never overlap; the constraint is deferrable so one save can swap
    two exams while keeping their ids. The API keeps every exam inside its
    period (Task 029 decision D6).
    """

    __tablename__ = "exams"
    __table_args__ = (
        CheckConstraint(
            f"start_minute >= 0 AND start_minute < end_minute "
            f"AND end_minute <= {MINUTES_PER_DAY}",
            name="minutes_valid",
        ),
        CheckConstraint(_label("subject", 80), name="subject_valid"),
        CheckConstraint(_label("room", 60), name="room_valid"),
        ExcludeConstraint(
            ("period_id", "="),
            (
                text(
                    f"int8range({_wall('local_date', 'start_minute')}, "
                    f"{_wall('local_date', 'end_minute')})"
                ),
                "&&",
            ),
            name="ex_exams_no_overlap",
            using="gist",
            deferrable=True,
            initially="IMMEDIATE",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid, primary_key=True, server_default=text("gen_random_uuid()")
    )
    period_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("app.exam_periods.id", ondelete="CASCADE")
    )
    local_date: Mapped[date] = mapped_column(Date)
    start_minute: Mapped[int] = mapped_column(SmallInteger)
    end_minute: Mapped[int] = mapped_column(SmallInteger)
    subject: Mapped[str] = mapped_column(Text)
    room: Mapped[str | None] = mapped_column(Text)
