"""Import every model module so Base.metadata is complete for Alembic."""

from app.busy_blocks.models import BusyBlock
from app.db.base import Base
from app.groups.models import Group, GroupMember
from app.invites.models import Invite
from app.notifications.models import Notification, NotificationPreference
from app.photos.models import ProfilePhoto
from app.privacy.models import GroupVisibility, PrivacySettings, VisibilityOverride
from app.profiles.models import Profile
from app.relationships.models import Block, Friendship
from app.timetable.models import (
    AcademicHoliday,
    ClassCancellation,
    Exam,
    ExamPeriod,
    Semester,
    TimetableClass,
)
from app.universities.models import University
from app.users.models import User

__all__ = [
    "AcademicHoliday",
    "Base",
    "Block",
    "BusyBlock",
    "ClassCancellation",
    "Exam",
    "ExamPeriod",
    "Friendship",
    "Group",
    "GroupMember",
    "GroupVisibility",
    "Invite",
    "Notification",
    "NotificationPreference",
    "PrivacySettings",
    "Profile",
    "ProfilePhoto",
    "Semester",
    "TimetableClass",
    "University",
    "User",
    "VisibilityOverride",
]
