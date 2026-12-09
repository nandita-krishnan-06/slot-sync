"""Create app.groups and app.group_members (Task 025a).

The owner is always a member: a deferred composite foreign key from
groups (id, owner_id) to group_members, checked at commit. A trigger hands a
group to its longest-standing member when the owner's profile is deleted,
and deletes the group if nobody else is left (Task 025 decision D12).

Revision ID: c65c1c3be44a
Revises: 9c89db920a20
Create Date: 2026-12-09 07:11:31.629473

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "c65c1c3be44a"
down_revision: str | Sequence[str] | None = "9c89db920a20"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

HAND_OVER_GROUPS = """
CREATE FUNCTION app.hand_over_groups_on_profile_delete()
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
        END IF;
    END LOOP;
    RETURN OLD;
END;
$$
"""


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "groups",
        sa.Column(
            "id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False
        ),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=False),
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
            "name = btrim(name) AND char_length(name) BETWEEN 1 AND 60 "
            "AND name !~ '[[:cntrl:]]' AND name IS NFC NORMALIZED",
            name=op.f("ck_groups_name_valid"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_groups")),
        schema="app",
    )
    op.create_index(
        op.f("ix_app_groups_owner_id"),
        "groups",
        ["owner_id"],
        unique=False,
        schema="app",
    )
    op.create_table(
        "group_members",
        sa.Column("group_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column(
            "joined_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["group_id"],
            ["app.groups.id"],
            name=op.f("fk_group_members_group_id_groups"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["app.profiles.user_id"],
            name=op.f("fk_group_members_user_id_profiles"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("group_id", "user_id", name=op.f("pk_group_members")),
        schema="app",
    )
    op.create_index(
        op.f("ix_app_group_members_user_id"),
        "group_members",
        ["user_id"],
        unique=False,
        schema="app",
    )
    op.create_foreign_key(
        "fk_groups_owner_is_member",
        "groups",
        "group_members",
        ["id", "owner_id"],
        ["group_id", "user_id"],
        source_schema="app",
        referent_schema="app",
        deferrable=True,
        initially="DEFERRED",
    )
    op.execute(HAND_OVER_GROUPS)
    op.execute(
        "CREATE TRIGGER hand_over_groups BEFORE DELETE ON app.profiles "
        "FOR EACH ROW EXECUTE FUNCTION app.hand_over_groups_on_profile_delete()"
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.execute("DROP TRIGGER hand_over_groups ON app.profiles")
    op.execute("DROP FUNCTION app.hand_over_groups_on_profile_delete()")
    op.drop_constraint(
        "fk_groups_owner_is_member", "groups", schema="app", type_="foreignkey"
    )
    op.drop_index(
        op.f("ix_app_group_members_user_id"), table_name="group_members", schema="app"
    )
    op.drop_table("group_members", schema="app")
    op.drop_index(op.f("ix_app_groups_owner_id"), table_name="groups", schema="app")
    op.drop_table("groups", schema="app")
