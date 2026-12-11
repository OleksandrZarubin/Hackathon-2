"""Unit tests for Pydantic models — object config validation."""
from __future__ import annotations

import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.models.object_config import (
    Consumer,
    ConsumerDemand,
    Dependency,
    DependencyKind,
    Equipment,
    EquipmentType,
    LocalizedText,
    ObjectConfig,
    Priority,
    Resource,
    ResourceKind,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
CONFIGS_DIR = REPO_ROOT / "configs" / "objects"


# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------

def _minimal_config(**overrides) -> dict:
    base = {
        "schema_version": "1.0",
        "id": "test-obj",
        "name": {"en": "Test Object", "uk": "Тестовий об'єкт"},
        "description": {"en": "Desc", "uk": "Опис"},
        "category": "test",
        "resources": [
            {
                "id": "grid",
                "kind": "electricity",
                "name": {"en": "Grid", "uk": "Мережа"},
                "unit": "kW",
            }
        ],
    }
    base.update(overrides)
    return base


# ---------------------------------------------------------------------------
# happy paths
# ---------------------------------------------------------------------------

class TestMinimalConfig:
    def test_valid_minimal(self):
        cfg = ObjectConfig.model_validate(_minimal_config())
        assert cfg.id == "test-obj"

    def test_multiple_resources(self):
        data = _minimal_config()
        data["resources"].append({
            "id": "water",
            "kind": "water",
            "name": {"en": "Water", "uk": "Вода"},
            "unit": "L",
            "capacity": 1000,
            "initial_level": 800,
        })
        cfg = ObjectConfig.model_validate(data)
        assert len(cfg.resources) == 2


class TestDemoFixture:
    def test_demo_school_fixture_loads(self):
        path = CONFIGS_DIR / "demo_school_a1.json"
        assert path.exists(), "demo fixture not found"
        data = json.loads(path.read_text(encoding="utf-8"))
        cfg = ObjectConfig.model_validate(data)
        assert cfg.id == "school-a1"

    def test_demo_school_has_critical_consumers(self):
        path = CONFIGS_DIR / "demo_school_a1.json"
        data = json.loads(path.read_text(encoding="utf-8"))
        cfg = ObjectConfig.model_validate(data)
        critical = [c for c in cfg.consumers if c.priority == Priority.critical]
        assert len(critical) >= 1

    def test_demo_school_all_consumer_resources_exist(self):
        path = CONFIGS_DIR / "demo_school_a1.json"
        data = json.loads(path.read_text(encoding="utf-8"))
        cfg = ObjectConfig.model_validate(data)
        resource_ids = {r.id for r in cfg.resources}
        for c in cfg.consumers:
            for d in c.demands:
                assert d.resource in resource_ids, (
                    f"consumer '{c.id}' references unknown resource '{d.resource}'"
                )


# ---------------------------------------------------------------------------
# validation errors
# ---------------------------------------------------------------------------

class TestValidationErrors:
    def test_duplicate_resource_ids(self):
        data = _minimal_config()
        data["resources"].append(data["resources"][0].copy())
        with pytest.raises(ValidationError):
            ObjectConfig.model_validate(data)

    def test_initial_level_exceeds_capacity(self):
        data = _minimal_config()
        data["resources"] = [{
            "id": "tank",
            "kind": "water",
            "name": {"en": "Tank", "uk": "Бак"},
            "unit": "L",
            "capacity": 500,
            "initial_level": 600,
        }]
        with pytest.raises(ValidationError):
            ObjectConfig.model_validate(data)

    def test_critical_consumer_cannot_be_sheddable(self):
        data = _minimal_config()
        data["consumers"] = [{
            "id": "life-safety",
            "name": {"en": "Life safety", "uk": "Безпека"},
            "priority": "critical",
            "sheddable": True,
            "demands": [{"resource": "grid", "nominal": 2.0, "unit": "kW"}],
        }]
        with pytest.raises(ValidationError):
            ObjectConfig.model_validate(data)

    def test_equipment_references_unknown_resource(self):
        data = _minimal_config()
        data["equipment"] = [{
            "id": "pump",
            "type": "pump",
            "name": {"en": "Pump", "uk": "Насос"},
            "resource": "nonexistent",
        }]
        with pytest.raises(ValidationError):
            ObjectConfig.model_validate(data)

    def test_dependency_self_loop(self):
        data = _minimal_config()
        data["dependencies"] = [{
            "id": "loop",
            "kind": "requires",
            "source": "grid",
            "target": "grid",
        }]
        with pytest.raises(ValidationError):
            ObjectConfig.model_validate(data)

    def test_sensor_inverted_range(self):
        data = _minimal_config()
        data["sensors"] = [{
            "id": "s1",
            "quantity": "electricity.voltage",
            "unit": "V",
            "source": "grid",
            "normal_min": 300,
            "normal_max": 200,
        }]
        with pytest.raises(ValidationError):
            ObjectConfig.model_validate(data)

    def test_id_slug_format(self):
        data = _minimal_config(id="Invalid ID!")
        with pytest.raises(ValidationError):
            ObjectConfig.model_validate(data)

    def test_duplicate_entity_ids_across_namespaces(self):
        """Resource and equipment cannot share an id (unified entity namespace)."""
        data = _minimal_config()
        data["equipment"] = [{
            "id": "grid",   # same as resource id
            "type": "load",
            "name": {"en": "Load", "uk": "Навантаження"},
        }]
        with pytest.raises(ValidationError):
            ObjectConfig.model_validate(data)
