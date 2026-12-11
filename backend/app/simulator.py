"""Simulation lifecycle — owns at most one running Digital Twin at a time.

The physics itself (Phase B2) lives in app/modules/digital_twin.py; this
class is the lifecycle wrapper the API talks to: pick an object +
scenario, start/stop/step/reset, report status, and hand the physical
events a step produced to the caller (who journals them) via
`drain_events()`.
"""
from __future__ import annotations

import time
from datetime import UTC, datetime

from .models.api import SavedPlan, SimulationStatus
from .modules.digital_twin import DigitalTwin, StepEvent
from .registry import object_registry
from .scenarios import scenario_registry


class ObjectNotFoundError(KeyError):
    """Raised when start() is given an object_id the registry doesn't have."""


class SimulationEngine:
    def __init__(self) -> None:
        self._twin: DigitalTwin | None = None
        self._running = False
        self._speed_factor: float = 1.0
        self._start_wall: float | None = None
        self._plans: list[SavedPlan] = []
        self._pending_events: list[StepEvent] = []

    def status(self) -> SimulationStatus:
        real_time = (time.monotonic() - self._start_wall) if self._start_wall else 0.0
        return SimulationStatus(
            scenario_id=self._twin.scenario.id if self._twin else None,
            object_id=self._twin.cfg.id if self._twin else None,
            running=self._running,
            sim_time=self._twin.state.sim_time_minutes if self._twin else 0.0,
            real_time=real_time,
            speed_factor=self._speed_factor,
        )

    def start(self, object_id: str, scenario_id: str, speed_factor: float = 1.0) -> None:
        """Start object_id on scenario_id.

        Raises ObjectNotFoundError / ScenarioNotFoundError (the latter
        from app.scenarios) for an unknown id — the API layer turns both
        into a 404.
        """
        cfg = object_registry.get_config(object_id)
        if cfg is None:
            raise ObjectNotFoundError(object_id)
        scenario = scenario_registry.get(scenario_id)
        self._twin = DigitalTwin(cfg, scenario)
        self._running = True
        self._speed_factor = speed_factor if speed_factor > 0 else 1.0
        self._start_wall = time.monotonic()
        self._pending_events = []

    def stop(self) -> None:
        self._running = False

    def step(self) -> dict:
        """Advance one step via the active Digital Twin; stop at duration_minutes."""
        if self._running and self._twin is not None:
            events = self._twin.step(self._twin.scenario.step_seconds)
            self._pending_events.extend(events)
            if self._twin.state.sim_time_minutes >= self._twin.scenario.duration_minutes:
                self._running = False
        return {
            "sim_time": self._twin.state.sim_time_minutes if self._twin else 0.0,
            "running": self._running,
        }

    def reset(self) -> None:
        self._twin = None
        self._running = False
        self._speed_factor = 1.0
        self._start_wall = None
        self._pending_events = []

    def drain_events(self) -> list[StepEvent]:
        """Pop and return events accumulated since the last drain."""
        events, self._pending_events = self._pending_events, []
        return events

    def current_twin(self) -> DigitalTwin | None:
        return self._twin

    def save_plan(self, actions: list[dict]) -> SavedPlan:
        import uuid

        plan = SavedPlan(
            plan_id=str(uuid.uuid4()),
            scenario_id=(self._twin.scenario.id if self._twin else "unknown"),
            created_at=datetime.now(UTC),
            actions=actions,
        )
        self._plans.append(plan)
        return plan


sim_engine = SimulationEngine()
