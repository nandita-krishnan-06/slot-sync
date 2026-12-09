import uuid

from app.relationships.models import ACCEPTED, PENDING, Friendship, ordered_pair
from app.relationships.service import _relationship


def test_ordered_pair_is_symmetric_and_ordered_by_bytes():
    a = uuid.UUID("00000000-0000-0000-0000-000000000001")
    b = uuid.UUID("ff000000-0000-0000-0000-000000000000")
    assert ordered_pair(a, b) == ordered_pair(b, a) == (a, b)


def test_relationship_from_each_side():
    me, other = uuid.uuid4(), uuid.uuid4()
    low, high = ordered_pair(me, other)
    mine = Friendship(user_low_id=low, user_high_id=high, requester_id=me)
    mine.status = PENDING
    assert _relationship(mine, me) == "outgoing_request"
    assert _relationship(mine, other) == "incoming_request"
    mine.status = ACCEPTED
    assert _relationship(mine, me) == _relationship(mine, other) == "friends"
    assert _relationship(None, me) == "none"
