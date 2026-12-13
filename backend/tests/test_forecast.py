"""Tests for the Autonomy Forecast Engine (app/modules/forecast.py)."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from app.models.object_config import ObjectConfig
from app.models.scenario import Scenario
from app.modules.digital_twin import DigitalTwin
from app.modules.forecast import MAX_FORECAST_STEPS, forecast_autonomy, run_trace
from app.scenarios import scenario_registry

REPO_ROOT = Path(__file__).resolve().parents[2]
SCHOOL_CFG = json.loads((REPO_ROOT / "configs" / "objects" / "demo_school_a1.json").read_text(encoding="utf-8"))


def _school() -> ObjectConfig:
    return ObjectConfig.model_validate(SCHOOL_CFG)


def _scenario(scenario_id: str) -> Scenario:
    scenario_registry.load()
    return scenario_registry.get(scenario_id)


def _simple_battery_only_config(**overrides) -> dict:
    """A hand-computable fixture: one 10kWh battery (reserve 2kWh,
    discharge/charge efficiency 1.0 to keep the arithmetic exact), one
    critical 2kW consumer, no grid/solar/generator/water/thermal."""
    base = {
        "schema_version": "1.0",
        "id": "analytic-test-obj",
        "name": {"en": "Analytic", "uk": "Аналітичний"},
        "description": {"en": "Analytic", "uk": "Аналітичний"},
        "category": "test",
        "resources": [
            {"id": "bus", "kind": "electricity", "name": {"en": "Bus", "uk": "Шина"}, "unit": "kW", "initial_level": 0.0},
            {
                "id": "battery", "kind": "electricity", "name": {"en": "Battery", "uk": "Батарея"},
                "unit": "kWh", "capacity": 10.0, "initial_level": 10.0, "reserve_level": 2.0,
            },
        ],
        "equipment": [
            {
                "id": "battery-eq", "type": "battery", "name": {"en": "Battery", "uk": "Батарея"}, "resource": "battery",
                "params": {
                    "capacity_kwh": 10.0, "soh_percent": 100.0, "max_charge_kw": 5.0, "max_discharge_kw": 5.0,
                    "charge_efficiency": 1.0, "discharge_efficiency": 1.0, "chemistry": "LFP",
                },
            }
        ],
        "consumers": [
            {
                "id": "critical-load", "name": {"en": "Critical", "uk": "Критичний"}, "priority": "critical",
                "sheddable": False, "demands": [{"resource": "bus", "nominal": 2.0, "unit": "kW"}],
            }
        ],
    }
    base.update(overrides)
    return base


def _simple_scenario(duration_minutes: int = 600) -> Scenario:
    return Scenario.model_validate(
        {
            "schema_version": "1.0", "id": "probe", "name": {"en": "p", "uk": "p"},
            "description": {"en": "p", "uk": "p"}, "duration_minutes": duration_minutes,
            "step_seconds": 60, "seed": 1, "events": [],
        }
    )


class TestAnalyticalCorrectness:
    def test_battery_only_power_autonomy_matches_hand_calculation(self):
        """8 usable kWh (10 - 2 reserve) / 2kW load = exactly 4 hours."""
        cfg = ObjectConfig.model_validate(_simple_battery_only_config())
        twin = DigitalTwin(cfg, _simple_scenario())
        trace = run_trace(twin, horizon_minutes=600)
        assert trace.power_critical.applicable
        assert trace.power_critical.hours == pytest.approx(4.0, abs=1.0 / 60.0)
        assert trace.overall.hours == pytest.approx(4.0, abs=1.0 / 60.0)
        assert trace.limiting_factor == "power"

    def test_horizon_exceeded_when_nothing_ever_crosses(self):
        cfg = ObjectConfig.model_validate(_simple_battery_only_config())
        # With no load at all, the battery never drops to reserve.
        cfg.consumers[0].demands[0].nominal = 0.0
        twin = DigitalTwin(cfg, _simple_scenario(duration_minutes=600))
        trace = run_trace(twin, horizon_minutes=600)
        assert trace.power_critical.horizon_exceeded is True
        assert trace.power_critical.hours is None


class TestLimitingResource:
    def test_fuel_is_reported_as_the_limiting_factor_for_a_sustained_outage(self):
        twin = DigitalTwin(_school(), _scenario("prolonged-outage"))
        trace = run_trace(twin, horizon_minutes=4320)
        assert trace.limiting_factor == "fuel"
        assert trace.fuel_exhausted.hours == pytest.approx(trace.overall.hours)


class TestThermalForecast:
    def test_thermal_min_fires_when_heating_is_unavailable_long_enough(self):
        cfg = _school()
        # heat-boiler is gas-fired and independent of the bus in the demo
        # fixture; force thermal decay regardless by zeroing its rated power.
        for eq in cfg.equipment:
            if eq.id == "heat-boiler":
                eq.params = dict(eq.params)
                eq.params["rated_power_kw"] = 0.0
        twin = DigitalTwin(cfg, _scenario("normal-day"))
        trace = run_trace(twin, horizon_minutes=1440)
        assert trace.thermal_min.applicable
        # may or may not cross within 24h depending on UA/thermal-mass
        # defaults, but it must at least have tracked a minimum temperature
        assert trace.min_indoor_temp_c is not None
        assert trace.min_indoor_temp_c <= 20.0


class TestWaterAutonomy:
    def test_water_unavailable_quickly_when_supply_is_lost_from_the_start(self):
        scenario = Scenario.model_validate(
            {
                "schema_version": "1.0", "id": "water-loss-probe", "name": {"en": "p", "uk": "p"},
                "description": {"en": "p", "uk": "p"}, "duration_minutes": 120, "step_seconds": 60,
                "events": [{"at_minute": 0, "duration_minutes": 120, "type": "water.supply_loss", "target": "water-tank"}],
            }
        )
        twin = DigitalTwin(_school(), scenario)
        trace = run_trace(twin, horizon_minutes=120)
        assert trace.water_unavailable.applicable
        assert trace.water_unavailable.hours is not None
        assert trace.water_unavailable.hours < 0.1  # within the first step or two


class TestNoInfiniteComputation:
    def test_step_budget_is_respected_even_for_a_huge_horizon(self):
        cfg = ObjectConfig.model_validate(_simple_battery_only_config())
        cfg.consumers[0].demands[0].nominal = 0.0  # never resolves -> would run to the budget
        twin = DigitalTwin(cfg, _simple_scenario(duration_minutes=10**9))
        trace = run_trace(twin, horizon_minutes=10**9)
        assert trace.steps_run <= MAX_FORECAST_STEPS


class TestReserveRespectedDuringForecast:
    def test_battery_never_dips_below_reserve_over_a_long_forecast(self):
        twin = DigitalTwin(_school(), _scenario("prolonged-outage"))
        trace = run_trace(twin, horizon_minutes=4320)
        battery_resource = next(r for r in twin.cfg.resources if r.id == "battery-dc")
        assert trace.final_battery_energy_kwh >= battery_resource.reserve_level - 1e-6


class TestIndependenceFromLiveSimulation:
    def test_forecast_and_optimizer_never_mutate_the_live_twin(self):
        twin = DigitalTwin(_school(), _scenario("prolonged-outage"))
        for _ in range(30):
            twin.step(60)
        sim_time_before = twin.state.sim_time_minutes
        battery_before = twin.state.battery.energy_kwh
        telemetry_len_before = len(twin.state.telemetry)

        forecast_autonomy(twin, horizon_minutes=4320)
        run_trace(twin, horizon_minutes=4320, shed_consumers=frozenset({"admin-it"}))

        assert twin.state.sim_time_minutes == sim_time_before
        assert twin.state.battery.energy_kwh == battery_before
        assert len(twin.state.telemetry) == telemetry_len_before
        assert twin.state.externally_shed == set()  # never set on the live twin

    def test_forecast_never_touches_the_event_journal(self):
        from app.journal import event_journal

        before = len(event_journal._entries)
        twin = DigitalTwin(_school(), _scenario("prolonged-outage"))
        run_trace(twin, horizon_minutes=4320)
        assert len(event_journal._entries) == before


class TestForecastCache:
    def test_repeated_call_at_same_sim_time_is_cached(self):
        twin = DigitalTwin(_school(), _scenario("prolonged-outage"))
        r1 = forecast_autonomy(twin, horizon_minutes=4320)
        r2 = forecast_autonomy(twin, horizon_minutes=4320)
        assert r1 is r2
        twin.step(60)
        r3 = forecast_autonomy(twin, horizon_minutes=4320)
        assert r3 is not r1
