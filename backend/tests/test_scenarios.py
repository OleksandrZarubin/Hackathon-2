"""Unit tests for scenario config loading/validation."""
from __future__ import annotations

import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.models.scenario import Scenario
from app.scenarios import ScenarioNotFoundError, ScenarioRegistry

REPO_ROOT = Path(__file__).resolve().parents[2]
CONFIGS_DIR = REPO_ROOT / "configs" / "scenarios"

EXPECTED_SCENARIOS = ["normal-day", "voltage-sag", "extended-outage", "prolonged-outage"]


@pytest.mark.parametrize("scenario_id", EXPECTED_SCENARIOS)
def test_scenario_fixture_loads(scenario_id):
    path = CONFIGS_DIR / f"{scenario_id}.json"
    assert path.exists(), f"scenario fixture '{scenario_id}' not found"
    data = json.loads(path.read_text(encoding="utf-8"))
    scenario = Scenario.model_validate(data)
    assert scenario.id == scenario_id
    assert scenario.duration_minutes > 0


def test_registry_loads_all_builtin_scenarios():
    registry = ScenarioRegistry()
    registry.load()
    assert set(registry.list_ids()) == set(EXPECTED_SCENARIOS)


def test_registry_get_unknown_raises():
    registry = ScenarioRegistry()
    registry.load()
    with pytest.raises(ScenarioNotFoundError):
        registry.get("no-such-scenario")


def test_registry_get_returns_validated_scenario():
    registry = ScenarioRegistry()
    registry.load()
    scenario = registry.get("voltage-sag")
    assert scenario.events[0].type == "grid.voltage_sag"


def test_registry_skips_duplicate_id(tmp_path):
    (tmp_path / "a.json").write_text(
        json.dumps(
            {
                "schema_version": "1.0",
                "id": "dup",
                "name": {"en": "A", "uk": "А"},
                "description": {"en": "A", "uk": "А"},
                "duration_minutes": 10,
            }
        ),
        encoding="utf-8",
    )
    (tmp_path / "b.json").write_text(
        json.dumps(
            {
                "schema_version": "1.0",
                "id": "dup",
                "name": {"en": "B", "uk": "Б"},
                "description": {"en": "B", "uk": "Б"},
                "duration_minutes": 20,
            }
        ),
        encoding="utf-8",
    )
    registry = ScenarioRegistry()
    import app.scenarios as scenarios_module

    original_dir = scenarios_module.CONFIGS_DIR
    scenarios_module.CONFIGS_DIR = tmp_path
    try:
        registry.load()
    finally:
        scenarios_module.CONFIGS_DIR = original_dir
    assert registry.list_ids() == ["dup"]
    assert registry.get("dup").duration_minutes == 10  # first file wins (sorted order)


def test_scenario_rejects_negative_at_minute():
    with pytest.raises(ValidationError):
        Scenario.model_validate(
            {
                "schema_version": "1.0",
                "id": "bad",
                "name": {"en": "Bad", "uk": "Погано"},
                "description": {"en": "Bad", "uk": "Погано"},
                "duration_minutes": 10,
                "events": [{"at_minute": -1, "type": "grid.outage"}],
            }
        )
