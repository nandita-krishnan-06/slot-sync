import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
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

FRIEND_REQUEST_RECEIVED = "friend_request_received"
FRIEND_REQUEST_ACCEPTED = "friend_request_accepted"
GROUP_MEMBER_REMOVED = "group_member_removed"
GROUP_OWNERSHIP_RECEIVED = "group_ownership_received"
GROUP_DELETED = "group_deleted"

EVENT_TYPES = (
    FRIEND_REQUEST_RECEIVED,
    FRIEND_REQUEST_ACCEPTED,
    GROUP_MEMBER_REMOVED,
    GROUP_OWNERSHIP_RECEIVED,
    GROUP_DELETED,
)
_TYPE_LIST = ", ".join(f"'{event}'" for event in EVENT_TYPES)
_FRIEND_TYPES = f"'{FRIEND_REQUEST_RECEIVED}', '{FRIEND_REQUEST_ACCEPTED}'"


class Notification(Base):
    """One in-app notification for one person (Task 032, plan D2 to D8).

    A row holds references, never text or schedule data: the actor and the
    group are looked up when the list is read, so a rename, a block or a
    deleted account shows correctly (D5, D6). The only copy is the group's
    name at the moment it was removed or deleted, which the recipient already
    knew. Group events carry no actor, so removal never names who removed you.

    The shape check pins which references each event type may carry. The
    actor and group references are SET NULL when their target is deleted, so
    a notification outlives a deleted account or group without pointing at
    anything.
    """

    __tablename__ = "notifications"
    __table_args__ = (
        CheckConstraint(f"event_type IN ({_TYPE_LIST})", name="event_type_valid"),
        CheckConstraint(
            "actor_id IS NULL OR actor_id <> recipient_id", name="not_to_self"
        ),
        CheckConstraint(
            f"(event_type IN ({_FRIEND_TYPES}) AND group_id IS NULL "
            "AND group_name IS NULL)"
            f" OR (event_type = '{GROUP_MEMBER_REMOVED}' AND actor_id IS NULL "
            "AND group_name IS NOT NULL)"
            f" OR (event_type = '{GROUP_OWNERSHIP_RECEIVED}' AND actor_id IS NULL "
            "AND group_name IS NULL)"
            f" OR (event_type = '{GROUP_DELETED}' AND actor_id IS NULL "
            "AND group_id IS NULL AND group_name IS NOT NULL)",
            name="shape_matches_event",
        ),
        CheckConstraint(
            "group_name IS NULL OR (group_name = btrim(group_name) "
            "AND char_length(group_name) BETWEEN 1 AND 60)",
            name="group_name_valid",
        ),
        # The list: a person's newest first, paged by (created_at, id).
        Index("ix_notifications_recipient_newest", "recipient_id", "created_at", "id"),
        # The unread count and read-all.
        Index(
            "ix_notifications_recipient_unread",
            "recipient_id",
            postgresql_where=text("read_at IS NULL"),
        ),
        # One unread request notification per sender (plan D8): asking again
        # after a cancel replaces it instead of stacking.
        Index(
            "uq_notifications_one_unread_request",
            "recipient_id",
            "actor_id",
            unique=True,
            postgresql_where=text(
                f"event_type = '{FRIEND_REQUEST_RECEIVED}' AND read_at IS NULL"
            ),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid, primary_key=True, server_default=text("gen_random_uuid()")
    )
    recipient_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("app.profiles.user_id", ondelete="CASCADE")
    )
    event_type: Mapped[str] = mapped_column(Text)
    actor_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("app.profiles.user_id", ondelete="SET NULL")
    )
    group_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("app.groups.id", ondelete="SET NULL")
    )
    group_name: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("clock_timestamp()")
    )
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class NotificationPreference(Base):
    """One switch per event type (plan D4). No row means on.

    Rows exist only for types a person changed. Turning a type off stops new
    notifications of that type and hides nothing already delivered.
    """

    __tablename__ = "notification_preferences"
    __table_args__ = (
        CheckConstraint(f"event_type IN ({_TYPE_LIST})", name="event_type_valid"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("app.profiles.user_id", ondelete="CASCADE"), primary_key=True
    )
    event_type: Mapped[str] = mapped_column(Text, primary_key=True)
    enabled: Mapped[bool] = mapped_column(Boolean)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
