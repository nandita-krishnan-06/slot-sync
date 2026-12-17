import uuid

from sqlalchemy import ARRAY, Text, Uuid, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class University(Base):
    """Reference list of universities offered during onboarding.

    Seeded and changed only by Alembic data migrations. The runtime role
    (slotsync_app) can read but not write this table. Ids are fixed in the
    seed so later list updates never break existing profiles.
    """

    __tablename__ = "universities"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    name: Mapped[str] = mapped_column(Text, unique=True)
    city: Mapped[str | None] = mapped_column(Text)
    state: Mapped[str | None] = mapped_column(Text)
    # Short forms people search by ("VIT", "IIT Bombay"), Task 036a.
    aliases: Mapped[list[str]] = mapped_column(
        ARRAY(Text), server_default=text("'{}'::text[]")
    )
