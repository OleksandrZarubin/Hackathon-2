"""Simulation lifecycle — owns at most one running Digital Twin at a time.

The physics itself (Phase B2) lives in app/modules/digital_twin.py. This
class is the lifecycle wrapper the API talks to: pick an object +
scenario, start/stop/pause/resume/step/reset, run a real-time
auto-advance loop (Phase B4), and journal the physical events a step
produces.

Auto-advance loop (section 8): a single persistent background asyncio
task, created once (`ensure_auto_loop_started()`, called from
app.main's lifespan at startup) and kept alive for the app's lifetime.
Whether it actually advances is controlled by the `_auto_running` flag
(flipped by resume()/pause()/stop()/reset()), not by creating/cancelling
tasks repeatedly — which also means there is, by construction, never more
than one such loop. Manual POST /simulation/step and the auto-loop call
the exact same `step_and_journal()`, so there is only one place that
decides what a "step" does; since neither awaits mid-step, Python's
cooperative scheduling already prevents the two from interleaving
mid-computation, and step_and_journal() is further wrapped in an
asyncio.Lock for clarity/future-proofing.
"""
from __future__ import annotations

import asyncio
import contextlib
import logging
import time
import uuid
from datetime import UTC, datetime

from .event_messages import event_message
from .journal import event_journal
from .models.api import (
    DynamicPlanAction,
    EventJournalEntry,
    SavedPlan,
    SimulationStatus,
)
from .models.common import EventStatus, Severity
from .modules.digital_twin import DigitalTwin, StepEvent
from .registry import object_registry
from .scenarios import scenario_registry

logger = logging.getLogger(__name__)

MIN_AUTO_INTERVAL_S = 0.02  # floor on real seconds between auto-loop steps
IDLE_POLL_INTERVAL_S = 0.2  # how often the idle loop checks whether to wake up


def auto_interval_seconds(step_seconds: float, speed_factor: float) -> float:
    """Real seconds between auto-advance steps for a given scenario step size
    and speed_factor (B5/B6 — confirmed semantics, see docs/FRONTEND_API_HANDOFF.md):

    speed_factor is a dimensionless multiplier of virtual time over real
    time. x1 = real time; x60 = one simulated minute per one real second;
    x120 = two simulated minutes per one real second. In general:

        real_interval_seconds = (step_seconds / 60) * (60 / speed_factor)
                               = step_seconds / speed_factor

    Every shipped scenario uses step_seconds=60, so this reduces to
    60 / speed_factor. Floored at MIN_AUTO_INTERVAL_S so an arbitrarily
    high speed_factor can never busy-loop the event loop into starving
    other requests — above that floor, the loop simply advances slower
    than the nominal rate asked for; it never *skips* a step to catch up
    (each tick is always exactly one twin.step() call, see _auto_loop).
    """
    return max(MIN_AUTO_INTERVAL_S, step_seconds / max(speed_factor, 1e-6))


class ObjectNotFoundError(KeyError):
    """Raised when start() is given an object_id the registry doesn't have."""


class SimulationEngine:
    def __init__(self) -> None:
        self._twin: DigitalTwin | None = None
        self._running = False
        self._auto_running = False
        self._speed_factor: float = 1.0
        self._start_wall: float | None = None
        self._plans: list[SavedPlan] = []
        self._pending_events: list[StepEvent] = []
        self._auto_task: asyncio.Task | None = None
        self._step_lock = asyncio.Lock()

    def status(self) -> SimulationStatus:
        real_time = (time.monotonic() - self._start_wall) if self._start_wall else 0.0
        return SimulationStatus(
            scenario_id=self._twin.scenario.id if self._twin else None,
            object_id=self._twin.cfg.id if self._twin else None,
            simulation_run_id=self._twin.state.run_id if self._twin else None,
            running=self._running,
            auto_running=self._auto_running,
            sim_time=self._twin.state.sim_time_minutes if self._twin else 0.0,
            real_time=real_time,
            speed_factor=self._speed_factor,
        )

    def start(self, object_id: str, scenario_id: str, speed_factor: float = 1.0) -> None:
        """Start object_id on scenario_id.

        Raises ObjectNotFoundError / ScenarioNotFoundError (the latter
        from app.scenarios) for an unknown id — the API layer turns both
        into a 404. The auto-loop is NOT started automatically — call
        resume() for that; a bare start() behaves exactly like before
        Phase B4, so existing manual-step-driven tests are unaffected.

        Generates a fresh simulation_run_id every time (frontend feedback
        section 4) — the twin itself is the one source of truth for it
        (`self._twin.state.run_id`), not duplicated as a separate field here.
        """
        cfg = object_registry.get_config(object_id)
        if cfg is None:
            raise ObjectNotFoundError(object_id)
        scenario = scenario_registry.get(scenario_id)
        self._twin = DigitalTwin(cfg, scenario, run_id=str(uuid.uuid4()))
        self._running = True
        self._auto_running = False
        self._speed_factor = speed_factor if speed_factor > 0 else 1.0
        self._start_wall = time.monotonic()
        self._pending_events = []

    def stop(self) -> None:
        self._running = False
        self._auto_running = False

    def pause(self) -> None:
        """Keep the twin/scenario loaded; just stop auto-advancing."""
        self._auto_running = False

    def resume(self) -> None:
        """Continue an existing (paused/stopped) simulation — does not create a new twin."""
        if self._twin is None:
            raise ObjectNotFoundError("no simulation has been started")
        self._running = True
        self._auto_running = True
        self.ensure_auto_loop_started()

    def set_speed(self, speed_factor: float) -> None:
        if speed_factor <= 0:
            raise ValueError("speed_factor must be > 0")
        self._speed_factor = speed_factor

    def step(self) -> dict:
        """Advance one step via the active Digital Twin; stop at duration_minutes."""
        if self._running and self._twin is not None:
            events = self._twin.step(self._twin.scenario.step_seconds)
            self._pending_events.extend(events)
            if self._twin.state.sim_time_minutes >= self._twin.scenario.duration_minutes:
                self._running = False
                self._auto_running = False
        return {
            "sim_time": self._twin.state.sim_time_minutes if self._twin else 0.0,
            "running": self._running,
        }

    async def step_and_journal(self) -> dict:
        """What both manual POST /simulation/step and the auto-loop call."""
        async with self._step_lock:
            object_id = self._twin.cfg.id if self._twin else None
            run_id = self._twin.state.run_id if self._twin else None
            info = self.step()
            for ev in self.drain_events():
                event_journal.append_event(object_id=object_id, simulation_run_id=run_id, step_event=ev)
            return info

    def reset(self) -> None:
        self._twin = None
        self._running = False
        self._auto_running = False
        self._speed_factor = 1.0
        self._start_wall = None
        self._pending_events = []

    def drain_events(self) -> list[StepEvent]:
        """Pop and return events accumulated since the last drain."""
        events, self._pending_events = self._pending_events, []
        return events

    def current_twin(self) -> DigitalTwin | None:
        return self._twin

    def save_plan(self, actions: list[DynamicPlanAction]) -> SavedPlan:
        """S-4: journaling only. This never touches self._twin/_running/etc."""
        plan = SavedPlan(
            plan_id=str(uuid.uuid4()),
            scenario_id=(self._twin.scenario.id if self._twin else "unknown"),
            created_at=datetime.now(UTC),
            actions=actions,
        )
        self._plans.append(plan)
        event_journal.append(
            EventJournalEntry(
                id=str(uuid.uuid4()),
                object_id=self._twin.cfg.id if self._twin else None,
                simulation_run_id=self._twin.state.run_id if self._twin else None,
                code="plan.confirmed",
                severity=Severity.info,
                status=EventStatus.resolved,  # a confirmation is a one-off record, not an ongoing condition
                resolved_at=datetime.now(UTC),
                message=event_message("plan.confirmed"),
                params={"plan_id": plan.plan_id, "action_count": len(actions)},
                raised_at=datetime.now(UTC),
            )
        )
        return plan

    # --- auto-advance background loop (Phase B4, section 8) --------------

    def ensure_auto_loop_started(self) -> None:
        if self._auto_task is None or self._auto_task.done():
            self._auto_task = asyncio.ensure_future(self._auto_loop())

    async def _auto_loop(self) -> None:
        while True:
            if self._auto_running and self._running and self._twin is not None:
                try:
                    await self.step_and_journal()
                except Exception:  # never let the background loop die silently
                    logger.exception("auto-advance loop step failed")
                step_seconds = self._twin.scenario.step_seconds if self._twin else 60
                interval = auto_interval_seconds(step_seconds, self._speed_factor)
            else:
                interval = IDLE_POLL_INTERVAL_S
            await asyncio.sleep(interval)

    async def shutdown(self) -> None:
        """Cancel the background loop cleanly — called from app.main's lifespan on shutdown."""
        if self._auto_task is not None:
            self._auto_task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._auto_task
            self._auto_task = None


sim_engine = SimulationEngine()
