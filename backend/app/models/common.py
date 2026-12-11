"""Shared primitives used by object configs, scenarios and API payloads."""

from __future__ import annotations

from enum import Enum
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

# Stable machine identifier: lowercase slug, used in configs, URLs and event params.
Slug = Annotated[str, StringConstraints(pattern=r"^[a-z0-9][a-z0-9_\-]{0,63}$")]
# Structured code, e.g. "grid.voltage_sag" or "plan.shed_noncritical".
Code = Annotated[str, StringConstraints(pattern=r"^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$")]


class StrictModel(BaseModel):
    """Base for all contract models: unknown fields are rejected."""

    model_config = ConfigDict(extra="forbid")


class LocalizedText(StrictModel):
    """Human text for configs. Both languages are mandatory."""

    en: str = Field(min_length=1)
    uk: str = Field(min_length=1)


class Quantity(StrictModel):
    """A measured/computed value with its unit. Backend never sends bare numbers."""

    value: float
    unit: str = Field(description="SI-style unit symbol, e.g. 'kW', 'V', '%', 'L', 'h'.")


class Severity(str, Enum):
    info = "info"
    warning = "warning"
    critical = "critical"


class Priority(str, Enum):
    """Load-shedding priority. `critical` loads are never shed automatically."""

    critical = "critical"
    important = "important"
    normal = "normal"
    deferrable = "deferrable"


class HealthStatus(str, Enum):
    ok = "ok"
    degraded = "degraded"
    critical = "critical"
    offline = "offline"


class EventStatus(str, Enum):
    """Event/alert lifecycle (frontend feedback, Phase B3/B4 follow-up).

    active -> acknowledged is an operator action (POST
    /events/{id}/acknowledge) and never resolves the event by itself.
    active -> resolved and acknowledged -> resolved both happen only when
    the underlying condition actually clears, filling resolved_at.
    resolved is terminal.
    """

    active = "active"
    acknowledged = "acknowledged"
    resolved = "resolved"
