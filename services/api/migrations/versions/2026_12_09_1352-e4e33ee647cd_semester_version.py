"""Semester version and deferrable class overlap check (Task 026b).

`version` counts every saved change, including subject-only edits that keep
readiness, so writes can refuse a stale browser tab (optimistic
concurrency). The overlap exclusion constraint becomes DEFERRABLE INITIALLY
IMMEDIATE: still checked per statement, but a week's save can defer it to
commit so two classes may swap times while keeping their ids.

Revision ID: e4e33ee647cd
Revises: fcd8de95c5fc
Create Date: 2026-12-09 13:52:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "e4e33ee647cd"
down_revision: str | Sequence[str] | None = "fcd8de95c5fc"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OVERLAP = (
    "EXCLUDE USING gist (semester_id WITH =, "
    "int4range(weekday * 1440 + start_minute, weekday * 1440 + end_minute) WITH &&)"
)


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        "semesters",
        sa.Column("version", sa.Integer(), server_default=sa.text("0"), nullable=False),
        schema="app",
    )
    op.execute("UPDATE app.semesters SET version = revision")
    op.create_check_constraint(
        op.f("ck_semesters_version_covers_revision"),
        "semesters",
        "version >= revision",
        schema="app",
    )
    op.execute(
        "ALTER TABLE app.timetable_classes "
        "DROP CONSTRAINT ex_timetable_classes_no_overlap, "
        f"ADD CONSTRAINT ex_timetable_classes_no_overlap {OVERLAP} "
        "DEFERRABLE INITIALLY IMMEDIATE"
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.execute(
        "ALTER TABLE app.timetable_classes "
        "DROP CONSTRAINT ex_timetable_classes_no_overlap, "
        f"ADD CONSTRAINT ex_timetable_classes_no_overlap {OVERLAP}"
    )
    op.drop_constraint(
        op.f("ck_semesters_version_covers_revision"),
        "semesters",
        schema="app",
        type_="check",
    )
    op.drop_column("semesters", "version", schema="app")
