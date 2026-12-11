"""Demo Control Panel API — scenario management, step/stop/reset."""
from __future__ import annotations

from fastapi import APIRouter, Body, HTTPException

from ..models.api import SavedPlan, SimulationStatus
from ..scenarios import ScenarioNotFoundError

router = APIRouter(prefix="/simulation", tags=["simulation"])


@router.get("/status", response_model=SimulationStatus)
async def simulation_status() -> SimulationStatus:
    from ..simulator import sim_engine
    return sim_engine.status()


@router.post("/start")
async def start_simulation(scenario_id: str = Body(..., embed=True)) -> dict:
    from ..simulator import sim_engine
    try:
        sim_engine.start(scenario_id)
    except ScenarioNotFoundError:
        raise HTTPException(404, f"Scenario '{scenario_id}' not found")
    return {"started": True, "scenario_id": scenario_id}


@router.post("/stop")
async def stop_simulation() -> dict:
    from ..simulator import sim_engine
    sim_engine.stop()
    return {"stopped": True}


@router.post("/step")
async def step_simulation() -> dict:
    from ..simulator import sim_engine
    info = sim_engine.step()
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
