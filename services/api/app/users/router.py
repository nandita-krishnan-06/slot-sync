from fastapi import APIRouter, Response

from app.auth.dependencies import CurrentUser
from app.db.session import DbSession
from app.profiles import service as profiles
from app.profiles.models import Profile
from app.users.models import User
from app.users.schemas import MeResponse

router = APIRouter(prefix="/api/v1", tags=["users"])


@router.get("/me", response_model=MeResponse)
def read_me(response: Response, user: CurrentUser, db: DbSession) -> MeResponse:
    """Return the caller's account and profile, creating the account on first use.

    `profile` is null until onboarding finishes; the web app uses that to
    decide between onboarding and Home.
    """
    profiles.ensure_user(db, user.id)
    db.commit()
    account = db.get(User, user.id)
    if account is None:  # deleted between insert and read; extremely unlikely
        raise RuntimeError("account row missing after insert")
    profile = db.get(Profile, user.id)
    response.headers["Cache-Control"] = "no-store"
    return MeResponse(
        id=account.id,
        created_at=account.created_at,
        profile=profiles.to_response(db, profile) if profile else None,
    )
