#!/usr/bin/env python
"""Generate the synthetic telemetry dataset, train the Isolation Forest
anomaly detector, evaluate it honestly, and save the artifacts the live
backend loads at startup (`app/modules/ml/model.py`).

This is a standalone, reproducible step — NOT something the live API
calls on a request path (see `app/modules/ml/__init__.py`'s package
docstring for why: S-3/ADR-003, plus the brief's explicit "обучение —
отдельный воспроизводимый шаг" instruction). Run it once before the
first demo, and again any time `app/modules/ml/features.py` or this
script's hyperparameters change.

Usage (from `backend/`, with the venv active):

    .venv/Scripts/python scripts/train_anomaly_detector.py

Writes:
    data/ml/model/isolation_forest.joblib   — fitted sklearn Pipeline (small, committed to git)
    data/ml/model/model_metadata.json       — version, threshold, feature names, dataset info, eval metrics (committed)
    data/ml/datasets/*.csv                  — raw generated rows, ONLY with --save-dataset (gitignored — not committed)
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # backend/ on sys.path, for `import app...`

from app.models.object_config import ObjectConfig
from app.modules.ml import dataset as ml_dataset
from app.modules.ml import train as ml_train
from app.modules.ml.features import FEATURE_NAMES
from app.modules.ml.model import METADATA_PATH, MODEL_PATH
from app.modules.roles import resolve_roles

MODEL_VERSION = "b6-v1"
DEFAULT_OBJECT_CONFIG = REPO_ROOT / "configs" / "objects" / "demo_school_a1.json"


def _load_object_config(path: Path) -> ObjectConfig:
    return ObjectConfig.model_validate(json.loads(path.read_text(encoding="utf-8")))


def _split_runs(runs: list[ml_dataset.GeneratedRun], *, train_frac: float, val_frac: float):
    n = len(runs)
    n_train = int(n * train_frac)
    n_val = int(n * val_frac)
    train_runs = runs[:n_train]
    val_runs = runs[n_train : n_train + n_val]
    test_runs = runs[n_train + n_val :]
    return train_runs, val_runs, test_runs


def _flatten(runs: list[ml_dataset.GeneratedRun]) -> tuple[list[dict], list[dict]]:
    rows = [r for run in runs for r in run.rows]
    raw = [s for run in runs for s in run.raw_samples]
    return rows, raw


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--object-config", type=Path, default=DEFAULT_OBJECT_CONFIG)
    parser.add_argument("--num-runs", type=int, default=120)
    parser.add_argument("--steps-per-run", type=int, default=250)
    parser.add_argument("--rng-seed", type=int, default=20261213)
    parser.add_argument("--train-frac", type=float, default=0.7)
    parser.add_argument("--val-frac", type=float, default=0.15)  # remainder -> test
    parser.add_argument("--target-val-fpr", type=float, default=0.02)
    parser.add_argument("--save-dataset", action="store_true", help="also dump raw rows as CSV under data/ml/datasets/ (gitignored)")
    args = parser.parse_args()

    print(f"Loading object config: {args.object_config}")
    cfg = _load_object_config(args.object_config)
    roles = resolve_roles(cfg)

    print(f"Generating {args.num_runs} normal runs x {args.steps_per_run} steps (rng_seed={args.rng_seed})...")
    t0 = time.perf_counter()
    normal_runs = ml_dataset.generate_normal_runs(
        cfg, roles, num_runs=args.num_runs, steps_per_run=args.steps_per_run, rng_seed=args.rng_seed
    )
    gen_seconds = time.perf_counter() - t0
    total_rows = sum(len(r.rows) for r in normal_runs)
    print(f"  -> {total_rows} normal observations across {len(normal_runs)} runs in {gen_seconds:.2f}s")

    train_runs, val_runs, test_runs = _split_runs(normal_runs, train_frac=args.train_frac, val_frac=args.val_frac)
    train_rows, _train_raw = _flatten(train_runs)
    val_rows, _val_raw = _flatten(val_runs)
    test_rows, test_raw = _flatten(test_runs)
    print(f"  split by independent run: train={len(train_rows)} val={len(val_rows)} test={len(test_rows)}")

    print("Generating anomalous evaluation data (scenario faults + synthetic combinations)...")
    anomalous_sets = ml_dataset.generate_anomalous_scenario_rows(cfg, roles)
    for name, s in anomalous_sets.items():
        print(f"  scenario-fault '{name}': {len(s.rows)} rows")
    combo_rows = ml_dataset.synthetic_combination_anomalies()
    print(f"  synthetic combination vectors: {len(combo_rows)} rows")

    scenario_anom_rows = [row for s in anomalous_sets.values() for row in s.rows]
    scenario_anom_raw = [row for s in anomalous_sets.values() for row in s.raw_samples]
    all_anomalous_rows = scenario_anom_rows + combo_rows

    print(f"Training Isolation Forest (target_val_fpr={args.target_val_fpr})...")
    fit = ml_train.fit_model(train_rows, val_rows, target_val_fpr=args.target_val_fpr)
    print(f"  trained in {fit.train_seconds:.3f}s, threshold={fit.threshold:.4f}")

    print("Evaluating on held-out test split + anomalous evaluation data...")
    eval_result = ml_train.evaluate_model(fit.pipeline, fit.threshold, test_rows, all_anomalous_rows)
    print(f"  combined: precision={eval_result.precision:.3f} recall={eval_result.recall:.3f} f1={eval_result.f1:.3f} "
          f"fpr={eval_result.false_positive_rate:.3f} confusion={eval_result.confusion_matrix}")
    print(f"  inference: {eval_result.inference_seconds_per_sample * 1000:.4f} ms/sample")

    # Broken out separately per anomaly source — the combined number above
    # hides a real difference between "a scenario fault that also happens
    # to cross a sensor's normal_min/max" and "individually-normal values
    # in an abnormal combination" (the brief's explicit ask, section 6).
    eval_scenario_only = ml_train.evaluate_model(fit.pipeline, fit.threshold, test_rows, scenario_anom_rows)
    eval_combo_only = ml_train.evaluate_model(fit.pipeline, fit.threshold, test_rows, combo_rows)
    print(f"  scenario-fault only: recall={eval_scenario_only.recall:.3f} (n={eval_scenario_only.n_anomalous})")
    print(f"  synthetic combination only: recall={eval_combo_only.recall:.3f} (n={eval_combo_only.n_anomalous})")

    print("Evaluating the rule-based detector on the SAME real-telemetry rows (scenario-fault only, "
          "not the synthetic combination vectors — see docs/ML_EVALUATION.md) for comparison...")
    rule_eval = ml_train.evaluate_rule_based(cfg, roles, test_raw, scenario_anom_raw)
    print(f"  rule-based: precision={rule_eval.precision:.3f} recall={rule_eval.recall:.3f} f1={rule_eval.f1:.3f} "
          f"fpr={rule_eval.false_positive_rate:.3f} confusion={rule_eval.confusion_matrix}")

    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    import joblib

    joblib.dump(fit.pipeline, MODEL_PATH)

    metadata = {
        "version": MODEL_VERSION,
        "trained_at": datetime.now(UTC).isoformat(),
        "feature_names": list(FEATURE_NAMES),
        "threshold": fit.threshold,
        "training_dataset": {
            "object_config": cfg.id,
            "generator_rng_seed": args.rng_seed,
            "num_normal_runs": args.num_runs,
            "steps_per_run": args.steps_per_run,
            "n_train": len(train_rows),
            "n_val": len(val_rows),
            "n_test": len(test_rows),
            "n_scenario_anomalous": len(scenario_anom_rows),
            "n_synthetic_combination_anomalous": len(combo_rows),
            "split_method": "by independent run (train/val/test runs never share rows)",
            "generation_seconds": gen_seconds,
            "note": "All data is synthetic, produced by app/modules/digital_twin.py's physics "
            "engine and hand-written combination vectors — none of it is real industrial "
            "telemetry (see docs/ML_EVALUATION.md).",
        },
        "evaluation": {
            "isolation_forest": eval_result.as_dict(),
            "isolation_forest_scenario_fault_only": eval_scenario_only.as_dict(),
            "isolation_forest_synthetic_combination_only": eval_combo_only.as_dict(),
            "rule_based_comparison": {
                **rule_eval.as_dict(),
                "note": "Scored only against scenario-fault rows (real telemetry), not the "
                "synthetic combination vectors, which are not real sensor telemetry the "
                "rule-based detector could ever receive.",
            },
            "target_val_fpr": fit.target_val_fpr,
            "train_seconds": fit.train_seconds,
        },
    }
    METADATA_PATH.write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    print(f"Saved model -> {MODEL_PATH}")
    print(f"Saved metadata -> {METADATA_PATH}")

    if args.save_dataset:
        import csv

        out_dir = REPO_ROOT / "data" / "ml" / "datasets"
        out_dir.mkdir(parents=True, exist_ok=True)
        for name, rows in (("train", train_rows), ("val", val_rows), ("test", test_rows)):
            path = out_dir / f"{name}.csv"
            with path.open("w", newline="", encoding="utf-8") as f:
                writer = csv.DictWriter(f, fieldnames=list(FEATURE_NAMES))
                writer.writeheader()
                writer.writerows(rows)
            print(f"  wrote {path} ({len(rows)} rows)")


if __name__ == "__main__":
    main()
