"""Create app.busy_blocks: private personal busy blocks (Task 029d).

Each row is one commitment of one person, stored as two instants in whole
minutes, at most 31 days apart, with the zone it was entered in and an
optional label that only its owner ever sees (TT-05).

Revision ID: a969d86a9a47
Revises: 6d58a129ed0b
Create Date: 2026-12-10 07:00:30.849500

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "a969d86a9a47"
down_revision: str | Sequence[str] | None = "6d58a129ed0b"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "busy_blocks",
        sa.Column(
            "id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False
        ),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("timezone", sa.Text(), nullable=False),
        sa.Column("label", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "ends_at > starts_at AND ends_at - starts_at <= interval '31 days'",
            name=op.f("ck_busy_blocks_span_valid"),
        ),
        sa.CheckConstraint(
            "label = btrim(label) AND char_length(label) BETWEEN 1 AND 80 AND label !~ '[[:cntrl:]]' AND label IS NFC NORMALIZED",
            name=op.f("ck_busy_blocks_label_valid"),
        ),
        sa.CheckConstraint(
            "timezone ~ '^[A-Za-z][A-Za-z0-9_+/-]{0,63}$'",
            name=op.f("ck_busy_blocks_timezone_shape"),
        ),
        sa.CheckConstraint(
            "mod(extract(epoch FROM starts_at), 60) = 0 AND mod(extract(epoch FROM ends_at), 60) = 0",
            name=op.f("ck_busy_blocks_whole_minutes"),
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["app.profiles.user_id"],
            name=op.f("fk_busy_blocks_user_id_profiles"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_busy_blocks")),
        schema="app",
    )
    op.create_index(
        "ix_busy_blocks_user_starts",
        "busy_blocks",
        ["user_id", "starts_at"],
        unique=False,
        schema="app",
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index("ix_busy_blocks_user_starts", table_name="busy_blocks", schema="app")
    op.drop_table("busy_blocks", schema="app")
