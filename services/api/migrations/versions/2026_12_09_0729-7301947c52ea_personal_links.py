"""One current personal invitation link per person (Task 025d).

Personal links live in app.invites with kind 'personal'. Making a new one
revokes the old one in the same transaction; this partial unique index makes
two current links for one person impossible.

Revision ID: 7301947c52ea
Revises: 01bc5b9853e7
Create Date: 2026-12-09 07:29:00

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "7301947c52ea"
down_revision: str | Sequence[str] | None = "01bc5b9853e7"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_index(
        "uq_invites_one_personal_link",
        "invites",
        ["created_by"],
        unique=True,
        schema="app",
        postgresql_where=sa.text("kind = 'personal' AND revoked_at IS NULL"),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index("uq_invites_one_personal_link", table_name="invites", schema="app")
