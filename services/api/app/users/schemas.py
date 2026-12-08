import uuid
from datetime import datetime

from pydantic import BaseModel

from app.profiles.schemas import ProfileResponse


class MeResponse(BaseModel):
    id: uuid.UUID
    created_at: datetime
    # null until onboarding has saved the required profile fields.
    profile: ProfileResponse | None
