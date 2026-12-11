"""Integration tests for the FastAPI endpoints using HTTPX test client."""
from __future__ import annotations

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app


@pytest.fixture
async def client():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac


@pytest.mark.anyio
async def test_health(client):
    r = await client.get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert "ts" in body
    assert "version" in body


@pytest.mark.anyio
async def test_objects_list_returns_array(client):
    r = await client.get("/api/v1/objects")
    assert r.status_code == 200
    assert isinstance(r.json(), list)


@pytest.mark.anyio
async def test_object_not_found(client):
    r = await client.get("/api/v1/objects/nonexistent-object")
    assert r.status_code == 404


@pytest.mark.anyio
async def test_events_list_returns_array(client):
    r = await client.get("/api/v1/events")
    assert r.status_code == 200
    assert isinstance(r.json(), list)


@pytest.mark.anyio
async def test_simulation_status(client):
    r = await client.get("/api/v1/simulation/status")
    assert r.status_code == 200
    body = r.json()
    assert "running" in body
    assert "sim_time" in body


@pytest.mark.anyio
async def test_simulation_start_stop_reset(client):
    r = await client.post("/api/v1/simulation/start", json={"scenario_id": "test-scenario"})
    assert r.status_code == 200
    assert r.json()["started"] is True

    r = await client.get("/api/v1/simulation/status")
    assert r.json()["running"] is True
    assert r.json()["scenario_id"] == "test-scenario"

    r = await client.post("/api/v1/simulation/stop")
    assert r.status_code == 200

    r = await client.post("/api/v1/simulation/reset")
    assert r.status_code == 200

    r = await client.get("/api/v1/simulation/status")
    assert r.json()["running"] is False
