"""Notify the heir when a group is handed over on account deletion (Task 032c).

Decision 066's trigger gives a deleted owner's groups to the longest-standing
member. The heir now gets a group_ownership_received notification, unless
they turned that type off, like an ownership transfer made through the API
(Task 032 plan D2). Group events carry no actor, so the deleted owner is
never named.

Revision ID: a76e180ac876
Revises: fa74e0a15ca7
Create Date: 2026-12-11 18:13:00

"""

from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "a76e180ac876"
down_revision: str | Sequence[str] | None = "fa74e0a15ca7"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

BODY = """
CREATE OR REPLACE FUNCTION app.hand_over_groups_on_profile_delete()
    RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    owned uuid;
    heir uuid;
BEGIN
    FOR owned IN
        SELECT id FROM app.groups WHERE owner_id = OLD.user_id FOR UPDATE
    LOOP
        SELECT user_id INTO heir
        FROM app.group_members
        WHERE group_id = owned AND user_id <> OLD.user_id
        ORDER BY joined_at, user_id
        LIMIT 1;
        IF heir IS NULL THEN
            DELETE FROM app.groups WHERE id = owned;
        ELSE
            UPDATE app.groups SET owner_id = heir, updated_at = now()
            WHERE id = owned;
            %(notify)s
        END IF;
    END LOOP;
    RETURN OLD;
END;
$$
"""

NOTIFY = """
            IF NOT EXISTS (
                SELECT 1 FROM app.notification_preferences
                WHERE user_id = heir
                  AND event_type = 'group_ownership_received'
                  AND NOT enabled
            ) THEN
                INSERT INTO app.notifications (recipient_id, event_type, group_id)
                VALUES (heir, 'group_ownership_received', owned);
            END IF;"""


def upgrade() -> None:
    """Upgrade schema."""
    op.execute(BODY % {"notify": NOTIFY.strip()})


def downgrade() -> None:
    """Downgrade schema."""
    op.execute(BODY % {"notify": ""})
