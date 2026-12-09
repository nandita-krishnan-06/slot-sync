"""Create app.semesters and app.timetable_classes (Task 026a).

A semester is named by its number (year-term) and has no dates: it is active
until its owner ends it, and a partial unique index allows one active
semester per person (Task 026 decisions D4 and D7). Classes are local weekday
and minutes since midnight; an exclusion constraint refuses overlapping
classes in one semester (D11). It needs btree_gist, which
db/bootstrap/roles.sql installs as the administrator.

Revision ID: fcd8de95c5fc
Revises: a960785e1590
Create Date: 2026-12-09 13:45:30.770012

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "fcd8de95c5fc"
down_revision: str | Sequence[str] | None = "a960785e1590"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "semesters",
        sa.Column(
            "id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False
        ),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("year", sa.SmallInteger(), nullable=False),
        sa.Column("term", sa.SmallInteger(), nullable=False),
        sa.Column(
            "timezone",
            sa.Text(),
            server_default=sa.text("'Asia/Kolkata'"),
            nullable=False,
        ),
        sa.Column(
            "started_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "revision", sa.Integer(), server_default=sa.text("0"), nullable=False
        ),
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
        sa.CheckConstraint(
            "timezone ~ '^[A-Za-z][A-Za-z0-9_+/-]{0,63}$'",
            name=op.f("ck_semesters_timezone_shape"),
        ),
        sa.CheckConstraint(
            "(confirmed_revision IS NULL) = (confirmed_at IS NULL)",
            name=op.f("ck_semesters_confirmation_complete"),
        ),
        sa.CheckConstraint(
            "confirmed_revision BETWEEN 0 AND revision",
            name=op.f("ck_semesters_confirmed_revision_range"),
        ),
        sa.CheckConstraint(
            "ended_at IS NULL OR ended_at >= started_at",
            name=op.f("ck_semesters_ends_after_start"),
        ),
        sa.CheckConstraint(
            "revision >= 0", name=op.f("ck_semesters_revision_non_negative")
        ),
        sa.CheckConstraint(
            "term BETWEEN 1 AND 3", name=op.f("ck_semesters_term_range")
        ),
        sa.CheckConstraint(
            "year BETWEEN 1 AND 6", name=op.f("ck_semesters_year_range")
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["app.profiles.user_id"],
            name=op.f("fk_semesters_user_id_profiles"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_semesters")),
        sa.UniqueConstraint("user_id", "year", "term", name="uq_semesters_user_number"),
        schema="app",
    )
    op.create_index(
        "uq_semesters_one_active",
        "semesters",
        ["user_id"],
        unique=True,
        schema="app",
        postgresql_where=sa.text("ended_at IS NULL"),
    )
    op.create_table(
        "timetable_classes",
        sa.Column(
            "id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False
        ),
        sa.Column("semester_id", sa.Uuid(), nullable=False),
        sa.Column("weekday", sa.SmallInteger(), nullable=False),
        sa.Column("start_minute", sa.SmallInteger(), nullable=False),
        sa.Column("end_minute", sa.SmallInteger(), nullable=False),
        sa.Column("subject", sa.Text(), nullable=False),
        sa.Column("classroom", sa.Text(), nullable=True),
        postgresql.ExcludeConstraint(
            (sa.column("semester_id"), "="),
            (
                sa.text(
                    "int4range(weekday * 1440 + start_minute, weekday * 1440 + end_minute)"
                ),
                "&&",
            ),
            using="gist",
            name="ex_timetable_classes_no_overlap",
        ),
        sa.CheckConstraint(
            "classroom = btrim(classroom) AND char_length(classroom) BETWEEN 1 AND 60 AND classroom !~ '[[:cntrl:]]' AND classroom IS NFC NORMALIZED",
            name=op.f("ck_timetable_classes_classroom_valid"),
        ),
        sa.CheckConstraint(
            "subject = btrim(subject) AND char_length(subject) BETWEEN 1 AND 80 AND subject !~ '[[:cntrl:]]' AND subject IS NFC NORMALIZED",
            name=op.f("ck_timetable_classes_subject_valid"),
        ),
        sa.CheckConstraint(
            "start_minute >= 0 AND start_minute < end_minute AND end_minute <= 1440",
            name=op.f("ck_timetable_classes_minutes_valid"),
        ),
        sa.CheckConstraint(
            "weekday BETWEEN 1 AND 7", name=op.f("ck_timetable_classes_weekday_range")
        ),
        sa.ForeignKeyConstraint(
            ["semester_id"],
            ["app.semesters.id"],
            name=op.f("fk_timetable_classes_semester_id_semesters"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_timetable_classes")),
        schema="app",
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table("timetable_classes", schema="app")
    op.drop_index(
        "uq_semesters_one_active",
        table_name="semesters",
        schema="app",
        postgresql_where=sa.text("ended_at IS NULL"),
    )
    op.drop_table("semesters", schema="app")
