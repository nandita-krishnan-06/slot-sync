import uuid

import pytest

from app.notifications.models import (
    EVENT_TYPES,
    FRIEND_REQUEST_ACCEPTED,
    FRIEND_REQUEST_RECEIVED,
    GROUP_DELETED,
    GROUP_MEMBER_REMOVED,
    GROUP_OWNERSHIP_RECEIVED,
)
from app.notifications.rules import (
    FORMER_USER,
    Facts,
    is_enabled,
    render,
    should_deliver,
)

ME = uuid.uuid4()
THEM = uuid.uuid4()


def deliver(event_type=FRIEND_REQUEST_RECEIVED, **overrides):
    args = {
        "event_type": event_type,
        "recipient_id": ME,
        "actor_id": THEM,
        "preferences": {},
        "blocked": False,
    }
    return should_deliver(**(args | overrides))


class TestDelivery:
    def test_every_type_is_on_by_default(self):
        assert all(is_enabled({}, event) for event in EVENT_TYPES)

    def test_a_disabled_type_is_off_and_others_stay_on(self):
        prefs = {FRIEND_REQUEST_RECEIVED: False}
        assert not is_enabled(prefs, FRIEND_REQUEST_RECEIVED)
        assert is_enabled(prefs, FRIEND_REQUEST_ACCEPTED)

    def test_an_unknown_type_is_never_delivered(self):
        assert not is_enabled({}, "friend_became_free")

    def test_delivers_by_default(self):
        assert deliver()

    def test_a_disabled_preference_blocks_delivery(self):
        assert not deliver(preferences={FRIEND_REQUEST_RECEIVED: False})

    def test_a_block_blocks_delivery(self):
        assert not deliver(blocked=True)

    def test_never_to_oneself(self):
        assert not deliver(actor_id=ME)

    @pytest.mark.parametrize(
        "event_type", [GROUP_MEMBER_REMOVED, GROUP_OWNERSHIP_RECEIVED, GROUP_DELETED]
    )
    def test_group_events_have_no_actor_and_still_deliver(self, event_type):
        assert deliver(event_type, actor_id=None)


class TestFriendRequests:
    def facts(self, **overrides):
        base = {
            "event_type": FRIEND_REQUEST_RECEIVED,
            "actor_name": "Riya Shah",
            "actor_username": "riya_s",
            "request_pending": True,
        }
        return Facts(**(base | overrides))

    def test_pending_offers_a_response(self):
        view = render(self.facts())
        assert view and view.respond and view.link == "requests"
        assert view.text == "Riya Shah sent you a friend request."

    def test_answered_request_says_no_longer_pending_without_buttons(self):
        view = render(self.facts(request_pending=False))
        assert view and not view.respond and view.link == "person"
        assert view.text.endswith("No longer pending.")

    def test_blocked_either_way_hides_it(self):
        assert render(self.facts(blocked=True)) is None
        assert render(self.facts(blocked=True, request_pending=False)) is None

    def test_deleted_actor_reads_as_a_former_user_with_no_link(self):
        view = render(self.facts(actor_name=None, actor_username=None))
        assert view and view.link is None and not view.respond
        assert view.text.startswith(FORMER_USER)

    def test_accepted_links_to_the_person(self):
        view = render(self.facts(event_type=FRIEND_REQUEST_ACCEPTED))
        assert view and view.link == "person" and view.username == "riya_s"
        assert view.text == "Riya Shah accepted your friend request."

    def test_accepted_by_a_blocked_or_deleted_person(self):
        accepted = self.facts(event_type=FRIEND_REQUEST_ACCEPTED)
        assert render(Facts(**{**accepted.__dict__, "blocked": True})) is None
        gone = render(Facts(**{**accepted.__dict__, "actor_name": None}))
        assert gone and gone.text.startswith(FORMER_USER) and gone.link is None


class TestGroups:
    def test_removed_uses_the_snapshot_and_names_nobody_else(self):
        view = render(
            Facts(event_type=GROUP_MEMBER_REMOVED, group_name_snapshot="Chem batch")
        )
        assert view and view.text == "You were removed from Chem batch."
        assert view.link is None

    def test_deleted_uses_the_snapshot(self):
        view = render(Facts(event_type=GROUP_DELETED, group_name_snapshot="Chem"))
        assert view and view.text == "Chem was deleted." and view.link is None

    def test_ownership_names_the_live_group_for_a_member(self):
        view = render(
            Facts(event_type=GROUP_OWNERSHIP_RECEIVED, is_member=True, group_name="Now")
        )
        assert view and view.link == "group" and "Now" in view.text

    def test_ownership_after_leaving_names_no_group(self):
        view = render(
            Facts(
                event_type=GROUP_OWNERSHIP_RECEIVED,
                is_member=False,
                group_name="Secret name",
            )
        )
        assert view and view.link is None and "Secret name" not in view.text

    def test_unknown_type_renders_nothing(self):
        assert render(Facts(event_type="friend_became_free")) is None
