"""Scenario configuration: a timeline of events applied to the digital twin."""

from __future__ import annotations

from pydantic import Field

from .common import Code, LocalizedText, Slug, StrictModel
from .object_config import ParamValue

SCENARIO_SCHEMA_VERSION = "1.0"


class ScenarioEvent(StrictModel):
    at_minute: int = Field(ge=0, description="Simulated minutes from scenario start.")
    duration_minutes: int | None = Field(default=None, ge=1, description="null = until scenario ends.")
    type: Code = Field(
        description="Open set of injectable fault codes, e.g. 'grid.outage', 'grid.voltage_sag', "
        "'water.supply_loss', 'generator.failure', 'network.link_loss'. New types need a handler "
        "registered in the simulator, not a schema change."
    )
    target: Slug | None = Field(default=None, description="Equipment/resource id; null = whole object.")
    params: dict[str, ParamValue] = Field(default_factory=dict)


class Scenario(StrictModel):
    schema_version: str = SCENARIO_SCHEMA_VERSION
    id: Slug
    name: LocalizedText
    description: LocalizedText
    duration_minutes: int = Field(ge=1)
    step_seconds: int = Field(default=60, ge=1)
    seed: int | None = Field(default=None, description="Deterministic noise seed.")
    events: list[ScenarioEvent] = Field(default_factory=list)
