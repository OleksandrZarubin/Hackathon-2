"""Simulation engine stub.

The Digital Twin Simulator (Developer 1) replaces the stub with real physics.
This module must remain importable at startup so routers wire up correctly.
"""
from __future__ import annotations

import time
from datetime import datetime, timezone

from .models.api import SavedPlan, SimulationStatus


class SimulationEngine:
    def __init__(self) -> None:
        self._running = False
        self._scenario_id: str | None = None
        self._sim_time: float = 0.0
        self._start_wall: float | None = None
        self._plans: list[SavedPlan] = []

    def status(self) -> SimulationStatus:
        real_time = (time.monotonic() - self._start_wall) if self._start_wall else 0.0
        return SimulationStatus(
            scenario_id=self._scenario_id,
            running=self._running,
            sim_time=self._sim_time,
            real_time=real_time,
            speed_factor=1.0,
        )

    def start(self, scenario_id: str) -> None:
        self._scenario_id = scenario_id
        self._running = True
        self._sim_time = 0.0
        self._start_wall = time.monotonic()

    def stop(self) -> None:
        self._running = False

    def step(self) -> dict:
        if self._running:
            self._sim_time += 1.0
        return {"sim_time": self._sim_time}

    def reset(self) -> None:
        self._running = False
        self._scenario_id = None
        self._sim_time = 0.0
        self._start_wall = None

    def save_plan(self, actions: list[dict]) -> SavedPlan:
        import uuid
        plan = SavedPlan(
            plan_id=str(uuid.uuid4()),
            scenario_id=self._scenario_id or "unknown",
            created_at=datetime.now(timezone.utc),
            actions=actions,
        )
        self._plans.append(plan)
        return plan


sim_engine = SimulationEngine()
