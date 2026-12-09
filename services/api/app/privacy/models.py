import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Text, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

_LEVELS = "('full', 'availability')"


class PrivacySettings(Base):
    """A person's global schedule visibility. No row means the default, full."""

    __tablename__ = "privacy_settings"
    __table_args__ = (
        CheckConstraint(
            f"default_visibility IN {_LEVELS}", name="default_visibility_valid"
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("app.profiles.user_id", ondelete="CASCADE"), primary_key=True
    )
    default_visibility: Mapped[str] = mapped_column(Text)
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
