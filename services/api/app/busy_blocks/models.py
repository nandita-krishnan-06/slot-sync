"""Private personal busy blocks (Task 029d; TT-05, decision 006).

A busy block is a commitment that only its owner knows the details of: a
dentist appointment, a part-time shift, a family event. It belongs to the
person, not to a semester, and is Busy time wherever it falls, in regular
and exam periods alike (Task 029 decision D9).

It is stored as two instants, because a block is a one-off moment rather
than a wall-clock rule: changing a semester's time zone must not move a
dentist appointment (D12). `timezone` records the zone the owner entered it
in, so the owner's page can show it back the same way.

Privacy (D10): `label` is returned only by the owner's own endpoints. The
availability engine receives the two instants and nothing else.
"""

import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Text,
    Uuid,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.timetable.models import _label

MAX_BLOCK_DAYS = 31


class BusyBlock(Base):
    __tablename__ = "busy_blocks"
    __table_args__ = (
        CheckConstraint(
            f"ends_at > starts_at AND ends_at - starts_at <= interval '{MAX_BLOCK_DAYS} days'",
            name="span_valid",
        ),
        # Whole minutes, so the engine never rounds a block (Task 029 D9).
        # extract(epoch ...) is immutable; date_trunc on timestamptz is not.
        CheckConstraint(
            "mod(extract(epoch FROM starts_at), 60) = 0 "
            "AND mod(extract(epoch FROM ends_at), 60) = 0",
            name="whole_minutes",
        ),
        CheckConstraint(
            "timezone ~ '^[A-Za-z][A-Za-z0-9_+/-]{0,63}$'", name="timezone_shape"
        ),
        CheckConstraint(_label("label", 80), name="label_valid"),
        Index("ix_busy_blocks_user_starts", "user_id", "starts_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid, primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("app.profiles.user_id", ondelete="CASCADE")
    )
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    timezone: Mapped[str] = mapped_column(Text)
    label: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
