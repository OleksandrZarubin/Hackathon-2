"""Tests for the Resource Optimization Engine (app/modules/optimizer.py)."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from app.models.common import Priority
from app.models.object_config import ObjectConfig
from app.models.scenario import Scenario
from app.modules.digital_twin import DigitalTwin
from app.modules.optimizer import find_plan
from app.scenarios import scenario_registry

REPO_ROOT = Path(__file__).resolve().parents[2]
SCHOOL_CFG = json.loads((REPO_ROOT / "configs" / "objects" / "demo_school_a1.json").read_text(encoding="utf-8"))


def _school() -> ObjectConfig:
    return ObjectConfig.model_validate(SCHOOL_CFG)


def _scenario(scenario_id: str) -> Scenario:
    scenario_registry.load()
    return scenario_registry.get(scenario_id)


def test_no_action_needed_when_baseline_already_meets_target():
    twin = DigitalTwin(_school(), _scenario("extended-outage"))  # short, well-covered outage
    result = find_plan(twin, target_horizon_minutes=480, forecast_horizon_minutes=480)
    assert result.status == "no_action_needed"
    assert result.candidate.shed == frozenset()


@pytest.fixture(scope="module")
def prolonged_outage_plan():
    """The brute-force search over 4320 minutes is the expensive part of
    this module (~15-20s) — computed once and shared by every assertion
    below that needs it, instead of once per test."""
    twin = DigitalTwin(_school(), _scenario("prolonged-outage"))
    for _ in range(10):  # also exercises "doesn't mutate the live twin" below
        twin.step(60)
    sim_time_before = twin.state.sim_time_minutes
    result = find_plan(twin, target_horizon_minutes=4320, forecast_horizon_minutes=4320)
    return twin, sim_time_before, result


def test_feasible_plan_found_for_the_prolonged_outage_deficit_scenario(prolonged_outage_plan):
    _twin, _, result = prolonged_outage_plan
    assert result.status == "feasible"
    assert result.candidate is not None
    assert result.candidate.shed  # some shedding was necessary
    overall = result.candidate.trace.overall
    assert overall.horizon_exceeded or (overall.hours or 0) * 60 >= 4320


def test_plan_never_includes_a_critical_consumer(prolonged_outage_plan):
    twin, _, result = prolonged_outage_plan
    critical_ids = {c.id for c in twin.cfg.consumers if c.priority == Priority.critical}
    assert not (result.candidate.shed & critical_ids)


def test_plan_never_includes_a_non_sheddable_consumer(prolonged_outage_plan):
    twin, _, result = prolonged_outage_plan
    non_sheddable_ids = {c.id for c in twin.cfg.consumers if not c.sheddable}
    assert not (result.candidate.shed & non_sheddable_ids)


def test_find_plan_does_not_mutate_the_live_twin(prolonged_outage_plan):
    twin, sim_time_before, _result = prolonged_outage_plan
    assert twin.state.sim_time_minutes == sim_time_before
    assert twin.state.externally_shed == set()


def test_infeasible_when_there_is_nothing_sheddable_to_shed():
    """A minimal object with only a critical, non-sheddable consumer and a
    small battery: no amount of shedding can help, since there is nothing
    TO shed — the honest result is infeasible, not a fabricated plan."""
    cfg = ObjectConfig.model_validate(
        {
            "schema_version": "1.0", "id": "no-sheddable", "name": {"en": "n", "uk": "n"},
            "description": {"en": "n", "uk": "n"}, "category": "test",
            "resources": [
                {"id": "bus", "kind": "electricity", "name": {"en": "b", "uk": "b"}, "unit": "kW", "initial_level": 0.0},
                {"id": "battery", "kind": "electricity", "name": {"en": "b", "uk": "b"}, "unit": "kWh",
                 "capacity": 5.0, "initial_level": 5.0, "reserve_level": 1.0},
            ],
            "equipment": [
                {"id": "battery-eq", "type": "battery", "name": {"en": "b", "uk": "b"}, "resource": "battery",
                 "params": {"capacity_kwh": 5.0, "soh_percent": 100.0, "max_charge_kw": 2.0, "max_discharge_kw": 2.0,
                            "charge_efficiency": 1.0, "discharge_efficiency": 1.0, "chemistry": "LFP"}},
            ],
            "consumers": [
                {"id": "critical-load", "name": {"en": "c", "uk": "c"}, "priority": "critical", "sheddable": False,
                 "demands": [{"resource": "bus", "nominal": 2.0, "unit": "kW"}]},
            ],
        }
    )
    scenario = Scenario.model_validate(
        {"schema_version": "1.0", "id": "p", "name": {"en": "p", "uk": "p"}, "description": {"en": "p", "uk": "p"},
         "duration_minutes": 600, "step_seconds": 60}
    )
    twin = DigitalTwin(cfg, scenario)
    result = find_plan(twin, target_horizon_minutes=600, forecast_horizon_minutes=600)
    assert result.status == "infeasible"
