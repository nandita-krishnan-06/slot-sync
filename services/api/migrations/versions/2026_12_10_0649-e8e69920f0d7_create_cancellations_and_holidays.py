"""Create app.class_cancellations and app.academic_holidays (Task 029b).

A cancellation names one weekly class and one local date on which it does not
meet; the weekly rule stays as it is. A personal academic holiday is an
inclusive range of at most 60 local dates on which a semester's regular
classes do not meet. Both are owner-only facts that the availability
resolver applies (milestone 12), and neither changes readiness.

Revision ID: e8e69920f0d7
Revises: e4e33ee647cd
Create Date: 2026-12-10 06:49:15.267979

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "e8e69920f0d7"
down_revision: str | Sequence[str] | None = "e4e33ee647cd"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "academic_holidays",
        sa.Column(
            "id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False
        ),
        sa.Column("semester_id", sa.Uuid(), nullable=False),
        sa.Column("first_day", sa.Date(), nullable=False),
        sa.Column("last_day", sa.Date(), nullable=False),
        sa.Column("label", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "label = btrim(label) AND char_length(label) BETWEEN 1 AND 80 AND label !~ '[[:cntrl:]]' AND label IS NFC NORMALIZED",
            name=op.f("ck_academic_holidays_label_valid"),
        ),
        sa.CheckConstraint(
            "last_day >= first_day AND last_day - first_day < 60",
            name=op.f("ck_academic_holidays_days_valid"),
        ),
        sa.ForeignKeyConstraint(
            ["semester_id"],
            ["app.semesters.id"],
            name=op.f("fk_academic_holidays_semester_id_semesters"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_academic_holidays")),
        schema="app",
    )
    op.create_index(
        "ix_academic_holidays_semester",
        "academic_holidays",
        ["semester_id", "first_day"],
        unique=False,
        schema="app",
    )
    op.create_table(
        "class_cancellations",
        sa.Column("class_id", sa.Uuid(), nullable=False),
        sa.Column("local_date", sa.Date(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["class_id"],
            ["app.timetable_classes.id"],
            name=op.f("fk_class_cancellations_class_id_timetable_classes"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint(
            "class_id", "local_date", name=op.f("pk_class_cancellations")
        ),
        schema="app",
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table("class_cancellations", schema="app")
    op.drop_index(
        "ix_academic_holidays_semester", table_name="academic_holidays", schema="app"
    )
    op.drop_table("academic_holidays", schema="app")
