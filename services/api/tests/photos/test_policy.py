"""Who sees a photo (Task 033 decision D3)."""

import pytest

from app.photos.service import PhotoAudience, may_see_photo
from app.privacy.policy import Facts

SELF = Facts(is_self=True, blocked=False, friends=False)
FRIEND = Facts(is_self=False, blocked=False, friends=True)
CO_MEMBER = Facts(is_self=False, blocked=False, friends=False, shared_groups=(None,))
STRANGER = Facts(is_self=False, blocked=False, friends=False)
BLOCKED_FRIEND = Facts(is_self=False, blocked=True, friends=True)
BLOCKED_STRANGER = Facts(is_self=False, blocked=True, friends=False)

EVERYONE, FRIENDS, NO_ONE = PhotoAudience


@pytest.mark.parametrize(
    ("audience", "facts", "expected"),
    [
        (EVERYONE, SELF, True),
        (FRIENDS, SELF, True),
        (NO_ONE, SELF, True),
        (EVERYONE, FRIEND, True),
        (FRIENDS, FRIEND, True),
        (NO_ONE, FRIEND, False),
        (EVERYONE, CO_MEMBER, True),
        (FRIENDS, CO_MEMBER, False),  # friends means accepted friends only
        (NO_ONE, CO_MEMBER, False),
        (EVERYONE, STRANGER, True),
        (FRIENDS, STRANGER, False),
        (NO_ONE, STRANGER, False),
        (EVERYONE, BLOCKED_FRIEND, False),  # a block always hides the photo
        (FRIENDS, BLOCKED_FRIEND, False),
        (EVERYONE, BLOCKED_STRANGER, False),
    ],
)
def test_photo_audience(audience, facts, expected):
    assert may_see_photo(audience, facts) is expected
