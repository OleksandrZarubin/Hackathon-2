"""SEAC FastAPI application entry point."""
from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .api.events import router as events_router
from .api.health import router as health_router
from .api.objects import router as objects_router
from .api.simulation import router as simulation_router
from .registry import object_registry
from .scenarios import scenario_registry
from .simulator import sim_engine

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    object_registry.load()
    scenario_registry.load()
    sim_engine.ensure_auto_loop_started()
    yield
    await sim_engine.shutdown()


app = FastAPI(
    title="SEAC — Smart Energy & Autonomy Coordinator",
    version="0.1.0",
    description="Local energy management and community reserve balancing platform.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router)
app.include_router(objects_router, prefix="/api/v1")
app.include_router(events_router, prefix="/api/v1")
app.include_router(simulation_router, prefix="/api/v1")
