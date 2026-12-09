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
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.profiles.models import _trimmed_length


class Group(Base):
    """A private, invitation-only group (REL-02).

    `owner_id` is the current owner (REL-03). The composite foreign key to
    group_members guarantees in the database that the owner is always a
    member. It is checked at commit (DEFERRABLE INITIALLY DEFERRED), so a
    transaction can create the group and its first membership in either
    order, or transfer ownership and then remove the old owner.
    """

    __tablename__ = "groups"
    __table_args__ = (
        CheckConstraint(
            _trimmed_length("name", 1, 60)
            + " AND name !~ '[[:cntrl:]]' AND name IS NFC NORMALIZED",
            name="name_valid",
        ),
        ForeignKeyConstraint(
            ["id", "owner_id"],
            ["app.group_members.group_id", "app.group_members.user_id"],
            name="fk_groups_owner_is_member",
            deferrable=True,
            initially="DEFERRED",
            use_alter=True,
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid, primary_key=True, server_default=text("gen_random_uuid()")
    )
    name: Mapped[str] = mapped_column(Text)
    owner_id: Mapped[uuid.UUID] = mapped_column(Uuid, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class GroupMember(Base):
    """One person's membership of one group.

    The primary key makes a duplicate membership impossible, so a retried
    join can never add someone twice. Membership never creates a friendship
    (REL-02). Leaving or removal deletes the row, which ends every access
    the group provided (REL-04).
    """

    __tablename__ = "group_members"

    group_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("app.groups.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("app.profiles.user_id", ondelete="CASCADE"),
        primary_key=True,
        index=True,
    )
    joined_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
