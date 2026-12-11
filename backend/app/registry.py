"""In-memory object registry backed by configs/objects/*.json.

The real Digital Twin Simulator (Developer 1) replaces the stub methods.
"""
from __future__ import annotations

import json
import logging
from pathlib import Path

from .models.api import (
    AlertItem,
    ObjectDetail,
    ObjectSummary,
    ResourceState,
    TimeSeriesChannel,
)
from .models.object_config import ObjectConfig
from .status import object_status, resource_status

logger = logging.getLogger(__name__)

ROOT = Path(__file__).resolve().parents[2]  # repo root
CONFIGS_DIR = ROOT / "configs" / "objects"

# autonomy_hours is reported as None (not a fabricated number) until the
# Autonomy Forecast Engine (Phase B3) exists — see ObjectSummary/ObjectDetail
# in app/models/api.py, which make the field explicitly optional for this
# reason.


class ObjectRegistry:
    _configs: dict[str, ObjectConfig] = {}

    def load(self) -> None:
        self._configs = {}
        if not CONFIGS_DIR.exists():
            return
        for p in sorted(CONFIGS_DIR.glob("*.json")):
            try:
                data = json.loads(p.read_text(encoding="utf-8"))
                cfg = ObjectConfig.model_validate(data)
            except Exception as exc:  # noqa: BLE001 — isolate one bad file from the rest
                logger.warning("skip %s: %s", p.name, exc)
                continue
            if cfg.id in self._configs:
                logger.warning("skip %s: duplicate object id '%s' (already loaded)", p.name, cfg.id)
                continue
            self._configs[cfg.id] = cfg

    def list_summaries(self) -> list[ObjectSummary]:
        return [
            ObjectSummary(
                id=cfg.id,
                name=cfg.name,
                category=cfg.category,
                status=object_status(cfg),
                autonomy_hours=None,
                alerts=0,
            )
            for cfg in self._configs.values()
        ]

    def get_config(self, object_id: str) -> ObjectConfig | None:
        return self._configs.get(object_id)

    def get_detail(self, object_id: str) -> ObjectDetail | None:
        cfg = self._configs.get(object_id)
        if cfg is None:
            return None
        return ObjectDetail(
            id=cfg.id,
            name=cfg.name,
            description=cfg.description,
            category=cfg.category,
            status=object_status(cfg),
            autonomy_hours=None,
            resources=[
                ResourceState(
                    resource_id=r.id,
                    name=r.name,
                    unit=r.unit,
                    level=r.initial_level if r.initial_level is not None else 0.0,
                    capacity=r.capacity,
                    status=resource_status(r),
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
