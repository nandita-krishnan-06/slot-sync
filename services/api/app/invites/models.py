import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Text,
    Uuid,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

GROUP = "group"
PERSONAL = "personal"


class Invite(Base):
    """An invitation link: a random token that lets a signed-in person ask in.

    A token is a request to join, never access by itself. Acceptance always
    needs a signed-in account with a profile, and the server re-checks
    revocation, expiry and remaining uses at that moment, under a row lock
    (INV-01). Group links (kind "group") belong to one group; personal links
    (kind "personal", Task 025d) belong to one person.

    `uses` counts only memberships the link created, so retries and existing
    members cost nothing (Task 025 decision D4). Rows are kept after
    revocation or expiry so the owner can see what happened; the token is
    never reused.
    """

    __tablename__ = "invites"
    __table_args__ = (
        CheckConstraint(f"kind IN ('{GROUP}', '{PERSONAL}')", name="kind_valid"),
        CheckConstraint(
            f"(kind = '{GROUP}') = (group_id IS NOT NULL)", name="group_matches_kind"
        ),
        CheckConstraint("token ~ '^[A-Za-z0-9_-]{22}$'", name="token_format"),
        CheckConstraint("max_uses IS NULL OR max_uses > 0", name="max_uses_positive"),
        CheckConstraint(
            "uses >= 0 AND (max_uses IS NULL OR uses <= max_uses)",
            name="uses_within_limit",
        ),
        # One current personal link per person: making a new one revokes the
        # old one in the same transaction.
        Index(
            "uq_invites_one_personal_link",
            "created_by",
            unique=True,
            postgresql_where=text(f"kind = '{PERSONAL}' AND revoked_at IS NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid, primary_key=True, server_default=text("gen_random_uuid()")
    )
    token: Mapped[str] = mapped_column(Text, unique=True)
    kind: Mapped[str] = mapped_column(Text)
    group_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("app.groups.id", ondelete="CASCADE"), index=True
    )
    created_by: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("app.profiles.user_id", ondelete="CASCADE"), index=True
    )
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    max_uses: Mapped[int | None] = mapped_column(Integer)
    uses: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
