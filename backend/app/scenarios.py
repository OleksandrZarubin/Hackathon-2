"""In-memory scenario registry backed by configs/scenarios/*.json.

Loading and validation only. Applying a scenario's events to a live Digital
Twin Simulator step loop is Phase B2 work and is not implemented here.
"""
from __future__ import annotations

import json
import logging
from pathlib import Path

from .models.scenario import Scenario

logger = logging.getLogger(__name__)

ROOT = Path(__file__).resolve().parents[2]  # repo root
CONFIGS_DIR = ROOT / "configs" / "scenarios"


class ScenarioNotFoundError(KeyError):
    """Raised when a requested scenario_id has no matching config."""


class ScenarioRegistry:
    def __init__(self) -> None:
        self._scenarios: dict[str, Scenario] = {}

    def load(self) -> None:
        self._scenarios = {}
        if not CONFIGS_DIR.exists():
            return
        for p in sorted(CONFIGS_DIR.glob("*.json")):
            try:
                data = json.loads(p.read_text(encoding="utf-8"))
                scenario = Scenario.model_validate(data)
            except Exception as exc:  # noqa: BLE001 — isolate one bad file from the rest
                logger.warning("skip %s: %s", p.name, exc)
                continue
            if scenario.id in self._scenarios:
                logger.warning("skip %s: duplicate scenario id '%s'", p.name, scenario.id)
                continue
            self._scenarios[scenario.id] = scenario

    def get(self, scenario_id: str) -> Scenario:
        try:
            return self._scenarios[scenario_id]
        except KeyError:
            raise ScenarioNotFoundError(scenario_id) from None

    def list_ids(self) -> list[str]:
        return sorted(self._scenarios)

    def list_scenarios(self) -> list[Scenario]:
        return [self._scenarios[sid] for sid in sorted(self._scenarios)]


scenario_registry = ScenarioRegistry()
