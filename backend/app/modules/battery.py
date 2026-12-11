"""Battery Model — see docs/BATTERY_DEGRADATION_MODEL.md for the spec this follows.

    delta_soc = (delta_e_kwh * eta_charge) / effective_capacity_kwh * 100       (charging, delta_e_kwh >= 0)
    delta_soc = (delta_e_kwh / eta_discharge) / effective_capacity_kwh * 100    (discharging, delta_e_kwh < 0)

Sign convention (matches the doc, NOT ElectricityBusState):
`charge_power_kw` is positive while charging and negative while
discharging. electricity.py's `battery_power_kw` is the opposite
(positive while discharging) — callers must pass
``charge_power_kw = -bus.battery_power_kw`` explicitly; see
digital_twin.py. This is called out here, in the doc, and at the call
site so the same physical quantity is never silently reinterpreted.

SoH degradation is the doc's simplified, explicitly-uncalibrated
linear-per-full-equivalent-cycle model. The battery temperature update is
a first-order relaxation toward ambient with power-proportional self
heating; its constants are illustrative, not measured, and are labeled as
such below.

S-5 (reserve_level is a hard bound) is enforced by the *caller*
(electricity.py never offers more discharge power than
`energy_kwh - reserve_level` can sustain) — this module only applies an
already-decided power and never tops the floor itself, so it also never
contradicts a different decision in the dispatcher.
"""
from __future__ import annotations

from .state import BatteryState

# SoH loss per full-equivalent-cycle (FEC), per docs/BATTERY_DEGRADATION_MODEL.md.
K_CYCLE_BY_CHEMISTRY: dict[str, float] = {
    "LFP": 0.00003,
    "li_ion": 0.00005,
}
DEFAULT_K_CYCLE = K_CYCLE_BY_CHEMISTRY["li_ion"]

# Illustrative, uncalibrated thermal-model constants (not manufacturer data).
_AMBIENT_COUPLING_PER_HOUR = 0.2
_SELF_HEATING_C_PER_KW = 0.15


def apply_power(
    battery: BatteryState,
    *,
    charge_power_kw: float,
    dt_hours: float,
    charge_efficiency: float,
    discharge_efficiency: float,
    chemistry: str | None,
    ambient_temp_c: float,
) -> BatteryState:
    cap = battery.effective_capacity_kwh
    if cap <= 0 or dt_hours <= 0:
        return battery

    delta_e_kwh = charge_power_kw * dt_hours
    if delta_e_kwh >= 0:
        delta_soc = (delta_e_kwh * charge_efficiency) / cap * 100.0
    else:
        delta_soc = (delta_e_kwh / discharge_efficiency) / cap * 100.0

    soc_new = max(0.0, min(100.0, battery.soc_percent + delta_soc))
    energy_new = cap * soc_new / 100.0

    k_cycle = K_CYCLE_BY_CHEMISTRY.get(chemistry or "", DEFAULT_K_CYCLE)
    fec = abs(delta_soc) / 100.0 / 2.0
    soh_new = max(0.0, battery.soh_percent - fec * k_cycle)

    throughput_new = battery.lifetime_throughput_kwh + abs(delta_e_kwh)

    temp_target_c = ambient_temp_c + _SELF_HEATING_C_PER_KW * abs(charge_power_kw)
    coupling = min(1.0, _AMBIENT_COUPLING_PER_HOUR * dt_hours)
    temp_new = battery.temperature_c + (temp_target_c - battery.temperature_c) * coupling

    return BatteryState(
        energy_kwh=energy_new,
        capacity_kwh=battery.capacity_kwh,
        soh_percent=soh_new,
        temperature_c=temp_new,
        lifetime_throughput_kwh=throughput_new,
    )
