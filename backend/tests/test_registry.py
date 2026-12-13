"""Unit tests for ObjectRegistry loading behavior."""
from __future__ import annotations

import json
import logging

import app.registry as registry_module
from app.registry import ObjectRegistry


def _write_object(path, object_id, name="Obj"):
    path.write_text(
        json.dumps(
            {
                "schema_version": "1.0",
                "id": object_id,
                "name": {"en": name, "uk": name},
                "description": {"en": name, "uk": name},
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
        ),
        encoding="utf-8",
    )


def _with_configs_dir(tmp_path, fn):
    original = registry_module.CONFIGS_DIR
    registry_module.CONFIGS_DIR = tmp_path
    try:
        fn()
    finally:
        registry_module.CONFIGS_DIR = original


def test_registry_loads_valid_configs(tmp_path):
    _write_object(tmp_path / "a.json", "obj-a")
    _write_object(tmp_path / "b.json", "obj-b")
    reg = ObjectRegistry()
    _with_configs_dir(tmp_path, reg.load)
    ids = {s.id for s in reg.list_summaries()}
    assert ids == {"obj-a", "obj-b"}


def test_registry_skips_invalid_json_and_logs(tmp_path, caplog):
    (tmp_path / "broken.json").write_text("{not valid json", encoding="utf-8")
    _write_object(tmp_path / "good.json", "obj-good")
    reg = ObjectRegistry()
    with caplog.at_level(logging.WARNING):
        _with_configs_dir(tmp_path, reg.load)
    ids = {s.id for s in reg.list_summaries()}
    assert ids == {"obj-good"}
    assert any("broken.json" in rec.message for rec in caplog.records)


def test_registry_skips_duplicate_object_id(tmp_path, caplog):
    _write_object(tmp_path / "a.json", "dup-id", name="First")
    _write_object(tmp_path / "b.json", "dup-id", name="Second")
    reg = ObjectRegistry()
    with caplog.at_level(logging.WARNING):
        _with_configs_dir(tmp_path, reg.load)
    summaries = reg.list_summaries()
    assert len(summaries) == 1
    assert summaries[0].name.en == "First"  # sorted filename order: a.json loads first
    assert any("duplicate object id" in rec.message for rec in caplog.records)
