"""Create app.privacy_settings and app.visibility_overrides (Task 024d).

No privacy_settings row means the default, full timetable visibility, so
existing profiles need no backfill (Task 024 decision D8).

Revision ID: 9c89db920a20
Revises: baf1389ff7ca
Create Date: 2026-12-09 06:04:20.465695

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "9c89db920a20"
down_revision: str | Sequence[str] | None = "baf1389ff7ca"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "privacy_settings",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("default_visibility", sa.Text(), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "default_visibility IN ('full', 'availability')",
            name=op.f("ck_privacy_settings_default_visibility_valid"),
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["app.profiles.user_id"],
            name=op.f("fk_privacy_settings_user_id_profiles"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_privacy_settings")),
        schema="app",
    )
    op.create_table(
        "visibility_overrides",
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("viewer_id", sa.Uuid(), nullable=False),
        sa.Column("visibility", sa.Text(), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "visibility IN ('full', 'availability')",
            name=op.f("ck_visibility_overrides_visibility_valid"),
        ),
        sa.CheckConstraint(
            "owner_id <> viewer_id", name=op.f("ck_visibility_overrides_not_self")
        ),
        sa.ForeignKeyConstraint(
            ["owner_id"],
            ["app.profiles.user_id"],
            name=op.f("fk_visibility_overrides_owner_id_profiles"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["viewer_id"],
            ["app.profiles.user_id"],
            name=op.f("fk_visibility_overrides_viewer_id_profiles"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint(
            "owner_id", "viewer_id", name=op.f("pk_visibility_overrides")
        ),
        schema="app",
    )
    op.create_index(
        op.f("ix_app_visibility_overrides_viewer_id"),
        "visibility_overrides",
        ["viewer_id"],
        unique=False,
        schema="app",
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(
        op.f("ix_app_visibility_overrides_viewer_id"),
        table_name="visibility_overrides",
        schema="app",
    )
    op.drop_table("visibility_overrides", schema="app")
    op.drop_table("privacy_settings", schema="app")
