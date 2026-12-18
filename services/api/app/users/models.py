import uuid
from datetime import datetime

from sqlalchemy import DateTime, Text, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class User(Base):
    """One row per Supabase Auth account that has used the API.

    `id` equals the verified token's `sub`. There is no foreign key to
    auth.users (Supabase does not allow one from a custom role's table).
    Instead a trigger installed by db/bootstrap/roles.sql deletes this row,
    and later everything that references it, when the auth account is
    deleted (decision D2).
    """

    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    # SHA-256 of the lower-cased email from the last verified token, for
    # "no account uses this email" at sign-in (app/accounts/lookup.py).
    email_hash: Mapped[str | None] = mapped_column(Text, index=True)


class DeletedAccount(Base):
    """An account deleted in the last day (Task 039).

    Written only by the `remember_deleted_account` trigger on app.users. The
    API refuses to recreate these ids, because an access token issued before
    the deletion keeps verifying until it expires.
    """

    __tablename__ = "deleted_accounts"

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    deleted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )
