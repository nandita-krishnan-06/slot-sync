from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_returns_liveness(monkeypatch):
    monkeypatch.delenv("RENDER_GIT_COMMIT", raising=False)
    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "commit": "unknown"}
    assert response.headers["content-type"] == "application/json"


def test_health_reports_the_deployed_commit(monkeypatch):
    monkeypatch.setenv("RENDER_GIT_COMMIT", "abc123")
    assert client.get("/api/v1/health").json()["commit"] == "abc123"


def test_health_allows_local_frontend_origin_without_credentials():
    origin = "http://localhost:3000"

    response = client.get("/api/v1/health", headers={"Origin": origin})

    assert response.headers["access-control-allow-origin"] == origin
    assert "access-control-allow-credentials" not in response.headers


def test_health_has_no_cors_permission_for_another_origin():
    response = client.get("/api/v1/health", headers={"Origin": "http://127.0.0.1:3000"})

    assert response.status_code == 200
    assert "access-control-allow-origin" not in response.headers
