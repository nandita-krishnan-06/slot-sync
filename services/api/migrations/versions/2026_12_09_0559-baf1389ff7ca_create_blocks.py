"""Create app.blocks: one row per person blocking another (Task 024c).

Directional rows; a block in either direction denies relationship access.

Revision ID: baf1389ff7ca
Revises: 732d4b688196
Create Date: 2026-12-09 05:59:00.605005

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "baf1389ff7ca"
down_revision: str | Sequence[str] | None = "732d4b688196"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "blocks",
        sa.Column("blocker_id", sa.Uuid(), nullable=False),
        sa.Column("blocked_id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("blocker_id <> blocked_id", name=op.f("ck_blocks_not_self")),
        sa.ForeignKeyConstraint(
            ["blocked_id"],
            ["app.profiles.user_id"],
            name=op.f("fk_blocks_blocked_id_profiles"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["blocker_id"],
            ["app.profiles.user_id"],
            name=op.f("fk_blocks_blocker_id_profiles"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("blocker_id", "blocked_id", name=op.f("pk_blocks")),
        schema="app",
    )
    op.create_index(
        op.f("ix_app_blocks_blocked_id"),
        "blocks",
        ["blocked_id"],
        unique=False,
        schema="app",
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f("ix_app_blocks_blocked_id"), table_name="blocks", schema="app")
    op.drop_table("blocks", schema="app")
