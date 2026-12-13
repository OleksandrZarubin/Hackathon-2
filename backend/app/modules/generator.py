"""Generator & Fuel Model.

    fuel_used_l = output_kw * dt_hours * fuel_consumption_l_per_kwh

`output_kw` is what electricity.py's dispatch actually drew from the
generator this step (0 if it wasn't running at dispatch time) — this
module does not decide dispatch, only consumes fuel for what was drawn
and advances the startup countdown / stall state. `start_command` is the
Digital Twin's decision (based on this step's unserved load) to begin or
continue starting the generator for a *future* step.

S-5 (reserve_level is a hard bound): the generator is only ever reported
as having usable fuel above `fuel_reserve_l`; once the tank would have to
go below the reserve to keep running, it stalls instead.

Documented limitations: no minimum-load enforcement (`min_load_pct` in
equipment.params is accepted by the schema but not read here), no
load-dependent efficiency curve, no maintenance-interval modeling beyond
the raw `runtime_hours` counter.
"""
from __future__ import annotations

from .state import GeneratorState


def generator_step(
    gen: GeneratorState,
    *,
    output_kw: float,
    rated_power_kw: float,
    fuel_consumption_l_per_kwh: float,
    startup_seconds: float,
    fuel_reserve_l: float | None,
    start_command: bool,
    dt_hours: float,
    dt_seconds: float,
) -> GeneratorState:
    running = gen.running
    starting = gen.starting
    start_remaining_s = gen.start_remaining_s
    stalled = gen.stalled
    fuel_l = gen.fuel_l
    runtime_hours = gen.runtime_hours

    usable_fuel_l = max(0.0, fuel_l - (fuel_reserve_l or 0.0))

    if start_command and not running and not starting and not stalled and usable_fuel_l > 0:
        starting = True
        start_remaining_s = startup_seconds

    if starting:
        start_remaining_s -= dt_seconds
        if start_remaining_s <= 0:
            starting = False
            running = True
            start_remaining_s = 0.0

    actual_output_kw = 0.0
    if running and usable_fuel_l > 0:
        actual_output_kw = min(max(0.0, output_kw), rated_power_kw)
        fuel_needed_l = actual_output_kw * dt_hours * fuel_consumption_l_per_kwh
        if fuel_needed_l > usable_fuel_l:
            # Cannot sustain the requested output for the full step without
            # dipping below the reserve (S-5) — cap output to what the
            # usable fuel can actually supply this step.
            if dt_hours > 0 and fuel_consumption_l_per_kwh > 0:
                actual_output_kw = usable_fuel_l / dt_hours / fuel_consumption_l_per_kwh
            else:
                actual_output_kw = 0.0
            fuel_needed_l = usable_fuel_l
        fuel_l = max(0.0, fuel_l - fuel_needed_l)
        runtime_hours += dt_hours

    if running and max(0.0, fuel_l - (fuel_reserve_l or 0.0)) <= 0:
        running = False
        stalled = True
        actual_output_kw = 0.0

    return GeneratorState(
        running=running,
        starting=starting,
        start_remaining_s=max(0.0, start_remaining_s),
        output_kw=actual_output_kw,
        fuel_l=fuel_l,
        fuel_capacity_l=gen.fuel_capacity_l,
        fuel_reserve_l=fuel_reserve_l,
        runtime_hours=runtime_hours,
        stalled=stalled,
    )
