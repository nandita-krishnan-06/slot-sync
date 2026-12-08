import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    SmallInteger,
    Text,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

# Lowercase ASCII, 3 to 24 characters, starting with a letter. The API
# lowercases input before saving; this constraint is the last line of defence.
USERNAME_PATTERN = "^[a-z][a-z0-9_]{2,23}$"


def _trimmed_length(column: str, low: int, high: int) -> str:
    return (
        f"{column} = btrim({column}) AND char_length({column}) BETWEEN {low} AND {high}"
    )


class Profile(Base):
    """A user's profile. The row exists only once required setup is complete.

    Required fields are NOT NULL, so the database itself guarantees that a
    profile is never half finished. The username is permanent: the API never
    changes it, and it becomes free again only when the account (and with it
    this row) is deleted.
    """

    __tablename__ = "profiles"
    __table_args__ = (
        CheckConstraint(f"username ~ '{USERNAME_PATTERN}'", name="username_format"),
        CheckConstraint(
            _trimmed_length("display_name", 1, 60)
            + " AND display_name !~ '[[:cntrl:]]' AND display_name IS NFC NORMALIZED",
            name="display_name_valid",
        ),
        CheckConstraint(
            "num_nonnulls(university_id, custom_university) = 1",
            name="one_university",
        ),
        CheckConstraint(
            _trimmed_length("custom_university", 2, 120), name="custom_university_valid"
        ),
        CheckConstraint(_trimmed_length("degree", 1, 80), name="degree_valid"),
        CheckConstraint(_trimmed_length("department", 1, 80), name="department_valid"),
        CheckConstraint(
            "graduation_year BETWEEN 2000 AND 2100", name="graduation_year_range"
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("app.users.id", ondelete="CASCADE"), primary_key=True
    )
    display_name: Mapped[str] = mapped_column(Text)
    username: Mapped[str] = mapped_column(Text, unique=True)
    university_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("app.universities.id", ondelete="RESTRICT"), index=True
    )
    custom_university: Mapped[str | None] = mapped_column(Text)
    degree: Mapped[str | None] = mapped_column(Text)
    department: Mapped[str | None] = mapped_column(Text)
    graduation_year: Mapped[int | None] = mapped_column(SmallInteger)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
