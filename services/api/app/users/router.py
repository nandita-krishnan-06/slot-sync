from fastapi import APIRouter, Response
from sqlalchemy.dialects.postgresql import insert

from app.auth.dependencies import CurrentUser
from app.db.session import DbSession
from app.users.models import User
from app.users.schemas import MeResponse

router = APIRouter(prefix="/api/v1", tags=["users"])


@router.get("/me", response_model=MeResponse)
def read_me(response: Response, user: CurrentUser, db: DbSession) -> MeResponse:
    """Return the caller's application account, creating it on first use."""
    db.execute(
        insert(User).values(id=user.id).on_conflict_do_nothing(index_elements=[User.id])
    )
    db.commit()
    account = db.get(User, user.id)
    if account is None:  # deleted between insert and read; extremely unlikely
        raise RuntimeError("account row missing after insert")
    response.headers["Cache-Control"] = "no-store"
    return MeResponse(id=account.id, created_at=account.created_at)
