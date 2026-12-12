"""Digital Twin Simulator — per-object step loop tying the physics modules together.

Order of operations each step, and why:

1. Resolve which scenario events are active at the *new* sim_time (events
   are evaluated as a pure function of absolute time, so ending one at
   `at_minute + duration_minutes` naturally restores the prior condition
   without extra bookkeeping — see `_active_events`).
2. Electrical dispatch (electricity.py) using the battery/generator state
   as they were at the *start* of this step. The generator only
   contributes if it was already running; deciding to *start* it for a
   future step happens after dispatch, from this step's deficit.
3. Priority-order allocation of the electrical budget across consumers
   (fixed order: critical > important > normal > deferrable — not the
   Resource Optimization Engine, which plans ahead and is Phase B4).
4. Battery, water, thermal and generator are each advanced using what
   dispatch/allocation decided for this step.
5. The Dependency Engine's `requires` subset is evaluated read-only, to
   decide which journal events (if any) to raise — it does not gate the
   physics modules above, which already enforce their own hard bounds
   (S-5: reserve_level).
6. One telemetry sample is appended.
"""
from __future__ import annotations

import copy
import logging
import random
import time
import uuid
from dataclasses import dataclass
from typing import Literal

from ..models.common import Priority
from ..models.object_config import DependencyKind, Equipment, ObjectConfig
from ..models.scenario import Scenario, ScenarioEvent
from . import anomaly_rules
from . import battery as battery_mod
from . import generator as generator_mod
from . import thermal as thermal_mod
from . import water as water_mod
from .climate import synthetic_outdoor_temp_c
from .dependencies import evaluate_requires
from .electricity import electricity_step
from .ml import ml_detector
from .roles import ObjectRoles, resolve_roles
from .solar import solar_output_kw
from .state import (
    BatteryState,
    ConsumerState,
    GeneratorState,
    ObjectRuntimeState,
    ThermalState,
    WaterState,
)
from .units import dt_hours

logger = logging.getLogger(__name__)

_PRIORITY_ORDER = {
    Priority.critical: 0,
    Priority.important: 1,
    Priority.normal: 2,
    Priority.deferrable: 3,
}


@dataclass
class StepEvent:
    code: str
    severity: str
    params: dict[str, float | str | bool]
    # Which ongoing condition this is about (e.g. "battery.low_reserve",
    # "dep:dep-pump-power", or a fault type like "grid.outage") — the
    # Event Journal (app/journal.py) uses this, not `code`, to find the
    # earlier "raised" entry a later "resolved" one should close, since
    # several different condition_keys can share the same code (e.g. two
    # dependencies both declaring the same effect).
    condition_key: str = ""
    # "raised": a new condition started -> new journal entry, status=active.
    # "resolved": an earlier "raised" entry's condition cleared -> that
    #   SAME entry gets resolved_at filled (frontend feedback section 2);
    #   no new entry is created.
    # "instant": a one-off notice with no ongoing condition to track
    #   (e.g. fault.unimplemented_type) -> created already resolved.
    lifecycle: Literal["raised", "resolved", "instant"] = "instant"


def _equipment_by_id(cfg: ObjectConfig) -> dict[str, Equipment]:
    return {e.id: e for e in cfg.equipment}


def build_initial_state(
    cfg: ObjectConfig, scenario: Scenario, roles: ObjectRoles, run_id: str
) -> ObjectRuntimeState:
    state = ObjectRuntimeState(
        object_id=cfg.id, scenario_id=scenario.id, run_id=run_id, run_started_at_unix=time.time()
    )
    resources_by_id = {r.id: r for r in cfg.resources}
    equipment_by_id = _equipment_by_id(cfg)

    if roles.battery_resource_id and roles.battery_equipment_id:
        r = resources_by_id[roles.battery_resource_id]
        eq = equipment_by_id[roles.battery_equipment_id]
        state.battery = BatteryState(
            energy_kwh=r.initial_level or 0.0,
            capacity_kwh=float(eq.params.get("capacity_kwh", r.capacity or 0.0)),
            soh_percent=float(eq.params.get("soh_percent", 100.0)),
        )

    if roles.water_resource_id:
        r = resources_by_id[roles.water_resource_id]
        state.water = WaterState(
            volume_l=r.initial_level or 0.0,
            capacity_l=r.capacity or 0.0,
            reserve_l=r.reserve_level,
        )

    if roles.heat_resource_id:
        outdoor_c = synthetic_outdoor_temp_c(0.0)
        state.thermal = ThermalState(
            indoor_temp_c=cfg.environment.indoor_setpoint_c or outdoor_c,
            outdoor_temp_c=outdoor_c,
        )

    if roles.generator_equipment_id:
        fuel_r = resources_by_id.get(roles.fuel_resource_id) if roles.fuel_resource_id else None
        state.generator = GeneratorState(
            fuel_l=(fuel_r.initial_level or 0.0) if fuel_r else 0.0,
            fuel_capacity_l=(fuel_r.capacity or 0.0) if fuel_r else 0.0,
            fuel_reserve_l=(fuel_r.reserve_level if fuel_r else None),
        )

    for c in cfg.consumers:
        state.consumers[c.id] = ConsumerState()

    return state


def _active_events(scenario: Scenario, sim_time_minutes: float) -> list[ScenarioEvent]:
    active = []
    for ev in scenario.events:
        if sim_time_minutes < ev.at_minute:
            continue
        if ev.duration_minutes is not None and sim_time_minutes >= ev.at_minute + ev.duration_minutes:
            continue
        active.append(ev)
    return active


@dataclass
class _FaultEffects:
    grid_available: bool = True
    grid_capacity_multiplier: float = 1.0
    water_supply_available: bool = True
    generator_forced_offline: bool = False
    unimplemented_types: set[str] = None  # type: ignore[assignment]

    def __post_init__(self) -> None:
        if self.unimplemented_types is None:
            self.unimplemented_types = set()


_KNOWN_FAULT_TYPES = {"grid.outage", "grid.voltage_sag", "water.supply_loss", "generator.failure"}


def _fault_effects(active: list[ScenarioEvent]) -> _FaultEffects:
    effects = _FaultEffects()
    for ev in active:
        if ev.type == "grid.outage":
            effects.grid_available = False
        elif ev.type == "grid.voltage_sag":
            sag_percent = float(ev.params.get("sag_percent", 30))
            effects.grid_capacity_multiplier = min(effects.grid_capacity_multiplier, max(0.0, 1.0 - sag_percent / 100.0))
        elif ev.type == "water.supply_loss":
            effects.water_supply_available = False
        elif ev.type == "generator.failure":
            effects.generator_forced_offline = True
        else:
            effects.unimplemented_types.add(ev.type)
    return effects


class DigitalTwin:
    """Owns one object's runtime state across a running scenario."""

    def __init__(self, cfg: ObjectConfig, scenario: Scenario, *, run_id: str | None = None) -> None:
        self.cfg = cfg
        self.scenario = scenario
        self.roles = resolve_roles(cfg)
        # SimulationEngine.start() always passes an explicit run_id (one
        # per start()/reset() lifecycle — frontend feedback section 4); a
        # fallback is generated here only so direct construction (tests,
        # ad-hoc scripts) still works without one.
        self.state = build_initial_state(cfg, scenario, self.roles, run_id or str(uuid.uuid4()))
        self._equipment_by_id = _equipment_by_id(cfg)
        self._consumers_by_id = {c.id: c for c in cfg.consumers}
        self._prev_active_types: set[str] = set()
        self._active_conditions: set[str] = set()
        # Seeded, reproducible telemetry noise only (see telemetry section
        # of step()) — the physical state transitions above are otherwise
        # fully deterministic and never read this.
        self._rng = random.Random(scenario.seed if scenario.seed is not None else 0)
        # (sim_time_minutes, horizon_minutes, TraceResult) — invalidated by
        # any sim_time change, i.e. automatically on the next step().
        self._forecast_cache: tuple[float, float, object] | None = None
        # False only for the one live, production twin a request/the
        # auto-loop actually steps. Anomaly detection (rules + ML, Phase
        # B5/B6) is skipped entirely when this is True — set by fork()
        # for forecast.py/optimizer.py/strategies.py's what-if evaluation
        # (forecast.py already discards every StepEvent a fork produces
        # without journaling it, so computing anomaly checks there is
        # pure wasted work — a 32-candidate brute-force search already
        # runs thousands of forked steps, see docs/EXPERIMENT_RESULTS.md's
        # measured compute times, which this must not silently regress —
        # and scoring through the global `ml_detector` would also pollute
        # its process-wide score history with phantom, never-journaled
        # steps instead of the live run), and set directly by
        # `app/modules/ml/dataset.py` on the standalone twins it builds
        # to generate training/evaluation data (same reasoning: those
        # steps are never part of a live run either).
        self._skip_anomaly_detection = False

    def get_cached_forecast(self, horizon_minutes: float) -> object | None:
        if self._forecast_cache is None:
            return None
        cached_sim_time, cached_horizon, result = self._forecast_cache
        if cached_sim_time == self.state.sim_time_minutes and cached_horizon == horizon_minutes:
            return result
        return None

    def set_cached_forecast(self, horizon_minutes: float, result: object) -> None:
        self._forecast_cache = (self.state.sim_time_minutes, horizon_minutes, result)

    def fork(self, *, rng_seed: int | None = None) -> DigitalTwin:
        """An independent copy for forecasting/what-if evaluation.

        `cfg` and `scenario` are immutable and shared by reference; the
        mutable `state` is deep-copied. The fork gets its own RNG (seeded
        independently, default derived from this twin's current sim_time
        so repeated forks of the same instant are themselves reproducible)
        — stepping a fork never advances `self`'s RNG, history, or event
        journal, and `self.state` is never touched by it.
        """
        clone = DigitalTwin(self.cfg, self.scenario)
        clone.state = copy.deepcopy(self.state)
        clone._prev_active_types = set(self._prev_active_types)
        clone._active_conditions = set(self._active_conditions)
        seed = rng_seed if rng_seed is not None else int(self.state.sim_time_minutes * 1000)
        clone._rng = random.Random(seed)
        clone._skip_anomaly_detection = True
        return clone

    def _emit_edge(
        self,
        events: list[StepEvent],
        key: str,
        is_true: bool,
        code: str,
        severity: str,
        params: dict[str, float | str | bool | None] | None = None,
    ) -> None:
        """Append a "raised"/"resolved" pair of StepEvents on the
        false->true / true->false transition of `key`.

        Without the transition-only firing, a condition that stays true
        for many consecutive steps (e.g. a multi-hour low battery) would
        flood the journal with one event per step instead of one entry
        per occurrence; the "resolved" half is what lets the Event
        Journal (app/journal.py) fill that same entry's resolved_at when
        the condition actually clears, instead of a separate entry.
        """
        was_active = key in self._active_conditions
        if is_true and not was_active:
            events.append(
                StepEvent(code=code, severity=severity, params=params or {}, condition_key=key, lifecycle="raised")
            )
            self._active_conditions.add(key)
        elif not is_true and was_active:
            events.append(
                StepEvent(code=code, severity=severity, params=params or {}, condition_key=key, lifecycle="resolved")
            )
            self._active_conditions.discard(key)

    def step(self, step_seconds: float) -> list[StepEvent]:
        s = self.state
        s.sim_time_minutes += step_seconds / 60.0
        dth = dt_hours(step_seconds)
        events: list[StepEvent] = []

        active = _active_events(self.scenario, s.sim_time_minutes)
        active_types = {ev.type for ev in active}
        newly_started = active_types - self._prev_active_types
        newly_ended = self._prev_active_types - active_types
        for t in newly_started:
            # condition_key=t (the bare fault type, e.g. "grid.outage")
            # lets the "resolved" event below close the SAME journal
            # entry instead of creating an unrelated second one.
            events.append(StepEvent(code=t, severity="warning", params={}, condition_key=t, lifecycle="raised"))
        for t in newly_ended:
            events.append(StepEvent(code=t, severity="warning", params={}, condition_key=t, lifecycle="resolved"))

        faults = _fault_effects(active)
        for t in faults.unimplemented_types & newly_started:
            events.append(
                StepEvent(code="fault.unimplemented_type", severity="info", params={"type": t}, lifecycle="instant")
            )

        self._prev_active_types = active_types

        roles = self.roles

        # S-2: a critical consumer is never shed, by this engine or by
        # whatever built externally_shed (optimizer.py/strategies.py) —
        # enforced again here, defensively, regardless of the caller.
        shed_ids = {
            cid for cid in s.externally_shed
            if self._consumers_by_id.get(cid) is not None
            and self._consumers_by_id[cid].priority != Priority.critical
        }

        # --- requested electrical load, split per consumer ---------------
        # A consumer in shed_ids is treated as having zero demand — this is
        # how the Resource Optimization Engine (optimizer.py) and the
        # Strategy Comparison (strategies.py) evaluate "what if we shed
        # this consumer proactively", by stepping a forked twin with this
        # set populated, without touching digital_twin.py's own physics.
        elec_loads: dict[str, float] = {}
        for c in self.cfg.consumers:
            if c.id in shed_ids:
                elec_loads[c.id] = 0.0
            else:
                elec_loads[c.id] = sum(d.nominal for d in c.demands if d.resource == roles.bus_resource_id)
        requested_load_kw = sum(elec_loads.values())

        # --- solar -----------------------------------------------------
        solar_available_kw = 0.0
        if roles.solar_equipment_id:
            rated = float(self._equipment_by_id[roles.solar_equipment_id].params.get("rated_power_kw", 0.0))
            solar_available_kw = solar_output_kw(rated, s.sim_time_minutes)

        # --- battery params ---------------------------------------------
        battery_eq = self._equipment_by_id.get(roles.battery_equipment_id) if roles.battery_equipment_id else None
        battery_resource = next((r for r in self.cfg.resources if r.id == roles.battery_resource_id), None)
        max_discharge_kw = float(battery_eq.params.get("max_discharge_kw", 0.0)) if battery_eq else 0.0
        max_charge_kw = float(battery_eq.params.get("max_charge_kw", 0.0)) if battery_eq else 0.0
        charge_eff = float(battery_eq.params.get("charge_efficiency", 0.95)) if battery_eq else 0.95
        discharge_eff = float(battery_eq.params.get("discharge_efficiency", 0.95)) if battery_eq else 0.95
        chemistry = str(battery_eq.params.get("chemistry")) if battery_eq and battery_eq.params.get("chemistry") else None
        reserve_kwh = (battery_resource.reserve_level or 0.0) if battery_resource else 0.0

        # --- grid ---------------------------------------------------------
        bus_resource = next((r for r in self.cfg.resources if r.id == roles.bus_resource_id), None)
        grid_capacity_kw = (bus_resource.initial_level or 0.0) if bus_resource else 0.0
        grid_capacity_kw *= faults.grid_capacity_multiplier

        generator_eq = self._equipment_by_id.get(roles.generator_equipment_id) if roles.generator_equipment_id else None
        generator_rated_kw = float(generator_eq.params.get("rated_power_kw", 0.0)) if generator_eq else 0.0
        generator_was_running = bool(s.generator and s.generator.running and not faults.generator_forced_offline)

        bus, battery_power_signed = electricity_step(
            requested_load_kw=requested_load_kw,
            solar_available_kw=solar_available_kw,
            battery=s.battery,
            battery_max_discharge_kw=max_discharge_kw,
            battery_max_charge_kw=max_charge_kw,
            battery_charge_efficiency=charge_eff,
            battery_discharge_efficiency=discharge_eff,
            battery_reserve_kwh=reserve_kwh,
            generator_running=generator_was_running,
            generator_rated_kw=generator_rated_kw,
            external_grid_available=faults.grid_available,
            external_grid_capacity_kw=grid_capacity_kw,
            dt_hours=dth,
        )
        s.electricity = bus

        # --- consumer priority allocation (electrical portion) -----------
        ordered = sorted(self.cfg.consumers, key=lambda c: _PRIORITY_ORDER[c.priority])
        remaining_budget = bus.served_load_kw
        elec_served: dict[str, bool] = {}
        critical_unserved = False
        for c in ordered:
            demand = elec_loads.get(c.id, 0.0)
            if demand <= remaining_budget + 1e-9:
                elec_served[c.id] = True
                remaining_budget -= demand
            else:
                elec_served[c.id] = False
                if c.priority == Priority.critical:
                    critical_unserved = True
        self._emit_edge(
            events, "power.critical_consumer_unserved", critical_unserved,
            "power.critical_consumer_unserved", "critical",
        )

        powered_map: dict[str, bool] = {}
        for c in self.cfg.consumers:
            if c.equipment:
                powered_map[c.equipment] = powered_map.get(c.equipment, True) and elec_served.get(c.id, True)

        # --- battery physics ------------------------------------------
        if s.battery is not None:
            s.battery = battery_mod.apply_power(
                s.battery,
                charge_power_kw=-battery_power_signed,  # sign flip: see battery.py docstring
                dt_hours=dth,
                charge_efficiency=charge_eff,
                discharge_efficiency=discharge_eff,
                chemistry=chemistry,
                ambient_temp_c=s.thermal.indoor_temp_c if s.thermal else 20.0,
            )
            depleted = s.battery.soc_percent <= 0
            low_reserve = bool(
                battery_resource and battery_resource.reserve_level and s.battery.energy_kwh <= battery_resource.reserve_level
            )
            self._emit_edge(events, "battery.depleted", depleted, "battery.depleted", "critical")
            self._emit_edge(events, "battery.low_reserve", low_reserve and not depleted, "battery.low_reserve", "warning")

        # --- water -------------------------------------------------------
        if s.water is not None:
            pump_powered = powered_map.get(roles.pump_equipment_id, True) if roles.pump_equipment_id else True
            pump_eq = self._equipment_by_id.get(roles.pump_equipment_id) if roles.pump_equipment_id else None
            pump_flow = float(pump_eq.params.get("flow_rate_l_per_min", 0.0)) if pump_eq else None
            consumption_l_per_day = sum(
                d.nominal
                for c in self.cfg.consumers
                for d in c.demands
                if d.resource == roles.water_resource_id
                and "day" in d.unit.lower()
                and c.id not in shed_ids
            )
            consumption_l_per_step = consumption_l_per_day * (step_seconds / 86400.0)
            s.water = water_mod.water_step(
                s.water,
                consumption_l_per_step=consumption_l_per_step,
                pump_powered=pump_powered,
                pump_flow_l_per_min=pump_flow,
                step_seconds=step_seconds,
                external_supply_available=faults.water_supply_available and pump_powered,
            )
            # water.pump_offline is raised by the Dependency Engine below
            # (dep-pump-power declares that effect); this only covers the
            # reserve-level warning, which has no corresponding dependency.
            low_reserve = bool(s.water.reserve_l and s.water.volume_l <= s.water.reserve_l)
            self._emit_edge(events, "water.low_reserve", low_reserve, "water.low_reserve", "warning")

        # --- thermal -------------------------------------------------
        heat_output_kw = 0.0
        if s.thermal is not None and roles.heat_equipment_id:
            heat_eq = self._equipment_by_id[roles.heat_equipment_id]
            rated_kw = float(heat_eq.params.get("rated_power_kw", 0.0))
            efficiency = float(heat_eq.params.get("efficiency", 1.0))
            heating_depends_on_bus = any(
                d.kind == DependencyKind.requires
                and d.target == roles.heat_equipment_id
                and d.source == roles.bus_resource_id
                for d in self.cfg.dependencies
            )
            heating_available = powered_map.get(roles.heat_equipment_id, True) if heating_depends_on_bus else True
            setpoint = self.cfg.environment.indoor_setpoint_c
            heating_on = setpoint is not None and s.thermal.indoor_temp_c < setpoint
            heat_output_kw = rated_kw if (heating_on and heating_available) else 0.0
            outdoor_c = synthetic_outdoor_temp_c(s.sim_time_minutes)
            s.thermal = thermal_mod.thermal_step(
                s.thermal,
                heating_power_kw=heat_output_kw,
                heating_efficiency=efficiency,
                heating_available=heating_available,
                outdoor_temp_c=outdoor_c,
                dt_hours=dth,
            )

        # --- generator / fuel ---------------------------------------
        if s.generator is not None and generator_eq is not None:
            fuel_consumption = float(generator_eq.params.get("fuel_consumption_l_per_kwh", 0.0))
            startup_s = float(generator_eq.params.get("startup_seconds", 0.0))
            start_command = bus.unserved_load_kw > 0 and not faults.generator_forced_offline
            was_running = s.generator.running
            s.generator = generator_mod.generator_step(
                s.generator,
                output_kw=bus.generator_power_kw,
                rated_power_kw=generator_rated_kw,
                fuel_consumption_l_per_kwh=fuel_consumption,
                startup_seconds=startup_s,
                fuel_reserve_l=s.generator.fuel_reserve_l,
                start_command=start_command,
                dt_hours=dth,
                dt_seconds=float(step_seconds),
            )
            if faults.generator_forced_offline and was_running:
                s.generator.running = False
            # fuel.critically_low (the dep-generator-needs-fuel reserve
            # fraction) is raised by the Dependency Engine below; this is
            # the distinct "it actually stopped running" transition.
            self._emit_edge(events, "generator.stalled", s.generator.stalled, "generator.stalled", "critical")

        # --- final consumer serve state (electrical + cross-resource) ----
        for c in self.cfg.consumers:
            if c.id in shed_ids:
                s.consumers[c.id] = ConsumerState(served=False, unserved_reason="plan_shed")
                continue
            served = elec_served.get(c.id, True)
            if s.water is not None and any(d.resource == roles.water_resource_id for d in c.demands):
                served = served and s.water.delivered
            s.consumers[c.id] = ConsumerState(served=served, unserved_reason=None if served else "insufficient_supply")

        # --- dependency effects (events only — physics is self-bounded) --
        resource_levels: dict[str, float] = {}
        resource_capacity: dict[str, float] = {}
        for r in self.cfg.resources:
            resource_capacity[r.id] = r.capacity or 0.0
        if roles.fuel_resource_id and s.generator:
            resource_levels[roles.fuel_resource_id] = s.generator.fuel_l
        if roles.water_resource_id and s.water:
            resource_levels[roles.water_resource_id] = s.water.volume_l
        if roles.battery_resource_id and s.battery:
            resource_levels[roles.battery_resource_id] = s.battery.energy_kwh
        if roles.solar_resource_id:
            resource_levels[roles.solar_resource_id] = bus.solar_power_kw
        if roles.bus_resource_id:
            resource_levels[roles.bus_resource_id] = bus.served_load_kw
        if roles.heat_resource_id and s.thermal is not None:
            resource_levels[roles.heat_resource_id] = heat_output_kw
        dep_failed_ids = evaluate_requires(
            self.cfg,
            powered_map=powered_map,
            resource_levels=resource_levels,
            resource_capacity=resource_capacity,
        )
        for dep in self.cfg.dependencies:
            if dep.kind != DependencyKind.requires or not dep.effect:
                continue
            self._emit_edge(events, f"dep:{dep.id}", dep.id in dep_failed_ids, dep.effect, "warning")

        s.prev_resource_levels = s.resource_levels
        s.resource_levels = resource_levels

        # --- service availability (equipment powered/running this step) --
        services: dict[str, bool] = dict(powered_map)
        if roles.pump_equipment_id and s.water is not None:
            services[roles.pump_equipment_id] = s.water.delivered
        if roles.generator_equipment_id and s.generator is not None:
            services[roles.generator_equipment_id] = s.generator.running
        s.service_availability = services

        # --- telemetry ------------------------------------------------
        # A small, seeded +/-0.3% relative jitter is added to the two
        # sensor-like channels (voltage/current) only, as reproducible
        # "measurement noise" for future anomaly-detection training
        # (Phase B6) — it never feeds back into the physics above, so the
        # simulation's actual state evolution stays exactly deterministic.
        def _jitter(value: float) -> float:
            return value * (1.0 + self._rng.uniform(-0.003, 0.003))

        # ts_minute: virtual minutes since this run started (frontend
        # feedback section 1's `simulation_minute`). ts_unix: a real
        # UNIX-style timestamp for that SAME virtual instant, anchored to
        # when this run began (`run_started_at_unix`) — never the wall
        # clock "now". created_at_unix: the actual wall-clock "now" this
        # sample was recorded, kept separate for audit per the feedback;
        # never used as the chart's time axis.
        sample: dict[str, float] = {
            "ts_minute": s.sim_time_minutes,
            "ts_unix": s.run_started_at_unix + s.sim_time_minutes * 60.0,
            "created_at_unix": time.time(),
            "voltage_v": _jitter(bus.voltage_v),
            "current_a": _jitter(bus.current_a),
            "load_power_kw": bus.requested_load_kw,
            "served_power_kw": bus.served_load_kw,
            "grid_power_kw": bus.grid_power_kw,
            "solar_power_kw": bus.solar_power_kw,
            "generator_power_kw": bus.generator_power_kw,
            "battery_power_kw": bus.battery_power_kw,
        }
        if s.battery is not None:
            sample["battery_soc_percent"] = s.battery.soc_percent
            sample["battery_temperature_c"] = s.battery.temperature_c
        if s.generator is not None:
            sample["fuel_remaining_l"] = s.generator.fuel_l
        if s.water is not None:
            sample["water_remaining_l"] = s.water.volume_l
        if s.thermal is not None:
            sample["indoor_temperature_c"] = s.thermal.indoor_temp_c
            sample["outdoor_temperature_c"] = s.thermal.outdoor_temp_c
        s.telemetry.append(sample)

        # --- anomaly detection (Phase B5/B6) — LIVE STEPS ONLY -----------
        # Skipped for a fork or a dataset-generation twin — see
        # `_skip_anomaly_detection`'s docstring in __init__ for why.
        if not self._skip_anomaly_detection:
            # Rule-based (B5): runs exactly once per step, for every step
            # (manual or auto-advanced — both paths call this same
            # step()). See app/modules/anomaly_rules.py for the full
            # category/severity policy and why some of the brief's 12
            # named categories are intentionally NOT duplicated here
            # (they already have a dedicated physics-module event
            # elsewhere in this method).
            for check in anomaly_rules.evaluate_sensor_rules(self.cfg, roles, sample):
                self._emit_edge(events, check.condition_key, check.violating, check.code, check.severity, check.params)
            for check in anomaly_rules.evaluate_reserve_critical(self.cfg, roles, resource_levels):
                self._emit_edge(events, check.condition_key, check.violating, check.code, check.severity, check.params)

            # ML (B6, advisory only — S-3): scored exactly once per step,
            # same as the rules above. Never raises into the caller: a
            # missing/incompatible/broken model must degrade to "no ML
            # this step", not interrupt the simulation — the rule-based
            # detector above has already run regardless (S-3: "при
            # отсутствии модели — детерминированные правила продовжують
            # працювати").
            prev_telemetry_sample = s.telemetry[-2] if len(s.telemetry) >= 2 else None
            try:
                ml_result = ml_detector.score(
                    self.cfg, roles, sample, prev_telemetry_sample, simulation_run_id=s.run_id
                )
            except Exception:
                # ML must never break a simulation step (S-3).
                logger.exception("ML anomaly scoring failed for a step; continuing without it")
                ml_result = None
            if ml_result is not None:
                sample["ml_anomaly_score"] = ml_result.score
                self._emit_edge(
                    events,
                    "ml:anomaly",
                    ml_result.is_anomaly,
                    "anomaly.ml_detected",
                    "info",
                    {"score": round(ml_result.score, 4), "threshold": round(ml_result.threshold, 4)},
                )

        return events
