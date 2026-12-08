from fastapi import APIRouter, Response, status

from app.auth.dependencies import CurrentUser
from app.db.session import DbSession
from app.profiles import service
from app.profiles.schemas import ProfileCreate, ProfileResponse, ProfileUpdate

router = APIRouter(prefix="/api/v1/me", tags=["profiles"])

ERRORS = {
    401: {"description": "Not authenticated"},
    409: {"description": "username_taken or profile_exists"},
    422: {"description": "Invalid fields, unknown_university"},
}


@router.post(
    "/profile",
    response_model=ProfileResponse,
    status_code=status.HTTP_201_CREATED,
    responses=ERRORS,
)
def create_my_profile(
    body: ProfileCreate, response: Response, user: CurrentUser, db: DbSession
) -> ProfileResponse:
    """Create the caller's profile. Called once, when onboarding finishes."""
    profile = service.create_profile(db, user.id, body)
    response.headers["Cache-Control"] = "no-store"
    return service.to_response(db, profile)


@router.patch(
    "/profile",
    response_model=ProfileResponse,
    responses=ERRORS | {404: {"description": "profile_required"}},
)
def update_my_profile(
    body: ProfileUpdate, response: Response, user: CurrentUser, db: DbSession
) -> ProfileResponse:
    """Edit the caller's own profile. The username cannot be changed."""
    profile = service.update_profile(db, user.id, body)
    response.headers["Cache-Control"] = "no-store"
    return service.to_response(db, profile)
