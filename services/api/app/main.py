import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware

from app.accounts.deletion import router as deletion_router
from app.accounts.lookup import router as accounts_router
from app.auth.jwt import JwksKeyResolver, TokenVerifier
from app.busy_blocks.router import private_validation_errors
from app.busy_blocks.router import router as busy_blocks_router
from app.core.config import CorsSettings, get_settings
from app.db.session import make_engine, make_session_factory
from app.discovery.router import router as discovery_router
from app.extraction.router import router as extraction_router
from app.groups.router import router as groups_router
from app.invites.router import router as invites_router
from app.notifications.router import router as notifications_router
from app.photos.router import router as photos_router
from app.privacy.router import router as privacy_router
from app.profiles.router import router as profiles_router
from app.relationships.router import router as relationships_router
from app.timetable.router import router as timetable_router
from app.universities.router import router as universities_router
from app.users.router import router as users_router


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    engine = make_engine(settings.database_url.get_secret_value())
    app.state.session_factory = make_session_factory(engine)
    app.state.token_verifier = TokenVerifier(
        issuer=settings.jwt_issuer,
        audience=settings.jwt_audience,
        algorithms=settings.jwt_algorithms,
        key_resolver=JwksKeyResolver(settings.jwks_url),
    )
    try:
        yield
    finally:
        engine.dispose()


app = FastAPI(title="SlotSync API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CorsSettings().cors_allowed_origins,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
    # Tokens travel in the Authorization header, never in cookies.
    allow_credentials=False,
)

app.include_router(users_router)
app.include_router(accounts_router)
app.include_router(deletion_router)
app.include_router(profiles_router)
app.include_router(universities_router)
app.include_router(relationships_router)
app.include_router(privacy_router)
app.include_router(photos_router)
app.include_router(groups_router)
app.include_router(invites_router)
app.include_router(timetable_router)
app.include_router(extraction_router)
app.include_router(discovery_router)
app.include_router(busy_blocks_router)
app.include_router(notifications_router)
app.add_exception_handler(RequestValidationError, private_validation_errors)


@app.get("/api/v1/health")
def health() -> dict[str, str]:
    # The deployed commit lets the release workflow wait for a new version
    # (Task 035c). Render sets RENDER_GIT_COMMIT; the repository is public.
    return {"status": "ok", "commit": os.environ.get("RENDER_GIT_COMMIT") or "unknown"}
