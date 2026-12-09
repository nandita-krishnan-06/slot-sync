"""Every branch of the visibility rule (PRIV-03, decisions 016 and 044)."""

import itertools

import pytest

from app.privacy.policy import Decision, Facts, Visibility, effective_visibility

FULL, AVAIL = Visibility.FULL, Visibility.AVAILABILITY


def decide(**facts) -> Decision:
    base = {"is_self": False, "blocked": False, "friends": False}
    return effective_visibility(Facts(**(base | facts)))


@pytest.mark.parametrize(
    ("facts", "level", "reason"),
    [
        # Self-access needs no relationship and ignores everything else (AC-28).
        ({"is_self": True}, FULL, "self"),
        ({"is_self": True, "blocked": True, "default": AVAIL}, FULL, "self"),
        # No relationship: denied, whatever the override says (decision 016).
        ({}, None, "no_relationship"),
        ({"override": FULL}, None, "no_relationship"),
        # A block denies in both directions, over friendship and groups.
        ({"friends": True, "blocked": True}, None, "blocked"),
        ({"shared_groups": (FULL,), "blocked": True}, None, "blocked"),
        ({"friends": True, "blocked": True, "override": FULL}, None, "blocked"),
        # Friends without groups: the global default (AC-06 last clause).
        ({"friends": True}, FULL, "default"),
        ({"friends": True, "default": AVAIL}, AVAIL, "default"),
        # An override wins in either direction.
        ({"friends": True, "override": AVAIL}, AVAIL, "override"),
        ({"friends": True, "default": AVAIL, "override": FULL}, FULL, "override"),
        # Groups: the most restrictive, unconfigured groups inherit the default.
        ({"shared_groups": (FULL, AVAIL)}, AVAIL, "group"),
        ({"shared_groups": (None,)}, FULL, "group"),
        ({"shared_groups": (None,), "default": AVAIL}, AVAIL, "group"),
        # AC-06: an availability-only group and an unconfigured group with a
        # full default give availability only...
        ({"shared_groups": (AVAIL, None), "default": FULL}, AVAIL, "group"),
        # ...unless a per-person full override applies.
        ({"shared_groups": (AVAIL, None), "override": FULL}, FULL, "override"),
        # A group alone is a relationship, friendship or not.
        ({"friends": True, "shared_groups": (AVAIL,)}, AVAIL, "group"),
    ],
)
def test_rule(facts, level, reason):
    assert decide(**facts) == Decision(level, reason)


@pytest.mark.parametrize(
    ("blocked", "friends", "override", "default", "groups"),
    itertools.product(
        [False, True],
        [False, True],
        [None, FULL, AVAIL],
        [FULL, AVAIL],
        [(), (None,), (FULL,), (AVAIL,), (FULL, AVAIL)],
    ),
)
def test_invariants_over_every_combination(blocked, friends, override, default, groups):
    decision = decide(
        blocked=blocked,
        friends=friends,
        override=override,
        default=default,
        shared_groups=groups,
    )
    has_relationship = friends or bool(groups)
    # Access exists exactly when there is a relationship and no block.
    assert decision.allowed == (has_relationship and not blocked)
    if decision.allowed and override is not None:
        assert decision.level == override
    if decision.allowed and override is None and not groups:
        assert decision.level == default
