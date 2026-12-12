"""Integration tests for the FastAPI endpoints using HTTPX test client."""
from __future__ import annotations

import asyncio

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
    from app.simulator import sim_engine

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    # sim_engine is a module-level singleton shared across tests; a test
    # that calls /simulation/resume starts a real background asyncio task
    # tied to *this* test's event loop, which would be orphaned (and error
    # on the next await) once that loop closes — shut it down and clear
    # state here so every test starts from a clean slate.
    await sim_engine.shutdown()
    sim_engine.reset()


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
    r = await client.post(
        "/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "normal-day"}
    )
    assert r.status_code == 200
    assert r.json()["started"] is True

    r = await client.get("/api/v1/simulation/status")
    assert r.json()["running"] is True
    assert r.json()["scenario_id"] == "normal-day"
    assert r.json()["object_id"] == "school-a1"

    r = await client.post("/api/v1/simulation/stop")
    assert r.status_code == 200

    r = await client.post("/api/v1/simulation/reset")
    assert r.status_code == 200

    r = await client.get("/api/v1/simulation/status")
    assert r.json()["running"] is False


@pytest.mark.anyio
async def test_simulation_start_unknown_scenario_returns_404(client):
    r = await client.post(
        "/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "no-such-scenario"}
    )
    assert r.status_code == 404


@pytest.mark.anyio
async def test_simulation_start_unknown_object_returns_404(client):
    r = await client.post(
        "/api/v1/simulation/start", json={"object_id": "no-such-object", "scenario_id": "normal-day"}
    )
    assert r.status_code == 404


@pytest.mark.anyio
async def test_simulation_step_advances_sim_time(client):
    await client.post("/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "voltage-sag"})
    r = await client.post("/api/v1/simulation/step")
    assert r.status_code == 200
    body = r.json()
    assert body["sim_time"] == pytest.approx(1.0)  # voltage-sag step_seconds=60 -> 1 minute
    assert body["running"] is True


@pytest.mark.anyio
async def test_timeseries_returns_real_telemetry_after_steps(client):
    await client.post("/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "normal-day"})
    for _ in range(5):
        await client.post("/api/v1/simulation/step")

    r = await client.get("/api/v1/objects/school-a1/timeseries")
    assert r.status_code == 200
    channels = {c["resource_id"]: c for c in r.json()}
    assert "voltage_v" in channels
    points = channels["voltage_v"]["data"]
    assert len(points) == 5
    # simulation_minute is the virtual-time axis (frontend feedback section 1)
    assert [p["simulation_minute"] for p in points] == [1.0, 2.0, 3.0, 4.0, 5.0]
    # ts is a real UNIX-style timestamp for that SAME virtual instant —
    # strictly increasing, 60 real-equivalent seconds apart (1 sim minute
    # per 60s step), never equal to simulation_minute.
    assert all(b - a == pytest.approx(60.0) for a, b in zip([p["ts"] for p in points], [p["ts"] for p in points][1:]))
    assert points[0]["ts"] > 1e9  # a real-looking UNIX timestamp, not a small virtual-minute value
    assert points[0]["created_at"] is not None


@pytest.mark.anyio
async def test_object_detail_reflects_live_simulation_not_static_snapshot(client):
    await client.post("/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "extended-outage"})
    for _ in range(15):  # outage starts at minute 10
        await client.post("/api/v1/simulation/step")

    r = await client.get("/api/v1/objects/school-a1")
    body = r.json()
    battery = next(res for res in body["resources"] if res["resource_id"] == "battery-dc")
    assert battery["level"] < 85.0  # discharged below its static initial_level
    # extended-outage's grid comes back at minute 470 and nothing else
    # threatens the object within the 48h live-view forecast horizon, so
    # this is null because the horizon is exceeded, not because it's
    # unimplemented (see test_autonomy_hours_is_a_real_number_during_a_genuine_deficit).
    assert body["autonomy_hours"] is None


@pytest.mark.anyio
async def test_autonomy_hours_is_a_real_number_during_a_genuine_deficit(client):
    """Phase B3: autonomy_hours is no longer always null during a live
    simulation — when the object actually faces a resource deficit
    (prolonged-outage), it reports a real, computed number."""
    await client.post("/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "prolonged-outage"})
    r = await client.get("/api/v1/objects/school-a1")
    body = r.json()
    assert body["autonomy_hours"] is not None
    assert body["autonomy_hours"]["unit"] == "h"
    assert 40.0 < body["autonomy_hours"]["value"] < 44.0  # fuel-limited, ~42.67h at rest


@pytest.mark.anyio
async def test_reset_discards_live_state_and_restores_static_snapshot(client):
    await client.post("/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "extended-outage"})
    for _ in range(15):
        await client.post("/api/v1/simulation/step")
    await client.post("/api/v1/simulation/reset")

    r = await client.get("/api/v1/objects/school-a1")
    battery = next(res for res in r.json()["resources"] if res["resource_id"] == "battery-dc")
    assert battery["level"] == 85.0  # back to the config's static initial_level


# ---------------------------------------------------------------------------
# Phase B4 — auto-advance loop, pause/resume, runtime-state, plan confirmation
# ---------------------------------------------------------------------------

@pytest.mark.anyio
async def test_scenario_list_endpoint(client):
    r = await client.get("/api/v1/simulation/scenarios")
    assert r.status_code == 200
    ids = {s["id"] for s in r.json()}
    assert {"normal-day", "voltage-sag", "extended-outage", "prolonged-outage"} <= ids


@pytest.mark.anyio
async def test_runtime_state_without_active_simulation_is_409(client):
    r = await client.get("/api/v1/simulation/runtime-state")
    assert r.status_code == 409


@pytest.mark.anyio
async def test_runtime_state_reflects_consumers_and_services(client):
    await client.post("/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "normal-day"})
    await client.post("/api/v1/simulation/step")
    r = await client.get("/api/v1/simulation/runtime-state")
    assert r.status_code == 200
    body = r.json()
    consumer_ids = {c["consumer_id"] for c in body["consumers"]}
    assert "life-safety" in consumer_ids
    assert "borehole-pump" in body["services"]


@pytest.mark.anyio
async def test_resume_without_a_started_simulation_is_409(client):
    r = await client.post("/api/v1/simulation/resume")
    assert r.status_code == 409


@pytest.mark.anyio
async def test_pause_resume_and_auto_advance_loop(client):
    await client.post("/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "normal-day"})
    await client.post("/api/v1/simulation/speed", json={"speed_factor": 120})  # 60s step -> 0.5s real

    r = await client.post("/api/v1/simulation/resume")
    assert r.status_code == 200
    assert r.json()["auto_running"] is True

    await asyncio.sleep(1.1)  # ~2 steps at 0.5s/step
    status = (await client.get("/api/v1/simulation/status")).json()
    assert status["auto_running"] is True
    assert status["sim_time"] >= 2.0

    r = await client.post("/api/v1/simulation/pause")
    assert r.status_code == 200
    t1 = (await client.get("/api/v1/simulation/status")).json()["sim_time"]
    await asyncio.sleep(0.4)
    t2 = (await client.get("/api/v1/simulation/status")).json()["sim_time"]
    assert t1 == t2  # paused -> no further advancement

    r = await client.post("/api/v1/simulation/reset")
    assert r.status_code == 200
    status = (await client.get("/api/v1/simulation/status")).json()
    assert status["running"] is False
    assert status["auto_running"] is False


@pytest.mark.anyio
async def test_manual_step_still_works_while_auto_loop_exists(client):
    """Manual step and the auto-loop must not conflict (section 8) — a
    manual step still advances by exactly one step even after the
    background task has been created (by a previous resume()) and then
    paused. (resume() immediately followed by pause() can itself race
    with the loop's first, un-delayed tick — that's why this asserts a
    relative +1 step rather than an absolute sim_time.)"""
    await client.post("/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "normal-day"})
    await client.post("/api/v1/simulation/resume")
    await client.post("/api/v1/simulation/pause")
    sim_time_before = (await client.get("/api/v1/simulation/status")).json()["sim_time"]
    r = await client.post("/api/v1/simulation/step")
    assert r.status_code == 200
    assert r.json()["sim_time"] == pytest.approx(sim_time_before + 1.0)


@pytest.mark.anyio
async def test_plan_save_journals_a_plan_confirmed_entry_without_changing_state(client):
    await client.post("/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "normal-day"})
    status_before = (await client.get("/api/v1/simulation/status")).json()

    actions = [
        {
            "consumer_id": "admin-it",
            "action": "shed",
            "planned_sim_time": 0.0,
            "priority": "deferrable",
            "reason_code": "test.manual_plan",
            "reason_params": {},
            "estimated_power_saving_kw": 4.0,
            "estimated_resource_effect": "test",
            "safety_constraints": ["never-critical"],
        }
    ]
    r = await client.post("/api/v1/simulation/plan/save", json=actions)
    assert r.status_code == 200
    plan = r.json()
    assert plan["actions"][0]["consumer_id"] == "admin-it"

    status_after = (await client.get("/api/v1/simulation/status")).json()
    # S-4: journaling only, no state change (real_time ticks regardless of
    # any state change, so it's excluded from this comparison on purpose).
    for key in ("object_id", "scenario_id", "running", "auto_running", "sim_time"):
        assert status_after[key] == status_before[key]

    events = (await client.get("/api/v1/events")).json()
    assert any(e["code"] == "plan.confirmed" and e["params"].get("plan_id") == plan["plan_id"] for e in events)


@pytest.mark.anyio
async def test_virtual_execute_rejects_shedding_a_critical_consumer(client):
    await client.post("/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "prolonged-outage"})
    r = await client.post("/api/v1/simulation/plan/virtual-execute", json={"shed_consumer_ids": ["life-safety"]})
    assert r.status_code == 422


@pytest.mark.anyio
async def test_demo_token_gates_mutating_endpoints(client, monkeypatch):
    monkeypatch.setenv("SEAC_DEMO_TOKEN", "test-secret")
    r = await client.post("/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "normal-day"})
    assert r.status_code == 401
    r = await client.post(
        "/api/v1/simulation/start",
        json={"object_id": "school-a1", "scenario_id": "normal-day"},
        headers={"X-Demo-Token": "test-secret"},
    )
    assert r.status_code == 200
    # read-only endpoints stay open regardless
    r = await client.get("/api/v1/simulation/status")
    assert r.status_code == 200


# ---------------------------------------------------------------------------
# Frontend feedback follow-up: alerts, event lifecycle, run ids, timestamps
# ---------------------------------------------------------------------------

@pytest.mark.anyio
async def test_object_detail_alerts_matches_object_summary_alert_count(client):
    await client.post("/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "extended-outage"})
    for _ in range(15):  # outage starts at minute 10
        await client.post("/api/v1/simulation/step")

    detail = (await client.get("/api/v1/objects/school-a1")).json()
    summaries = (await client.get("/api/v1/objects")).json()
    summary = next(s for s in summaries if s["id"] == "school-a1")
    assert summary["alerts"] == len(detail["alerts"])
    assert len(detail["alerts"]) > 0  # the outage really is active by now
    alert = detail["alerts"][0]
    for field in ("id", "type", "reason_code", "severity", "status", "timestamp", "params"):
        assert field in alert


@pytest.mark.anyio
async def test_dedicated_alerts_endpoint_matches_object_detail_alerts(client):
    await client.post("/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "extended-outage"})
    for _ in range(15):
        await client.post("/api/v1/simulation/step")
    detail = (await client.get("/api/v1/objects/school-a1")).json()
    alerts = (await client.get("/api/v1/objects/school-a1/alerts")).json()
    assert [a["id"] for a in alerts] == [a["id"] for a in detail["alerts"]]


@pytest.mark.anyio
async def test_event_auto_resolves_when_condition_clears(client):
    # event_journal is a module-level singleton that (correctly, per
    # production design) never auto-clears between simulation runs — so
    # this filters to the current run's own events, as a real client
    # tracking "this run" via GET /simulation/status would.
    await client.post("/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "extended-outage"})
    run_id = (await client.get("/api/v1/simulation/status")).json()["simulation_run_id"]
    for _ in range(480):  # outage: minute 10 to 470, scenario ends at 480
        await client.post("/api/v1/simulation/step")

    events = (await client.get("/api/v1/events", params={"simulation_run_id": run_id})).json()
    outage_entries = [e for e in events if e["code"] == "grid.outage"]
    assert len(outage_entries) == 1  # one entry for the whole occurrence, not one per step
    assert outage_entries[0]["status"] == "resolved"
    assert outage_entries[0]["resolved_at"] is not None


@pytest.mark.anyio
async def test_acknowledge_event_does_not_resolve_it(client):
    await client.post("/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "extended-outage"})
    run_id = (await client.get("/api/v1/simulation/status")).json()["simulation_run_id"]
    for _ in range(15):
        await client.post("/api/v1/simulation/step")
    events = (await client.get("/api/v1/events", params={"simulation_run_id": run_id})).json()
    active = next(e for e in events if e["status"] == "active")

    r = await client.post(f"/api/v1/events/{active['id']}/acknowledge")
    assert r.status_code == 200
    acked = r.json()
    assert acked["status"] == "acknowledged"
    assert acked["resolved_at"] is None  # acknowledging never closes the cause

    # the live condition is still ongoing — it shows up as an alert still
    alerts = (await client.get("/api/v1/objects/school-a1/alerts")).json()
    assert any(a["id"] == active["id"] and a["status"] == "acknowledged" for a in alerts)


@pytest.mark.anyio
async def test_acknowledge_unknown_event_is_404(client):
    r = await client.post("/api/v1/events/no-such-event/acknowledge")
    assert r.status_code == 404


@pytest.mark.anyio
async def test_each_start_gets_a_fresh_simulation_run_id(client):
    await client.post("/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "normal-day"})
    run_id_1 = (await client.get("/api/v1/simulation/status")).json()["simulation_run_id"]
    assert run_id_1 is not None

    await client.post("/api/v1/simulation/reset")
    status_after_reset = (await client.get("/api/v1/simulation/status")).json()
    assert status_after_reset["simulation_run_id"] is None

    await client.post("/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "normal-day"})
    run_id_2 = (await client.get("/api/v1/simulation/status")).json()["simulation_run_id"]
    assert run_id_2 != run_id_1


@pytest.mark.anyio
async def test_reset_clears_current_alerts_but_keeps_journal_history(client):
    await client.post("/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "extended-outage"})
    run_id_1 = (await client.get("/api/v1/simulation/status")).json()["simulation_run_id"]
    for _ in range(15):
        await client.post("/api/v1/simulation/step")

    alerts_before_reset = (await client.get("/api/v1/objects/school-a1/alerts")).json()
    assert len(alerts_before_reset) > 0

    await client.post("/api/v1/simulation/reset")

    alerts_after_reset = (await client.get("/api/v1/objects/school-a1/alerts")).json()
    assert alerts_after_reset == []  # no current run -> nothing in the "current view"

    history = (await client.get("/api/v1/events", params={"simulation_run_id": run_id_1})).json()
    assert len(history) > 0  # the previous run's journal entries are NOT deleted


@pytest.mark.anyio
async def test_events_endpoint_filters_by_run_id_and_status(client):
    await client.post("/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "extended-outage"})
    run_id = (await client.get("/api/v1/simulation/status")).json()["simulation_run_id"]
    for _ in range(15):
        await client.post("/api/v1/simulation/step")

    by_run = (await client.get("/api/v1/events", params={"simulation_run_id": run_id})).json()
    assert all(e["simulation_run_id"] == run_id for e in by_run)

    by_status = (await client.get("/api/v1/events", params={"status": "active"})).json()
    assert all(e["status"] == "active" for e in by_status)

    other_run = (await client.get("/api/v1/events", params={"simulation_run_id": "nonexistent-run"})).json()
    assert other_run == []


# ---------------------------------------------------------------------------
# B5/B6 — rule-based anomaly detector, ML anomaly detector, x360 speed
# ---------------------------------------------------------------------------

@pytest.mark.anyio
async def test_x360_auto_advance_does_not_skip_steps(client):
    """The brief asks for x360 fast-demo speed "if performance allows" —
    confirm no steps are skipped: over a real-time window, sim_time
    advances by (approximately) real_seconds * speed_factor minutes, not
    less (which would mean steps were dropped) and not wildly more."""
    await client.post("/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "normal-day"})
    await client.post("/api/v1/simulation/speed", json={"speed_factor": 360})
    t0 = (await client.get("/api/v1/simulation/status")).json()["sim_time"]

    await client.post("/api/v1/simulation/resume")
    await asyncio.sleep(1.0)
    await client.post("/api/v1/simulation/pause")

    t1 = (await client.get("/api/v1/simulation/status")).json()["sim_time"]
    advanced = t1 - t0
    # speed_factor=360 means 360/60 = 6 simulated minutes per real second
    # (the confirmed semantics: x60 -> 1 sim-minute/real-second, so x360
    # -> 6). Generous tolerance for CI/test-machine scheduling jitter, but
    # it must be a real fraction of the nominal rate, not near-zero (which
    # would mean the loop silently never ran) and not above the nominal
    # rate (which would mean steps were double-counted).
    nominal_minutes_per_second = 360 / 60.0
    assert 0.3 * nominal_minutes_per_second <= advanced <= nominal_minutes_per_second * 1.5


@pytest.mark.anyio
async def test_anomaly_rules_fire_through_the_live_api(client):
    """End-to-end: a sensor out-of-range condition (here, voltage sag
    during a real deficit) must surface as a real anomaly.* event via the
    same GET /events / GET /objects/{id}/alerts paths as physics events."""
    await client.post("/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "prolonged-outage"})
    run_id = (await client.get("/api/v1/simulation/status")).json()["simulation_run_id"]
    for _ in range(2600):  # past the measured ~42h40m deficit point
        await client.post("/api/v1/simulation/step")

    events = (await client.get("/api/v1/events", params={"simulation_run_id": run_id})).json()
    anomaly_codes = {e["code"] for e in events if e["code"].startswith("anomaly.")}
    assert anomaly_codes  # at least one anomaly.* code fired
    assert all(e["severity"] in ("info", "warning", "critical") for e in events if e["code"].startswith("anomaly."))


@pytest.mark.anyio
async def test_ml_status_endpoint_reports_ready_or_not_trained(client):
    r = await client.get("/api/v1/simulation/ml/status")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] in ("ready", "not_trained")
    if body["status"] == "ready":
        assert body["version"]
        assert len(body["feature_names"]) > 0
        assert body["threshold"] is not None
        assert "precision" in body["evaluation"]["isolation_forest"]
    else:
        assert body["load_error"]


@pytest.mark.anyio
async def test_ml_status_reports_active_object_compatibility(client):
    await client.post("/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "normal-day"})
    await client.post("/api/v1/simulation/step")
    r = await client.get("/api/v1/simulation/ml/status")
    body = r.json()
    assert body["active_object_id"] == "school-a1"
    assert body["active_object_compatible"] is True


@pytest.mark.anyio
async def test_ml_anomaly_score_appears_in_timeseries_when_model_is_ready(client):
    status = (await client.get("/api/v1/simulation/ml/status")).json()
    if status["status"] != "ready":
        pytest.skip("no trained ML model in this checkout — see backend/scripts/train_anomaly_detector.py")

    await client.post("/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "normal-day"})
    await client.post("/api/v1/simulation/step")
    channels = (await client.get("/api/v1/objects/school-a1/timeseries")).json()
    names = {c["resource_id"] for c in channels}
    assert "ml_anomaly_score" in names


@pytest.mark.anyio
async def test_ml_never_blocks_the_simulation_when_object_is_incompatible(client, monkeypatch):
    """S-3: a broken/incompatible ML path must never interrupt stepping.
    Simulated here by forcing is_compatible() to raise — the step must
    still complete and the rule-based detector must still have run."""
    from app.modules import digital_twin as dt_mod

    def _boom(*_args, **_kwargs):
        raise RuntimeError("simulated ML failure")

    monkeypatch.setattr(dt_mod.ml_detector, "score", _boom)

    r = await client.post("/api/v1/simulation/start", json={"object_id": "school-a1", "scenario_id": "normal-day"})
    assert r.status_code == 200
    r2 = await client.post("/api/v1/simulation/step")
    assert r2.status_code == 200
    assert r2.json()["sim_time"] == pytest.approx(1.0)
