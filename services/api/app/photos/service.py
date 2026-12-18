"""Profile photos: upload, removal, who may see them, and their URLs
(Task 033a; plan decisions D1 to D5).

Storage and the database are two systems, so the order of writes matters.
An upload stores the new file under a fresh random name first, then points
the person's row at it and commits, and only then deletes the old file. A
failure at any step can leave an unreferenced file (cleaned up later by
scripts/sweep_photos.py) but never a row pointing at a missing file.
"""

import logging
import uuid
from enum import StrEnum

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.photos import storage as photo_storage
from app.photos.image import ImageRejected, process_photo
from app.photos.models import ProfilePhoto
from app.privacy.models import DEFAULT_PHOTO_VISIBILITY, PrivacySettings
from app.privacy.policy import DEFAULT_VISIBILITY, Facts

logger = logging.getLogger(__name__)


class PhotoAudience(StrEnum):
    everyone = "everyone"
    friends = "friends"
    no_one = "no_one"


def error(status_code: int, code: str) -> HTTPException:
    return HTTPException(status_code=status_code, detail={"code": code})


def may_see_photo(audience: PhotoAudience, facts: Facts) -> bool:
    """The photo rule (D3). The owner always sees their own photo; a block in
    either direction always hides it; otherwise the owner's choice decides.
    "Friends" means accepted friends only, not group co-members."""
    if facts.is_self:
        return True
    if facts.blocked:
        return False
    if audience is PhotoAudience.everyone:
        return True
    if audience is PhotoAudience.friends:
        return facts.friends
    return False


def photo_audience(db: Session, owner: uuid.UUID) -> PhotoAudience:
    value = db.scalar(
        select(PrivacySettings.photo_visibility).where(PrivacySettings.user_id == owner)
    )
    return PhotoAudience(value or DEFAULT_PHOTO_VISIBILITY)


def set_photo_audience(db: Session, me: uuid.UUID, audience: PhotoAudience) -> None:
    db.execute(
        insert(PrivacySettings)
        .values(
            user_id=me,
            default_visibility=DEFAULT_VISIBILITY.value,
            photo_visibility=audience.value,
        )
        .on_conflict_do_update(
            index_elements=[PrivacySettings.user_id],
            set_={"photo_visibility": audience.value},
        )
    )
    db.commit()


def _storage() -> photo_storage.PhotoStorage:
    try:
        return photo_storage.get_storage(get_settings())
    except photo_storage.StorageUnavailable:
        raise error(503, "photo_storage_unavailable") from None


def photo_url(db: Session, owner: uuid.UUID, facts: Facts) -> str | None:
    """A signed URL for `owner`'s photo if the viewer described by `facts`
    may see it, else None. None also when there is no photo or Storage is
    unreachable: a page then shows the default avatar rather than failing.
    Callers pass the facts they already loaded for the same pair."""
    path = db.scalar(
        select(ProfilePhoto.object_path).where(ProfilePhoto.user_id == owner)
    )
    if path is None or not may_see_photo(photo_audience(db, owner), facts):
        return None
    try:
        storage = photo_storage.get_storage(get_settings())
        return storage.signed_urls([path]).get(path)
    except photo_storage.StorageUnavailable as exc:
        logger.warning("photo url unavailable: %s", exc)
        return None


def own_photo_url(db: Session, me: uuid.UUID) -> str | None:
    return photo_url(db, me, Facts(is_self=True, blocked=False, friends=False))


def _delete_quietly(storage: photo_storage.PhotoStorage, path: str) -> None:
    try:
        storage.delete([path])
    except photo_storage.StorageUnavailable as exc:
        # The sweep removes it later; the row no longer points at it.
        logger.warning("old photo not deleted: %s", exc)


def delete_file_quietly(path: str) -> None:
    """Best-effort removal of a file no row points to any more, such as a
    deleted account's photo (Task 039). The sweep catches any failure."""
    try:
        storage = photo_storage.get_storage(get_settings())
    except photo_storage.StorageUnavailable:
        return
    _delete_quietly(storage, path)


def upload(db: Session, me: uuid.UUID, data: bytes) -> None:
    """Replace the caller's photo with the processed upload. Raises
    ImageRejected for a bad image and 503 when Storage is unavailable."""
    processed = process_photo(data)
    storage = _storage()
    path = f"{me}/{uuid.uuid4().hex}.webp"
    try:
        storage.upload(path, processed)
    except photo_storage.StorageUnavailable as exc:
        logger.warning("photo upload failed: %s", exc)
        raise error(503, "photo_storage_unavailable") from None
    try:
        current = db.scalar(
            select(ProfilePhoto).where(ProfilePhoto.user_id == me).with_for_update()
        )
        old_path = current.object_path if current else None
        if current is None:
            db.add(ProfilePhoto(user_id=me, object_path=path, version=1))
        else:
            current.object_path = path
            current.version += 1
        db.commit()
    except BaseException:
        db.rollback()
        _delete_quietly(storage, path)
        raise
    if old_path is not None:
        _delete_quietly(storage, old_path)


def remove(db: Session, me: uuid.UUID) -> None:
    current = db.scalar(
        select(ProfilePhoto).where(ProfilePhoto.user_id == me).with_for_update()
    )
    if current is None:
        raise error(404, "photo_not_found")
    path = current.object_path
    db.delete(current)
    db.commit()
    try:
        storage = photo_storage.get_storage(get_settings())
    except photo_storage.StorageUnavailable:
        return  # the sweep removes the file once Storage is configured
    _delete_quietly(storage, path)


def sweep(
    db: Session,
    storage: photo_storage.PhotoStorage,
    min_age_seconds: float,
    dry_run: bool = False,
) -> tuple[int, list[str]]:
    """Delete files no profile points to (account deletions, failed cleanups).

    Only files older than `min_age_seconds` are considered, so an upload
    whose row has not been committed yet is never swept. Returns how many
    files were checked and the orphans found (deleted unless `dry_run`).
    """
    files = storage.list_paths(min_age_seconds=min_age_seconds)
    kept = set(db.scalars(select(ProfilePhoto.object_path)))
    orphans = sorted(set(files) - kept)
    if not dry_run:
        for start in range(0, len(orphans), 100):
            storage.delete(orphans[start : start + 100])
    return len(files), orphans


__all__ = [
    "ImageRejected",
    "PhotoAudience",
    "delete_file_quietly",
    "may_see_photo",
    "own_photo_url",
    "photo_audience",
    "photo_url",
    "remove",
    "set_photo_audience",
    "sweep",
    "upload",
]
