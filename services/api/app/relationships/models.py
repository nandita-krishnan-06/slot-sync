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

PENDING = "pending"
ACCEPTED = "accepted"


class Friendship(Base):
    """One row per pair of people: a pending request or an accepted friendship.

    The pair is stored once, in canonical order (user_low_id < user_high_id),
    so the primary key makes duplicate or crossed requests impossible: of two
    simultaneous inserts for the same pair, exactly one succeeds. Declining,
    cancelling and removing delete the row, so no rejection history is kept
    (Task 024 decision D3).

    Both ends reference app.profiles, so only people who finished onboarding
    can appear here, and deleting an account removes its rows.
    """

    __tablename__ = "friendships"
    __table_args__ = (
        CheckConstraint("user_low_id < user_high_id", name="canonical_order"),
        CheckConstraint(
            "requester_id IN (user_low_id, user_high_id)", name="requester_in_pair"
        ),
        CheckConstraint(f"status IN ('{PENDING}', '{ACCEPTED}')", name="status_valid"),
        CheckConstraint(
            f"(status = '{ACCEPTED}') = (accepted_at IS NOT NULL)",
            name="accepted_at_matches_status",
        ),
        # Counts a person's waiting outgoing requests for the pending limit.
        Index(
            "ix_friendships_pending_requester",
            "requester_id",
            postgresql_where=text(f"status = '{PENDING}'"),
        ),
    )

    user_low_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("app.profiles.user_id", ondelete="CASCADE"), primary_key=True
    )
    user_high_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("app.profiles.user_id", ondelete="CASCADE"),
        primary_key=True,
        index=True,
    )
    requester_id: Mapped[uuid.UUID] = mapped_column(Uuid)
    status: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Block(Base):
    """One person blocking another. Directional: each side has its own row.

    Any block between two people, in either direction, denies all
    relationship access between them (PRIV-01). Blocking also deletes their
    friendship or pending request (Task 024 decision D6), and unblocking
    restores nothing.
    """

    __tablename__ = "blocks"
    __table_args__ = (CheckConstraint("blocker_id <> blocked_id", name="not_self"),)

    blocker_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("app.profiles.user_id", ondelete="CASCADE"), primary_key=True
    )
    blocked_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("app.profiles.user_id", ondelete="CASCADE"),
        primary_key=True,
        index=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


def ordered_pair(a: uuid.UUID, b: uuid.UUID) -> tuple[uuid.UUID, uuid.UUID]:
    """The (low, high) order PostgreSQL uses for uuid, which compares bytes."""
    return (a, b) if a.bytes < b.bytes else (b, a)
