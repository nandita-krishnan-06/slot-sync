"""Create app.profile_photos and add photo visibility (Task 033a)

Profile photos live in a private Supabase Storage bucket (Task 033 decision
D1); app.profile_photos records which object is each person's current photo.
privacy_settings.photo_visibility says who may see it: everyone, friends
(the default) or no one (decision D3). Existing rows get the default.

Revision ID: 292a933f3e3b
Revises: a76e180ac876
Create Date: 2026-12-11 18:53:01.556016

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "292a933f3e3b"
down_revision: str | Sequence[str] | None = "a76e180ac876"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "profile_photos",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("object_path", sa.Text(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "object_path ~ '^[0-9a-f-]{36}/[0-9a-f]{32}\\.webp$'",
            name=op.f("ck_profile_photos_object_path_format"),
        ),
        sa.CheckConstraint(
            "version > 0", name=op.f("ck_profile_photos_version_positive")
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["app.profiles.user_id"],
            name=op.f("fk_profile_photos_user_id_profiles"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_profile_photos")),
        sa.UniqueConstraint("object_path", name=op.f("uq_profile_photos_object_path")),
        schema="app",
    )
    op.add_column(
        "privacy_settings",
        sa.Column(
            "photo_visibility", sa.Text(), server_default="friends", nullable=False
        ),
        schema="app",
    )
    op.create_check_constraint(
        op.f("ck_privacy_settings_photo_visibility_valid"),
        "privacy_settings",
        "photo_visibility IN ('everyone', 'friends', 'no_one')",
        schema="app",
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint(
        op.f("ck_privacy_settings_photo_visibility_valid"),
        "privacy_settings",
        schema="app",
    )
    op.drop_column("privacy_settings", "photo_visibility", schema="app")
    op.drop_table("profile_photos", schema="app")
