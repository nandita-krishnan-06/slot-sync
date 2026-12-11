import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Text,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

_LEVELS = "('full', 'availability')"
PHOTO_AUDIENCES = ("everyone", "friends", "no_one")
DEFAULT_PHOTO_VISIBILITY = "friends"


class PrivacySettings(Base):
    """A person's global schedule visibility and who sees their photo.

    No row means the defaults: full schedule, photo for friends (Task 033
    decision D3). Who sees the photo is separate from how much of the
    schedule anyone sees.
    """

    __tablename__ = "privacy_settings"
    __table_args__ = (
        CheckConstraint(
            f"default_visibility IN {_LEVELS}", name="default_visibility_valid"
        ),
        CheckConstraint(
            f"photo_visibility IN {PHOTO_AUDIENCES}", name="photo_visibility_valid"
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("app.profiles.user_id", ondelete="CASCADE"), primary_key=True
    )
    default_visibility: Mapped[str] = mapped_column(Text)
    photo_visibility: Mapped[str] = mapped_column(
        Text, server_default=DEFAULT_PHOTO_VISIBILITY
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class VisibilityOverride(Base):
    """The owner's visibility for one particular viewer.

    An override changes how much a viewer sees, never whether they see
    anything (decision 016). Rows outlive a friendship (Task 024 decision
    D7) because access may continue through a shared group in milestone 8.
    """

    __tablename__ = "visibility_overrides"
    __table_args__ = (
        CheckConstraint(f"visibility IN {_LEVELS}", name="visibility_valid"),
        CheckConstraint("owner_id <> viewer_id", name="not_self"),
    )

    owner_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("app.profiles.user_id", ondelete="CASCADE"), primary_key=True
    )
    viewer_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("app.profiles.user_id", ondelete="CASCADE"),
        primary_key=True,
        index=True,
    )
    visibility: Mapped[str] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class GroupVisibility(Base):
    """The owner's visibility for the members of one group they belong to.

    No row means the group inherits the owner's global default (decision
    016). Viewers who share several groups with the owner get the most
    restrictive setting among them, unless a per-person override applies.
    The row hangs off the membership, so leaving or removal deletes it.
    """

    __tablename__ = "group_visibility"
    __table_args__ = (
        CheckConstraint(f"visibility IN {_LEVELS}", name="visibility_valid"),
        ForeignKeyConstraint(
            ["group_id", "user_id"],
            ["app.group_members.group_id", "app.group_members.user_id"],
            name="fk_group_visibility_membership",
            ondelete="CASCADE",
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    group_id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, index=True)
    visibility: Mapped[str] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
