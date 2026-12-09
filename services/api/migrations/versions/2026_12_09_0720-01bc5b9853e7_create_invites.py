"""Create app.invites: group invitation links (Task 025b).

Personal links (Task 025d) use the same table with kind 'personal'.

Revision ID: 01bc5b9853e7
Revises: c65c1c3be44a
Create Date: 2026-12-09 07:20:01.460713

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "01bc5b9853e7"
down_revision: str | Sequence[str] | None = "c65c1c3be44a"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "invites",
        sa.Column(
            "id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False
        ),
        sa.Column("token", sa.Text(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("group_id", sa.Uuid(), nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("max_uses", sa.Integer(), nullable=True),
        sa.Column("uses", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "(kind = 'group') = (group_id IS NOT NULL)",
            name=op.f("ck_invites_group_matches_kind"),
        ),
        sa.CheckConstraint(
            "kind IN ('group', 'personal')", name=op.f("ck_invites_kind_valid")
        ),
        sa.CheckConstraint(
            "token ~ '^[A-Za-z0-9_-]{22}$'", name=op.f("ck_invites_token_format")
        ),
        sa.CheckConstraint(
            "max_uses IS NULL OR max_uses > 0",
            name=op.f("ck_invites_max_uses_positive"),
        ),
        sa.CheckConstraint(
            "uses >= 0 AND (max_uses IS NULL OR uses <= max_uses)",
            name=op.f("ck_invites_uses_within_limit"),
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["app.profiles.user_id"],
            name=op.f("fk_invites_created_by_profiles"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["group_id"],
            ["app.groups.id"],
            name=op.f("fk_invites_group_id_groups"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_invites")),
        sa.UniqueConstraint("token", name=op.f("uq_invites_token")),
        schema="app",
    )
    op.create_index(
        op.f("ix_app_invites_created_by"),
        "invites",
        ["created_by"],
        unique=False,
        schema="app",
    )
    op.create_index(
        op.f("ix_app_invites_group_id"),
        "invites",
        ["group_id"],
        unique=False,
        schema="app",
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f("ix_app_invites_group_id"), table_name="invites", schema="app")
    op.drop_index(op.f("ix_app_invites_created_by"), table_name="invites", schema="app")
    op.drop_table("invites", schema="app")
