"""Profile reads and writes for the signed-in user. No function takes another
user's id from a request: the caller is always the verified token's subject."""

import uuid

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.dependencies import unauthorized
from app.photos.service import own_photo_url
from app.profiles.models import Profile
from app.profiles.schemas import (
    ProfileCreate,
    ProfileResponse,
    ProfileUpdate,
    UniversityRef,
)
from app.universities.models import University
from app.users.models import DeletedAccount, User

USERNAME_UNIQUE = "uq_profiles_username"
PROFILE_PK = "pk_profiles"


def error(status_code: int, code: str, field: str | None = None) -> HTTPException:
    detail: dict[str, str] = {"code": code}
    if field:
        detail["field"] = field
    return HTTPException(status_code=status_code, detail=detail)


def ensure_user(db: Session, user_id: uuid.UUID) -> None:
    """Create the caller's app.users row on first use.

    An account deleted in the last day is never recreated: its access token
    still verifies until it expires, so it is refused like a bad token
    (Task 039).
    """
    if db.get(DeletedAccount, user_id) is not None:
        raise unauthorized()
    db.execute(
        insert(User).values(id=user_id).on_conflict_do_nothing(index_elements=[User.id])
    )


def to_response(db: Session, profile: Profile) -> ProfileResponse:
    if profile.university_id is not None:
        university = db.get(University, profile.university_id)
        assert university is not None  # FK with ON DELETE RESTRICT
        ref = UniversityRef(id=university.id, name=university.name)
    else:
        assert profile.custom_university is not None  # CHECK one_university
        ref = UniversityRef(id=None, name=profile.custom_university)
    return ProfileResponse(
        username=profile.username,
        display_name=profile.display_name,
        university=ref,
        degree=profile.degree,
        department=profile.department,
        graduation_year=profile.graduation_year,
        photo_url=own_photo_url(db, profile.user_id),
        created_at=profile.created_at,
        updated_at=profile.updated_at,
    )


def _require_known_university(db: Session, university_id: uuid.UUID | None) -> None:
    if university_id is not None and db.get(University, university_id) is None:
        raise error(422, "unknown_university", "university_id")


def _constraint(exc: IntegrityError) -> str | None:
    diag = getattr(exc.orig, "diag", None)
    return getattr(diag, "constraint_name", None)


def create_profile(db: Session, user_id: uuid.UUID, body: ProfileCreate) -> Profile:
    _require_known_university(db, body.university_id)
    ensure_user(db, user_id)
    profile = Profile(user_id=user_id, **body.model_dump())
    db.add(profile)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        # The unique constraints decide races: of two simultaneous requests
        # for one username, exactly one commits.
        constraint = _constraint(exc)
        if constraint == USERNAME_UNIQUE:
            raise error(409, "username_taken", "username") from None
        if constraint == PROFILE_PK:
            raise error(409, "profile_exists") from None
        raise
    db.refresh(profile)
    return profile


def update_profile(db: Session, user_id: uuid.UUID, body: ProfileUpdate) -> Profile:
    profile = db.get(Profile, user_id, with_for_update=True)
    if profile is None:
        raise error(status.HTTP_404_NOT_FOUND, "profile_required")
    changes = body.model_dump(exclude_unset=True)
    if {"university_id", "custom_university"} & changes.keys():
        # Switching between a listed and a custom university clears the other.
        changes["university_id"] = body.university_id
        changes["custom_university"] = body.custom_university
    _require_known_university(db, changes.get("university_id"))
    for field, value in changes.items():
        setattr(profile, field, value)
    profile.updated_at = func.now()
    db.commit()
    db.refresh(profile)
    return profile
