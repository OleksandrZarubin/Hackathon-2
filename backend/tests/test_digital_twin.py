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
    scenario = _scenario("extended-outage")
    twin_a = DigitalTwin(_school(), scenario)
    twin_b = DigitalTwin(_school(), scenario)
    for _ in range(15):
        twin_a.step(60)
        twin_b.step(60)
    assert twin_a.state.telemetry == twin_b.state.telemetry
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
