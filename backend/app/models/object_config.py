"""Universal, data-driven object configuration.

New community objects are added as JSON files in `configs/objects/` — no code
changes. Resource kinds and equipment types select a *physical model family*;
everything else (names, parameters, priorities, dependencies) is data.
"""

from __future__ import annotations

from enum import Enum
from typing import Literal

from pydantic import Field, model_validator

from .common import Code, LocalizedText, Priority, Slug, StrictModel

SCHEMA_VERSION = "1.0"

ParamValue = float | int | str | bool


class ResourceKind(str, Enum):
    """Physical model family that handles the resource."""

    electricity = "electricity"
    water = "water"
    heat = "heat"
    fuel = "fuel"
    connectivity = "connectivity"
    generic = "generic"  # any other consumable stock described only by capacity/unit


class EquipmentType(str, Enum):
    solar_array = "solar_array"
    battery = "battery"
    grid_connection = "grid_connection"
    generator = "generator"
    pump = "pump"
    storage_tank = "storage_tank"
    heat_source = "heat_source"
    elevator = "elevator"
    lighting = "lighting"
    network_link = "network_link"
    load = "load"  # generic electrical/other load
    custom = "custom"


class DependencyKind(str, Enum):
    requires = "requires"  # target stops working if source is unavailable
    degrades = "degrades"  # target works worse if source is unavailable/low
    supplies = "supplies"  # source feeds resource/equipment target


class Resource(StrictModel):
    id: Slug
    kind: ResourceKind
    name: LocalizedText
    unit: str = Field(description="Unit of capacity/level, e.g. 'kWh', 'L', 'degC', 'Mbps'.")
    capacity: float | None = Field(default=None, ge=0, description="Max stock; null if not a stock.")
    initial_level: float | None = Field(default=None, ge=0)
    reserve_level: float | None = Field(
        default=None, ge=0, description="Level below which a low-reserve event is raised."
    )


class Equipment(StrictModel):
    id: Slug
    type: EquipmentType
    name: LocalizedText
    resource: Slug | None = Field(default=None, description="Primary resource this equipment acts on.")
    params: dict[str, ParamValue] = Field(
        default_factory=dict,
        description="Model parameters (e.g. rated_power_kw, capacity_kwh, soh_percent). "
        "Documented per type in docs/ARCHITECTURE.md.",
    )


class ConsumerDemand(StrictModel):
    resource: Slug
    nominal: float = Field(ge=0)
    unit: str
    min_operational: float | None = Field(
        default=None, ge=0, description="Lowest demand at which the consumer still functions."
    )


class Consumer(StrictModel):
    id: Slug
    name: LocalizedText
    priority: Priority
    demands: list[ConsumerDemand] = Field(min_length=1)
    equipment: Slug | None = Field(default=None, description="Equipment that realises this consumer.")
    schedule: str | None = Field(default=None, description="Named daily profile, e.g. 'office_hours'.")
    sheddable: bool = Field(default=True, description="Can the optimizer propose switching it off.")

    @model_validator(mode="after")
    def critical_not_sheddable(self) -> Consumer:
        if self.priority == Priority.critical and self.sheddable:
            raise ValueError(f"consumer '{self.id}': critical consumers must have sheddable=false")
        return self


class Dependency(StrictModel):
    id: Slug
    kind: DependencyKind
    source: Slug = Field(description="Resource or equipment id.")
    target: Slug = Field(description="Resource, equipment or consumer id.")
    min_source_level: float | None = Field(
        default=None, description="Fraction 0..1 of source capacity below which the dependency fails."
    )
    effect: Code | None = Field(default=None, description="Event code raised when it fails.")


class Sensor(StrictModel):
    id: Slug
    quantity: Code = Field(description="e.g. 'electricity.voltage', 'water.tank_level'.")
    unit: str
    source: Slug = Field(description="Resource or equipment id the sensor observes.")
    normal_min: float | None = None
    normal_max: float | None = None

    @model_validator(mode="after")
    def range_order(self) -> Sensor:
        if self.normal_min is not None and self.normal_max is not None and self.normal_min > self.normal_max:
            raise ValueError(f"sensor '{self.id}': normal_min > normal_max")
        return self


class Environment(StrictModel):
    """Simplified outdoor/indoor conditions for the thermal/solar models."""

    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    timezone: str = "Europe/Kyiv"
    indoor_setpoint_c: float | None = None
    outdoor_profile: str | None = Field(default=None, description="Named climate profile in data/.")


class ObjectConfig(StrictModel):
    schema_version: Literal["1.0"] = SCHEMA_VERSION
    id: Slug
    name: LocalizedText
    description: LocalizedText
    category: str = Field(description="Free-form tag (e.g. 'residential', 'school'). Not an enum on purpose.")
    tags: list[str] = Field(default_factory=list)
    environment: Environment = Field(default_factory=Environment)
    resources: list[Resource] = Field(min_length=1)
    equipment: list[Equipment] = Field(default_factory=list)
    consumers: list[Consumer] = Field(default_factory=list)
    dependencies: list[Dependency] = Field(default_factory=list)
    sensors: list[Sensor] = Field(default_factory=list)

    @model_validator(mode="after")
    def cross_references(self) -> ObjectConfig:
        errors: list[str] = []

        def check_unique(label: str, ids: list[str]) -> None:
            dup = {i for i in ids if ids.count(i) > 1}
            if dup:
                errors.append(f"duplicate {label} ids: {sorted(dup)}")

        res_ids = [r.id for r in self.resources]
        eq_ids = [e.id for e in self.equipment]
        con_ids = [c.id for c in self.consumers]
        check_unique("resource", res_ids)
        check_unique("equipment", eq_ids)
        check_unique("consumer", con_ids)
        check_unique("dependency", [d.id for d in self.dependencies])
        check_unique("sensor", [s.id for s in self.sensors])
        # ids share one namespace so that dependency/sensor references are unambiguous
        check_unique("entity", res_ids + eq_ids + con_ids)

        resources, equipment = set(res_ids), set(eq_ids)
        entities = resources | equipment | set(con_ids)

        for r in self.resources:
            if r.capacity is not None and r.initial_level is not None and r.initial_level > r.capacity:
                errors.append(f"resource '{r.id}': initial_level > capacity")
            if r.capacity is not None and r.reserve_level is not None and r.reserve_level > r.capacity:
                errors.append(f"resource '{r.id}': reserve_level > capacity")
        for e in self.equipment:
            if e.resource and e.resource not in resources:
                errors.append(f"equipment '{e.id}': unknown resource '{e.resource}'")
        for c in self.consumers:
            if c.equipment and c.equipment not in equipment:
                errors.append(f"consumer '{c.id}': unknown equipment '{c.equipment}'")
            for d in c.demands:
                if d.resource not in resources:
                    errors.append(f"consumer '{c.id}': unknown resource '{d.resource}'")
        for d in self.dependencies:
            for end, name in ((d.source, "source"), (d.target, "target")):
                if end not in entities:
                    errors.append(f"dependency '{d.id}': unknown {name} '{end}'")
            if d.source == d.target:
                errors.append(f"dependency '{d.id}': self-dependency")
        for s in self.sensors:
            if s.source not in resources | equipment:
                errors.append(f"sensor '{s.id}': unknown source '{s.source}'")

        errors.extend(_requires_cycles(self))
        if errors:
            raise ValueError("; ".join(errors))
        return self


def _requires_cycles(cfg: ObjectConfig) -> list[str]:
    """A cycle of hard `requires` dependencies could never start up."""
    graph: dict[str, list[str]] = {}
    for d in cfg.dependencies:
        if d.kind == DependencyKind.requires:
            graph.setdefault(d.target, []).append(d.source)
    state: dict[str, int] = {}  # 1 = visiting, 2 = done

    def visit(node: str) -> bool:
        if state.get(node) == 1:
            return True
        if state.get(node) == 2:
            return False
        state[node] = 1
        if any(visit(n) for n in graph.get(node, [])):
            return True
        state[node] = 2
        return False

    return ["cycle in 'requires' dependencies"] if any(visit(n) for n in list(graph)) else []
