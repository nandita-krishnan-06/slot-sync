"""Allow four terms a year in app.semesters (Task 036c)

Some universities run four terms (quarters) a year, so a semester number
may now be year-1 to year-4 (requested 2026-12-16). Existing rows are all
within 1 to 3, so they stay valid.

Revision ID: d4b2e1f3c8a5
Revises: c3a1f0e2b7d4
Create Date: 2026-12-17 06:10:00

"""

from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "d4b2e1f3c8a5"
down_revision: str | Sequence[str] | None = "c3a1f0e2b7d4"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.drop_constraint(op.f("ck_semesters_term_range"), "semesters", schema="app")
    op.create_check_constraint(
        op.f("ck_semesters_term_range"),
        "semesters",
        "term BETWEEN 1 AND 4",
        schema="app",
    )


def downgrade() -> None:
    """Downgrade schema. Fails if any semester uses term 4."""
    op.drop_constraint(op.f("ck_semesters_term_range"), "semesters", schema="app")
    op.create_check_constraint(
        op.f("ck_semesters_term_range"),
        "semesters",
        "term BETWEEN 1 AND 3",
        schema="app",
    )
