"""Per-object mutable runtime state for the Digital Twin Simulator.

`ObjectConfig` (app/models/object_config.py) is the immutable, validated
*description* of an object, loaded once from JSON and never mutated.
`ObjectRuntimeState` below is the separate, per-simulation-run *state* a
step actually changes. Resetting a simulation only ever discards this
runtime state — it never touches the JSON config on disk.

These are plain dataclasses, not `StrictModel`s: they never cross the API
boundary directly (the API layer converts the pieces it exposes into the
existing Pydantic response models), so CLAUDE.md's "StrictModel for all
API and config models" rule does not apply to them.
"""
from __future__ import annotations

from dataclasses import dataclass, field


@dataclass
class ElectricityBusState:
    """The internal electrical bus — distinct from the external grid link.

    A grid outage clears `external_grid_available`; it does NOT by itself
    de-energize the bus, which stays up as long as solar, battery or the
    generator can still cover some or all of the load. `battery_power_kw`
    is positive while the battery is discharging *to* the bus and negative
    while it is charging *from* the bus (surplus solar). This sign
    convention is the opposite of the one in docs/BATTERY_DEGRADATION_MODEL.md
    (where charging is positive) — see the explicit negation at the
    battery.py call site in digital_twin.py; the two are never silently
    reused as the same variable.
    """

    external_grid_available: bool = True
    bus_energized: bool = True
    solar_power_kw: float = 0.0
    grid_power_kw: float = 0.0
    battery_power_kw: float = 0.0
    generator_power_kw: float = 0.0
    requested_load_kw: float = 0.0
    served_load_kw: float = 0.0
    unserved_load_kw: float = 0.0
    voltage_v: float = 230.0
    current_a: float = 0.0


@dataclass
class BatteryState:
    """kWh of stored energy, plus SoH/throughput — never a bare "level"."""

    energy_kwh: float
    capacity_kwh: float
    soh_percent: float
    temperature_c: float = 20.0
    lifetime_throughput_kwh: float = 0.0

    @property
    def effective_capacity_kwh(self) -> float:
        return self.capacity_kwh * (self.soh_percent / 100.0)

    @property
    def soc_percent(self) -> float:
        cap = self.effective_capacity_kwh
        return 0.0 if cap <= 0 else max(0.0, min(100.0, 100.0 * self.energy_kwh / cap))


@dataclass
class WaterState:
    """Liters in the tank, separate from whether water can reach a tap."""

    volume_l: float
    capacity_l: float
    reserve_l: float | None
    pump_running: bool = False
    supply_available: bool = True
    delivered: bool = False
    estimated_pressure_kpa: float = 0.0


@dataclass
class ThermalState:
    indoor_temp_c: float
    outdoor_temp_c: float
    heating_available: bool = True


@dataclass
class GeneratorState:
    running: bool = False
    starting: bool = False
    start_remaining_s: float = 0.0
    output_kw: float = 0.0
    fuel_l: float = 0.0
    fuel_capacity_l: float = 0.0
    fuel_reserve_l: float | None = None
    runtime_hours: float = 0.0
    stalled: bool = False


@dataclass
class ConsumerState:
    served: bool = True
    unserved_reason: str | None = None


@dataclass
class ObjectRuntimeState:
    object_id: str
    scenario_id: str
    # Identifies one start()/reset() lifecycle (frontend feedback,
    # section 4): event journal entries and telemetry are tied to this so
    # a reset's fresh run never gets confused with the previous one's
    # history, and the journal can be filtered to "this run" vs "history".
    run_id: str
    # Real-world UNIX time this run began — the anchor telemetry's `ts`
    # (frontend feedback, section 1) is computed from: ts = run_started_at_unix
    # + sim_time_minutes * 60. Never mixed with sim_time_minutes itself.
    run_started_at_unix: float = 0.0
    sim_time_minutes: float = 0.0
    electricity: ElectricityBusState = field(default_factory=ElectricityBusState)
    battery: BatteryState | None = None
    water: WaterState | None = None
    thermal: ThermalState | None = None
    generator: GeneratorState | None = None
    consumers: dict[str, ConsumerState] = field(default_factory=dict)
    active_fault_ids: set[str] = field(default_factory=set)
    resource_levels: dict[str, float] = field(default_factory=dict)
    prev_resource_levels: dict[str, float] = field(default_factory=dict)
    telemetry: list[dict[str, float]] = field(default_factory=list)
    # Consumer ids a plan (optimizer.py/strategies.py) has proactively
    # shed — never set by the live simulation itself. digital_twin.py
    # treats these as zero-demand and never includes a critical consumer
    # here regardless of what's passed in (S-2).
    externally_shed: set[str] = field(default_factory=set)
    # equipment_id -> is it powered/running this step (pump, elevator,
    # generator, heat source, ...) — the "Service States" the API exposes.
    service_availability: dict[str, bool] = field(default_factory=dict)
