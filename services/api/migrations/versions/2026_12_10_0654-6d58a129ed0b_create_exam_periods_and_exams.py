"""Create app.exam_periods and app.exams (Task 029c).

An exam period belongs to a semester and runs between two local dates and
times in the semester's zone. Inside it a separately confirmed exam
timetable replaces the regular week (TT-06). Periods of one semester never
overlap and exams of one period never overlap: both exclusion constraints put
local wall-clock minutes on one integer line counted from 2000-01-01, and
need btree_gist (installed by the database bootstrap) for the equality part.
The exams constraint is deferrable so one save can swap two exams' times.

Revision ID: 6d58a129ed0b
Revises: e8e69920f0d7
Create Date: 2026-12-10 06:54:13.677659

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "6d58a129ed0b"
down_revision: str | Sequence[str] | None = "e8e69920f0d7"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "exam_periods",
        sa.Column(
            "id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False
        ),
        sa.Column("semester_id", sa.Uuid(), nullable=False),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("start_minute", sa.SmallInteger(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=False),
        sa.Column("end_minute", sa.SmallInteger(), nullable=False),
        sa.Column(
            "revision", sa.Integer(), server_default=sa.text("0"), nullable=False
        ),
        sa.Column("version", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("confirmed_revision", sa.Integer(), nullable=True),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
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
        postgresql.ExcludeConstraint(
            (sa.column("semester_id"), "="),
            (
                sa.text(
                    "int8range(((start_date - DATE '2000-01-01')::bigint * 1440 + start_minute), ((end_date - DATE '2000-01-01')::bigint * 1440 + end_minute))"
                ),
                "&&",
            ),
            using="gist",
            name="ex_exam_periods_no_overlap",
        ),
        sa.CheckConstraint(
            "((end_date - DATE '2000-01-01')::bigint * 1440 + end_minute) > ((start_date - DATE '2000-01-01')::bigint * 1440 + start_minute) AND end_date - start_date <= 60",
            name=op.f("ck_exam_periods_span_valid"),
        ),
        sa.CheckConstraint(
            "(confirmed_revision IS NULL) = (confirmed_at IS NULL)",
            name=op.f("ck_exam_periods_confirmation_complete"),
        ),
        sa.CheckConstraint(
            "confirmed_revision BETWEEN 0 AND revision",
            name=op.f("ck_exam_periods_confirmed_revision_range"),
        ),
        sa.CheckConstraint(
            "end_minute >= 0 AND end_minute <= 1440",
            name=op.f("ck_exam_periods_end_minute_range"),
        ),
        sa.CheckConstraint(
            "revision >= 0", name=op.f("ck_exam_periods_revision_non_negative")
        ),
        sa.CheckConstraint(
            "start_minute >= 0 AND start_minute < 1440",
            name=op.f("ck_exam_periods_start_minute_range"),
        ),
        sa.CheckConstraint(
            "version >= revision", name=op.f("ck_exam_periods_version_covers_revision")
        ),
        sa.ForeignKeyConstraint(
            ["semester_id"],
            ["app.semesters.id"],
            name=op.f("fk_exam_periods_semester_id_semesters"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_exam_periods")),
        schema="app",
    )
    op.create_table(
        "exams",
        sa.Column(
            "id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False
        ),
        sa.Column("period_id", sa.Uuid(), nullable=False),
        sa.Column("local_date", sa.Date(), nullable=False),
        sa.Column("start_minute", sa.SmallInteger(), nullable=False),
        sa.Column("end_minute", sa.SmallInteger(), nullable=False),
        sa.Column("subject", sa.Text(), nullable=False),
        sa.Column("room", sa.Text(), nullable=True),
        postgresql.ExcludeConstraint(
            (sa.column("period_id"), "="),
            (
                sa.text(
                    "int8range(((local_date - DATE '2000-01-01')::bigint * 1440 + start_minute), ((local_date - DATE '2000-01-01')::bigint * 1440 + end_minute))"
                ),
                "&&",
            ),
            deferrable=True,
            initially="IMMEDIATE",
            using="gist",
            name="ex_exams_no_overlap",
        ),
        sa.CheckConstraint(
            "room = btrim(room) AND char_length(room) BETWEEN 1 AND 60 AND room !~ '[[:cntrl:]]' AND room IS NFC NORMALIZED",
            name=op.f("ck_exams_room_valid"),
        ),
        sa.CheckConstraint(
            "subject = btrim(subject) AND char_length(subject) BETWEEN 1 AND 80 AND subject !~ '[[:cntrl:]]' AND subject IS NFC NORMALIZED",
            name=op.f("ck_exams_subject_valid"),
        ),
        sa.CheckConstraint(
            "start_minute >= 0 AND start_minute < end_minute AND end_minute <= 1440",
            name=op.f("ck_exams_minutes_valid"),
        ),
        sa.ForeignKeyConstraint(
            ["period_id"],
            ["app.exam_periods.id"],
            name=op.f("fk_exams_period_id_exam_periods"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_exams")),
        schema="app",
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table("exams", schema="app")
    op.drop_table("exam_periods", schema="app")
