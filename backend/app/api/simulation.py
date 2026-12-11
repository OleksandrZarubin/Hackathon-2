"""Demo Control Panel API — object/scenario selection, run/stop/step/reset."""
from __future__ import annotations

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Body, HTTPException

from ..event_messages import event_message
from ..models.api import EventJournalEntry, SavedPlan, SimulationStatus
from ..scenarios import ScenarioNotFoundError

router = APIRouter(prefix="/simulation", tags=["simulation"])


@router.get("/status", response_model=SimulationStatus)
async def simulation_status() -> SimulationStatus:
    from ..simulator import sim_engine
    return sim_engine.status()


@router.post("/start")
async def start_simulation(
    object_id: str = Body(..., embed=True),
    scenario_id: str = Body(..., embed=True),
    speed_factor: float = Body(1.0, embed=True),
) -> dict:
    from ..simulator import ObjectNotFoundError, sim_engine
    try:
        sim_engine.start(object_id, scenario_id, speed_factor=speed_factor)
    except ObjectNotFoundError:
        raise HTTPException(404, f"Object '{object_id}' not found")
    except ScenarioNotFoundError:
        raise HTTPException(404, f"Scenario '{scenario_id}' not found")
    return {"started": True, "object_id": object_id, "scenario_id": scenario_id}


@router.post("/stop")
async def stop_simulation() -> dict:
    from ..simulator import sim_engine
    sim_engine.stop()
    return {"stopped": True}


@router.post("/step")
async def step_simulation() -> dict:
    from ..journal import event_journal
    from ..simulator import sim_engine

    info = sim_engine.step()
    twin = sim_engine.current_twin()
    for ev in sim_engine.drain_events():
        event_journal.append(
            EventJournalEntry(
                id=str(uuid.uuid4()),
                object_id=twin.cfg.id if twin else None,
                code=ev.code,
                severity=ev.severity,  # type: ignore[arg-type]
                message=event_message(ev.code),
                params=ev.params,
                raised_at=datetime.now(UTC),
            )
        )
    return info


@router.post("/reset")
async def reset_simulation() -> dict:
    from ..simulator import sim_engine
    sim_engine.reset()
    return {"reset": True}


@router.post("/plan/save", response_model=SavedPlan)
async def save_plan(actions: list[dict] = Body(...)) -> SavedPlan:
    from ..simulator import sim_engine
    return sim_engine.save_plan(actions)
