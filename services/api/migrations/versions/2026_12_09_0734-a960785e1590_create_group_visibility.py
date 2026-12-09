"""Create app.group_visibility: what each group sees of a member (Task 025e).

No row means the group inherits the member's global default. Rows hang off
the membership, so leaving or removal deletes them.

Revision ID: a960785e1590
Revises: 7301947c52ea
Create Date: 2026-12-09 07:34:36.878092

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "a960785e1590"
down_revision: str | Sequence[str] | None = "7301947c52ea"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "group_visibility",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("group_id", sa.Uuid(), nullable=False),
        sa.Column("visibility", sa.Text(), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "visibility IN ('full', 'availability')",
            name=op.f("ck_group_visibility_visibility_valid"),
        ),
        sa.ForeignKeyConstraint(
            ["group_id", "user_id"],
            ["app.group_members.group_id", "app.group_members.user_id"],
            name="fk_group_visibility_membership",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint(
            "user_id", "group_id", name=op.f("pk_group_visibility")
        ),
        schema="app",
    )
    op.create_index(
        op.f("ix_app_group_visibility_group_id"),
        "group_visibility",
        ["group_id"],
        unique=False,
        schema="app",
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(
        op.f("ix_app_group_visibility_group_id"),
        table_name="group_visibility",
        schema="app",
    )
    op.drop_table("group_visibility", schema="app")
