from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_returns_liveness():
    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert response.headers["content-type"] == "application/json"


def test_health_allows_local_frontend_origin_without_credentials():
    origin = "http://localhost:3000"

    response = client.get("/api/v1/health", headers={"Origin": origin})

    assert response.headers["access-control-allow-origin"] == origin
    assert "access-control-allow-credentials" not in response.headers


def test_health_has_no_cors_permission_for_another_origin():
    response = client.get("/api/v1/health", headers={"Origin": "http://127.0.0.1:3000"})

    assert response.status_code == 200
    assert "access-control-allow-origin" not in response.headers
