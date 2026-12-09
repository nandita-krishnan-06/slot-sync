"""Create app.friendships: one row per pair, a pending request or a friendship.

The pair is stored in canonical order (user_low_id < user_high_id) so the
primary key allows one row per pair and settles crossed or duplicate requests
(Task 024a).

Revision ID: 732d4b688196
Revises: bbcc59b9ff97
Create Date: 2026-12-09 05:10:59.423297

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "732d4b688196"
down_revision: str | Sequence[str] | None = "bbcc59b9ff97"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "friendships",
        sa.Column("user_low_id", sa.Uuid(), nullable=False),
        sa.Column("user_high_id", sa.Uuid(), nullable=False),
        sa.Column("requester_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "(status = 'accepted') = (accepted_at IS NOT NULL)",
            name=op.f("ck_friendships_accepted_at_matches_status"),
        ),
        sa.CheckConstraint(
            "status IN ('pending', 'accepted')",
            name=op.f("ck_friendships_status_valid"),
        ),
        sa.CheckConstraint(
            "requester_id IN (user_low_id, user_high_id)",
            name=op.f("ck_friendships_requester_in_pair"),
        ),
        sa.CheckConstraint(
            "user_low_id < user_high_id", name=op.f("ck_friendships_canonical_order")
        ),
        sa.ForeignKeyConstraint(
            ["user_high_id"],
            ["app.profiles.user_id"],
            name=op.f("fk_friendships_user_high_id_profiles"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_low_id"],
            ["app.profiles.user_id"],
            name=op.f("fk_friendships_user_low_id_profiles"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint(
            "user_low_id", "user_high_id", name=op.f("pk_friendships")
        ),
        schema="app",
    )
    op.create_index(
        op.f("ix_app_friendships_user_high_id"),
        "friendships",
        ["user_high_id"],
        unique=False,
        schema="app",
    )
    op.create_index(
        "ix_friendships_pending_requester",
        "friendships",
        ["requester_id"],
        unique=False,
        schema="app",
        postgresql_where=sa.text("status = 'pending'"),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(
        "ix_friendships_pending_requester",
        table_name="friendships",
        schema="app",
        postgresql_where=sa.text("status = 'pending'"),
    )
    op.drop_index(
        op.f("ix_app_friendships_user_high_id"), table_name="friendships", schema="app"
    )
    op.drop_table("friendships", schema="app")
