"""Water Resource Model.

    V_next = V_current + inflow_liters - consumption_liters

Volume in the tank is tracked separately from whether water can actually
reach a consumer right now (`delivered`): a full tank with an unpowered
pump cannot deliver anything, matching ARCHITECTURE.md's dependency
`water.pump_offline`.

`estimated_pressure_kpa` is a rough, explicitly-labeled stand-in for real
hydraulic pressure (proportional to fill fraction while the pump runs,
zero otherwise) — not a hydraulic model.
"""
from __future__ import annotations

from .state import WaterState

_ESTIMATED_PRESSURE_AT_FULL_KPA = 300.0


def water_step(
    water: WaterState,
    *,
    consumption_l_per_step: float,
    pump_powered: bool,
    pump_flow_l_per_min: float | None,
    step_seconds: float,
    external_supply_available: bool,
) -> WaterState:
    pump_running = pump_powered and external_supply_available

    max_inflow_l = 0.0
    if pump_running and pump_flow_l_per_min is not None:
        max_inflow_l = pump_flow_l_per_min * (step_seconds / 60.0)
    headroom_l = max(0.0, water.capacity_l - water.volume_l)
    inflow_l = min(max_inflow_l, headroom_l)

    available_l = water.volume_l + inflow_l
    delivered_consumption_l = min(max(0.0, consumption_l_per_step), available_l)
    new_volume = max(0.0, min(water.capacity_l, available_l - delivered_consumption_l))

    delivered = pump_running and water.volume_l > 0

    pressure = 0.0
    if pump_running and water.capacity_l > 0:
        pressure = _ESTIMATED_PRESSURE_AT_FULL_KPA * (new_volume / water.capacity_l)

    return WaterState(
        volume_l=new_volume,
        capacity_l=water.capacity_l,
        reserve_l=water.reserve_l,
        pump_running=pump_running,
        supply_available=external_supply_available,
        delivered=delivered,
        estimated_pressure_kpa=pressure,
    )
