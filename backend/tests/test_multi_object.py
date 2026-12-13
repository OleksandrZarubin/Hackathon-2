"""Integration tests for the multi-object release (residential-osbb-a1,
hospital-a1) — the same computational core as school-a1, exercised
against two new configs. No per-object code branches exist anywhere in
app/modules/*; these tests are the evidence for that claim.
"""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from app.models.object_config import ObjectConfig, Priority
from app.modules.digital_twin import DigitalTwin
from app.modules.ml.features import is_compatible
from app.modules.optimizer import find_plan
from app.modules.roles import resolve_roles
from app.registry import ObjectRegistry
from app.scenarios import scenario_registry

REPO_ROOT = Path(__file__).resolve().parents[2]
OBJECT_FILES = {
    "school-a1": "demo_school_a1.json",
    "residential-osbb-a1": "residential_osbb_a1.json",
    "hospital-a1": "hospital_a1.json",
}
NEW_OBJECT_IDS = ("residential-osbb-a1", "hospital-a1")
ALL_SCENARIOS = ("normal-day", "voltage-sag", "extended-outage", "prolonged-outage")


def _cfg(object_id: str) -> ObjectConfig:
    fname = OBJECT_FILES[object_id]
    data = json.loads((REPO_ROOT / "configs" / "objects" / fname).read_text(encoding="utf-8"))
    return ObjectConfig.model_validate(data)


def _scenario(scenario_id: str):
    scenario_registry.load()
    return scenario_registry.get(scenario_id)


def test_registry_loads_all_three_objects_from_the_real_configs_dir():
    reg = ObjectRegistry()
    reg.load()
    ids = {s.id for s in reg.list_summaries()}
    assert ids == set(OBJECT_FILES)


def test_school_a1_config_and_id_are_unchanged():
    """S-2/ADR-001 guard: the pre-existing object must not be touched by
    this release — no parameter, id, or structure change."""
    cfg = _cfg("school-a1")
    assert cfg.id == "school-a1"
    assert cfg.category == "school"
    assert {r.id for r in cfg.resources} == {
        "grid-ac", "battery-dc", "solar-dc", "fuel-tank", "water-tank", "heat-system",
    }
    assert len(cfg.consumers) == 7


@pytest.mark.parametrize("object_id", OBJECT_FILES)
def test_all_objects_resolve_every_physical_role(object_id):
    """roles.py is data-driven (ADR-001): every object must resolve all
    five roles without any hardcoded id, including the two new ones."""
    roles = resolve_roles(_cfg(object_id))
    assert roles.bus_resource_id is not None
    assert roles.battery_resource_id is not None
    assert roles.solar_resource_id is not None
    assert roles.water_resource_id is not None
    assert roles.heat_resource_id is not None
    assert roles.fuel_resource_id is not None
    assert roles.generator_equipment_id is not None


@pytest.mark.parametrize("object_id", OBJECT_FILES)
def test_all_objects_are_structurally_ml_compatible(object_id):
    """Structural compatibility only (S-3/docs/OBJECT_MODEL_MAPPING.md
    §5) — this does NOT assert the model's score is validated-accurate
    for the two new objects, only that score() won't refuse them."""
    assert is_compatible(resolve_roles(_cfg(object_id))) is True


@pytest.mark.parametrize("object_id", NEW_OBJECT_IDS)
def test_new_objects_have_no_sheddable_critical_consumer(object_id):
    """S-2, defense layer 1: the Pydantic validator already enforces this
    at load time (ObjectConfig would have failed validation otherwise) —
    this test makes the guarantee explicit and object-specific."""
    cfg = _cfg(object_id)
    for c in cfg.consumers:
        if c.priority == Priority.critical:
            assert c.sheddable is False, c.id


@pytest.mark.parametrize("object_id", NEW_OBJECT_IDS)
@pytest.mark.parametrize("scenario_id", ALL_SCENARIOS)
def test_new_objects_never_go_negative_on_any_stock(object_id, scenario_id):
    cfg = _cfg(object_id)
    scenario = _scenario(scenario_id)
    twin = DigitalTwin(cfg, scenario)
    n_steps = scenario.duration_minutes * 60 // scenario.step_seconds
    for _ in range(n_steps):
        twin.step(scenario.step_seconds)
        s = twin.state
        if s.battery is not None:
            assert s.battery.energy_kwh >= -1e-6
        if s.water is not None:
            assert s.water.volume_l >= -1e-6
        if s.generator is not None:
            assert s.generator.fuel_l >= -1e-6


@pytest.mark.parametrize("object_id", NEW_OBJECT_IDS)
def test_new_objects_are_deterministic_for_the_same_seed(object_id):
    cfg = _cfg(object_id)
    scenario = _scenario("prolonged-outage")

    def run():
        twin = DigitalTwin(cfg, scenario)
        for _ in range(200):
            twin.step(scenario.step_seconds)
        return twin.state

    a, b = run(), run()
    assert a.sim_time_minutes == b.sim_time_minutes
    assert a.battery.energy_kwh == b.battery.energy_kwh
    assert a.water.volume_l == b.water.volume_l
    assert a.generator.fuel_l == b.generator.fuel_l


@pytest.mark.parametrize("object_id", NEW_OBJECT_IDS)
def test_reset_discards_runtime_state_not_the_config(object_id):
    """A fresh DigitalTwin for the same cfg/scenario starts from the
    config's own initial_level values — resetting never mutates the JSON
    on disk (app/modules/state.py::build_initial_state)."""
    cfg = _cfg(object_id)
    scenario = _scenario("normal-day")
    twin = DigitalTwin(cfg, scenario)
    initial_battery = twin.state.battery.energy_kwh
    for _ in range(10):
        twin.step(scenario.step_seconds)
    fresh = DigitalTwin(cfg, scenario)
    assert fresh.state.battery.energy_kwh == initial_battery


@pytest.mark.parametrize("object_id", NEW_OBJECT_IDS)
def test_optimizer_never_sheds_a_critical_consumer(object_id):
    """S-2, defense layer 2 (optimizer.py's own search space) exercised
    directly against the new objects' real prolonged-outage deficit."""
    cfg = _cfg(object_id)
    scenario = _scenario("prolonged-outage")
    twin = DigitalTwin(cfg, scenario)
    result = find_plan(twin, target_horizon_minutes=4320, forecast_horizon_minutes=4320)
    critical_ids = {c.id for c in cfg.consumers if c.priority == Priority.critical}
    assert not (result.candidate.shed & critical_ids)
    assert result.status in {"feasible", "partial_solution", "infeasible", "no_action_needed"}


def test_optimizer_honestly_reports_partial_solution_for_residential():
    """Measured result (docs/MULTI_OBJECT_EXPERIMENTS.md): the
    residential object's dominant load (household-load) is not sheddable,
    so even the best shed set cannot meet a 72h target — this must be
    reported as partial_solution, never forced into "feasible"."""
    cfg = _cfg("residential-osbb-a1")
    scenario = _scenario("prolonged-outage")
    twin = DigitalTwin(cfg, scenario)
    result = find_plan(twin, target_horizon_minutes=4320, forecast_horizon_minutes=4320)
    assert result.status == "partial_solution"
    assert result.candidate.trace.unserved_critical_kwh > 0.0


def test_optimizer_honestly_reports_no_action_needed_for_hospital():
    """Measured result: the hospital's generator/fuel margin already
    covers the full 72h prolonged-outage without shedding anything."""
    cfg = _cfg("hospital-a1")
    scenario = _scenario("prolonged-outage")
    twin = DigitalTwin(cfg, scenario)
    result = find_plan(twin, target_horizon_minutes=4320, forecast_horizon_minutes=4320)
    assert result.status == "no_action_needed"
    assert result.candidate.shed == frozenset()
    assert result.candidate.trace.unserved_critical_kwh == 0.0
