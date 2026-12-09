"""Import every model module so Base.metadata is complete for Alembic."""

from app.db.base import Base
from app.profiles.models import Profile
from app.relationships.models import Block, Friendship
from app.universities.models import University
from app.users.models import User

__all__ = ["Base", "Block", "Friendship", "Profile", "University", "User"]
