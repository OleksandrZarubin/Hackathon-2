"""In-memory object registry backed by configs/objects/*.json.

The real Digital Twin Simulator (Developer 1) replaces the stub methods.
"""
from __future__ import annotations

import json
import time
from pathlib import Path
from datetime import datetime, timezone

from .models.api import (
    AlertItem,
    ObjectDetail,
    ObjectSummary,
    ResourceState,
    TimeSeriesChannel,
)
from .models.common import HealthStatus, LocalizedText, Quantity
from .models.object_config import ObjectConfig


ROOT = Path(__file__).resolve().parents[2]  # repo root
CONFIGS_DIR = ROOT / "configs" / "objects"


class ObjectRegistry:
    _configs: dict[str, ObjectConfig] = {}

    def load(self) -> None:
        self._configs = {}
        if not CONFIGS_DIR.exists():
            return
        for p in CONFIGS_DIR.glob("*.json"):
            try:
                data = json.loads(p.read_text(encoding="utf-8"))
                cfg = ObjectConfig.model_validate(data)
                self._configs[cfg.id] = cfg
            except Exception as exc:  # noqa: BLE001
                print(f"[registry] skip {p.name}: {exc}")

    def list_summaries(self) -> list[ObjectSummary]:
        return [
            ObjectSummary(
                id=cfg.id,
                name=cfg.name,
                category=cfg.category,
                status=HealthStatus.ok,
                autonomy_hours=Quantity(value=24.0, unit="h"),
                alerts=0,
            )
            for cfg in self._configs.values()
        ]

    def get_detail(self, object_id: str) -> ObjectDetail | None:
        cfg = self._configs.get(object_id)
        if cfg is None:
            return None
        return ObjectDetail(
            id=cfg.id,
            name=cfg.name,
            description=cfg.description,
            category=cfg.category,
            status=HealthStatus.ok,
            autonomy_hours=Quantity(value=24.0, unit="h"),
            resources=[
                ResourceState(
                    resource_id=r.id,
                    name=r.name,
                    unit=r.unit,
                    level=r.initial_level if r.initial_level is not None else 0.0,
                    capacity=r.capacity,
                    status=HealthStatus.ok,
                )
                for r in cfg.resources
            ],
            timeseries=[],
            alerts=[],
        )

    def get_timeseries(
        self,
        object_id: str,
        *,
        resource: str | None = None,
        since: float | None = None,
        limit: int = 200,
    ) -> list[TimeSeriesChannel]:
        # Stub — returns empty; real data injected by simulator
        return []

    def get_alerts(self, object_id: str) -> list[AlertItem]:
        return []


object_registry = ObjectRegistry()
