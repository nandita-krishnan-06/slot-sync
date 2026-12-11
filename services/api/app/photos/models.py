import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, Text, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class ProfilePhoto(Base):
    """Which file in the private photo bucket is a person's current photo.

    The image itself lives in Supabase Storage (Task 033 decision D1); this
    row is the source of truth. Deleting the profile (and so the account,
    decision 052) deletes the row, and scripts/sweep_photos.py removes files
    that no row points to. `version` grows with every upload.
    """

    __tablename__ = "profile_photos"
    __table_args__ = (
        CheckConstraint("version > 0", name="version_positive"),
        CheckConstraint(
            "object_path ~ '^[0-9a-f-]{36}/[0-9a-f]{32}\\.webp$'",
            name="object_path_format",
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("app.profiles.user_id", ondelete="CASCADE"), primary_key=True
    )
    object_path: Mapped[str] = mapped_column(Text, unique=True)
    version: Mapped[int] = mapped_column(Integer)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
