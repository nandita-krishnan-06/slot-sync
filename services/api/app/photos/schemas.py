from pydantic import BaseModel, ConfigDict

from app.photos.service import PhotoAudience


class PhotoOut(BaseModel):
    """The caller's own photo. `photo_url` is a signed URL valid for at
    least 30 minutes, or null when there is no photo."""

    photo_url: str | None
    photo_visibility: PhotoAudience


class PhotoVisibilityUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    photo_visibility: PhotoAudience
