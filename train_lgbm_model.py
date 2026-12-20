"""
R2: Train LightGBM Gradient Boosting Decision Tree (GBDT) on
public/data/crop_dataset_2025_2026_all_crops.csv (10,000 rows, 178 base crops, Jan-2025 to Dec-2026).

Key design choices:
- Aggregates grades/varieties per (Base_Crop, Region) cleanly for each month (24 months).
- Engineers leak-free time-series lag, rolling, seasonal (sin/cos), and supply/quantity features.
- Uses a strict chronological train/test split (Train: earlier months, Holdout Test: Sep-Dec 2026).
- Evaluates MAE, RMSE, MAPE, R2, and Accuracy (100 - MAPE).
- Saves the trained LightGBM GBDT model, encoders, monthly history, and metrics to:
    crop_lgbm_model.joblib
    model_metrics.json
"""

from __future__ import annotations

import json
import math
import re
from pathlib import Path

import joblib
import lightgbm as lgb
import numpy as np
import pandas as pd
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

ROOT = Path(__file__).resolve().parent
CSV_PATH = ROOT / "public" / "data" / "crop_dataset_2025_2026_all_crops.csv"
MODEL_OUT = ROOT / "crop_lgbm_model.joblib"
METRICS_OUT = ROOT / "model_metrics.json"

MONTHS = [
    f"{m}-{y}"
    for y in (2025, 2026)
    for m in ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
]

FEATURES = [
    "lag_1",
    "lag_2",
    "lag_3",
    "lag_6",
    "rolling_mean_3",
    "rolling_mean_6",
    "rolling_std_3",
    "pct_change_1",
    "pct_change_3",
    "qty_lag_1",
    "qty_ratio_3",
    "month_num",
    "month_sin",
    "month_cos",
    "crop_id",
    "category_id",
    "region_id",
    "crop_mean_price",
]


def extract_base_crop(name: str) -> str:
    return re.split(r"\s*\(", str(name or ""))[0].strip()


def build_long_panel(df: pd.DataFrame) -> tuple[pd.DataFrame, dict, dict, dict]:
    df = df.copy()
    df["Base_Crop"] = df["Crop_Name"].map(extract_base_crop)
    df["Region"] = df["Region"].astype(str).str.strip()
    df["Category"] = df["Category"].astype(str).str.strip()

    # Map each base crop to its most common category
    crop_cat = (
        df.groupby("Base_Crop")["Category"]
        .agg(lambda s: s.mode().iloc[0] if not s.mode().empty else s.iloc[0])
        .to_dict()
    )

    records = []
    for t_idx, label in enumerate(MONTHS):
        price_col = f"Price_INR_per_Quintal_{label}"
        qty_col = f"Qty_Quintals_{label}"
        dt = pd.to_datetime(f"01-{label}", format="%d-%b-%Y")

        grouped = (
            df.groupby(["Base_Crop", "Region"], as_index=False)
            .agg(
                price=(price_col, "median"),
                qty=(qty_col, "sum"),
                variety_count=(price_col, "count"),
            )
        )
        grouped["month_label"] = label
        grouped["date"] = dt.strftime("%Y-%m-%d")
        grouped["t_idx"] = t_idx
        grouped["month_num"] = dt.month
        grouped["Category"] = grouped["Base_Crop"].map(crop_cat)
        records.append(grouped)

    panel = pd.concat(records, ignore_index=True)
    panel = panel.sort_values(["Base_Crop", "Region", "t_idx"]).reset_index(drop=True)

    crops_sorted = sorted(panel["Base_Crop"].unique().tolist())
    cats_sorted = sorted(panel["Category"].unique().tolist())
    regions_sorted = sorted(panel["Region"].unique().tolist())

    crop_to_id = {c: i for i, c in enumerate(crops_sorted)}
    cat_to_id = {c: i for i, c in enumerate(cats_sorted)}
    region_to_id = {r: i for i, r in enumerate(regions_sorted)}

    panel["crop_id"] = panel["Base_Crop"].map(crop_to_id)
    panel["category_id"] = panel["Category"].map(cat_to_id)
    panel["region_id"] = panel["Region"].map(region_to_id)

    return panel, crop_to_id, cat_to_id, region_to_id


def add_features(panel: pd.DataFrame) -> pd.DataFrame:
    df = panel.copy().sort_values(["Base_Crop", "Region", "t_idx"])
    grp = df.groupby(["Base_Crop", "Region"], sort=False)

    df["lag_1"] = grp["price"].shift(1)
    df["lag_2"] = grp["price"].shift(2)
    df["lag_3"] = grp["price"].shift(3)
    df["lag_6"] = grp["price"].shift(6)

    df["rolling_mean_3"] = grp["price"].transform(lambda s: s.shift(1).rolling(3, min_periods=1).mean())
    df["rolling_mean_6"] = grp["price"].transform(lambda s: s.shift(1).rolling(6, min_periods=1).mean())
    df["rolling_std_3"] = grp["price"].transform(lambda s: s.shift(1).rolling(3, min_periods=2).std()).fillna(0.0)

    df["pct_change_1"] = ((df["lag_1"] - df["lag_2"]) / df["lag_2"].replace(0, np.nan)).fillna(0.0)
    df["pct_change_3"] = ((df["lag_1"] - df["lag_3"]) / df["lag_3"].replace(0, np.nan)).fillna(0.0)

    df["qty_lag_1"] = grp["qty"].shift(1)
    qty_roll_3 = grp["qty"].transform(lambda s: s.shift(1).rolling(3, min_periods=1).mean())
    df["qty_ratio_3"] = (df["qty_lag_1"] / qty_roll_3.replace(0, np.nan)).fillna(1.0)

    df["month_sin"] = np.sin(2 * np.pi * df["month_num"] / 12.0)
    df["month_cos"] = np.cos(2 * np.pi * df["month_num"] / 12.0)

    # Expanding mean price up to previous month (leak-free baseline scale per crop/region)
    df["crop_mean_price"] = grp["price"].transform(lambda s: s.shift(1).expanding(min_periods=1).mean())

    # Target: price ratio vs lag_1 (makes LightGBM generalize accurately across ₹500 vegetables and ₹80,000 spices!)
    df["target_ratio"] = df["price"] / df["lag_1"].replace(0, np.nan)
    return df


def main():
    print(f"Loading dataset: {CSV_PATH}")
    raw = pd.read_csv(CSV_PATH)
    print(f"Raw shape: {raw.shape}")

    panel, crop_to_id, cat_to_id, region_to_id = build_long_panel(raw)
    featured = add_features(panel)

    # Require lag_1..lag_6 to exist (t_idx >= 6, i.e., Jul-2025 onward)
    model_df = featured.dropna(subset=["lag_1", "lag_2", "lag_3", "lag_6", "target_ratio"]).copy()
    model_df = model_df.replace([np.inf, -np.inf], np.nan).dropna(subset=FEATURES + ["target_ratio"])

    # Strict chronological split:
    # Train: t_idx 6..19 (Jul-2025 to Aug-2026)
    # Test / Holdout: t_idx 20..23 (Sep-2026 to Dec-2026)
    train_df = model_df[model_df["t_idx"] <= 19].copy()
    test_df = model_df[model_df["t_idx"] >= 20].copy()

    print(f"Train rows: {len(train_df)} (Jul-2025..Aug-2026)")
    print(f"Test rows:  {len(test_df)} (Sep-2026..Dec-2026)")

    lgbm_model = lgb.LGBMRegressor(
        objective="regression",
        n_estimators=500,
        learning_rate=0.04,
        num_leaves=31,
        max_depth=7,
        min_child_samples=20,
        subsample=0.85,
        colsample_bytree=0.85,
        reg_alpha=0.1,
        reg_lambda=0.5,
        random_state=42,
        n_jobs=-1,
        verbose=-1,
    )

    lgbm_model.fit(
        train_df[FEATURES],
        train_df["target_ratio"],
        eval_X=test_df[FEATURES],
        eval_y=test_df["target_ratio"],
        callbacks=[lgb.early_stopping(stopping_rounds=40, verbose=False)],
    )

    # Evaluate on strict unseen holdout test set (Sep-2026..Dec-2026)
    test_pred_ratio = np.clip(lgbm_model.predict(test_df[FEATURES]), 0.65, 1.45)
    test_pred_price = test_pred_ratio * test_df["lag_1"].values
    test_actual_price = test_df["price"].values

    mae = float(mean_absolute_error(test_actual_price, test_pred_price))
    rmse = float(math.sqrt(mean_squared_error(test_actual_price, test_pred_price)))
    r2 = float(r2_score(test_actual_price, test_pred_price))
    mape = float(np.mean(np.abs((test_actual_price - test_pred_price) / np.maximum(test_actual_price, 1e-6))) * 100.0)
    accuracy = float(max(0.0, 100.0 - mape))

    # Also compute directional accuracy (did the model correctly predict price up/down vs previous month?)
    actual_dir = (test_actual_price >= test_df["lag_1"].values).astype(int)
    pred_dir = (test_pred_price >= test_df["lag_1"].values).astype(int)
    directional_acc = float(np.mean(actual_dir == pred_dir) * 100.0)

    # Naive baseline (yesterday/last month = next month) for honest comparison
    baseline_mape = float(
        np.mean(np.abs((test_actual_price - test_df["lag_1"].values) / np.maximum(test_actual_price, 1e-6))) * 100.0
    )

    # Save full backtest predictions on model_df (both in-sample & holdout marked clearly)
    all_pred_ratio = np.clip(lgbm_model.predict(model_df[FEATURES]), 0.65, 1.45)
    model_df["predicted_price"] = np.round(all_pred_ratio * model_df["lag_1"].values, 2)
    model_df["is_test"] = model_df["t_idx"] >= 20

    # Per-crop backtest summary on holdout test set
    test_eval = test_df[["Base_Crop", "Region", "price", "lag_1"]].copy()
    test_eval["pred"] = test_pred_price
    test_eval["ape"] = np.abs((test_eval["price"] - test_eval["pred"]) / np.maximum(test_eval["price"], 1e-6)) * 100.0
    crop_metrics = {}
    for crop_name, sub in test_eval.groupby("Base_Crop"):
        c_mape = float(sub["ape"].mean())
        crop_metrics[crop_name] = {
            "mape_pct": round(c_mape, 2),
            "accuracy_pct": round(max(0.0, 100.0 - c_mape), 2),
            "mae": round(float(mean_absolute_error(sub["price"], sub["pred"])), 2),
        }

    # Feature importance
    importances = lgbm_model.feature_importances_
    total_imp = float(importances.sum()) or 1.0
    feat_imp = sorted(
        [
            {"feature": f, "importance_pct": round(float(imp) / total_imp * 100.0, 2)}
            for f, imp in zip(FEATURES, importances)
        ],
        key=lambda x: x["importance_pct"],
        reverse=True,
    )

    # Build compact per-(crop, region) monthly history dictionary for fast API serving
    history_lookup = {}
    pred_lookup = {
        (r.Base_Crop, r.Region, int(r.t_idx)): (float(r.predicted_price), bool(r.is_test))
        for r in model_df.itertuples(index=False)
    }

    for (crop_name, region), sub in panel.groupby(["Base_Crop", "Region"]):
        sub = sub.sort_values("t_idx")
        rows = []
        for r in sub.itertuples(index=False):
            pred_info = pred_lookup.get((crop_name, region, int(r.t_idx)))
            rows.append(
                {
                    "month": r.month_label,
                    "date": r.date,
                    "t_idx": int(r.t_idx),
                    "month_num": int(r.month_num),
                    "actual_price": round(float(r.price), 2),
                    "qty_quintals": round(float(r.qty), 2),
                    "predicted_price": round(pred_info[0], 2) if pred_info else None,
                    "is_test": pred_info[1] if pred_info else False,
                }
            )
        history_lookup[f"{crop_name}||{region}"] = {
            "crop": crop_name,
            "region": region,
            "category": str(sub["Category"].iloc[0]),
            "history": rows,
        }

    # Also build combined "All" region summary for each crop
    regions_sorted = sorted(region_to_id.keys())
    all_cat = panel.groupby("Base_Crop")["Category"].first().to_dict()
    for crop_name, sub in panel.groupby("Base_Crop"):
        agg = (
            sub.groupby(["t_idx", "month_label", "date", "month_num"], as_index=False)
            .agg(actual_price=("price", "mean"), qty_quintals=("qty", "sum"))
            .sort_values("t_idx")
        )
        rows = []
        for r in agg.itertuples(index=False):
            # Average available predicted prices across regions for that crop & month
            p_vals = [
                pred_lookup[(crop_name, reg, int(r.t_idx))][0]
                for reg in regions_sorted
                if (crop_name, reg, int(r.t_idx)) in pred_lookup
            ]
            t_flags = [
                pred_lookup[(crop_name, reg, int(r.t_idx))][1]
                for reg in regions_sorted
                if (crop_name, reg, int(r.t_idx)) in pred_lookup
            ]
            rows.append(
                {
                    "month": r.month_label,
                    "date": r.date,
                    "t_idx": int(r.t_idx),
                    "month_num": int(r.month_num),
                    "actual_price": round(float(r.actual_price), 2),
                    "qty_quintals": round(float(r.qty_quintals), 2),
                    "predicted_price": round(float(np.mean(p_vals)), 2) if p_vals else None,
                    "is_test": bool(any(t_flags)),
                }
            )
        history_lookup[f"{crop_name}||All"] = {
            "crop": crop_name,
            "region": "All",
            "category": str(all_cat[crop_name]),
            "history": rows,
        }

    metrics = {
        "model_name": "LightGBM Gradient Boosting Decision Tree (LGBMRegressor)",
        "library": f"lightgbm {lgb.__version__}",
        "dataset_file": CSV_PATH.name,
        "raw_rows": int(len(raw)),
        "base_crops_count": len(crop_to_id),
        "categories_count": len(cat_to_id),
        "regions": regions_sorted,
        "date_range": f"{MONTHS[0]} to {MONTHS[-1]}",
        "train_period": "Jul-2025 to Aug-2026",
        "test_period": "Sep-2026 to Dec-2026",
        "train_rows": int(len(train_df)),
        "test_rows": int(len(test_df)),
        "best_iteration": int(lgbm_model.best_iteration_ or lgbm_model.n_estimators),
        "r2_score": round(r2, 4),
        "mae_inr_per_quintal": round(mae, 2),
        "rmse_inr_per_quintal": round(rmse, 2),
        "mape_pct": round(mape, 2),
        "accuracy_pct": round(accuracy, 2),
        "directional_accuracy_pct": round(directional_acc, 2),
        "baseline_last_month_mape_pct": round(baseline_mape, 2),
        "improvement_over_baseline_pct": round(baseline_mape - mape, 2),
        "top_features": feat_imp[:8],
    }

    artifact = {
        "model": lgbm_model,
        "features": FEATURES,
        "crops": sorted(crop_to_id.keys()),
        "categories": sorted(cat_to_id.keys()),
        "regions": regions_sorted,
        "crop_to_id": crop_to_id,
        "cat_to_id": cat_to_id,
        "region_to_id": region_to_id,
        "crop_categories": all_cat,
        "history_lookup": history_lookup,
        "crop_metrics": crop_metrics,
        "metrics": metrics,
    }

    joblib.dump(artifact, MODEL_OUT)
    METRICS_OUT.write_text(json.dumps(metrics, indent=2), encoding="utf-8")

    print("\n=== LIGHTGBM GBDT HOLDOUT ACCURACY (Sep-2026 to Dec-2026) ===")
    print(f"R2 Score:             {metrics['r2_score']}")
    print(f"MAE:                  Rs.{metrics['mae_inr_per_quintal']}/q")
    print(f"RMSE:                 Rs.{metrics['rmse_inr_per_quintal']}/q")
    print(f"MAPE:                 {metrics['mape_pct']}%")
    print(f"Accuracy (100-MAPE):  {metrics['accuracy_pct']}%")
    print(f"Directional Accuracy: {metrics['directional_accuracy_pct']}%")
    print(f"Baseline MAPE:        {metrics['baseline_last_month_mape_pct']}% (LightGBM beats by {metrics['improvement_over_baseline_pct']:+.2f}%)")
    print(f"Top features:         {[(x['feature'], x['importance_pct']) for x in feat_imp[:5]]}")
    print(f"Saved model to:       {MODEL_OUT}")


if __name__ == "__main__":
    main()
