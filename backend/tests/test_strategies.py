"""Tests for Strategy Comparison (app/modules/strategies.py)."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from app.models.object_config import ObjectConfig
from app.models.scenario import Scenario
from app.modules.digital_twin import DigitalTwin
from app.modules.strategies import compare_strategies
from app.scenarios import scenario_registry

REPO_ROOT = Path(__file__).resolve().parents[2]
SCHOOL_CFG = json.loads((REPO_ROOT / "configs" / "objects" / "demo_school_a1.json").read_text(encoding="utf-8"))


def _school() -> ObjectConfig:
    return ObjectConfig.model_validate(SCHOOL_CFG)


def _scenario(scenario_id: str) -> Scenario:
    scenario_registry.load()
    return scenario_registry.get(scenario_id)


@pytest.fixture(scope="module")
def comparison():
    """One expensive run (~15-20s), shared by every assertion below that
    needs it — including the no-mutation check, which is why the twin is
    stepped a few times *before* comparing."""
    twin = DigitalTwin(_school(), _scenario("prolonged-outage"))
    for _ in range(5):
        twin.step(60)
    sim_time_before = twin.state.sim_time_minutes
    result = compare_strategies(twin, target_horizon_minutes=4320, forecast_horizon_minutes=4320)
    return twin, sim_time_before, result


def test_all_three_strategies_are_present(comparison):
    _twin, _, result = comparison
    assert [o.strategy for o in result.outcomes] == ["A", "B", "C"]


def test_strategy_a_has_no_shedding(comparison):
    _twin, _, result = comparison
    a = next(o for o in result.outcomes if o.strategy == "A")
    assert a.shed == frozenset()


def test_strategy_c_never_does_more_harm_than_necessary_to_meet_the_target(comparison):
    """The point of having a search-based optimizer (C) instead of a fixed
    greedy rule (B): for this deficit scenario it should reach the same
    "critical services covered" outcome while shedding less (or at least
    not more) than B's simple priority-order rule."""
    _twin, _, result = comparison
    b = next(o for o in result.outcomes if o.strategy == "B")
    c = next(o for o in result.outcomes if o.strategy == "C")
    b_feasible = b.trace.overall.horizon_exceeded or (b.trace.overall.hours or 0) * 60 >= 4320
    c_feasible = c.trace.overall.horizon_exceeded or (c.trace.overall.hours or 0) * 60 >= 4320
    assert b_feasible and c_feasible
    assert c.trace.unserved_noncritical_kwh <= b.trace.unserved_noncritical_kwh


def test_strategy_a_leaves_critical_consumers_unserved_in_this_deficit_scenario(comparison):
    """Honest check that this scenario really is a deficit, not a result
    nudged to look favorable: with no action at all, critical consumers
    DO go briefly unserved."""
    _twin, _, result = comparison
    a = next(o for o in result.outcomes if o.strategy == "A")
    assert a.trace.unserved_critical_kwh > 0


def test_comparison_does_not_mutate_the_source_twin(comparison):
    twin, sim_time_before, _result = comparison
    assert twin.state.sim_time_minutes == sim_time_before
    assert twin.state.externally_shed == set()


def _small_sheddable_config() -> dict:
    """Cheap fixture (one battery, two sheddable consumers) so the
    reproducibility check below doesn't need a second expensive
    4320-step/32-candidate run against the full demo fixture."""
    return {
        "schema_version": "1.0", "id": "repro-test-obj", "name": {"en": "r", "uk": "r"},
        "description": {"en": "r", "uk": "r"}, "category": "test",
        "resources": [
            {"id": "bus", "kind": "electricity", "name": {"en": "b", "uk": "b"}, "unit": "kW", "initial_level": 0.0},
            {"id": "battery", "kind": "electricity", "name": {"en": "b", "uk": "b"}, "unit": "kWh",
             "capacity": 10.0, "initial_level": 10.0, "reserve_level": 2.0},
        ],
        "equipment": [
            {"id": "battery-eq", "type": "battery", "name": {"en": "b", "uk": "b"}, "resource": "battery",
             "params": {"capacity_kwh": 10.0, "soh_percent": 100.0, "max_charge_kw": 5.0, "max_discharge_kw": 5.0,
                        "charge_efficiency": 1.0, "discharge_efficiency": 1.0, "chemistry": "LFP"}},
        ],
        "consumers": [
            {"id": "critical-load", "name": {"en": "c", "uk": "c"}, "priority": "critical", "sheddable": False,
             "demands": [{"resource": "bus", "nominal": 3.0, "unit": "kW"}]},
            {"id": "normal-load", "name": {"en": "n", "uk": "n"}, "priority": "normal", "sheddable": True,
             "demands": [{"resource": "bus", "nominal": 2.0, "unit": "kW"}]},
        ],
    }


def test_comparison_is_reproducible_for_the_same_initial_state():
    cfg = ObjectConfig.model_validate(_small_sheddable_config())
    scenario = Scenario.model_validate(
        {"schema_version": "1.0", "id": "p", "name": {"en": "p", "uk": "p"}, "description": {"en": "p", "uk": "p"},
         "duration_minutes": 300, "step_seconds": 60}
    )
    twin_a = DigitalTwin(cfg, scenario)
    twin_b = DigitalTwin(cfg, scenario)
    cmp_a = compare_strategies(twin_a, target_horizon_minutes=300, forecast_horizon_minutes=300)
    cmp_b = compare_strategies(twin_b, target_horizon_minutes=300, forecast_horizon_minutes=300)
    for oa, ob in zip(cmp_a.outcomes, cmp_b.outcomes, strict=True):
        assert oa.strategy == ob.strategy
        assert oa.shed == ob.shed
        assert oa.trace.unserved_critical_kwh == ob.trace.unserved_critical_kwh
        assert oa.trace.unserved_noncritical_kwh == ob.trace.unserved_noncritical_kwh
        assert oa.trace.final_battery_energy_kwh == ob.trace.final_battery_energy_kwh
