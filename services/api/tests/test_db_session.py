"""Pooled connections are pinged only after sitting idle (Task 036g)."""

from sqlalchemy import create_engine, text

from app.db import session


def _engine(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'db.sqlite'}", pool_size=1)
    session._ping_only_idle_connections(engine)
    return engine


def test_recent_connection_is_reused_without_a_ping(tmp_path, monkeypatch):
    engine = _engine(tmp_path)
    monkeypatch.setattr(session.time, "monotonic", lambda: 0.0)
    with engine.connect() as conn:
        first = conn.connection.dbapi_connection
    with engine.connect() as conn:
        # Same connection, handed out again without being replaced.
        assert conn.connection.dbapi_connection is first


def test_idle_dead_connection_is_replaced(tmp_path, monkeypatch):
    engine = _engine(tmp_path)
    clock = {"now": 0.0}
    monkeypatch.setattr(session.time, "monotonic", lambda: clock["now"])
    with engine.connect() as conn:
        first = conn.connection.dbapi_connection
    first.close()  # the server or network dropped it while idle
    clock["now"] = session.IDLE_PING_SECONDS + 1
    with engine.connect() as conn:
        assert conn.execute(text("SELECT 1")).scalar_one() == 1
        assert conn.connection.dbapi_connection is not first
