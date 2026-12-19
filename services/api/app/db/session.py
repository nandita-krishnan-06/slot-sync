import time
from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy import Engine, create_engine, event, exc
from sqlalchemy.orm import Session, sessionmaker

# A connection idle longer than this is checked with a ping before use.
IDLE_PING_SECONDS = 30.0


def make_engine(database_url: str) -> Engine:
    # create_engine does not connect; the pool opens connections on first use.
    engine = create_engine(database_url, pool_size=5, max_overflow=5)
    _ping_only_idle_connections(engine)
    return engine


def _ping_only_idle_connections(engine: Engine) -> None:
    """Check a pooled connection only when it has sat idle (Task 036g).

    pool_pre_ping pings on every checkout, which costs a full round trip to
    the database (tens of milliseconds between the API in Singapore and the
    database in Mumbai) on every request. A connection used seconds ago is
    almost certainly alive; one idle for a while may have been closed by the
    pooler or the network, so that one is pinged and replaced if dead.
    """

    @event.listens_for(engine, "checkin")
    def _checked_in(dbapi_connection, record) -> None:
        record.info["idle_since"] = time.monotonic()

    @event.listens_for(engine, "checkout")
    def _checked_out(dbapi_connection, record, proxy) -> None:
        since = record.info.get("idle_since")
        if since is None or time.monotonic() - since < IDLE_PING_SECONDS:
            return
        try:
            with dbapi_connection.cursor() as cursor:
                cursor.execute("SELECT 1")
            dbapi_connection.rollback()
        except Exception as error:
            # The pool discards this connection and tries a fresh one.
            raise exc.DisconnectionError() from error


def make_session_factory(engine: Engine) -> sessionmaker[Session]:
    return sessionmaker(bind=engine, expire_on_commit=False)


def get_db(request: Request) -> Iterator[Session]:
    """FastAPI dependency: one session per request, always closed."""
    session_factory: sessionmaker[Session] = request.app.state.session_factory
    with session_factory() as session:
        yield session


DbSession = Annotated[Session, Depends(get_db)]
