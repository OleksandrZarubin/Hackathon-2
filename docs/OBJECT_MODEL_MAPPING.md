# Object ↔ 3D Model Mapping

> Backend release for the three community objects shown on the Demo Page:
> School, Residential/OSBB, Hospital. This document is the agreed mapping
> between a backend `object_id` and the frontend's 3D `model_key`, plus
> per-object resources/equipment/telemetry/services and Isolation Forest
> compatibility. **No breaking API change was made for this** — the
> mapping below is a convention the frontend can keep in its own local
> registry (`model_key` is not a backend field).

## 1. Object ↔ model_key

| `object_id` (backend) | `model_key` (frontend/3D) | Status |
|---|---|---|
| `school-a1` | `school` | Pre-existing, **unchanged** (`configs/objects/demo_school_a1.json`) |
| `residential-osbb-a1` | `residential` | New this release (`configs/objects/residential_osbb_a1.json`) |
| `hospital-a1` | `hospital` | New this release (`configs/objects/hospital_a1.json`) |

These are exactly the three ids/keys requested. No existing object id was
renamed. `GET /api/v1/objects` returns all three (plus any further config
dropped into `configs/objects/` — the registry is not hardcoded to any one
object, see `app/registry.py`/`app/modules/roles.py`).

## 2. Per-object summary

| | School A1 | Residential OSBB A1 | Hospital A1 |
|---|---|---|---|
| `object_id` | `school-a1` | `residential-osbb-a1` | `hospital-a1` |
| `category` | `school` | `residential` | `hospital` |
| Resources | grid-ac, battery-dc, solar-dc, fuel-tank, water-tank, heat-system | same 6 kinds | same 6 kinds |
| Battery | 100 kWh, LFP, 20/25 kW charge/discharge | 50 kWh, Li-ion, 12/15 kW | 180 kWh, LFP, 45/70 kW |
| Solar | 30 kW | 12 kW | 20 kW |
| Generator | 40 kW, 0.28 L/kWh | 25 kW, 0.30 L/kWh | 100 kW, 0.26 L/kWh |
| Fuel tank | 500 L (reserve 80 L) | 250 L (reserve 40 L) | 2000 L (reserve 300 L) |
| Water tank | 5000 L (reserve 1000 L) | 10000 L (reserve 2000 L) | 12000 L (reserve 2500 L) |
| Consumers | 7 (2 critical) | 7 (2 critical + 1 non-sheddable normal) | 8 (4 critical) |
| Sheddable consumers | 5 | 4 | 4 |
| ML structurally compatible | ✅ yes | ✅ yes | ✅ yes |

All three resolve the same five physical roles (bus, battery, water, heat,
generator — `app/modules/roles.py::resolve_roles`), the one requirement
`app/modules/ml/features.py::is_compatible()` checks. **Structural
compatibility is not evidence of ML quality for the new objects** — see
§5.

## 3. Residential/OSBB — design rationale

A nine-storey apartment building (co-owners' association). Consumers,
mapped to the brief's required categories:

| Brief category | Consumer id | Priority | Sheddable |
|---|---|---|---|
| Household + common-building electrical load | `household-load` (private, non-sheddable by the OSBB) | `normal` | false |
| Common-area lighting | `common-lighting` | `normal` | true |
| Water-supply pumps | `water-supply` | `critical` | false |
| Elevators | `elevators` | `normal` | true |
| Heating | `heating` | `important` | true |
| Fire alarm / emergency lighting | `life-safety` | `critical` | false |
| OSBB admin office | `admin-office` | `deferrable` | true |

Batteries, solar, generator, fuel reserve and water reserve are all
present (see §2). `household-load` is deliberately `priority: normal` +
`sheddable: false`, not `critical` — it is not life-safety-critical, but
the OSBB (building management) has no real mechanism to shed individual
apartments' own circuits, so it is correctly excluded from the
optimizer's search space without being mislabeled "critical" (which would
make its inclusion in `runtime-state`/Resident dashboards misleadingly
alarming). This is the honest way to express "important but not
controllable by this operator" in the existing schema — no schema change
was made for it.

Units/orders of magnitude were sized deliberately, not derived from the
GLB footprint (the brief explicitly warns against inferring energy
parameters from geometry): total continuous electrical demand (~34.5 kW)
sits just above the generator's rating (25 kW) once non-critical load is
included, and just below it (22.5 kW) once the 4 sheddable consumers are
shed — i.e. the optimizer has a genuine, demonstrable job to do, the same
shape of story as `demo_school_a1`'s own generator/demand balance.

## 4. Hospital — design rationale

A district hospital. Consumers mapped to the brief's required categories:

| Brief category | Consumer id | Priority | Sheddable |
|---|---|---|---|
| Critical medical loads | `medical-critical` | `critical` | false |
| Critical ventilation (ICU/OR) | `ventilation-critical` | `critical` | false |
| Critical lighting | `critical-lighting` | `critical` | false |
| Water supply / pumps | `water-supply` | `critical` | false |
| Heating | `heating` | `important` | true |
| Non-critical admin/ancillary | `general-wards`, `admin-office`, `ancillary-services` | `important`/`normal`/`deferrable` | true |

Four consumers are `critical`/non-sheddable (medical equipment,
ventilation, lighting, water) — **none of them is ever eligible for the
optimizer's shed set**, enforced the same way as every other object (the
`Consumer.critical_not_sheddable` Pydantic validator, plus
`optimizer.py`'s search space, plus `digital_twin.py`'s own defensive
re-check — three independent layers, unchanged for this release).

Per the brief's explicit instruction: **no specific real medical device
or regulatory ventilation/power standard was modeled.** `medical-equip`
and `vent-critical` are generic `EquipmentType.load` entries with a
synthetic `rated_power_kw` — a reasoned order-of-magnitude placeholder for
"critical medical load" / "critical-zone ventilation," not a model of any
named real device, duty cycle, or code requirement (e.g. NFPA 99/110,
DBN). The object's own description field states this explicitly and
disclaims suitability for real hospital operations.

The generator (100 kW) is sized above the hospital's total critical load
(53.5 kW) — by design, so that **as long as fuel lasts**, all critical
consumers can always be served; fuel is the honest limiting resource, not
an artificial power shortfall. See §6 for the measured result: under the
available `prolonged-outage` scenario (a 72h/4320min outage), the
baseline run (no shedding at all) does not exhaust the fuel reserve —
this is reported as a genuine finding (adequate design margin for this
scenario), **not evidence of unlimited autonomy** (`docs/MULTI_OBJECT_EXPERIMENTS.md`
reports the actual fuel margin remaining at the 72h mark).

## 5. Isolation Forest ML compatibility

| Object | Structurally compatible (`is_compatible()`) | Validated quality |
|---|---|---|
| `school-a1` | ✅ yes | ✅ yes — this is the only object the model was trained/evaluated on (`docs/ML_EVALUATION.md`) |
| `residential-osbb-a1` | ✅ yes | ❌ **not validated** |
| `hospital-a1` | ✅ yes | ❌ **not validated** |

Both new objects resolve all five roles `REQUIRED_ROLES` checks
(bus/battery/water/heat/generator), so `MLAnomalyDetector.score()` will
return a numeric score for them rather than `None` — **this is a
structural check only, not a correctness guarantee.** The committed
model (`data/ml/model/isolation_forest.joblib`) was trained exclusively
on `demo_school_a1`-shaped synthetic telemetry with `demo_school_a1`'s
own capacities baked into the dataset-generation distribution (see
`docs/ML_MODEL.md` §"Dataset generation"). Feature normalization
(ratios against each object's own declared capacities, §"Feature set")
is *designed* to generalize across object sizes of the same shape, but
this has never been measured for a differently-sized object, let alone a
different mix of consumer priorities. Per the brief's explicit
instruction, **no retraining and no threshold change were made for this
release** — the existing model and threshold (0.5479) are used as-is for
all three objects, and this limitation is now also recorded here (and
should be read alongside `docs/ML_MODEL.md`'s own "One normalized model,
not one model per object" section).

**Operational guidance for the demo**: treat the rule-based detector
(`app/modules/anomaly_rules.py`, deterministic, config-driven
`normal_min`/`normal_max` thresholds, no training data) as the primary,
validated signal for all three objects. Treat `ml_anomaly_score` /
`anomaly.ml_detected` for `residential-osbb-a1` and `hospital-a1` as
"the model runs without erroring and its score is exposed" — not as a
measured-accurate signal, since no held-out evaluation exists for them.
Both facts are true simultaneously and neither is hidden from the
`GET /simulation/ml/status` response, which reports `evaluation`/
`training_dataset` unconditionally (those blocks describe the training
run on `school-a1`, not a per-object evaluation).

## 6. 3D group ↔ backend telemetry mapping

Common GLB groups across all three models, plus each model's extra
groups (per the brief). `backend id` is the `equipment_id` or
`resource_id` an entity actually resolves to in that object's own config;
`channel` is the `TimeSeriesChannel.resource_id` as returned by
`GET /objects/{id}/timeseries` (same key for every object, since the
physics core — not the config — decides telemetry key names).

| 3D group | Channel(s) | Unit | School backend id | Residential backend id | Hospital backend id | Notes / limitations |
|---|---|---|---|---|---|---|
| `solar_panels` | `solar_power_kw` | kW | `solar-array` | `solar-array` | `solar-array` | Always present on all three. |
| `generator` | `generator_power_kw`, `fuel_remaining_l` | kW, L | `generator-dg1` | `generator-dg1` | `generator-dg1` | `fuel_remaining_l` comes from the `fuel-tank` resource, not the generator equipment entry itself. |
| `battery_room` | `battery_soc_percent`, `battery_temperature_c`, `battery_power_kw` | %, °C, kW | `battery-bms` | `battery-bms` | `battery-bms` | Always present on all three. |
| `water_tank` | `water_remaining_l` | L | `water-tank` | `water-tank` | `water-tank` | Always present on all three. |
| `hvac` | `indoor_temperature_c` (building-wide, single zone) | °C | `heat-system`/`heat-boiler` | `heat-system`/`heat-boiler` | `heat-system`/`heat-boiler` | **One indoor temperature per object, not per zone.** Do not equate this reading with the status of any one named HVAC unit — there is no per-unit HVAC model (single-zone thermal model, `docs/ARCHITECTURE.md`). |
| `communication_unit` | — | — | *(none)* | *(none)* | *(none)* | **No connectivity telemetry exists.** `GET /simulation/forecast`'s `connectivity` metric is always `applicable: false` for every object — there is no connectivity physics subsystem (pre-existing limitation, `docs/BACKEND_NEXT.md`). This visual group has **no backend data source**; render it without a live status, or as a static model element. |
| `service_core` (School, Hospital) | — | — | *(none)* | n/a | *(none)* | Purely architectural/visual; no dedicated equipment entry models "the service core" as a unit. |
| `pump_unit` (Residential) | `served`/`unserved_reason` via `GET /simulation/runtime-state` → `services.water-pump` | bool | n/a | `water-pump` | n/a | Service availability (powered or not), not a flow-rate telemetry channel. |
| `elevator_core` (Residential) | `services.elevator-1` (runtime-state); also the `infrastructure.elevator_offline` event | bool | n/a | `elevator-1` | n/a | School also has an elevator (`elevator-1`) despite no distinct GLB group being named for it in this brief — same channel shape. |
| `medical_technical_unit` (Hospital) | — | — | n/a | n/a | *(none)* | **No backend data source.** Per the brief's explicit instruction, no fictitious telemetry was invented for this group. `medical-equip`/`vent-critical` (critical consumers) have real `served`/`unserved_reason` state via `runtime-state`, but there is no single "medical_technical_unit" entity they map to one-to-one — document as **unavailable** for 3D highlighting, or wire it loosely to the `medical-critical`/`ventilation-critical` consumers' served state if a coarse highlight is still wanted (frontend's choice, not a backend guarantee). |
| `main_entrance` / `emergency_entrance` (Hospital) | — | — | n/a | n/a | *(none)* | Purely architectural; no physical/telemetry analog in this model. |

### Per-consumer served/unserved (all three objects)

`GET /simulation/runtime-state` returns `consumers[].served` /
`unserved_reason` for every consumer id listed in §3/§4's tables above —
this is the live, authoritative "is this part of the building currently
powered" signal for any 3D highlighting tied to a specific load (e.g.
dim/red-tint `medical-equip`'s render group when `medical-critical.served
== false`). It requires an active simulation for that object (`409` if
none is running), same as for `school-a1` today.

### What is deliberately NOT exposed

Per the brief: no fabricated `connectivity`, `oxygen_system`, per-zone
HVAC, or `medical_technical_unit` telemetry was added anywhere in this
release. Where a 3D group has no physical analog in the current model,
this table says so explicitly (`*(none)*`) instead of inventing a
placeholder value — the frontend should render those groups as static
geometry, not as a live-data-driven highlight.
