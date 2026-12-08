import uuid
from datetime import datetime

from pydantic import BaseModel


class MeResponse(BaseModel):
    id: uuid.UUID
    created_at: datetime
