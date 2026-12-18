"""Remember deleted accounts for a day (Task 039, delete account)

Deleting an account removes its Supabase Auth user, and decision 052's
trigger removes app.users with everything that cascades from it. An access
token issued before the deletion still verifies until it expires (an hour by
default), and GET /api/v1/me creates app.users on first use, so a stale token
could bring back an empty account and its email hash.

app.deleted_accounts keeps only the id and the time, written by a trigger
whenever an app.users row is deleted. The API refuses to recreate an id it
lists. Rows older than a day, well past any token's lifetime, are pruned by
the same trigger, so the table never holds more than a day of deletions.

Revision ID: f1a2b3c4d5e6
Revises: e7c3d9a1f2b6
Create Date: 2026-12-18 18:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "f1a2b3c4d5e6"
down_revision: str | Sequence[str] | None = "e7c3d9a1f2b6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "deleted_accounts",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column(
            "deleted_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_deleted_accounts")),
        schema="app",
    )
    op.create_index(
        op.f("ix_app_deleted_accounts_deleted_at"),
        "deleted_accounts",
        ["deleted_at"],
        unique=False,
        schema="app",
    )
    # Only the trigger below writes here; the runtime role may only read.
    op.execute(
        "REVOKE INSERT, UPDATE, DELETE ON app.deleted_accounts FROM slotsync_app"
    )
    op.execute(
        """
        CREATE FUNCTION app.remember_deleted_account()
            RETURNS trigger
            LANGUAGE plpgsql
            SECURITY DEFINER
            SET search_path = pg_catalog, pg_temp
        AS $$
        BEGIN
            DELETE FROM app.deleted_accounts
            WHERE deleted_at < now() - interval '1 day';
            INSERT INTO app.deleted_accounts (user_id) VALUES (OLD.id)
            ON CONFLICT (user_id) DO UPDATE SET deleted_at = now();
            RETURN OLD;
        END;
        $$
        """
    )
    op.execute("REVOKE ALL ON FUNCTION app.remember_deleted_account() FROM PUBLIC")
    op.execute(
        """
        CREATE TRIGGER remember_deleted_account
            AFTER DELETE ON app.users
            FOR EACH ROW
            EXECUTE FUNCTION app.remember_deleted_account()
        """
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.execute("DROP TRIGGER remember_deleted_account ON app.users")
    op.execute("DROP FUNCTION app.remember_deleted_account()")
    op.drop_index(
        op.f("ix_app_deleted_accounts_deleted_at"),
        table_name="deleted_accounts",
        schema="app",
    )
    op.drop_table("deleted_accounts", schema="app")
