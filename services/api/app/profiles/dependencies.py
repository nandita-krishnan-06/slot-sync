from typing import Annotated

from fastapi import Depends, HTTPException, status

from app.auth.dependencies import CurrentUser
from app.db.session import DbSession
from app.profiles.models import Profile


def require_profile(user: CurrentUser, db: DbSession) -> Profile:
    """FastAPI dependency for features that need finished onboarding.

    Friends, groups and timetables (later milestones) depend on this, so a
    signed-in user without a profile is refused by the server, not only
    redirected by the web app.
    """
    profile = db.get(Profile, user.id)
    if profile is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail={"code": "profile_required"}
        )
    return profile


RequireProfile = Annotated[Profile, Depends(require_profile)]
