"""Integration tests for DigitalTwin: scenario effects, determinism, independence."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from app.models.object_config import ObjectConfig
from app.models.scenario import Scenario
from app.modules.digital_twin import DigitalTwin
from app.scenarios import scenario_registry

REPO_ROOT = Path(__file__).resolve().parents[2]
SCHOOL_CFG = json.loads((REPO_ROOT / "configs" / "objects" / "demo_school_a1.json").read_text(encoding="utf-8"))


def _school() -> ObjectConfig:
    return ObjectConfig.model_validate(SCHOOL_CFG)


def _scenario(scenario_id: str) -> Scenario:
    scenario_registry.load()
    return scenario_registry.get(scenario_id)


def test_grid_outage_disconnects_external_grid_but_bus_stays_up():
    twin = DigitalTwin(_school(), _scenario("extended-outage"))
    for _ in range(12):  # outage starts at minute 10
        twin.step(60)
    assert twin.state.electricity.external_grid_available is False
    # battery/generator keep the internal bus energized despite the outage
    assert twin.state.electricity.bus_energized is True


def test_voltage_sag_reduces_capacity_without_full_outage():
    twin = DigitalTwin(_school(), _scenario("voltage-sag"))
    for _ in range(31):  # sag starts at minute 30
        twin.step(60)
    assert twin.state.electricity.external_grid_available is True
    assert twin.state.electricity.grid_power_kw < 50.0  # less than the undisturbed capacity (initial_level)


def test_temporary_fault_restores_after_duration():
    twin = DigitalTwin(_school(), _scenario("voltage-sag"))
    for _ in range(36):  # sag: at_minute=30, duration=5 -> ends at minute 35
        twin.step(60)
    assert twin.state.electricity.external_grid_available is True
    # grid capacity should be back to its undisturbed value (no multiplier applied)
    assert twin.state.electricity.grid_power_kw == pytest.approx(
        min(50.0, twin.state.electricity.requested_load_kw), abs=0.5
    )


def test_simulation_is_reproducible_for_the_same_seed():
    """The physics trajectory is exactly reproducible. ts_unix/created_at_unix
    are deliberately real-wall-clock-anchored (frontend feedback section 1)
    and are NOT part of that claim — two separately-constructed twins get
    different run_started_at_unix anchors even for an identical seed, by
    design, so those two keys are excluded from this comparison."""
    scenario = _scenario("extended-outage")
    twin_a = DigitalTwin(_school(), scenario)
    twin_b = DigitalTwin(_school(), scenario)
    for _ in range(15):
        twin_a.step(60)
        twin_b.step(60)

    def _physics_only(sample: dict) -> dict:
        return {k: v for k, v in sample.items() if k not in ("ts_unix", "created_at_unix")}

    telemetry_a = [_physics_only(s) for s in twin_a.state.telemetry]
    telemetry_b = [_physics_only(s) for s in twin_b.state.telemetry]
    assert telemetry_a == telemetry_b
    assert twin_a.state.battery.energy_kwh == twin_b.state.battery.energy_kwh


def test_two_objects_do_not_share_state():
    scenario = _scenario("extended-outage")
    twin_a = DigitalTwin(_school(), scenario)
    twin_b = DigitalTwin(_school(), scenario)
    for _ in range(20):
        twin_a.step(60)
    for _ in range(5):
        twin_b.step(60)
    assert twin_a.state.sim_time_minutes != twin_b.state.sim_time_minutes
    assert twin_a.state.battery.energy_kwh != twin_b.state.battery.energy_kwh


def test_no_resource_goes_negative_over_a_long_run():
    twin = DigitalTwin(_school(), _scenario("extended-outage"))
    for _ in range(480):
        twin.step(60)
    assert twin.state.battery.energy_kwh >= 0.0
    assert twin.state.water.volume_l >= 0.0
    assert twin.state.generator.fuel_l >= 0.0
    for sample in twin.state.telemetry:
        for key, value in sample.items():
            if key.endswith(("_l", "_kwh")):
                assert value >= -1e-6, f"{key} went negative: {value}"


def test_critical_consumer_never_marked_sheddable_even_under_deficit():
    twin = DigitalTwin(_school(), _scenario("extended-outage"))
    for _ in range(480):
        twin.step(60)
    critical_consumers = [c for c in twin.cfg.consumers if c.priority.value == "critical"]
    assert critical_consumers  # sanity: the fixture has some
    for c in critical_consumers:
        assert c.sheddable is False  # enforced by the schema itself (S-2)


def test_telemetry_history_accumulates_one_sample_per_step():
    twin = DigitalTwin(_school(), _scenario("normal-day"))
    for _ in range(5):
        twin.step(60)
    assert len(twin.state.telemetry) == 5
    assert [s["ts_minute"] for s in twin.state.telemetry] == [1.0, 2.0, 3.0, 4.0, 5.0]


# ---------------------------------------------------------------------------
# Frontend feedback follow-up: telemetry timestamps, event lifecycle, run ids
# ---------------------------------------------------------------------------

def test_telemetry_ts_unix_is_anchored_to_run_start_not_wall_clock_now():
    """ts_unix must track VIRTUAL time (run_started_at_unix + sim minutes),
    not literally "now" at the moment the sample was recorded."""
    twin = DigitalTwin(_school(), _scenario("normal-day"))
    for _ in range(3):
        twin.step(60)
    samples = twin.state.telemetry
    for i, s in enumerate(samples, start=1):
        expected = twin.state.run_started_at_unix + i * 60.0
        assert s["ts_unix"] == pytest.approx(expected)
    # strictly 60 (real-equivalent) seconds apart per 60s step, matching
    # ts_minute's 1-minute spacing — never equal to ts_minute itself.
    assert samples[1]["ts_unix"] - samples[0]["ts_unix"] == pytest.approx(60.0)
    assert samples[0]["ts_unix"] != samples[0]["ts_minute"]


def test_telemetry_created_at_is_real_wall_clock_not_virtual_time():
    import time

    twin = DigitalTwin(_school(), _scenario("normal-day"))
    before = time.time()
    twin.step(60)
    after = time.time()
    created_at = twin.state.telemetry[0]["created_at_unix"]
    assert before <= created_at <= after + 0.5


def test_each_twin_gets_its_own_run_id_by_default():
    twin_a = DigitalTwin(_school(), _scenario("normal-day"))
    twin_b = DigitalTwin(_school(), _scenario("normal-day"))
    assert twin_a.state.run_id != twin_b.state.run_id


def test_explicit_run_id_is_used_when_given():
    twin = DigitalTwin(_school(), _scenario("normal-day"), run_id="explicit-run-123")
    assert twin.state.run_id == "explicit-run-123"


def test_digital_twin_never_raises_a_duplicate_active_condition_across_steps():
    """The real duplicate-prevention guarantee (section 2's "Предотвращай
    дублирование активных событий") lives in DigitalTwin._active_conditions:
    a persistent fault (e.g. a multi-step grid outage) must produce exactly
    one "raised" StepEvent for grid.outage, not one per step."""
    twin = DigitalTwin(_school(), _scenario("extended-outage"))  # outage: minute 10-470
    raised_grid_outage = 0
    for _ in range(100):
        for ev in twin.step(60):
            if ev.code == "grid.outage" and ev.lifecycle == "raised":
                raised_grid_outage += 1
    assert raised_grid_outage == 1


def test_fault_resolve_event_carries_the_same_condition_key_as_its_raise():
    twin = DigitalTwin(_school(), _scenario("extended-outage"))  # outage: minute 10, duration 460 -> ends 470
    raised_key = None
    resolved_key = None
    for _ in range(480):
        for ev in twin.step(60):
            if ev.code == "grid.outage" and ev.lifecycle == "raised":
                raised_key = ev.condition_key
            if ev.code == "grid.outage" and ev.lifecycle == "resolved":
                resolved_key = ev.condition_key
    assert raised_key is not None and raised_key == resolved_key
