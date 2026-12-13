# Rule-Based Anomaly Detector (Phase B5)

> Module: `backend/app/modules/anomaly_rules.py`. See the module's own
> docstring for the authoritative, line-level reference — this document
> is the readable walkthrough.

## What it does

Every simulation step (manual `POST /simulation/step` or the auto-advance
loop — both call the exact same `DigitalTwin.step()`, so this runs
exactly once per step regardless of which path triggered it), two pure
checks run against the telemetry/resource levels that step just computed:

1. **`evaluate_sensor_rules`** — every `Sensor.normal_min`/`normal_max`
   declared in the object's own config (`configs/objects/*.json`,
   validated by `ObjectConfig`/`Sensor` in
   `backend/app/models/object_config.py`) is compared against the
   matching live telemetry channel. A reading outside its range raises a
   **warning**-severity event.
2. **`evaluate_reserve_critical`** — `Resource.reserve_level` is the one
   and only **critical**-severity threshold this module uses, and only
   for resources the physics engine (`digital_twin.py`) doesn't already
   cover with a dedicated event (see "Why some categories aren't
   duplicated" below).

Both are **edge-triggered**, via the exact same `DigitalTwin._emit_edge`
mechanism the physics modules themselves use: a condition that stays
true for many consecutive steps produces exactly one journal entry
(`raised` → ... → `resolved`), never one per step.

## Configurable thresholds, not invented ones

- The **warning** threshold is always `Sensor.normal_min`/`normal_max` —
  numbers an object author puts in their own config, per object, per
  sensor. Nothing here is hardcoded per object id.
- The **critical** threshold is always `Resource.reserve_level` — the
  one threshold the schema itself already defines as "the level below
  which a low-reserve event is raised" (`Resource.reserve_level`'s own
  field description). No additional critical threshold was invented for
  any resource kind, per the brief's explicit instruction not to invent
  thresholds without a basis.

## Why some of the brief's 12 named categories aren't duplicated here

The brief names 12 anomaly categories. Several of them are **already**
raised by the physics engine itself (`digital_twin.py`), with a real,
edge-triggered event tied to the actual physical condition — adding a
second, independently-tracked signal for the exact same underlying fault
would be "a parallel, potentially diverging signal for one fault,"
which the brief explicitly forbids. The table below is the complete
mapping:

| # | Category (brief) | Covered by | Severity |
|---|---|---|---|
| 1 | Просадка напруги (voltage sag) | **New**: `anomaly.voltage_sag` | warning |
| 2 | Повышенное напряжение (overvoltage) | **New**: `anomaly.voltage_surge` | warning |
| 3 | Потеря внешнего электропитания | Already: `grid.outage` (scenario-fault event, `digital_twin.py`) | warning |
| 4 | Перегрев батареи | **New**: `anomaly.battery_overheat` — dormant for `demo_school_a1` (no battery-temperature sensor is declared; wired generically for any future object that adds one) | warning |
| 5 | Критический заряд | **New** (warning tier): `anomaly.battery_soc_low` + already (critical tier): `battery.low_reserve`/`battery.depleted` | warning + critical |
| 6 | Аномальная нагрузка | **New**: `anomaly.load_abnormal` | warning |
| 7 | Критический запас воды | **New** (warning tier): `anomaly.water_level_low` + already (critical tier): `water.low_reserve` | warning + critical |
| 8 | Недоступность насоса | Already: `water.pump_offline` (dependency-effect event) | warning |
| 9 | Критическая температура приміщення | **New** (warning tier): `anomaly.indoor_temp_out_of_range` + `evaluate_reserve_critical` (critical tier) — dormant for `demo_school_a1` since `heat-system.reserve_level` is `null` there | warning (+critical if configured) |
| 10 | Критический запас топлива | **New** (warning tier): `anomaly.fuel_level_low` + already (critical tier): `fuel.critically_low`/`generator.stalled` | warning + critical |
| 11 | Отказ генератора | Already: `generator.failure` (scenario fault) / `generator.stalled` (physics) | warning/critical |
| 12 | Потеря связи (connectivity) | No connectivity physics model exists yet (`docs/ARCHITECTURE.md`'s documented limitation) — `evaluate_reserve_critical` covers a future `connectivity`-kind resource's `reserve_level` automatically, with zero extra code, the moment one exists | n/a today |

For `demo_school_a1` specifically: every resource that has a
`reserve_level` (`battery-dc`, `water-tank`, `fuel-tank`) is already
covered by a dedicated physics-module event, so
`evaluate_reserve_critical` emits **nothing** for this fixture — verified
by `tests/test_anomaly_rules.py::test_reserve_critical_is_empty_for_demo_school_because_roles_already_covered`.
A second test
(`test_reserve_critical_fires_for_a_resource_outside_the_covered_roles`)
proves the mechanism itself does fire, using a synthetic `connectivity`-
kind resource — so this isn't a check that silently never does anything;
it's a check that is correctly dormant *for this specific object today*.

## Telemetry mapping (data-driven, not hardcoded ids)

A sensor's `(quantity, source)` pair is resolved against the object's
*resolved roles* (`app/modules/roles.py` — battery/water/heat/fuel/
generator/bus, exactly the same mechanism the physics engine itself uses
to stay object-agnostic), not against a hardcoded resource id like
`"grid-ac"`. A sensor whose quantity/role combination isn't in the known
table is skipped and logged once (not silently guessed, not a crash) —
this is a documented limitation, not a bug:
`anomaly_rules._resolve_telemetry_key`'s own docstring lists exactly
which `(quantity, role)` pairs are known today.

## No duplicate events per occurrence

`_emit_edge` (shared with every physics event) guarantees one journal
entry per *occurrence*: a sensor reading that stays out of range for 200
consecutive steps produces exactly one `raised` entry and, if/when it
clears, exactly one matching `resolved` on that same entry — never 200
entries. See `tests/test_anomaly_rules.py::test_digital_twin_step_raises_anomaly_event_exactly_once_while_condition_persists`.
