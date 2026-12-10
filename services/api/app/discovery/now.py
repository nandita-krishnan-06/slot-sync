"""Free Right Now: which friends are known free at this moment (Task 031b).

Implements NOW-01 and NOW-02 for Home under decision 033 and the Task 031
plan (D1 to D4, D7, D10, D11):

1. Start the same read-only REPEATABLE READ snapshot as search, so the
   friendship and privacy checks and the schedule facts come from one
   moment (decision 093).
2. Take the caller's accepted friends and keep those `decide_many` allows.
   Group-only co-members never count (NOW-01, AC-20); a block in either
   direction denies, as everywhere else (064).
3. Load their facts for the look-ahead and observe each one at `now` with
   the engine's `observe`, the same timeline the common search reads.
4. Return only the friends who are Free, with free-until and its reason,
   and the earliest instant any friend's status changes, so Home knows when
   to look again.

Busy and Unknown friends are only counted, never listed or told apart
(plan D3). No subject, room or label can leave this module.
"""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.availability.intervals import Interval
from app.availability.load import load_person_facts
from app.availability.model import PersonFacts
from app.availability.now import DEFAULT_HORIZON, observe
from app.discovery.schemas import FreeFriendOut, FreeNowOut
from app.discovery.service import _snapshot
from app.privacy.service import decide_many
from app.profiles.models import Profile
from app.relationships.models import ACCEPTED, Friendship

# Home never schedules its next look sooner than this, however close the
# next change is: it bounds refreshes when many friends change at once.
MIN_RECHECK = timedelta(minutes=1)


def _friend_ids(db: Session, me: uuid.UUID) -> set[uuid.UUID]:
    return {
        high if low == me else low
        for low, high in db.execute(
            select(Friendship.user_low_id, Friendship.user_high_id).where(
                Friendship.status == ACCEPTED,
                or_(Friendship.user_low_id == me, Friendship.user_high_id == me),
            )
        )
    }


def free_now(db: Session, me: Profile, now: datetime) -> FreeNowOut:
    now = now.astimezone(UTC)  # every instant leaves as UTC
    _snapshot(db)
    decisions = decide_many(db, _friend_ids(db, me.user_id), me.user_id)
    allowed = [user_id for user_id, d in decisions.items() if d.allowed]
    profiles = {
        p.user_id: p
        for p in db.scalars(select(Profile).where(Profile.user_id.in_(allowed)))
    }
    window = Interval(now, now + DEFAULT_HORIZON)
    loaded = load_person_facts(db, profiles.keys(), window)
    # The snapshot ends when the request's session closes.

    free: list[FreeFriendOut] = []
    changes: list[datetime] = []
    for user_id, profile in profiles.items():
        # No semester at all: Unknown throughout, so never listed.
        seen = observe(loaded.get(user_id, PersonFacts((), ())), now)
        if seen.next_change is not None:
            changes.append(seen.next_change)
        if seen.free_until is not None:
            free.append(
                FreeFriendOut(
                    username=profile.username,
                    display_name=profile.display_name,
                    free_until=seen.free_until.until,
                    reason=seen.free_until.reason.value,
                )
            )
    # Longest remaining first, then by name (plan D11).
    free.sort(
        key=lambda f: (-f.free_until.timestamp(), f.display_name.casefold(), f.username)
    )
    next_check = max(min(changes), now + MIN_RECHECK) if changes else None
    return FreeNowOut(
        observed_at=now,
        friend_count=len(profiles),
        free=free,
        next_check_at=next_check,
    )
