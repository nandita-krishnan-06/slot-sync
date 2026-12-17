from typing import Annotated

from fastapi import APIRouter, Query, Response
from sqlalchemy import case, func, or_, select

from app.auth.dependencies import CurrentUser
from app.db.session import DbSession
from app.universities.models import University
from app.universities.schemas import UniversityOut

router = APIRouter(prefix="/api/v1", tags=["universities"])


def _escape_like(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


@router.get("/universities", response_model=list[UniversityOut])
def search_universities(
    response: Response,
    _user: CurrentUser,
    db: DbSession,
    q: Annotated[str, Query(max_length=100)] = "",
    limit: Annotated[int, Query(ge=1, le=500)] = 10,
) -> list[University]:
    """Case-insensitive search of the university list and its short names,
    prefix matches first. With no query and a large limit it returns the
    whole list, which the web app filters as the student types (036a).

    Signed-in users only: onboarding is the only caller, and requiring a token
    keeps the surface area of anonymous endpoints minimal.
    """
    query = select(University)
    term = q.strip()
    if term:
        pattern = _escape_like(term)
        aliases = func.array_to_string(University.aliases, " | ")
        query = query.where(
            or_(
                University.name.ilike(f"%{pattern}%", escape="\\"),
                aliases.ilike(f"%{pattern}%", escape="\\"),
            )
        )
        starts = case((University.name.ilike(f"{pattern}%", escape="\\"), 0), else_=1)
        query = query.order_by(starts, University.name)
    else:
        query = query.order_by(University.name)
    # Public reference data: browsers may cache it briefly.
    response.headers["Cache-Control"] = "private, max-age=300"
    return list(db.scalars(query.limit(limit)))
