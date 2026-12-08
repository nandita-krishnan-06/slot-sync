import logging
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.auth.jwt import AuthenticatedUser, AuthenticationError, TokenVerifier

logger = logging.getLogger(__name__)

# auto_error=False so every failure goes through the same 401 below.
bearer_scheme = HTTPBearer(auto_error=False)


def _unauthorized() -> HTTPException:
    # One response for every failure, so callers learn nothing about which
    # check failed.
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Not authenticated",
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> AuthenticatedUser:
    """FastAPI dependency: the verified caller, or 401.

    Tokens are accepted only from the Authorization header. The API ignores
    cookies, so cross-site request forgery cannot ride on a browser session.
    """
    if credentials is None or credentials.scheme.lower() != "bearer":
        logger.debug("rejected request: missing bearer credentials")
        raise _unauthorized()
    verifier: TokenVerifier = request.app.state.token_verifier
    try:
        return verifier.verify(credentials.credentials)
    except AuthenticationError as exc:
        # The reason never includes the token itself.
        logger.debug("rejected token: %s", exc.reason)
        raise _unauthorized() from None


CurrentUser = Annotated[AuthenticatedUser, Depends(get_current_user)]
