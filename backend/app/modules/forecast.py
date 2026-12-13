"""Autonomy Forecast Engine (Phase B3).

Preferred approach per the brief: an independent accelerated run of the
existing Digital Twin (`DigitalTwin.fork()`), not a separate analytical
model — the physics stays in one place (app/modules/*), this module only
decides *when to stop* a forward run and *what to report*.

The forecast never touches the live simulation: `run_trace()` always
operates on a fork (fresh deep-copied state, fresh RNG — see
`DigitalTwin.fork()`), and never calls into `app.journal.event_journal`
itself (`StepEvent`s returned by `.step()` are discarded by the trace,
not journaled) or into `app.registry`.

## What counts as a "critical requirement" for the overall figure

The brief asks for one *overall* autonomy_hours = time to the first
violation of "defined critical requirements", distinct from (e.g.) full
battery depletion. This module defines that set explicitly, rather than
leaving it implicit:

1. every `priority: critical` consumer continues to be served (electrical
   AND, if it also demands water, water delivery);
2. indoor temperature stays at/above `min_safe_indoor_temp_c` (see
   `_min_safe_indoor_temp_c`);
3. if the object has a generator, it has not stalled (out of usable fuel).

A resource merely crossing its own `reserve_level` (battery/water low, not
yet unavailable) is reported separately, as an early warning — reaching a
*reserve* threshold is not itself a service-loss event (that is what
`reserve_level` is *for*, per its own schema description: a warning
trigger), so it is not counted toward the overall figure. This is a
documented judgment call, not an arbitrary one: service-loss conditions
(unserved critical consumer, lost water delivery, generator stall,
sub-minimum temperature) are the ones with an observable consequence,
which is what "autonomy" is meant to answer ("how long until something
actually breaks"), per docs/PROJECT_CONTEXT.md.
"""
from __future__ import annotations

import time
from dataclasses import dataclass, field

from ..models.common import Priority
from .digital_twin import DigitalTwin

DEFAULT_HORIZON_MINUTES = 7 * 24 * 60.0  # 7 days
MAX_HORIZON_MINUTES = 14 * 24 * 60.0  # 14 days — hard cap regardless of caller input
MAX_FORECAST_STEPS = 20_000  # bounds wall-clock cost regardless of horizon/step_seconds
_MIN_SAFE_INDOOR_TEMP_C_DEFAULT = 12.0
_MIN_SAFE_INDOOR_TEMP_MARGIN_C = 8.0  # below environment.indoor_setpoint_c, if one is configured


@dataclass
class MetricResult:
    """One first-crossing metric. `applicable=False` means the object has
    no such subsystem at all (not: it was never crossed)."""

    applicable: bool
    hours: float | None = None
    horizon_exceeded: bool = False


@dataclass
class TraceResult:
    """Everything one forward run (forecast, or a strategy/plan candidate) produces."""

    horizon_minutes: float
    steps_run: int
    power_critical: MetricResult
    water_reserve: MetricResult
    water_unavailable: MetricResult
    thermal_min: MetricResult
    fuel_exhausted: MetricResult
    connectivity: MetricResult
    overall: MetricResult
    limiting_factor: str | None
    # Strategy-comparison metrics (section 5), computed over the same run:
    unserved_critical_kwh: float = 0.0
    unserved_noncritical_kwh: float = 0.0
    min_indoor_temp_c: float | None = None
    final_battery_energy_kwh: float | None = None
    final_water_volume_l: float | None = None
    final_fuel_l: float | None = None
    shed_consumer_count: int = 0
    switch_count: int = 0  # number of served/unserved flips across all consumers
    compute_seconds: float = 0.0
    final_state: object = field(default=None, repr=False)  # DigitalTwin, for callers that need it


def _min_safe_indoor_temp_c(twin: DigitalTwin) -> float:
    setpoint = twin.cfg.environment.indoor_setpoint_c
    if setpoint is None:
        return _MIN_SAFE_INDOOR_TEMP_C_DEFAULT
    return setpoint - _MIN_SAFE_INDOOR_TEMP_MARGIN_C


def run_trace(
    twin: DigitalTwin,
    *,
    horizon_minutes: float = DEFAULT_HORIZON_MINUTES,
    shed_consumers: frozenset[str] = frozenset(),
) -> TraceResult:
    """Fork `twin` and step it forward, tracking first-crossing times.

    `shed_consumers` is applied to the fork's `externally_shed` for the
    whole run (a single "shed from now" plan — see optimizer.py for why
    this is a documented simplification, not a time-varying schedule).
    """
    start = time.perf_counter()
    horizon_minutes = max(0.0, min(horizon_minutes, MAX_HORIZON_MINUTES))

    fork = twin.fork()
    fork.state.externally_shed = set(shed_consumers)
    roles = fork.roles
    cfg = fork.cfg
    step_seconds = fork.scenario.step_seconds
    start_minute = fork.state.sim_time_minutes

    has_critical = any(c.priority == Priority.critical for c in cfg.consumers)
    has_water = fork.state.water is not None
    has_thermal = fork.state.thermal is not None
    has_fuel = fork.state.generator is not None
    min_safe_temp = _min_safe_indoor_temp_c(fork)

    t_power_critical: float | None = None
    t_water_reserve: float | None = None
    t_water_unavailable: float | None = None
    t_thermal_min: float | None = None
    t_fuel_exhausted: float | None = None
    min_indoor_temp_c: float | None = None
    unserved_critical_kwh = 0.0
    unserved_noncritical_kwh = 0.0
    switch_count = 0
    prev_served: dict[str, bool] = {c.id: True for c in cfg.consumers}

    critical_ids = {c.id for c in cfg.consumers if c.priority == Priority.critical}
    elec_demand_by_id = {
        c.id: sum(d.nominal for d in c.demands if d.resource == roles.bus_resource_id)
        for c in cfg.consumers
    }

    steps = 0
    max_possible_steps = int(horizon_minutes * 60.0 / step_seconds) if step_seconds > 0 else 0
    step_budget = min(max_possible_steps, MAX_FORECAST_STEPS)

    def all_resolved() -> bool:
        return (
            (not has_critical or t_power_critical is not None)
            and (not has_water or (t_water_reserve is not None and t_water_unavailable is not None))
            and (not has_thermal or t_thermal_min is not None)
            and (not has_fuel or t_fuel_exhausted is not None)
        )

    while steps < step_budget and not all_resolved():
        fork.step(step_seconds)
        steps += 1
        elapsed_minutes = fork.state.sim_time_minutes - start_minute
        dt_hours_step = step_seconds / 3600.0

        for c in cfg.consumers:
            served = fork.state.consumers[c.id].served
            if served != prev_served[c.id]:
                switch_count += 1
            if not served:
                kwh = elec_demand_by_id.get(c.id, 0.0) * dt_hours_step
                if c.id in critical_ids:
                    unserved_critical_kwh += kwh
                else:
                    unserved_noncritical_kwh += kwh
            prev_served[c.id] = served

        if has_critical and t_power_critical is None and any(
            not fork.state.consumers[cid].served for cid in critical_ids
        ):
            t_power_critical = elapsed_minutes

        if has_water:
            w = fork.state.water
            if t_water_reserve is None and w.reserve_l is not None and w.volume_l <= w.reserve_l:
                t_water_reserve = elapsed_minutes
            if t_water_unavailable is None and not w.delivered:
                t_water_unavailable = elapsed_minutes

        if has_thermal:
            temp = fork.state.thermal.indoor_temp_c
            min_indoor_temp_c = temp if min_indoor_temp_c is None else min(min_indoor_temp_c, temp)
            if t_thermal_min is None and temp <= min_safe_temp:
                t_thermal_min = elapsed_minutes

        if has_fuel and t_fuel_exhausted is None and fork.state.generator.stalled:
            t_fuel_exhausted = elapsed_minutes

    def metric(applicable: bool, t: float | None) -> MetricResult:
        if not applicable:
            return MetricResult(applicable=False)
        if t is None:
            return MetricResult(applicable=True, hours=None, horizon_exceeded=True)
        return MetricResult(applicable=True, hours=t / 60.0, horizon_exceeded=False)

    power_m = metric(has_critical, t_power_critical)
    water_reserve_m = metric(has_water, t_water_reserve)
    water_unavail_m = metric(has_water, t_water_unavailable)
    thermal_m = metric(has_thermal, t_thermal_min)
    fuel_m = metric(has_fuel, t_fuel_exhausted)
    connectivity_m = MetricResult(applicable=False)  # no connectivity physics model exists (B2 scope)

    # Overall = min hours among the *service-loss* metrics defined in the
    # module docstring (power_critical, water_unavailable, thermal_min,
    # fuel_exhausted) — water_reserve is an early warning, excluded here.
    candidates = [m for m in (power_m, water_unavail_m, thermal_m, fuel_m) if m.applicable]
    names = {id(power_m): "power", id(water_unavail_m): "water_availability",
             id(thermal_m): "thermal", id(fuel_m): "fuel"}
    finite = [m for m in candidates if m.hours is not None]
    if finite:
        best = min(finite, key=lambda m: m.hours)
        overall = MetricResult(applicable=True, hours=best.hours, horizon_exceeded=False)
        limiting = names[id(best)]
    elif candidates:
        overall = MetricResult(applicable=True, hours=None, horizon_exceeded=True)
        limiting = None
    else:
        overall = MetricResult(applicable=False)
        limiting = None

    return TraceResult(
        horizon_minutes=horizon_minutes,
        steps_run=steps,
        power_critical=power_m,
        water_reserve=water_reserve_m,
        water_unavailable=water_unavail_m,
        thermal_min=thermal_m,
        fuel_exhausted=fuel_m,
        connectivity=connectivity_m,
        overall=overall,
        limiting_factor=limiting,
        unserved_critical_kwh=unserved_critical_kwh,
        unserved_noncritical_kwh=unserved_noncritical_kwh,
        min_indoor_temp_c=min_indoor_temp_c,
        final_battery_energy_kwh=fork.state.battery.energy_kwh if fork.state.battery else None,
        final_water_volume_l=fork.state.water.volume_l if fork.state.water else None,
        final_fuel_l=fork.state.generator.fuel_l if fork.state.generator else None,
        shed_consumer_count=len(shed_consumers),
        switch_count=switch_count,
        compute_seconds=time.perf_counter() - start,
        final_state=fork,
    )


def forecast_autonomy(twin: DigitalTwin, *, horizon_minutes: float = DEFAULT_HORIZON_MINUTES) -> TraceResult:
    """The baseline forecast: no proactive shedding, just "if nothing changes"."""
    cached = twin.get_cached_forecast(horizon_minutes)
    if cached is not None:
        return cached
    result = run_trace(twin, horizon_minutes=horizon_minutes, shed_consumers=frozenset())
    twin.set_cached_forecast(horizon_minutes, result)
    return result
