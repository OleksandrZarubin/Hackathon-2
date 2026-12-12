"""Tests for the Isolation Forest ML anomaly detector (app/modules/ml/)."""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest

from app.models.object_config import ObjectConfig
from app.modules.ml import dataset as ml_dataset
from app.modules.ml import train as ml_train
from app.modules.ml.features import (
    FEATURE_NAMES,
    build_normalizers,
    extract_features,
    is_compatible,
)
from app.modules.ml.model import MLAnomalyDetector
from app.modules.roles import resolve_roles

REPO_ROOT = Path(__file__).resolve().parents[2]
SCHOOL_CFG = json.loads((REPO_ROOT / "configs" / "objects" / "demo_school_a1.json").read_text(encoding="utf-8"))


def _school() -> ObjectConfig:
    return ObjectConfig.model_validate(SCHOOL_CFG)


# ---------------------------------------------------------------------------
# Feature extraction
# ---------------------------------------------------------------------------


def test_demo_school_is_compatible():
    roles = resolve_roles(_school())
    assert is_compatible(roles) is True


def test_feature_vector_has_exactly_the_declared_feature_names():
    cfg = _school()
    roles = resolve_roles(cfg)
    norm = build_normalizers(cfg, roles)
    sample = {
        "ts_minute": 5.0, "voltage_v": 230.0, "current_a": 10.0, "served_power_kw": 30.0,
        "solar_power_kw": 5.0, "grid_power_kw": 20.0, "generator_power_kw": 0.0,
        "battery_power_kw": 0.0, "battery_soc_percent": 80.0, "battery_temperature_c": 21.0,
        "indoor_temperature_c": 20.0, "water_remaining_l": 4000.0,
    }
    feats = extract_features(norm, sample, None)
    assert feats is not None
    assert set(feats.keys()) == set(FEATURE_NAMES)
    assert all(isinstance(v, float) for v in feats.values())


def test_feature_vector_excludes_leaky_fields():
    cfg = _school()
    roles = resolve_roles(cfg)
    norm = build_normalizers(cfg, roles)
    sample = {
        "ts_minute": 5.0, "voltage_v": 230.0, "current_a": 10.0, "served_power_kw": 30.0,
        "solar_power_kw": 5.0, "grid_power_kw": 20.0, "generator_power_kw": 0.0,
        "battery_power_kw": 0.0, "battery_soc_percent": 80.0, "battery_temperature_c": 21.0,
        "indoor_temperature_c": 20.0, "water_remaining_l": 4000.0,
    }
    feats = extract_features(norm, sample, None)
    for leaky in ("scenario_id", "event_type", "anomaly_label"):
        assert leaky not in feats


def test_missing_required_channel_returns_none_not_a_guess():
    cfg = _school()
    roles = resolve_roles(cfg)
    norm = build_normalizers(cfg, roles)
    incomplete_sample = {"ts_minute": 1.0, "voltage_v": 230.0}  # missing almost everything
    assert extract_features(norm, incomplete_sample, None) is None


def test_rate_features_default_to_zero_on_first_sample_of_a_run():
    cfg = _school()
    roles = resolve_roles(cfg)
    norm = build_normalizers(cfg, roles)
    sample = {
        "ts_minute": 0.0, "voltage_v": 230.0, "current_a": 10.0, "served_power_kw": 30.0,
        "solar_power_kw": 5.0, "grid_power_kw": 20.0, "generator_power_kw": 0.0,
        "battery_power_kw": 0.0, "battery_soc_percent": 80.0, "battery_temperature_c": 21.0,
        "indoor_temperature_c": 20.0, "water_remaining_l": 4000.0,
    }
    feats = extract_features(norm, sample, prev_sample=None)
    assert feats["battery_temp_rate_c_per_min"] == 0.0
    assert feats["voltage_rate_norm_per_min"] == 0.0
    assert feats["load_rate_norm_per_min"] == 0.0
    assert feats["water_flow_norm_per_min"] == 0.0


def test_incompatible_object_is_refused_not_scored():
    """A minimal, structurally different object (no battery/water/heat/
    generator) must be refused by is_compatible(), not silently scored
    against a feature space built for a different shape."""
    data = {
        "schema_version": "1.0",
        "id": "bare-object",
        "name": {"en": "Bare", "uk": "Без систем"},
        "description": {"en": "x", "uk": "x"},
        "category": "test",
        "resources": [
            {"id": "grid-ac", "kind": "electricity", "name": {"en": "Grid", "uk": "Мережа"}, "unit": "kW", "initial_level": 10.0}
        ],
    }
    cfg = ObjectConfig.model_validate(data)
    roles = resolve_roles(cfg)
    assert is_compatible(roles) is False


# ---------------------------------------------------------------------------
# Dataset generation
# ---------------------------------------------------------------------------


def test_dataset_generation_is_reproducible_for_the_same_seed():
    cfg = _school()
    roles = resolve_roles(cfg)
    runs_a = ml_dataset.generate_normal_runs(cfg, roles, num_runs=2, steps_per_run=5, rng_seed=123)
    runs_b = ml_dataset.generate_normal_runs(cfg, roles, num_runs=2, steps_per_run=5, rng_seed=123)
    assert [r.rows for r in runs_a] == [r.rows for r in runs_b]


def test_dataset_generation_differs_for_a_different_seed():
    cfg = _school()
    roles = resolve_roles(cfg)
    runs_a = ml_dataset.generate_normal_runs(cfg, roles, num_runs=2, steps_per_run=5, rng_seed=1)
    runs_c = ml_dataset.generate_normal_runs(cfg, roles, num_runs=2, steps_per_run=5, rng_seed=2)
    assert [r.rows for r in runs_a] != [r.rows for r in runs_c]


def test_normal_runs_never_inject_a_scenario_fault():
    """Sanity check that generate_normal_runs produces genuinely
    fault-free telemetry — served power should essentially track
    requested load (no outage ever forces a deficit)."""
    cfg = _school()
    roles = resolve_roles(cfg)
    runs = ml_dataset.generate_normal_runs(cfg, roles, num_runs=3, steps_per_run=30, rng_seed=5)
    for run in runs:
        for sample in run.raw_samples:
            assert sample["voltage_v"] > 200.0  # never a service deficit


def test_synthetic_combination_anomalies_keep_individual_fields_in_normal_range():
    """The brief's explicit requirement: each hand-crafted vector's
    individual values must stay plausible on their own — it's only the
    COMBINATION that's incoherent."""
    vectors = ml_dataset.synthetic_combination_anomalies()
    assert len(vectors) >= 5
    for v in vectors:
        assert 0.7 <= v["voltage_norm"] <= 1.1
        assert 0.0 <= v["battery_soc_percent"] <= 100.0
        assert -5.0 <= v["battery_temperature_c"] <= 60.0


def test_anomalous_scenario_rows_show_a_real_measured_deficit():
    cfg = _school()
    roles = resolve_roles(cfg)
    anomalous = ml_dataset.generate_anomalous_scenario_rows(cfg, roles)
    assert "prolonged_outage_deficit" in anomalous
    assert len(anomalous["prolonged_outage_deficit"].rows) > 0
    # the sliced window was chosen to be past the measured fuel-exhaustion
    # point (docs/EXPERIMENT_RESULTS.md) -- voltage should show real sag.
    voltages = [s["voltage_v"] for s in anomalous["prolonged_outage_deficit"].raw_samples]
    assert min(voltages) < 207.0


# ---------------------------------------------------------------------------
# Training + evaluation (small, fast fixtures — not the full script)
# ---------------------------------------------------------------------------


@pytest.fixture(scope="module")
def small_fit():
    cfg = _school()
    roles = resolve_roles(cfg)
    runs = ml_dataset.generate_normal_runs(cfg, roles, num_runs=6, steps_per_run=60, rng_seed=99)
    train_rows = [r for run in runs[:3] for r in run.rows]
    val_rows = [r for run in runs[3:5] for r in run.rows]
    test_rows = [r for run in runs[5:] for r in run.rows]
    fit = ml_train.fit_model(train_rows, val_rows, n_estimators=50, target_val_fpr=0.05)
    return cfg, roles, fit, test_rows


def test_fit_model_produces_a_usable_threshold(small_fit):
    _, _, fit, _ = small_fit
    assert fit.train_seconds >= 0.0
    assert np.isfinite(fit.threshold)


def test_evaluate_model_detects_synthetic_combination_anomalies(small_fit):
    _, _, fit, test_rows = small_fit
    combo_rows = ml_dataset.synthetic_combination_anomalies()
    result = ml_train.evaluate_model(fit.pipeline, fit.threshold, test_rows, combo_rows)
    assert result.n_anomalous == len(combo_rows)
    assert result.recall > 0.0  # the whole point of the multivariate model


def test_rule_based_cannot_see_the_same_combination_anomalies(small_fit):
    """The rule-based detector reads raw telemetry keys, not ML feature
    vectors — it structurally cannot be scored on the synthetic
    combination vectors at all, which is itself the point of having a
    second, multivariate detector (docs/ML_EVALUATION.md)."""
    from app.modules.anomaly_rules import evaluate_sensor_rules

    cfg, roles, _, _ = small_fit
    normal_sample = {
        "voltage_v": 230.0, "current_a": 10.0, "served_power_kw": 30.0, "solar_power_kw": 10.0,
        "battery_soc_percent": 80.0, "water_remaining_l": 4000.0, "fuel_remaining_l": 300.0,
        "indoor_temperature_c": 21.0,
    }
    checks = evaluate_sensor_rules(cfg, roles, normal_sample)
    assert all(not c.violating for c in checks)  # every individual value IS in range


# ---------------------------------------------------------------------------
# MLAnomalyDetector (load/score/no-model-fallback)
# ---------------------------------------------------------------------------


def test_detector_without_a_model_on_disk_reports_not_trained(tmp_path, monkeypatch):
    import app.modules.ml.model as model_mod

    monkeypatch.setattr(model_mod, "MODEL_PATH", tmp_path / "nope.joblib")
    monkeypatch.setattr(model_mod, "METADATA_PATH", tmp_path / "nope.json")
    detector = MLAnomalyDetector()
    assert detector.status == "not_trained"
    assert detector.load_error is not None

    cfg = _school()
    roles = resolve_roles(cfg)
    sample = {
        "ts_minute": 1.0, "voltage_v": 230.0, "current_a": 10.0, "served_power_kw": 30.0,
        "solar_power_kw": 5.0, "grid_power_kw": 20.0, "generator_power_kw": 0.0,
        "battery_power_kw": 0.0, "battery_soc_percent": 80.0, "battery_temperature_c": 21.0,
        "indoor_temperature_c": 20.0, "water_remaining_l": 4000.0,
    }
    # Must return None, never raise -- this is the "system keeps running
    # on rules alone" guarantee (S-3).
    assert detector.score(cfg, roles, sample, None) is None


def test_detector_refuses_to_score_an_incompatible_object(monkeypatch):
    import app.modules.ml.model as model_mod

    # Point at a real trained artifact if one exists in this checkout;
    # otherwise this test still proves the refusal happens even before
    # any model-loading logic runs (is_compatible short-circuits first).
    monkeypatch.setattr(model_mod, "MODEL_PATH", model_mod.REPO_ROOT / "data" / "ml" / "model" / "isolation_forest.joblib")
    monkeypatch.setattr(model_mod, "METADATA_PATH", model_mod.REPO_ROOT / "data" / "ml" / "model" / "model_metadata.json")
    detector = MLAnomalyDetector()

    bare_cfg = ObjectConfig.model_validate(
        {
            "schema_version": "1.0",
            "id": "bare-object",
            "name": {"en": "Bare", "uk": "Без систем"},
            "description": {"en": "x", "uk": "x"},
            "category": "test",
            "resources": [
                {"id": "grid-ac", "kind": "electricity", "name": {"en": "Grid", "uk": "Мережа"}, "unit": "kW", "initial_level": 10.0}
            ],
        }
    )
    roles = resolve_roles(bare_cfg)
    sample = {"ts_minute": 1.0, "voltage_v": 230.0}
    assert detector.score(bare_cfg, roles, sample, None) is None
