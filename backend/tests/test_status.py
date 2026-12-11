"""Unit tests for the static resource/object status snapshot (app.status)."""
from __future__ import annotations

from app.models.common import HealthStatus
from app.models.object_config import ObjectConfig
from app.status import object_status, resource_status


def _config(**resource_overrides) -> dict:
    resource = {
        "id": "tank",
        "kind": "water",
        "name": {"en": "Tank", "uk": "Бак"},
        "unit": "L",
    }
    resource.update(resource_overrides)
    return {
        "schema_version": "1.0",
        "id": "obj",
        "name": {"en": "Obj", "uk": "Об'єкт"},
        "description": {"en": "Obj", "uk": "Об'єкт"},
        "category": "test",
        "resources": [resource],
    }


def test_resource_status_ok_when_no_thresholds():
    cfg = ObjectConfig.model_validate(_config(initial_level=50, capacity=100))
    assert resource_status(cfg.resources[0]) == HealthStatus.ok


def test_resource_status_degraded_at_or_below_reserve():
    cfg = ObjectConfig.model_validate(
        _config(capacity=100, initial_level=20, reserve_level=20)
    )
    assert resource_status(cfg.resources[0]) == HealthStatus.degraded


def test_resource_status_ok_when_no_reserve_level():
    """A flow-type resource (e.g. instantaneous solar output) can legitimately read 0."""
    cfg = ObjectConfig.model_validate(_config(capacity=100, initial_level=0))
    assert resource_status(cfg.resources[0]) == HealthStatus.ok


def test_resource_status_ok_when_level_unknown():
    cfg = ObjectConfig.model_validate(_config())  # initial_level omitted
    assert resource_status(cfg.resources[0]) == HealthStatus.ok


def test_object_status_is_worst_of_its_resources():
    data = _config(capacity=100, initial_level=50)
    data["resources"].append(
        {
            "id": "fuel",
            "kind": "fuel",
            "name": {"en": "Fuel", "uk": "Паливо"},
            "unit": "L",
            "capacity": 100,
            "initial_level": 5,
            "reserve_level": 10,
        }
    )
    cfg = ObjectConfig.model_validate(data)
    assert object_status(cfg) == HealthStatus.degraded


def test_demo_school_is_ok_at_rest():
    import json
    from pathlib import Path

    path = Path(__file__).resolve().parents[2] / "configs" / "objects" / "demo_school_a1.json"
    cfg = ObjectConfig.model_validate(json.loads(path.read_text(encoding="utf-8")))
    assert object_status(cfg) == HealthStatus.ok
