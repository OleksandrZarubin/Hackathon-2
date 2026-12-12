"""Tests for the Rule-Based Anomaly Detector (app/modules/anomaly_rules.py)."""
from __future__ import annotations

import json
from pathlib import Path

from app.models.object_config import ObjectConfig
from app.modules import anomaly_rules
from app.modules.digital_twin import DigitalTwin
from app.modules.roles import resolve_roles
from app.scenarios import scenario_registry

REPO_ROOT = Path(__file__).resolve().parents[2]
SCHOOL_CFG = json.loads((REPO_ROOT / "configs" / "objects" / "demo_school_a1.json").read_text(encoding="utf-8"))


def _school() -> ObjectConfig:
    return ObjectConfig.model_validate(SCHOOL_CFG)


def _scenario(scenario_id: str):
    scenario_registry.load()
    return scenario_registry.get(scenario_id)


_NORMAL_SAMPLE = {
    "voltage_v": 230.0,
    "current_a": 10.0,
    "served_power_kw": 30.0,
    "solar_power_kw": 10.0,
    "battery_soc_percent": 80.0,
    "water_remaining_l": 4000.0,
    "fuel_remaining_l": 300.0,
    "indoor_temperature_c": 21.0,
}


def test_all_demo_sensors_resolve_to_a_known_telemetry_channel():
    cfg = _school()
    roles = resolve_roles(cfg)
    checks = anomaly_rules.evaluate_sensor_rules(cfg, roles, _NORMAL_SAMPLE)
    # 7 sensors; voltage splits into 2 (sag/surge) independently-tracked checks.
    assert len(checks) == 8
    assert all(c.violating is False for c in checks)


def test_voltage_sag_detected_as_warning():
    cfg = _school()
    roles = resolve_roles(cfg)
    sample = dict(_NORMAL_SAMPLE, voltage_v=180.0)  # below normal_min=207
    checks = anomaly_rules.evaluate_sensor_rules(cfg, roles, sample)
    sag = next(c for c in checks if c.code == "anomaly.voltage_sag")
    surge = next(c for c in checks if c.code == "anomaly.voltage_surge")
    assert sag.violating is True
    assert sag.severity == "warning"
    assert surge.violating is False
    assert sag.params["value"] == 180.0


def test_voltage_surge_detected_as_warning():
    cfg = _school()
    roles = resolve_roles(cfg)
    sample = dict(_NORMAL_SAMPLE, voltage_v=260.0)  # above normal_max=253
    checks = anomaly_rules.evaluate_sensor_rules(cfg, roles, sample)
    surge = next(c for c in checks if c.code == "anomaly.voltage_surge")
    sag = next(c for c in checks if c.code == "anomaly.voltage_sag")
    assert surge.violating is True
    assert sag.violating is False


def test_load_abnormal_detected():
    cfg = _school()
    roles = resolve_roles(cfg)
    sample = dict(_NORMAL_SAMPLE, served_power_kw=75.0)  # above normal_max=60
    checks = anomaly_rules.evaluate_sensor_rules(cfg, roles, sample)
    load_check = next(c for c in checks if c.code == "anomaly.load_abnormal")
    assert load_check.violating is True


def test_battery_soc_low_detected():
    cfg = _school()
    roles = resolve_roles(cfg)
    sample = dict(_NORMAL_SAMPLE, battery_soc_percent=5.0)  # below normal_min=20
    checks = anomaly_rules.evaluate_sensor_rules(cfg, roles, sample)
    soc_check = next(c for c in checks if c.code == "anomaly.battery_soc_low")
    assert soc_check.violating is True


def test_water_level_low_detected():
    cfg = _school()
    roles = resolve_roles(cfg)
    sample = dict(_NORMAL_SAMPLE, water_remaining_l=500.0)  # below normal_min=1000
    checks = anomaly_rules.evaluate_sensor_rules(cfg, roles, sample)
    water_check = next(c for c in checks if c.code == "anomaly.water_level_low")
    assert water_check.violating is True


def test_fuel_level_low_detected():
    cfg = _school()
    roles = resolve_roles(cfg)
    sample = dict(_NORMAL_SAMPLE, fuel_remaining_l=50.0)  # below normal_min=80
    checks = anomaly_rules.evaluate_sensor_rules(cfg, roles, sample)
    fuel_check = next(c for c in checks if c.code == "anomaly.fuel_level_low")
    assert fuel_check.violating is True


def test_indoor_temp_out_of_range_detected_both_directions():
    cfg = _school()
    roles = resolve_roles(cfg)
    cold = anomaly_rules.evaluate_sensor_rules(cfg, roles, dict(_NORMAL_SAMPLE, indoor_temperature_c=10.0))
    hot = anomaly_rules.evaluate_sensor_rules(cfg, roles, dict(_NORMAL_SAMPLE, indoor_temperature_c=30.0))
    assert next(c for c in cold if c.code == "anomaly.indoor_temp_out_of_range").violating is True
    assert next(c for c in hot if c.code == "anomaly.indoor_temp_out_of_range").violating is True


def test_unmapped_sensor_quantity_is_skipped_not_crashed():
    cfg = _school()
    roles = resolve_roles(cfg)
    # mutate a copy's sensor list with an extra sensor whose quantity this
    # module has no mapping for — must be skipped silently (logged once),
    # never raise, and must not affect the other sensors' checks.
    data = json.loads(json.dumps(SCHOOL_CFG))
    data["sensors"].append(
        {
            "id": "sens-unmapped",
            "quantity": "connectivity.latency",
            "unit": "ms",
            "source": "grid-ac",
            "normal_min": 0,
            "normal_max": 100,
        }
    )
    cfg2 = ObjectConfig.model_validate(data)
    checks = anomaly_rules.evaluate_sensor_rules(cfg2, roles, _NORMAL_SAMPLE)
    assert len(checks) == 8  # unchanged — the unmapped sensor contributes nothing
    assert all(c.params.get("sensor_id") != "sens-unmapped" for c in checks)


def test_reserve_critical_is_empty_for_demo_school_because_roles_already_covered():
    """Battery/water/fuel are the only reserve_level resources in this
    fixture, and all three already get a dedicated event from the physics
    step itself — this module's critical-tier check must not duplicate
    them (documented decision, module docstring)."""
    cfg = _school()
    roles = resolve_roles(cfg)
    levels = {"battery-dc": 5.0, "water-tank": 10.0, "fuel-tank": 5.0}  # all deep below reserve
    checks = anomaly_rules.evaluate_reserve_critical(cfg, roles, levels)
    assert checks == []


def test_reserve_critical_fires_for_a_resource_outside_the_covered_roles():
    """Proves the generic reserve_level->critical mechanism itself works,
    using a resource kind that `app.modules.roles` never resolves into the
    battery/water/fuel roles — e.g. a future connectivity-type resource."""
    data = json.loads(json.dumps(SCHOOL_CFG))
    data["resources"].append(
        {
            "id": "uplink-signal",
            "kind": "connectivity",
            "name": {"en": "Uplink Signal", "uk": "Сигнал каналу зв'язку"},
            "unit": "Mbps",
            "capacity": 100.0,
            "initial_level": 50.0,
            "reserve_level": 5.0,
        }
    )
    cfg = ObjectConfig.model_validate(data)
    roles = resolve_roles(cfg)
    assert roles.battery_resource_id != "uplink-signal"

    not_violating = anomaly_rules.evaluate_reserve_critical(cfg, roles, {"uplink-signal": 20.0})
    check = next(c for c in not_violating if c.condition_key == "anomaly_rule:reserve:uplink-signal")
    assert check.violating is False
    assert check.severity == "critical"

    violating = anomaly_rules.evaluate_reserve_critical(cfg, roles, {"uplink-signal": 2.0})
    check2 = next(c for c in violating if c.condition_key == "anomaly_rule:reserve:uplink-signal")
    assert check2.violating is True
    assert check2.code == "anomaly.resource_critical_reserve"


def test_digital_twin_step_raises_anomaly_event_exactly_once_while_condition_persists():
    twin = DigitalTwin(_school(), _scenario("normal-day"))
    twin.state.water.volume_l = 500.0  # force below normal_min=1000 / reserve_level=1000

    events_1 = twin.step(60)
    raised = [e for e in events_1 if e.code == "anomaly.water_level_low" and e.lifecycle == "raised"]
    assert len(raised) == 1

    # condition still true next step -> no second "raised" for the same occurrence
    events_2 = twin.step(60)
    assert not [e for e in events_2 if e.code == "anomaly.water_level_low" and e.lifecycle == "raised"]
    # water.low_reserve (digital_twin.py's own, pre-existing critical/warning
    # event for the exact same resource) fires too — that's expected and is
    # the "already covered" case this module deliberately does not duplicate
    # at the critical tier (evaluate_reserve_critical skips water-tank).
    assert any(e.code == "water.low_reserve" for e in events_1)


def test_anomaly_event_resolves_when_condition_clears():
    twin = DigitalTwin(_school(), _scenario("normal-day"))
    twin.state.water.volume_l = 500.0
    twin.step(60)
    twin.state.water.volume_l = 4000.0  # restore well above normal_min/reserve
    events = twin.step(60)
    resolved = [e for e in events if e.code == "anomaly.water_level_low" and e.lifecycle == "resolved"]
    assert len(resolved) == 1
