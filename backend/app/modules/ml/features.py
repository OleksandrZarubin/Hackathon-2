"""Isolation Forest feature extraction (Phase B6).

Pure functions only — no I/O, no `app.registry`/`app.simulator` imports
(see the package docstring in `app/modules/ml/__init__.py`). Everything
here reads values the caller already computed (a telemetry sample from
`ObjectRuntimeState.telemetry`, plus the previous one for rate-of-change
features) and a one-time, config-derived set of normalizers.

## Feature set and why each one was chosen (12 features)

Deliberately config-NORMALIZED (ratios against the object's own declared
capacities/ratings) rather than raw physical units, so one model
generalizes across objects whose physical scale differs (a 30kW school
and a 5kW household should both read "~50% load" the same way) instead of
needing a separate model per object size. This is the brief's "normalize
relative to object config" option — chosen over training one model per
object *type*, because `demo_school_a1` is currently the only fixture
that exercises every subsystem this feature set covers. `is_compatible()`
below is the honesty check that follows from that choice: a structurally
different object (missing a subsystem this set assumes) is refused by the
caller, never silently scored against a feature space it doesn't match.

1. `voltage_norm` — bus voltage / nominal 230V ("напряжение").
2. `current_norm` — bus current / a per-object reference current derived
   from total declared consumer demand ("ток").
3. `load_norm` — served electrical power / total declared consumer
   demand ("потребляемая мощность").
4. `generation_norm` — (solar + grid + generator power) / total declared
   consumer demand ("доступная генерация").
5. `battery_power_norm` — signed battery power / the battery's own
   `max_discharge_kw` ("мощность батареи"), bounded to roughly [-1, 1]
   regardless of pack size.
6. `battery_soc_percent` — already a 0-100 ratio by construction ("SoC");
   not re-normalized.
7. `battery_temperature_c` — raw °C ("температура батареи"). NOT
   capacity-normalized: a degree Celsius means the same thing on any
   battery pack, unlike power/current.
8. `battery_temp_rate_c_per_min` — (temperature - previous) / dt
   ("скорость изменения температуры").
9. `voltage_rate_norm_per_min` — (voltage - previous) / 230V / dt
   ("скорость изменения напряжения").
10. `load_rate_norm_per_min` — (load_norm - previous load_norm) / dt
    ("скорость изменения нагрузки").
11. `indoor_temperature_c` — raw °C ("температура помещения"), same
    reasoning as #7.
12. `water_flow_norm_per_min` — -(water_level - previous) / tank capacity
    / dt — positive while draining, negative while refilling
    ("расход воды").

Deliberately EXCLUDED, per the brief's explicit instruction: `scenario_id`,
`event_type`, `anomaly_label`, or anything else that directly reveals the
correct answer rather than describing the physical state.
"""
from __future__ import annotations

from dataclasses import dataclass

from ...models.object_config import ObjectConfig
from ..electricity import NOMINAL_VOLTAGE_V
from ..roles import ObjectRoles

FEATURE_NAMES: tuple[str, ...] = (
    "voltage_norm",
    "current_norm",
    "load_norm",
    "generation_norm",
    "battery_power_norm",
    "battery_soc_percent",
    "battery_temperature_c",
    "battery_temp_rate_c_per_min",
    "voltage_rate_norm_per_min",
    "load_rate_norm_per_min",
    "indoor_temperature_c",
    "water_flow_norm_per_min",
)

# This model's feature set assumes an object with ALL of these roles —
# the exact shape demo_school_a1 has, and the only shape it has ever been
# trained or evaluated on (see docs/ML_MODEL.md "Model limitations").
REQUIRED_ROLES: tuple[str, ...] = (
    "bus_resource_id",
    "battery_resource_id",
    "water_resource_id",
    "heat_resource_id",
    "generator_equipment_id",
)

_REQUIRED_SAMPLE_KEYS: tuple[str, ...] = (
    "voltage_v",
    "current_a",
    "served_power_kw",
    "solar_power_kw",
    "grid_power_kw",
    "generator_power_kw",
    "battery_power_kw",
    "battery_soc_percent",
    "battery_temperature_c",
    "indoor_temperature_c",
    "water_remaining_l",
)


def is_compatible(roles: ObjectRoles) -> bool:
    return all(getattr(roles, r) is not None for r in REQUIRED_ROLES)


@dataclass(frozen=True)
class ObjectNormalizers:
    """Config-derived scale factors, computed once per ObjectConfig+roles."""

    total_demand_kw: float
    reference_current_a: float
    battery_max_discharge_kw: float
    water_capacity_l: float


def build_normalizers(cfg: ObjectConfig, roles: ObjectRoles) -> ObjectNormalizers:
    total_demand_kw = sum(
        d.nominal
        for c in cfg.consumers
        for d in c.demands
        if roles.bus_resource_id is not None and d.resource == roles.bus_resource_id
    )
    total_demand_kw = total_demand_kw or 1.0  # never divide by zero
    reference_current_a = (total_demand_kw * 1000.0) / NOMINAL_VOLTAGE_V

    battery_eq = next((e for e in cfg.equipment if e.id == roles.battery_equipment_id), None)
    battery_max_discharge_kw = float(battery_eq.params.get("max_discharge_kw", 1.0)) if battery_eq else 1.0

    water_resource = next((r for r in cfg.resources if r.id == roles.water_resource_id), None)
    water_capacity_l = (water_resource.capacity if water_resource else None) or 1.0

    return ObjectNormalizers(
        total_demand_kw=total_demand_kw,
        reference_current_a=reference_current_a or 1.0,
        battery_max_discharge_kw=battery_max_discharge_kw or 1.0,
        water_capacity_l=water_capacity_l,
    )


def extract_features(
    norm: ObjectNormalizers,
    sample: dict[str, float],
    prev_sample: dict[str, float] | None,
) -> dict[str, float] | None:
    """Returns None if `sample` is missing a channel this feature set
    needs — the caller must treat that the same as "incompatible", never
    guess a default value for a physically-absent channel."""
    if any(k not in sample for k in _REQUIRED_SAMPLE_KEYS):
        return None

    dt_min = 1.0
    if prev_sample is not None and "ts_minute" in sample and "ts_minute" in prev_sample:
        candidate = sample["ts_minute"] - prev_sample["ts_minute"]
        if candidate > 0:
            dt_min = candidate

    load_norm = sample["served_power_kw"] / norm.total_demand_kw
    generation_kw = sample["solar_power_kw"] + sample["grid_power_kw"] + sample["generator_power_kw"]

    features = {
        "voltage_norm": sample["voltage_v"] / NOMINAL_VOLTAGE_V,
        "current_norm": sample["current_a"] / norm.reference_current_a,
        "load_norm": load_norm,
        "generation_norm": generation_kw / norm.total_demand_kw,
        "battery_power_norm": sample["battery_power_kw"] / norm.battery_max_discharge_kw,
        "battery_soc_percent": sample["battery_soc_percent"],
        "battery_temperature_c": sample["battery_temperature_c"],
        "indoor_temperature_c": sample["indoor_temperature_c"],
    }

    if prev_sample is not None and all(k in prev_sample for k in _REQUIRED_SAMPLE_KEYS):
        prev_load_norm = prev_sample["served_power_kw"] / norm.total_demand_kw
        features["battery_temp_rate_c_per_min"] = (
            sample["battery_temperature_c"] - prev_sample["battery_temperature_c"]
        ) / dt_min
        features["voltage_rate_norm_per_min"] = (
            (sample["voltage_v"] - prev_sample["voltage_v"]) / NOMINAL_VOLTAGE_V
        ) / dt_min
        features["load_rate_norm_per_min"] = (load_norm - prev_load_norm) / dt_min
        features["water_flow_norm_per_min"] = (
            -(sample["water_remaining_l"] - prev_sample["water_remaining_l"]) / norm.water_capacity_l
        ) / dt_min
    else:
        # First sample of a run: no previous value to diff against. 0.0 is
        # the documented, deliberate "no change yet" default — not a
        # guess at what the rate "should" be.
        features["battery_temp_rate_c_per_min"] = 0.0
        features["voltage_rate_norm_per_min"] = 0.0
        features["load_rate_norm_per_min"] = 0.0
        features["water_flow_norm_per_min"] = 0.0

    return {name: features[name] for name in FEATURE_NAMES}
