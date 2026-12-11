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
from .models.common import Quantity
from .models.object_config import ObjectConfig
from .status import object_status, resource_status

logger = logging.getLogger(__name__)

ROOT = Path(__file__).resolve().parents[2]  # repo root
CONFIGS_DIR = ROOT / "configs" / "objects"

# TODO(B3): a real autonomy forecast needs the Autonomy Forecast Engine, which
# in turn needs the physics models (B2). Until then there is no honest value
# to report here, so object loading/validation (B1) does not attempt one.
_AUTONOMY_HOURS_PLACEHOLDER = Quantity(value=24.0, unit="h")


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
                autonomy_hours=_AUTONOMY_HOURS_PLACEHOLDER,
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
            status=object_status(cfg),
            autonomy_hours=_AUTONOMY_HOURS_PLACEHOLDER,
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
