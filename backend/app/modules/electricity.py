"""Electricity Balance Engine — single-bus, merit-order dispatch.

Documented simplifications:
- One electrical bus per object. No network topology, no reactive power,
  no per-cable voltage drop.
- Merit order: solar first (it's "free" and can't be saved for later),
  then the external grid (up to its configured capacity), then the
  battery (down to its reserve_level — S-5 is a hard bound here), then
  the generator (if it was already running at the start of this step —
  deciding to *start* the generator for a future step is the Digital Twin
  Simulator's job, not this function's).
- Any demand still unmet after that becomes `unserved_load_kw`. This
  function does NOT decide which specific consumer goes unserved — that
  is a fixed priority-order allocation done by digital_twin.py, which is
  explicitly not the Resource Optimization Engine (Phase B4).
- `voltage_v`/`current_a` are *derived* display indicators, not solved
  from a real power-flow model: nominal 230V when the bus fully serves
  its load, linearly derated toward 0V as unserved load grows.
- Energy conservation holds by construction: served_load_kw is the sum of
  what was actually drawn from each source, never fabricated.
"""
from __future__ import annotations

from .state import BatteryState, ElectricityBusState

NOMINAL_VOLTAGE_V = 230.0


def electricity_step(
    *,
    requested_load_kw: float,
    solar_available_kw: float,
    battery: BatteryState | None,
    battery_max_discharge_kw: float,
    battery_max_charge_kw: float,
    battery_charge_efficiency: float,
    battery_discharge_efficiency: float,
    battery_reserve_kwh: float,
    generator_running: bool,
    generator_rated_kw: float,
    external_grid_available: bool,
    external_grid_capacity_kw: float,
    dt_hours: float,
) -> tuple[ElectricityBusState, float]:
    """Run one dispatch step.

    Returns ``(bus_state, battery_power_kw_signed)`` where the signed
    power is +discharging/-charging (ElectricityBusState's convention).
    Callers advance the battery itself via battery.apply_power().
    """
    remaining_kw = max(0.0, requested_load_kw)

    solar_used_kw = min(max(0.0, solar_available_kw), remaining_kw)
    remaining_kw -= solar_used_kw
    solar_surplus_kw = max(0.0, solar_available_kw) - solar_used_kw

    grid_used_kw = 0.0
    if external_grid_available and remaining_kw > 0:
        grid_used_kw = min(external_grid_capacity_kw, remaining_kw)
        remaining_kw -= grid_used_kw

    battery_discharge_kw = 0.0
    if remaining_kw > 0 and battery is not None and dt_hours > 0:
        available_kwh = max(0.0, battery.energy_kwh - battery_reserve_kwh)
        max_discharge_by_energy_kw = (available_kwh * battery_discharge_efficiency) / dt_hours
        battery_discharge_kw = min(remaining_kw, battery_max_discharge_kw, max_discharge_by_energy_kw)
        remaining_kw -= battery_discharge_kw

    generator_used_kw = 0.0
    if remaining_kw > 0 and generator_running:
        generator_used_kw = min(remaining_kw, generator_rated_kw)
        remaining_kw -= generator_used_kw

    unserved_kw = max(0.0, remaining_kw)
    served_kw = max(0.0, requested_load_kw - unserved_kw)

    battery_charge_kw = 0.0
    if solar_surplus_kw > 0 and battery is not None and dt_hours > 0:
        headroom_kwh = max(0.0, battery.effective_capacity_kwh - battery.energy_kwh)
        max_charge_by_headroom_kw = headroom_kwh / battery_charge_efficiency / dt_hours
        battery_charge_kw = min(solar_surplus_kw, battery_max_charge_kw, max_charge_by_headroom_kw)

    # Mutually exclusive by construction: battery_discharge_kw is only ever
    # nonzero when remaining_kw > 0 after solar, in which case solar_surplus_kw
    # is 0 (solar was fully consumed) and battery_charge_kw stays 0, and
    # vice versa.
    battery_power_kw_signed = battery_discharge_kw - battery_charge_kw

    bus_energized = (
        served_kw > 0
        or external_grid_available
        or (battery is not None and battery.energy_kwh > battery_reserve_kwh)
        or generator_running
    )

    if requested_load_kw > 0:
        service_ratio = max(0.0, min(1.0, served_kw / requested_load_kw))
        voltage_v = NOMINAL_VOLTAGE_V * service_ratio
    else:
        voltage_v = NOMINAL_VOLTAGE_V
    current_a = (served_kw * 1000.0 / voltage_v) if voltage_v > 0 else 0.0

    bus = ElectricityBusState(
        external_grid_available=external_grid_available,
        bus_energized=bus_energized,
        solar_power_kw=solar_used_kw,
        grid_power_kw=grid_used_kw,
        battery_power_kw=battery_power_kw_signed,
        generator_power_kw=generator_used_kw,
        requested_load_kw=requested_load_kw,
        served_load_kw=served_kw,
        unserved_load_kw=unserved_kw,
        voltage_v=voltage_v,
        current_a=current_a,
    )
    return bus, battery_power_kw_signed
