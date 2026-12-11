"""Integration tests for the FastAPI endpoints using HTTPX test client."""
from __future__ import annotations

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app
from app.registry import object_registry
from app.scenarios import scenario_registry


@pytest.fixture
async def client():
    # httpx's ASGITransport does not run FastAPI's lifespan, so the registries
    # are loaded explicitly here to exercise real config loading in tests.
    object_registry.load()
    scenario_registry.load()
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
async def test_objects_list_contains_demo_school(client):
    r = await client.get("/api/v1/objects")
    body = r.json()
    ids = [o["id"] for o in body]
    assert "school-a1" in ids
    school = next(o for o in body if o["id"] == "school-a1")
    # all demo fixture resources start above their reserve_level -> ok
    assert school["status"] == "ok"


@pytest.mark.anyio
async def test_object_detail_resource_status(client):
    r = await client.get("/api/v1/objects/school-a1")
    assert r.status_code == 200
    body = r.json()
    resources = {res["resource_id"]: res for res in body["resources"]}
    assert resources["battery-dc"]["status"] == "ok"  # 85 kWh > 20 kWh reserve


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
    r = await client.post("/api/v1/simulation/start", json={"scenario_id": "normal-day"})
    assert r.status_code == 200
    assert r.json()["started"] is True

    r = await client.get("/api/v1/simulation/status")
    assert r.json()["running"] is True
    assert r.json()["scenario_id"] == "normal-day"

    r = await client.post("/api/v1/simulation/stop")
    assert r.status_code == 200

    r = await client.post("/api/v1/simulation/reset")
    assert r.status_code == 200

    r = await client.get("/api/v1/simulation/status")
    assert r.json()["running"] is False


@pytest.mark.anyio
async def test_simulation_start_unknown_scenario_returns_404(client):
    r = await client.post("/api/v1/simulation/start", json={"scenario_id": "no-such-scenario"})
    assert r.status_code == 404


@pytest.mark.anyio
async def test_simulation_step_advances_sim_time(client):
    await client.post("/api/v1/simulation/start", json={"scenario_id": "voltage-sag"})
    r = await client.post("/api/v1/simulation/step")
    assert r.status_code == 200
    body = r.json()
    assert body["sim_time"] == pytest.approx(1.0)  # voltage-sag step_seconds=60 -> 1 minute
    assert body["running"] is True
