import uuid

from pydantic import BaseModel


class UniversityOut(BaseModel):
    id: uuid.UUID
    name: str
    city: str | None
    state: str | None
    aliases: list[str]
