"""Who may see how much of another person's schedule. Pure: no database.

`effective_visibility` is the single place SlotSync decides what a viewer may
see of an owner (PRIV-03, decisions 016 and 044). Callers load the facts with
app.privacy.service.load_facts and act on the decision. Keeping the rule free
of I/O lets one table-driven test cover every branch.

Two questions are kept apart on purpose:
1. May the viewer see anything? Only the owner themselves, or someone with a
   relationship (friendship now, a shared group from milestone 8) and no
   block in either direction.
2. If so, how much? A per-person override, else the most restrictive shared
   group setting, else the owner's global default. An override never answers
   question 1: it grants nothing without a relationship.
"""

from dataclasses import dataclass, field
from enum import StrEnum
from typing import Literal


class Visibility(StrEnum):
    FULL = "full"  # availability plus subject and classroom
    AVAILABILITY = "availability"  # free and busy only


# Lower is more restrictive.
_RESTRICTIVENESS = {Visibility.AVAILABILITY: 0, Visibility.FULL: 1}

DEFAULT_VISIBILITY = Visibility.FULL

Reason = Literal["self", "blocked", "no_relationship", "override", "group", "default"]


@dataclass(frozen=True)
class Facts:
    """Everything the rule needs about one owner and one viewer."""

    is_self: bool
    blocked: bool  # a block exists in either direction
    friends: bool  # an accepted friendship
    default: Visibility = DEFAULT_VISIBILITY  # the owner's global default
    override: Visibility | None = None  # the owner's setting for this viewer
    # One entry per group both belong to: the owner's setting for that group,
    # or None where the owner has not configured it. Empty until milestone 8.
    shared_groups: tuple[Visibility | None, ...] = field(default=())


@dataclass(frozen=True)
class Decision:
    level: Visibility | None  # None means denied
    reason: Reason

    @property
    def allowed(self) -> bool:
        return self.level is not None


def effective_visibility(facts: Facts) -> Decision:
    if facts.is_self:
        return Decision(Visibility.FULL, "self")
    if facts.blocked:
        return Decision(None, "blocked")
    if not facts.friends and not facts.shared_groups:
        return Decision(None, "no_relationship")
    if facts.override is not None:
        return Decision(facts.override, "override")
    if facts.shared_groups:
        levels = [level or facts.default for level in facts.shared_groups]
        return Decision(min(levels, key=_RESTRICTIVENESS.__getitem__), "group")
    return Decision(facts.default, "default")
