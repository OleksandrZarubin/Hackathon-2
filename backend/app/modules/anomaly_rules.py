"""Rule-Based Anomaly Detector (Phase B5).

Deterministic, configurable-threshold checks on top of the ObjectConfig's
own `Sensor.normal_min`/`normal_max` (configs/objects/*.json), plus one
generic critical-severity check keyed on `Resource.reserve_level`. This
module is pure: it reads already-computed telemetry/resource-level values
and returns `RuleCheck` records saying which named condition is currently
true; the caller (`digital_twin.py`'s `step()`) does the actual
edge-triggered raise/resolve bookkeeping via the same `_emit_edge`
mechanism the physics modules themselves use, so every anomaly-rule
condition gets exactly one journal entry per occurrence, not one per step.

## Severity policy (documented decision, not invented ad hoc)

- **warning**: any sensor reading outside its own `normal_min`/`normal_max`
  (`evaluate_sensor_rules`). This is exactly what the brief's "Sensor
  normal_min/normal_max" instruction describes — no extra invented margin.
- **critical**: `evaluate_reserve_critical` treats `Resource.reserve_level`
  as the *only* safety threshold with an actual basis in the schema (the
  brief: "если нет явных critical-порогов за пределами normal_min/max,
  используй reserve_level ресурса"). It deliberately SKIPS the battery,
  water and fuel resources resolved by `app.modules.roles` — those three
  already get a dedicated edge-triggered critical/warning event from the
  physics step itself (`battery.low_reserve`/`battery.depleted`,
  `water.low_reserve`, `fuel.critically_low`/`generator.stalled` — see
  `digital_twin.py`). Raising a second, independently-tracked event for
  the exact same underlying condition would be a parallel, potentially
  diverging signal for one fault, which the brief explicitly forbids
  ("не дублируй события... не создавай параллельный расходящийся сигнал").
  For `demo_school_a1`, every resource that has a `reserve_level` is one of
  those three roles, so `evaluate_reserve_critical` emits nothing for this
  fixture today — this is an honest, verified fact about the current
  config, not a bug (see `tests/test_anomaly_rules.py`'s synthetic-config
  test, which proves the check itself does fire for a resource outside
  those three roles). It exists so a *future* object config with, say, a
  `connectivity` or `generic`-kind resource that declares a `reserve_level`
  gets a real critical anomaly event with zero extra code.

## Category coverage (per the brief's 12 named categories)

| Category (brief) | How it's covered |
|---|---|
| Просадка напруги / voltage sag | `anomaly.voltage_sag` (warning, this module) |
| Повышенное напряжение / overvoltage | `anomaly.voltage_surge` (warning, this module) |
| Потеря внешнего электропитания | already `grid.outage` (digital_twin.py scenario-fault event) — not duplicated here |
| Перегрев батареи / battery overheat | `anomaly.battery_overheat` (warning, this module) — dormant for `demo_school_a1`, which declares no battery-temperature sensor; wired generically for any object that adds one (`quantity: "electricity.temperature"` or `"battery.temperature"` on the battery's resource/equipment id) |
| Критический заряд / critical charge | `anomaly.battery_soc_low` (warning tier, this module) + already-existing `battery.low_reserve`/`battery.depleted` (critical tier, digital_twin.py) |
| Аномальная нагрузка / abnormal load | `anomaly.load_abnormal` (warning, this module) |
| Критический запас воды | `anomaly.water_level_low` (warning tier, this module) + already-existing `water.low_reserve` (critical tier, digital_twin.py) |
| Недоступность насоса | already `water.pump_offline` (dependency-effect event, digital_twin.py) — not duplicated here |
| Критическая температура помещения | `anomaly.indoor_temp_out_of_range` (warning tier, this module) + `evaluate_reserve_critical` (critical tier, dormant for this fixture — `heat-system.reserve_level` is `null` in `demo_school_a1`) |
| Критический запас топлива | `anomaly.fuel_level_low` (warning tier, this module) + already-existing `fuel.critically_low`/`generator.stalled` (critical tier, digital_twin.py) |
| Отказ генератора | already `generator.failure` (scenario fault) / `generator.stalled` (physics) — not duplicated here |
| Потеря связи / connectivity loss | no connectivity physics model exists yet (ADR, `docs/ARCHITECTURE.md`) — `evaluate_reserve_critical` would cover a future `connectivity`-kind resource's `reserve_level` automatically; no dedicated sensor-range code exists today because no telemetry channel exists to read from (see `_resolve_telemetry_key`'s doc) |

See `docs/ANOMALY_RULES.md` for the full writeup.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass

from ..models.object_config import ObjectConfig, Sensor
from .roles import ObjectRoles

logger = logging.getLogger(__name__)

_WARNING = "warning"
_CRITICAL = "critical"


@dataclass(frozen=True)
class RuleCheck:
    condition_key: str
    code: str
    severity: str
    violating: bool
    # Never contains None (EventJournalEntry.params / AlertItem.params don't
    # allow it) — a bound that isn't configured is simply omitted, not sent
    # as null.
    params: dict[str, float | str]


# quantity+role -> (telemetry sample key, category). Deliberately an
# explicit, finite table (not a generic "any quantity string" scheme): a
# sensor's (quantity, source) pair only maps to a value if this module
# knows which telemetry channel realizes that physical quantity for that
# resolved role. A sensor that doesn't match any row here is a documented
# limitation, not a silent wrong answer — it is skipped and logged once
# (see `_warn_unmapped_once`), never guessed.
_CATEGORY_CODE: dict[str, str] = {
    "load": "anomaly.load_abnormal",
    "battery_soc": "anomaly.battery_soc_low",
    "battery_overheat": "anomaly.battery_overheat",
    "water_level": "anomaly.water_level_low",
    "fuel_level": "anomaly.fuel_level_low",
    "indoor_temp": "anomaly.indoor_temp_out_of_range",
    "generic": "anomaly.sensor_out_of_range",
}

_unmapped_warned: set[str] = set()


def _warn_unmapped_once(sensor: Sensor) -> None:
    if sensor.id in _unmapped_warned:
        return
    _unmapped_warned.add(sensor.id)
    logger.warning(
        "anomaly_rules: sensor '%s' (quantity=%s, source=%s) has no known telemetry "
        "mapping; skipped (documented limitation, not evaluated).",
        sensor.id, sensor.quantity, sensor.source,
    )


def _resolve_telemetry_key(roles: ObjectRoles, sensor: Sensor) -> tuple[str, str, bool] | None:
    """Returns (telemetry_sample_key, category, split_low_high_into_separate_codes)."""
    q, src = sensor.quantity, sensor.source
    if src == roles.bus_resource_id:
        if q == "electricity.voltage":
            return "voltage_v", "voltage", True
        if q == "electricity.power":
            return "served_power_kw", "load", False
        if q == "electricity.current":
            return "current_a", "generic", False
    if src in (roles.battery_equipment_id, roles.battery_resource_id):
        if q == "electricity.soc":
            return "battery_soc_percent", "battery_soc", False
        if q in ("electricity.temperature", "battery.temperature"):
            return "battery_temperature_c", "battery_overheat", False
    if src in (roles.water_resource_id, roles.pump_equipment_id) and q == "water.tank_level":
        return "water_remaining_l", "water_level", False
    if src == roles.fuel_resource_id and q == "fuel.tank_level":
        return "fuel_remaining_l", "fuel_level", False
    if src in (roles.heat_resource_id, roles.heat_equipment_id) and q == "heat.indoor_temperature":
        return "indoor_temperature_c", "indoor_temp", False
    if src in (roles.solar_equipment_id, roles.solar_resource_id) and q == "electricity.power":
        return "solar_power_kw", "generic", False
    return None


def evaluate_sensor_rules(
    cfg: ObjectConfig, roles: ObjectRoles, telemetry_sample: dict[str, float]
) -> list[RuleCheck]:
    """Severity=warning checks: one per sensor that declares a normal_min
    and/or normal_max AND whose (quantity, source) resolves to a known
    telemetry channel. `voltage` is the only category split into two
    independently-tracked codes (sag vs. surge) per the brief's two
    distinct named categories; every other category uses one code for
    either direction since the brief names only one category for it."""
    checks: list[RuleCheck] = []
    for sensor in cfg.sensors:
        if sensor.normal_min is None and sensor.normal_max is None:
            continue
        resolved = _resolve_telemetry_key(roles, sensor)
        if resolved is None:
            _warn_unmapped_once(sensor)
            continue
        key, category, split = resolved
        value = telemetry_sample.get(key)
        if value is None:
            continue
        below = sensor.normal_min is not None and value < sensor.normal_min
        above = sensor.normal_max is not None and value > sensor.normal_max
        params: dict[str, float | str] = {
            "sensor_id": sensor.id,
            "quantity": sensor.quantity,
            "value": round(value, 3),
        }
        if sensor.normal_min is not None:
            params["normal_min"] = sensor.normal_min
        if sensor.normal_max is not None:
            params["normal_max"] = sensor.normal_max
        if split:
            checks.append(RuleCheck(f"anomaly_rule:{sensor.id}:low", "anomaly.voltage_sag", _WARNING, below, params))
            checks.append(RuleCheck(f"anomaly_rule:{sensor.id}:high", "anomaly.voltage_surge", _WARNING, above, params))
        else:
            code = _CATEGORY_CODE[category]
            checks.append(RuleCheck(f"anomaly_rule:{sensor.id}", code, _WARNING, below or above, params))
    return checks


def evaluate_reserve_critical(
    cfg: ObjectConfig, roles: ObjectRoles, resource_levels: dict[str, float]
) -> list[RuleCheck]:
    """Severity=critical checks: `resource.reserve_level` for any resource
    NOT already owned by the battery/water/fuel roles (see module
    docstring — those three already have a dedicated physics-module
    event). Deliberately resource-kind-agnostic — this is the module's one
    and only critical-severity rule, by documented decision."""
    owned = {roles.battery_resource_id, roles.water_resource_id, roles.fuel_resource_id} - {None}
    checks: list[RuleCheck] = []
    for r in cfg.resources:
        if r.reserve_level is None or r.id in owned:
            continue
        level = resource_levels.get(r.id)
        if level is None:
            continue
        checks.append(
            RuleCheck(
                condition_key=f"anomaly_rule:reserve:{r.id}",
                code="anomaly.resource_critical_reserve",
                severity=_CRITICAL,
                violating=level <= r.reserve_level,
                params={"resource_id": r.id, "level": round(level, 3), "reserve_level": r.reserve_level},
            )
        )
    return checks
