"""Simulation lifecycle/state tracking.

This tracks run/stop/step/reset state and the selected scenario's own
schedule (step_seconds, duration_minutes). It does not run any physics —
applying a scenario's events to resource states is the Digital Twin
Simulator's job (Phase B2) and is not implemented here.
"""
from __future__ import annotations

import time
from datetime import datetime, timezone

from .models.api import SavedPlan, SimulationStatus
from .models.scenario import Scenario
from .scenarios import scenario_registry


class SimulationEngine:
    def __init__(self) -> None:
        self._running = False
        self._scenario: Scenario | None = None
        self._sim_time: float = 0.0
        self._start_wall: float | None = None
        self._plans: list[SavedPlan] = []

    def status(self) -> SimulationStatus:
        real_time = (time.monotonic() - self._start_wall) if self._start_wall else 0.0
        return SimulationStatus(
            scenario_id=self._scenario.id if self._scenario else None,
            running=self._running,
            sim_time=self._sim_time,
            real_time=real_time,
            speed_factor=1.0,
        )

    def start(self, scenario_id: str) -> None:
        """Start a scenario. Raises ScenarioNotFoundError for an unknown id."""
        scenario = scenario_registry.get(scenario_id)
        self._scenario = scenario
        self._running = True
        self._sim_time = 0.0
        self._start_wall = time.monotonic()

    def stop(self) -> None:
        self._running = False

    def step(self) -> dict:
        """Advance sim_time by the scenario's own step_seconds; stop at duration_minutes."""
        if self._running and self._scenario is not None:
            self._sim_time += self._scenario.step_seconds / 60.0
            if self._sim_time >= self._scenario.duration_minutes:
                self._sim_time = float(self._scenario.duration_minutes)
                self._running = False
        return {"sim_time": self._sim_time, "running": self._running}

    def reset(self) -> None:
        self._running = False
        self._scenario = None
        self._sim_time = 0.0
        self._start_wall = None

    def save_plan(self, actions: list[dict]) -> SavedPlan:
        import uuid
        plan = SavedPlan(
            plan_id=str(uuid.uuid4()),
            scenario_id=(self._scenario.id if self._scenario else "unknown"),
            created_at=datetime.now(timezone.utc),
            actions=actions,
        )
        self._plans.append(plan)
        return plan


sim_engine = SimulationEngine()
