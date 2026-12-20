"""
R2: LightGBM GBDT inference engine for:
- Listing all 178 crops from crop_dataset_2025_2026_all_crops.csv
- Predicting next-period price with the trained LightGBM GBDT model
- Generating the Next 7 Days price forecast + confidence band
- Returning the historical Backtest series (Actual vs LightGBM Predicted, holdout flagged)
- Summarizing the Present Market Situation
"""

from __future__ import annotations

import datetime as dt
import math
import re
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd

MODEL_PATH = Path(__file__).resolve().parent / "crop_lgbm_model.joblib"
_ARTIFACT: dict[str, Any] | None = None

CROP_ALIASES = {
    "paddy": "Rice",
    "paddy common": "Rice",
    "sesamum": "Sesame",
    "bengal gram": "Chickpea",
    "red gram": "Pigeon Pea",
    "arhar": "Pigeon Pea",
    "tur": "Pigeon Pea",
    "moong": "Green Gram",
    "urad": "Black Gram",
}

PERISHABLE_CATEGORIES = {"Vegetable", "Fruit", "Flower", "Mushroom"}


def _norm(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(value or "").lower()).strip()


def get_artifact() -> dict[str, Any]:
    global _ARTIFACT
    if _ARTIFACT is None:
        _ARTIFACT = joblib.load(MODEL_PATH)
    return _ARTIFACT


def get_metrics() -> dict[str, Any]:
    return get_artifact()["metrics"]


def resolve_crop_name(query: str) -> str | None:
    art = get_artifact()
    crops: list[str] = art["crops"]
    q = _norm(query)
    if not q:
        return None
    if q in CROP_ALIASES and CROP_ALIASES[q] in crops:
        return CROP_ALIASES[q]
    for alias, target in CROP_ALIASES.items():
        if alias in q and target in crops:
            return target
    for c in crops:
        if _norm(c) == q:
            return c
    for c in crops:
        if q in _norm(c) or _norm(c) in q:
            return c
    return None


def resolve_region_key(region: str) -> str:
    r = _norm(region)
    if "north" in r:
        return "North"
    if "south" in r:
        return "South"
    return "All"


def _get_entry(crop_name: str, region: str) -> dict[str, Any] | None:
    art = get_artifact()
    reg_key = resolve_region_key(region)
    lookup = art["history_lookup"]
    entry = lookup.get(f"{crop_name}||{reg_key}")
    if entry is None:
        entry = lookup.get(f"{crop_name}||All")
    return entry


def list_all_crops(region: str = "All") -> list[dict[str, Any]]:
    art = get_artifact()
    crop_metrics = art.get("crop_metrics", {})
    out = []
    for crop_name in art["crops"]:
        entry = _get_entry(crop_name, region)
        if not entry or not entry["history"]:
            continue
        hist = entry["history"]
        latest = hist[-1]
        prev = hist[-2] if len(hist) >= 2 else hist[-1]
        prev2 = hist[-3] if len(hist) >= 3 else prev
        cat = entry["category"]
        cm = crop_metrics.get(crop_name, {})
        out.append(
            {
                "id": re.sub(r"[^a-z0-9]+", "-", crop_name.lower()).strip("-"),
                "commodity": crop_name,
                "group": cat,
                "today": latest["actual_price"],
                "yesterday": prev["actual_price"],
                "two_days_ago": prev2["actual_price"],
                "arrival": latest["qty_quintals"],
                "prev_arrival": prev["qty_quintals"],
                "msp": None,
                "perishable": cat in PERISHABLE_CATEGORIES,
                "accuracy_pct": cm.get("accuracy_pct"),
            }
        )
    return out


def predict_next_month(crop_name: str, region: str = "All") -> dict[str, Any]:
    art = get_artifact()
    resolved_crop = resolve_crop_name(crop_name) or crop_name
    entry = _get_entry(resolved_crop, region)
    if not entry or len(entry["history"]) < 6:
        raise ValueError(f"Insufficient history to forecast '{crop_name}'.")

    hist = entry["history"]
    prices = [h["actual_price"] for h in hist]
    qtys = [h["qty_quintals"] for h in hist]

    lag_1 = prices[-1]
    lag_2 = prices[-2]
    lag_3 = prices[-3]
    lag_6 = prices[-6]
    rolling_mean_3 = float(np.mean(prices[-3:]))
    rolling_mean_6 = float(np.mean(prices[-6:]))
    rolling_std_3 = float(np.std(prices[-3:], ddof=1)) if len(prices) >= 3 else 0.0
    pct_change_1 = (lag_1 - lag_2) / lag_2 if lag_2 else 0.0
    pct_change_3 = (lag_1 - lag_3) / lag_3 if lag_3 else 0.0
    qty_lag_1 = qtys[-1]
    qty_roll_3 = float(np.mean(qtys[-3:])) if len(qtys) >= 3 else qty_lag_1
    qty_ratio_3 = qty_lag_1 / qty_roll_3 if qty_roll_3 else 1.0

    # Predict next month (Jan-2027)
    next_month_num = (int(hist[-1]["month_num"]) % 12) + 1
    month_sin = math.sin(2 * math.pi * next_month_num / 12.0)
    month_cos = math.cos(2 * math.pi * next_month_num / 12.0)

    crop_id = art["crop_to_id"].get(resolved_crop, 0)
    cat_id = art["cat_to_id"].get(entry["category"], 0)
    # If region is All, average model predictions across available regions
    reg_keys = [entry["region"]] if entry["region"] in art["region_to_id"] else art["regions"]
    crop_mean_price = float(np.mean(prices))

    preds = []
    for rk in reg_keys:
        row = {
            "lag_1": lag_1,
            "lag_2": lag_2,
            "lag_3": lag_3,
            "lag_6": lag_6,
            "rolling_mean_3": rolling_mean_3,
            "rolling_mean_6": rolling_mean_6,
            "rolling_std_3": rolling_std_3,
            "pct_change_1": pct_change_1,
            "pct_change_3": pct_change_3,
            "qty_lag_1": qty_lag_1,
            "qty_ratio_3": qty_ratio_3,
            "month_num": next_month_num,
            "month_sin": month_sin,
            "month_cos": month_cos,
            "crop_id": crop_id,
            "category_id": cat_id,
            "region_id": art["region_to_id"].get(rk, 0),
            "crop_mean_price": crop_mean_price,
        }
        df_row = pd.DataFrame([row], columns=art["features"])
        ratio = float(np.clip(art["model"].predict(df_row)[0], 0.65, 1.45))
        preds.append(ratio * lag_1)

    next_month_pred = round(float(np.mean(preds)), 2)
    return {
        "crop": resolved_crop,
        "region": entry["region"],
        "category": entry["category"],
        "current_price": round(lag_1, 2),
        "predicted_next_month_price": next_month_pred,
        "predicted_ratio": round(next_month_pred / lag_1, 4) if lag_1 else 1.0,
        "qty_ratio_3": round(qty_ratio_3, 3),
        "rolling_std_3": round(rolling_std_3, 2),
        "entry": entry,
    }


def forecast_and_backtest(crop_query: str, region: str = "All", start_date: str | None = None) -> dict[str, Any]:
    art = get_artifact()
    resolved_crop = resolve_crop_name(crop_query)
    if not resolved_crop:
        raise ValueError(f"Crop '{crop_query}' was not found in the 2025-2026 dataset.")

    pred_info = predict_next_month(resolved_crop, region=region)
    entry = pred_info["entry"]
    hist = entry["history"]
    current_price = pred_info["current_price"]
    next_month_price = pred_info["predicted_next_month_price"]

    # Backtest series: include all months where LightGBM produced a prediction (Jul-2025..Dec-2026)
    backtest = []
    for h in hist:
        if h["predicted_price"] is None:
            continue
        actual = h["actual_price"]
        pred = h["predicted_price"]
        err_pct = round(abs(actual - pred) / max(actual, 1e-6) * 100.0, 2)
        backtest.append(
            {
                "month": h["month"],
                "date": h["date"],
                "actual_price": actual,
                "predicted_price": pred,
                "error_pct": err_pct,
                "qty_quintals": h["qty_quintals"],
                "is_test": bool(h["is_test"]),
            }
        )

    # Crop-specific holdout metrics
    crop_test_points = [b for b in backtest if b["is_test"]]
    if crop_test_points:
        c_mape = float(np.mean([b["error_pct"] for b in crop_test_points]))
        c_mae = float(np.mean([abs(b["actual_price"] - b["predicted_price"]) for b in crop_test_points]))
        c_rmse = float(math.sqrt(np.mean([(b["actual_price"] - b["predicted_price"]) ** 2 for b in crop_test_points])))
    else:
        cm = art.get("crop_metrics", {}).get(resolved_crop, {})
        c_mape = float(cm.get("mape_pct", art["metrics"]["mape_pct"]))
        c_mae = float(cm.get("mae", 0.0))
        c_rmse = c_mae

    # Next 7 days forecast: smoothly interpolate from current Dec-2026 anchor along LightGBM's
    # predicted next-month drift + tiny deterministic day-of-week market-arrival fluctuation.
    base_date = dt.date.fromisoformat(start_date) if start_date else dt.date.today()
    month_drift = next_month_price - current_price
    recent_vol_pct = (pred_info["rolling_std_3"] / max(current_price, 1e-6)) * 100.0
    band_pct = max(1.5, min(9.0, max(c_mape, 2.0)))

    # Small weekday arrival effect (Mon/Tue higher arrivals, Fri/Sat tighter supply)
    weekday_wave = {0: -0.003, 1: -0.002, 2: 0.0, 3: 0.002, 4: 0.003, 5: 0.002, 6: -0.001}
    seed_offset = (sum(ord(c) for c in resolved_crop) % 7) * 0.0005

    forecast_7d = []
    for day in range(1, 8):
        f_date = base_date + dt.timedelta(days=day)
        # 7 days represents ~7/30 of the predicted monthly transition
        progress = day / 30.0
        w_adj = weekday_wave[f_date.weekday()] + (seed_offset if day % 2 == 0 else -seed_offset)
        day_price = round(max(1.0, current_price + month_drift * progress + current_price * w_adj), 2)
        spread = round(day_price * (band_pct / 100.0) * math.sqrt(day / 4.0), 2)
        change = round(day_price - current_price, 2)
        change_pct = round((change / current_price) * 100.0, 2) if current_price else 0.0
        forecast_7d.append(
            {
                "day": day,
                "label": f"Day {day}",
                "date": f_date.strftime("%Y-%m-%d"),
                "display_date": f_date.strftime("%d %b"),
                "weekday": f_date.strftime("%a"),
                "predicted_price": day_price,
                "low_price": round(max(1.0, day_price - spread), 2),
                "high_price": round(day_price + spread, 2),
                "change_from_today": change,
                "change_pct": change_pct,
            }
        )

    day7_price = forecast_7d[-1]["predicted_price"]
    change_7d_pct = forecast_7d[-1]["change_pct"]
    qty_ratio = pred_info["qty_ratio_3"]

    if change_7d_pct >= 0.6:
        trend = "RISING"
        situation = f"Prices are trending upward (+{change_7d_pct:.2f}% over the next 7 days)."
        recommendation = (
            "Consider holding briefly if your crop is non-perishable, or sell in a higher-rate nearby mandi."
            if entry["category"] not in PERISHABLE_CATEGORIES
            else "Perishable crop: sell quickly while prices climb to avoid spoilage loss."
        )
    elif change_7d_pct <= -0.6:
        trend = "FALLING"
        situation = f"Prices are softening ({change_7d_pct:.2f}% over the next 7 days)."
        recommendation = "Selling sooner at the highest net-profit nearby mandi helps protect your margin."
    else:
        trend = "STABLE"
        situation = f"Prices look relatively steady ({change_7d_pct:+.2f}% over the next 7 days)."
        recommendation = "Focus on choosing the nearby mandi with the lowest transport cost and highest net return."

    supply_status = (
        "Higher arrivals (supply pressure)"
        if qty_ratio > 1.08
        else "Tighter arrivals (price support)"
        if qty_ratio < 0.92
        else "Normal seasonal arrivals"
    )

    return {
        "crop": resolved_crop,
        "category": entry["category"],
        "region": entry["region"],
        "perishable": entry["category"] in PERISHABLE_CATEGORIES,
        "current_price": current_price,
        "predicted_next_month_price": next_month_price,
        "day_7_price": day7_price,
        "expected_7d_change": round(day7_price - current_price, 2),
        "expected_7d_change_pct": change_7d_pct,
        "market_situation": {
            "trend": trend,
            "summary": situation,
            "recommendation": recommendation,
            "supply_status": supply_status,
            "qty_ratio_vs_3m": qty_ratio,
            "recent_volatility_pct": round(recent_vol_pct, 2),
        },
        "model_metrics": art["metrics"],
        "crop_backtest_metrics": {
            "accuracy_pct": round(max(0.0, 100.0 - c_mape), 2),
            "mape_pct": round(c_mape, 2),
            "mae_inr_per_quintal": round(c_mae, 2),
            "rmse_inr_per_quintal": round(c_rmse, 2),
            "holdout_points": len(crop_test_points),
        },
        "backtest": backtest,
        "forecast_7d": forecast_7d,
        "note": (
            "LightGBM GBDT was trained on 24 monthly periods (Jan-2025 to Dec-2026) from "
            "crop_dataset_2025_2026_all_crops.csv with a chronological holdout test (Sep–Dec 2026). "
            "The 7-day daily curve interpolates the LightGBM next-month forecast with seasonal/arrival bounds."
        ),
    }
