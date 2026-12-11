"""In-app notifications: writing them, reading them and their preferences.

Writing (plan D3): `notify` runs inside the transaction of the change that
causes it and never commits, so a rolled-back change leaves no
notification, and the preference read in that transaction decides once and
for all whether it is delivered.

Reading (plan D6): stored rows hold only references. Each read looks up the
actor, blocks, the pending request and group membership as they are now and
renders the row with the pure rules, so nothing a person has lost access to
can come back through an old notification.
"""

import base64
import binascii
import uuid
from datetime import datetime

from fastapi import HTTPException
from sqlalchemy import and_, delete, exists, func, or_, select, text, tuple_, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.groups.models import Group, GroupMember
from app.notifications import rules
from app.notifications.models import (
    EVENT_TYPES,
    FRIEND_REQUEST_RECEIVED,
    Notification,
    NotificationPreference,
)
from app.notifications.schemas import (
    NotificationOut,
    NotificationPage,
    Preferences,
    PreferencesUpdate,
    UnreadCount,
)
from app.profiles.models import Profile
from app.relationships.models import PENDING, Block, Friendship

PAGE_SIZE = 30


def error(status_code: int, code: str) -> HTTPException:
    return HTTPException(status_code=status_code, detail={"code": code})


def not_found() -> HTTPException:
    # Another person's notification gets the same answer as a missing one.
    return error(404, "notification_not_found")


# --- Writing -----------------------------------------------------------------


def _preferences(db: Session, user_id: uuid.UUID) -> dict[str, bool]:
    rows = db.execute(
        select(NotificationPreference.event_type, NotificationPreference.enabled).where(
            NotificationPreference.user_id == user_id
        )
    ).all()
    return {event_type: enabled for event_type, enabled in rows}


def _blocked_between(db: Session, a: uuid.UUID, b: uuid.UUID) -> bool:
    return bool(
        db.scalar(
            select(
                exists().where(
                    or_(
                        and_(Block.blocker_id == a, Block.blocked_id == b),
                        and_(Block.blocker_id == b, Block.blocked_id == a),
                    )
                )
            )
        )
    )


def notify(
    db: Session,
    *,
    recipient: uuid.UUID,
    event_type: str,
    actor: uuid.UUID | None = None,
    group_id: uuid.UUID | None = None,
    group_name: str | None = None,
) -> None:
    """Deliver one notification in the caller's transaction, or nothing.

    Does not commit. A second unread request from the same person replaces
    the first instead of stacking (D8), and each person keeps their newest
    `rules.KEEP_NEWEST` notifications, trimmed here rather than by a job.
    """
    blocked = actor is not None and _blocked_between(db, recipient, actor)
    if not rules.should_deliver(
        event_type=event_type,
        recipient_id=recipient,
        actor_id=actor,
        preferences=_preferences(db, recipient),
        blocked=blocked,
    ):
        return
    statement = insert(Notification).values(
        recipient_id=recipient,
        event_type=event_type,
        actor_id=actor,
        group_id=group_id,
        group_name=group_name,
    )
    if event_type == FRIEND_REQUEST_RECEIVED:
        statement = statement.on_conflict_do_update(
            index_elements=[Notification.recipient_id, Notification.actor_id],
            index_where=text(
                f"event_type = '{FRIEND_REQUEST_RECEIVED}' AND read_at IS NULL"
            ),
            set_={"created_at": func.clock_timestamp()},
        )
    db.execute(statement)
    _trim(db, recipient)


def _trim(db: Session, recipient: uuid.UUID) -> None:
    oldest_kept = (
        select(Notification.id)
        .where(Notification.recipient_id == recipient)
        .order_by(Notification.created_at.desc(), Notification.id.desc())
        .offset(rules.KEEP_NEWEST)
    )
    db.execute(
        delete(Notification).where(
            Notification.recipient_id == recipient,
            Notification.id.in_(oldest_kept.scalar_subquery()),
        )
    )


def settle_request(
    db: Session, *, recipient: uuid.UUID, actor: uuid.UUID, withdrawn: bool
) -> None:
    """Tidy the request notification once a request is answered or withdrawn.

    Accepting or declining marks it read: the recipient has acted on it.
    A withdrawn request's unread notification is deleted, so sending and
    cancelling repeatedly leaves nothing behind. A read one stays and reads
    "No longer pending". Does not commit.
    """
    where = and_(
        Notification.recipient_id == recipient,
        Notification.actor_id == actor,
        Notification.event_type == FRIEND_REQUEST_RECEIVED,
        Notification.read_at.is_(None),
    )
    if withdrawn:
        db.execute(delete(Notification).where(where))
    else:
        db.execute(update(Notification).where(where).values(read_at=func.now()))


def forget_pair(db: Session, a: uuid.UUID, b: uuid.UUID) -> None:
    """Delete every notification between two people, both ways (plan D7).

    Called in the block transaction. Unblocking brings nothing back.
    """
    db.execute(
        delete(Notification).where(
            or_(
                and_(Notification.recipient_id == a, Notification.actor_id == b),
                and_(Notification.recipient_id == b, Notification.actor_id == a),
            )
        )
    )


# --- Reading -----------------------------------------------------------------


def _encode_cursor(created_at: datetime, note_id: uuid.UUID) -> str:
    raw = f"{created_at.isoformat()}|{note_id}".encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def _decode_cursor(cursor: str) -> tuple[datetime, uuid.UUID]:
    try:
        padded = cursor + "=" * (-len(cursor) % 4)
        when, note_id = base64.urlsafe_b64decode(padded).decode().split("|")
        return datetime.fromisoformat(when), uuid.UUID(note_id)
    except (ValueError, binascii.Error, UnicodeDecodeError) as exc:
        raise error(422, "invalid_cursor") from exc


def _not_blocked(me: uuid.UUID):
    """Rows whose actor has no block with the recipient in either direction."""
    return ~exists().where(
        or_(
            and_(Block.blocker_id == me, Block.blocked_id == Notification.actor_id),
            and_(Block.blocker_id == Notification.actor_id, Block.blocked_id == me),
        )
    )


def list_notifications(
    db: Session, me: uuid.UUID, cursor: str | None, limit: int = PAGE_SIZE
) -> NotificationPage:
    query = select(Notification).where(
        Notification.recipient_id == me, _not_blocked(me)
    )
    if cursor is not None:
        created_at, note_id = _decode_cursor(cursor)
        query = query.where(
            tuple_(Notification.created_at, Notification.id) < (created_at, note_id)
        )
    rows = list(
        db.scalars(
            query.order_by(
                Notification.created_at.desc(), Notification.id.desc()
            ).limit(limit + 1)
        )
    )
    more = len(rows) > limit
    rows = rows[:limit]

    actor_ids = {row.actor_id for row in rows if row.actor_id is not None}
    group_ids = {row.group_id for row in rows if row.group_id is not None}
    actors = {
        profile.user_id: profile
        for profile in db.scalars(select(Profile).where(Profile.user_id.in_(actor_ids)))
    }
    pending_from = set(
        db.scalars(
            select(Friendship.requester_id).where(
                Friendship.status == PENDING,
                Friendship.requester_id.in_(actor_ids),
                or_(Friendship.user_low_id == me, Friendship.user_high_id == me),
            )
        )
    )
    my_groups: dict[uuid.UUID, str] = {
        group_id: name
        for group_id, name in db.execute(
            select(Group.id, Group.name)
            .join(GroupMember, GroupMember.group_id == Group.id)
            .where(Group.id.in_(group_ids), GroupMember.user_id == me)
        ).all()
    }

    items: list[NotificationOut] = []
    for row in rows:
        actor = actors.get(row.actor_id) if row.actor_id else None
        view = rules.render(
            rules.Facts(
                event_type=row.event_type,
                actor_name=actor.display_name if actor else None,
                actor_username=actor.username if actor else None,
                request_pending=row.actor_id in pending_from,
                is_member=row.group_id in my_groups,
                group_name=my_groups.get(row.group_id) if row.group_id else None,
                group_name_snapshot=row.group_name,
            )
        )
        if view is None:
            continue
        items.append(
            NotificationOut(
                id=row.id,
                event_type=row.event_type,  # type: ignore[arg-type]
                created_at=row.created_at,
                read=row.read_at is not None,
                text=view.text,
                link=view.link,  # type: ignore[arg-type]
                username=view.username,
                group_id=row.group_id if view.group_id_needed else None,
                respond=view.respond,
            )
        )
    next_cursor = (
        _encode_cursor(rows[-1].created_at, rows[-1].id) if more and rows else None
    )
    return NotificationPage(items=items, next_cursor=next_cursor)


def unread_count(db: Session, me: uuid.UUID) -> UnreadCount:
    count = db.scalar(
        select(func.count())
        .select_from(Notification)
        .where(
            Notification.recipient_id == me,
            Notification.read_at.is_(None),
            _not_blocked(me),
        )
    )
    return UnreadCount(count=count or 0)


def mark_read(db: Session, me: uuid.UUID, note_id: uuid.UUID) -> None:
    """Idempotent: an already-read notification keeps its first read time."""
    found = db.scalar(
        update(Notification)
        .where(Notification.id == note_id, Notification.recipient_id == me)
        .values(read_at=func.coalesce(Notification.read_at, func.now()))
        .returning(Notification.id)
    )
    db.commit()
    if found is None:
        raise not_found()


def mark_all_read(db: Session, me: uuid.UUID, up_to: uuid.UUID) -> None:
    anchor = db.execute(
        select(Notification.created_at, Notification.id).where(
            Notification.id == up_to, Notification.recipient_id == me
        )
    ).first()
    if anchor is None:
        raise not_found()
    db.execute(
        update(Notification)
        .where(
            Notification.recipient_id == me,
            Notification.read_at.is_(None),
            tuple_(Notification.created_at, Notification.id) <= tuple(anchor),
        )
        .values(read_at=func.now())
    )
    db.commit()


# --- Preferences -------------------------------------------------------------


def get_preferences(db: Session, me: uuid.UUID) -> Preferences:
    stored = _preferences(db, me)
    return Preferences(
        **{event: rules.is_enabled(stored, event) for event in EVENT_TYPES}
    )


def set_preferences(db: Session, me: uuid.UUID, body: PreferencesUpdate) -> Preferences:
    """Turning a type off stores a row; turning it back on removes it (D4)."""
    for event, enabled in body.model_dump(exclude_none=True).items():
        if enabled:
            db.execute(
                delete(NotificationPreference).where(
                    NotificationPreference.user_id == me,
                    NotificationPreference.event_type == event,
                )
            )
        else:
            db.execute(
                insert(NotificationPreference)
                .values(user_id=me, event_type=event, enabled=False)
                .on_conflict_do_update(
                    index_elements=[
                        NotificationPreference.user_id,
                        NotificationPreference.event_type,
                    ],
                    set_={"enabled": False, "updated_at": func.now()},
                )
            )
    db.commit()
    return get_preferences(db, me)
