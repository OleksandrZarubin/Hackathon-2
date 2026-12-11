"""Resolve which resources/equipment play which physical role in an object.

Objects are data-driven (ADR-001): nothing here may hardcode an id like
"school-a1" or "grid-ac". Instead, a resource's `kind` plus which
equipment (if any) points at it via `equipment.resource` determines its
role. An object that has no battery/water/heat/generator subsystem simply
resolves that role to `None` — the digital twin skips subsystems it
doesn't have.
"""
from __future__ import annotations

from dataclasses import dataclass

from ..models.object_config import EquipmentType, ObjectConfig, ResourceKind


@dataclass
class ObjectRoles:
    bus_resource_id: str | None = None
    solar_resource_id: str | None = None
    solar_equipment_id: str | None = None
    battery_resource_id: str | None = None
    battery_equipment_id: str | None = None
    water_resource_id: str | None = None
    pump_equipment_id: str | None = None
    heat_resource_id: str | None = None
    heat_equipment_id: str | None = None
    fuel_resource_id: str | None = None
    generator_equipment_id: str | None = None


def resolve_roles(cfg: ObjectConfig) -> ObjectRoles:
    roles = ObjectRoles()

    equipment_by_resource: dict[str, list] = {}
    for eq in cfg.equipment:
        if eq.resource:
            equipment_by_resource.setdefault(eq.resource, []).append(eq)

    electricity_resources = [r for r in cfg.resources if r.kind == ResourceKind.electricity]
    for r in electricity_resources:
        eqs = equipment_by_resource.get(r.id, [])
        if any(e.type == EquipmentType.battery for e in eqs):
            roles.battery_resource_id = r.id
            roles.battery_equipment_id = next(e.id for e in eqs if e.type == EquipmentType.battery)
        elif any(e.type == EquipmentType.solar_array for e in eqs):
            roles.solar_resource_id = r.id
            roles.solar_equipment_id = next(e.id for e in eqs if e.type == EquipmentType.solar_array)

    # whichever electricity resource is left over (not battery, not solar) is the bus
    claimed = {roles.battery_resource_id, roles.solar_resource_id}
    bus_candidates = [r.id for r in electricity_resources if r.id not in claimed]
    if bus_candidates:
        roles.bus_resource_id = bus_candidates[0]

    water_resources = [r for r in cfg.resources if r.kind == ResourceKind.water]
    if water_resources:
        roles.water_resource_id = water_resources[0].id
        eqs = equipment_by_resource.get(roles.water_resource_id, [])
        pump = next((e for e in eqs if e.type == EquipmentType.pump), None)
        roles.pump_equipment_id = pump.id if pump else None

    heat_resources = [r for r in cfg.resources if r.kind == ResourceKind.heat]
    if heat_resources:
        roles.heat_resource_id = heat_resources[0].id
        eqs = equipment_by_resource.get(roles.heat_resource_id, [])
        heat_source = next((e for e in eqs if e.type == EquipmentType.heat_source), None)
        roles.heat_equipment_id = heat_source.id if heat_source else None

    fuel_resources = [r for r in cfg.resources if r.kind == ResourceKind.fuel]
    generator_eq = next((e for e in cfg.equipment if e.type == EquipmentType.generator), None)
    if fuel_resources:
        roles.fuel_resource_id = fuel_resources[0].id
    if generator_eq:
        roles.generator_equipment_id = generator_eq.id

    return roles
