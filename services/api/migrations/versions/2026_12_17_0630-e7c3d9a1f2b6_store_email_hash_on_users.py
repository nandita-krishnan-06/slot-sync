"""Store a hash of each account's email on app.users (Task 036)

Sign-in now says when no account uses an email address (owner's choice,
2026-12-17). SlotSync keeps no addresses, so app.users gets the SHA-256 of
the lower-cased address, written by GET /api/v1/me from the verified token.

Revision ID: e7c3d9a1f2b6
Revises: d4b2e1f3c8a5
Create Date: 2026-12-17 06:30:00

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "e7c3d9a1f2b6"
down_revision: str | Sequence[str] | None = "d4b2e1f3c8a5"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        "users", sa.Column("email_hash", sa.Text(), nullable=True), schema="app"
    )
    op.create_index(
        op.f("ix_app_users_email_hash"),
        "users",
        ["email_hash"],
        unique=False,
        schema="app",
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f("ix_app_users_email_hash"), table_name="users", schema="app")
    op.drop_column("users", "email_hash", schema="app")
