"""Import every model module so Base.metadata is complete for Alembic."""

from app.db.base import Base
from app.groups.models import Group, GroupMember
from app.invites.models import Invite
from app.privacy.models import PrivacySettings, VisibilityOverride
from app.profiles.models import Profile
from app.relationships.models import Block, Friendship
from app.universities.models import University
from app.users.models import User

__all__ = [
    "Base",
    "Block",
    "Friendship",
    "Group",
    "GroupMember",
    "Invite",
    "PrivacySettings",
    "Profile",
    "University",
    "User",
    "VisibilityOverride",
]
