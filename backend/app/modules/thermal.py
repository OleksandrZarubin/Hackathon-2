"""Thermal Model — single-zone building temperature.

    C_thermal * dT/dt = Q_heating - UA * (T_indoor - T_outdoor)

Units: Q_heating in kW, UA in kW/degC, C_thermal in kWh/degC, so that
dT (degC) = (kW - kW) / (kWh/degC) * dt_hours(h) resolves to degC. The
thermal mass in the denominator is exactly what keeps a temperature
change gradual instead of snapping to outdoor temperature the instant
heating stops.

`ua_kw_per_c` and `thermal_mass_kwh_per_c` are NOT in the current object
schema (no building ever declares them). Per the B2 instructions, a
missing parameter gets an explicitly-labeled demonstration default here
rather than silently being invented per-call — these two module-level
constants are that default, and are not calibrated to any real building.
"""
from __future__ import annotations

from .state import ThermalState

DEFAULT_UA_KW_PER_C = 0.8
DEFAULT_THERMAL_MASS_KWH_PER_C = 50.0


def thermal_step(
    thermal: ThermalState,
    *,
    heating_power_kw: float,
    heating_efficiency: float,
    heating_available: bool,
    outdoor_temp_c: float,
    dt_hours: float,
    ua_kw_per_c: float = DEFAULT_UA_KW_PER_C,
    thermal_mass_kwh_per_c: float = DEFAULT_THERMAL_MASS_KWH_PER_C,
) -> ThermalState:
    q_heating_kw = (heating_power_kw * heating_efficiency) if heating_available else 0.0
    heat_loss_kw = ua_kw_per_c * (thermal.indoor_temp_c - outdoor_temp_c)
    delta_temp_c = (q_heating_kw - heat_loss_kw) / thermal_mass_kwh_per_c * dt_hours
    return ThermalState(
        indoor_temp_c=thermal.indoor_temp_c + delta_temp_c,
        outdoor_temp_c=outdoor_temp_c,
        heating_available=heating_available,
    )
