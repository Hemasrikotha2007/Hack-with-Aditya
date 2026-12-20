"""
R3: Live Data Pipeline, Weather Context & Price Alerts (MC-3)
- Daily automatic fetch from data.gov.in Agmarknet API (resource 9ef84268-d588-465a-a308-a864a43d0070)
  with full error handling and persistent fetch log (fetch_log.json).
- Live 7-day Weather & Spoilage Context from Open-Meteo (free, no API key).
- Persistent target price alerts (price_alerts.json) with WhatsApp / SMS links & Push payload.
- Data freshness calculation with automatic >48-hour stale warning.
"""

from __future__ import annotations

import datetime as dt
import json
import os
import re
import secrets
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

from lgbm_forecast import list_all_crops, resolve_crop_name
from mandi_advisor import resolve_location

ROOT = Path(__file__).resolve().parent
FETCH_LOG_PATH = ROOT / "fetch_log.json"
LIVE_PRICES_PATH = ROOT / "live_agmarknet_prices.json"
ALERTS_PATH = ROOT / "price_alerts.json"
DATASET_CSV_PATH = ROOT / "public" / "data" / "crop_dataset_2025_2026_all_crops.csv"

DATA_GOV_RESOURCE_ID = "9ef84268-d588-465a-a308-a864a43d0070"
DATA_GOV_BASE_URL = f"https://api.data.gov.in/resource/{DATA_GOV_RESOURCE_ID}"
MAX_FETCH_LOG_ENTRIES = 30
STALE_THRESHOLD_HOURS = 48.0

_WEATHER_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}
_WEATHER_CACHE_TTL_S = 300  # 5 minutes

WMO_CODES = {
    0: "Clear sky",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Foggy",
    48: "Depositing rime fog",
    51: "Light drizzle",
    53: "Moderate drizzle",
    55: "Dense drizzle",
    61: "Light rain",
    63: "Moderate rain",
    65: "Heavy rain",
    71: "Light snow",
    73: "Moderate snow",
    75: "Heavy snow",
    80: "Rain showers",
    81: "Moderate showers",
    82: "Heavy showers",
    95: "Thunderstorm",
    96: "Thunderstorm with hail",
    99: "Severe thunderstorm",
}


def _now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).astimezone().isoformat(timespec="seconds")


def _read_json(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def _write_json(path: Path, payload: Any) -> None:
    tmp_path = path.with_suffix(path.suffix + f".{os.getpid()}.{secrets.token_hex(3)}.tmp")
    tmp_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    os.replace(tmp_path, path)


def _redact_api_secret(text: Any, api_key: str = "") -> str:
    clean = re.sub(r"[\x00-\x1f\x7f]", " ", str(text or "")).strip()
    clean = re.sub(r"(api[-_]?key=)[^&\s]+", r"\1[REDACTED]", clean, flags=re.IGNORECASE)
    if api_key and len(api_key) >= 6 and api_key in clean:
        clean = clean.replace(api_key, "[REDACTED_SECRET]")
    return clean[:240]


def get_fetch_log() -> list[dict[str, Any]]:
    logs = _read_json(FETCH_LOG_PATH, [])
    return logs if isinstance(logs, list) else []


def _append_fetch_log(entry: dict[str, Any]) -> list[dict[str, Any]]:
    logs = get_fetch_log()
    logs.insert(0, entry)
    logs = logs[:MAX_FETCH_LOG_ENTRIES]
    _write_json(FETCH_LOG_PATH, logs)
    return logs


def get_live_prices() -> dict[str, Any]:
    data = _read_json(LIVE_PRICES_PATH, {"updated_at": None, "data_date": None, "records": []})
    return data if isinstance(data, dict) else {"updated_at": None, "data_date": None, "records": []}


def _refresh_env_key(var_name: str) -> str:
    """Re-read a key from .env so newly pasted API keys work without restarting Flask."""
    env_path = ROOT / ".env"
    if env_path.exists():
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if line.startswith(f"{var_name}="):
                val = line.split("=", 1)[1].strip().strip('"').strip("'")
                if val:
                    os.environ[var_name] = val
                    return val
    return os.environ.get(var_name, "").strip()


def fetch_agmarknet_daily(trigger: str = "manual", limit: int = 100) -> dict[str, Any]:
    """
    Fetch latest mandi prices from data.gov.in Agmarknet API with retry & clear error logging.
    When DATA_GOV_API_KEY is not yet configured in .env, honestly performs a local dataset sync
    (status: LOCAL_SYNC) so the daily pipeline and alert checks keep working cleanly.
    """
    api_key = _refresh_env_key("DATA_GOV_API_KEY")
    started_at = _now_iso()

    if not api_key:
        crops = list_all_crops(region="All")
        today_str = dt.date.today().isoformat()
        _write_json(
            LIVE_PRICES_PATH,
            {
                "updated_at": started_at,
                "data_date": today_str,
                "count": len(crops),
                "source_mode": "local_dataset",
                "records": [
                    {
                        "state": "All India",
                        "district": "Dataset",
                        "market": "2025-2026 Dataset",
                        "commodity": c["commodity"],
                        "variety": c["group"],
                        "arrival_date": today_str,
                        "min_price": None,
                        "max_price": None,
                        "modal_price": c["today"],
                    }
                    for c in crops
                ],
            },
        )
        entry = {
            "id": f"fetch_{int(time.time() * 1000)}",
            "timestamp": started_at,
            "trigger": trigger,
            "source": "Local 2025-2026 Dataset (fallback)",
            "status": "LOCAL_SYNC",
            "http_status": None,
            "records_fetched": len(crops),
            "data_date": today_str,
            "error": (
                f"Synced {len(crops)} crops from local dataset & checked alerts. "
                "Add free DATA_GOV_API_KEY to .env for live data.gov.in Agmarknet API."
            ),
        }
        _append_fetch_log(entry)
        triggered = evaluate_alerts()
        return {
            "ok": True,
            "log_entry": entry,
            "freshness": get_freshness(),
            "triggered_alerts": triggered["newly_triggered"],
        }

    params = urllib.parse.urlencode(
        {
            "api-key": api_key,
            "format": "json",
            "limit": str(limit),
        }
    )
    url = f"{DATA_GOV_BASE_URL}?{params}"
    last_err = None
    last_http = None

    for attempt in range(1, 3):
        try:
            req = urllib.request.Request(
                url,
                headers={"User-Agent": "CropBridgeAI-LivePipeline/1.0"},
            )
            with urllib.request.urlopen(req, timeout=15) as resp:
                last_http = resp.status
                raw = json.loads(resp.read().decode("utf-8"))

            records = raw.get("records")
            if not isinstance(records, list):
                raise ValueError("Unexpected API response format: missing 'records' list.")

            cleaned = []
            parsed_dates: list[tuple[dt.date, str]] = []
            for r in records:
                arrival_date = str(r.get("arrival_date", "")).strip()
                modal_raw = r.get("modal_price")
                try:
                    modal_price = float(modal_raw)
                except (TypeError, ValueError):
                    modal_price = None
                if arrival_date:
                    for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y"):
                        try:
                            parsed_dates.append((dt.datetime.strptime(arrival_date, fmt).date(), arrival_date))
                            break
                        except ValueError:
                            continue
                cleaned.append(
                    {
                        "state": str(r.get("state", "")).strip(),
                        "district": str(r.get("district", "")).strip(),
                        "market": str(r.get("market", "")).strip(),
                        "commodity": str(r.get("commodity", "")).strip(),
                        "variety": str(r.get("variety", "")).strip(),
                        "arrival_date": arrival_date,
                        "min_price": r.get("min_price"),
                        "max_price": r.get("max_price"),
                        "modal_price": modal_price,
                    }
                )
            latest_date = max(parsed_dates, key=lambda x: x[0])[1] if parsed_dates else None

            # Merge newly fetched records with previously saved live records (deduplicated, newest first)
            existing_live = get_live_prices()
            existing_records = existing_live.get("records", []) if existing_live.get("source_mode") != "local_dataset" else []
            seen_keys: set[tuple[str, str, str, str]] = set()
            merged_records: list[dict[str, Any]] = []
            for rec in cleaned + (existing_records if isinstance(existing_records, list) else []):
                key = (
                    str(rec.get("commodity", "")).strip().lower(),
                    str(rec.get("market", "")).strip().lower(),
                    str(rec.get("state", "")).strip().lower(),
                    str(rec.get("arrival_date", "")).strip(),
                )
                if not key[0] or key in seen_keys:
                    continue
                seen_keys.add(key)
                merged_records.append(rec)
            merged_records = merged_records[:200]

            _write_json(
                LIVE_PRICES_PATH,
                {
                    "updated_at": started_at,
                    "data_date": latest_date or dt.date.today().isoformat(),
                    "count": len(merged_records),
                    "latest_batch_count": len(cleaned),
                    "records": merged_records,
                },
            )

            entry = {
                "id": f"fetch_{int(time.time() * 1000)}",
                "timestamp": started_at,
                "trigger": trigger,
                "source": "data.gov.in Agmarknet API",
                "status": "SUCCESS",
                "http_status": last_http,
                "records_fetched": len(cleaned),
                "data_date": latest_date or dt.date.today().isoformat(),
                "error": None,
            }
            _append_fetch_log(entry)
            # Re-evaluate farmer alerts immediately after a successful fetch
            triggered = evaluate_alerts()
            return {
                "ok": True,
                "log_entry": entry,
                "freshness": get_freshness(),
                "triggered_alerts": triggered["newly_triggered"],
            }
        except urllib.error.HTTPError as exc:
            last_http = exc.code
            last_err = _redact_api_secret(f"HTTP {exc.code}: {exc.reason}", api_key)
            # Do not hammer upstream when rate-limited (429) or unauthorized (401/403)
            if exc.code in (401, 403, 429):
                break
        except Exception as exc:
            last_err = _redact_api_secret(exc, api_key)
        time.sleep(0.5)

    cached_live = get_live_prices()
    cached_records = cached_live.get("records", []) if cached_live.get("source_mode") != "local_dataset" else []
    friendly_err = (
        f"{last_err} — showing last verified live snapshot ({cached_live.get('data_date')}, {len(cached_records)} records)."
        if last_http == 429 and cached_records
        else (last_err or "Unknown error while fetching Agmarknet data.")
    )

    entry = {
        "id": f"fetch_{int(time.time() * 1000)}",
        "timestamp": started_at,
        "trigger": trigger,
        "source": "data.gov.in Agmarknet API",
        "status": "ERROR",
        "http_status": last_http,
        "records_fetched": 0,
        "data_date": cached_live.get("data_date") if cached_records else None,
        "error": friendly_err,
    }
    _append_fetch_log(entry)
    return {
        "ok": False,
        "log_entry": entry,
        "freshness": get_freshness(),
        "live_records": cached_records,
    }


def get_freshness(next_run_iso: str | None = None) -> dict[str, Any]:
    live = get_live_prices()
    source_label = "Dataset CSV"
    updated_at_iso = None
    data_date = "2026-12 (Monthly Dataset)"

    if live.get("updated_at"):
        updated_at_iso = live["updated_at"]
        data_date = live.get("data_date") or updated_at_iso[:10]
        source_label = (
            "Local 2025-2026 Dataset (Synced)"
            if live.get("source_mode") == "local_dataset"
            else "data.gov.in Live Agmarknet"
        )
    elif DATASET_CSV_PATH.exists():
        mtime = dt.datetime.fromtimestamp(
            DATASET_CSV_PATH.stat().st_mtime, tz=dt.datetime.now().astimezone().tzinfo
        )
        updated_at_iso = mtime.isoformat(timespec="seconds")
        data_date = mtime.strftime("%Y-%m-%d")

    now = dt.datetime.now().astimezone()
    age_hours = None
    if updated_at_iso:
        try:
            parsed = dt.datetime.fromisoformat(updated_at_iso)
            if parsed.tzinfo is None:
                parsed = parsed.replace(tzinfo=now.tzinfo)
            age_hours = round(max(0.0, (now - parsed).total_seconds() / 3600.0), 1)
        except Exception:
            age_hours = None

    # Also verify age against actual arrival_date in the live data so stale upstream feeds trigger >48h warning
    data_date_age_hours = None
    if data_date:
        for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y"):
            try:
                dd = dt.datetime.strptime(str(data_date).strip(), fmt).date()
                data_date_age_hours = round(max(0.0, (now.date() - dd).days * 24.0), 1)
                break
            except ValueError:
                continue

    effective_age = age_hours
    if data_date_age_hours is not None:
        effective_age = max(age_hours or 0.0, data_date_age_hours) if age_hours is not None else data_date_age_hours

    is_stale = effective_age is None or effective_age > STALE_THRESHOLD_HOURS
    warning = (
        f"Data is older than 48 hours ({effective_age:.1f}h old, date: {data_date}). Run a live fetch to refresh."
        if is_stale and effective_age is not None
        else "No timestamped live fetch found yet."
        if effective_age is None
        else None
    )

    return {
        "source": source_label,
        "data_date": data_date,
        "last_updated_at": updated_at_iso,
        "age_hours": age_hours,
        "stale_threshold_hours": STALE_THRESHOLD_HOURS,
        "is_stale": is_stale,
        "warning": warning,
        "has_api_key": bool(_refresh_env_key("DATA_GOV_API_KEY")),
        "next_scheduled_run": next_run_iso,
        "live_record_count": int(live.get("count", 0)) if live.get("updated_at") else 0,
    }


def fetch_weather(
    location_text: str = "Kakinada",
    lat: float | None = None,
    lon: float | None = None,
) -> dict[str, Any]:
    """Fetch real-time weather + 7-day forecast from Open-Meteo (free, no API key)."""
    resolved = resolve_location(location_text, lat=lat, lon=lon)
    rlat = round(float(resolved["lat"]), 4)
    rlon = round(float(resolved["lon"]), 4)
    cache_key = f"{rlat}:{rlon}"

    cached = _WEATHER_CACHE.get(cache_key)
    if cached and (time.time() - cached[0]) < _WEATHER_CACHE_TTL_S:
        return cached[1]

    params = urllib.parse.urlencode(
        {
            "latitude": rlat,
            "longitude": rlon,
            "current": "temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,weather_code",
            "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max",
            "forecast_days": 7,
            "timezone": "Asia/Kolkata",
        }
    )
    url = f"https://api.open-meteo.com/v1/forecast?{params}"
    req = urllib.request.Request(url, headers={"User-Agent": "CropBridgeAI-Weather/1.0"})
    with urllib.request.urlopen(req, timeout=8) as resp:
        data = json.loads(resp.read().decode("utf-8"))

    cur = data.get("current") or {}
    daily = data.get("daily") or {}
    times = daily.get("time") or []
    max_t = daily.get("temperature_2m_max") or []
    min_t = daily.get("temperature_2m_min") or []
    rain_sum = daily.get("precipitation_sum") or []
    rain_prob = daily.get("precipitation_probability_max") or []
    codes = daily.get("weather_code") or []

    days = []
    for i, d_str in enumerate(times):
        code = int(codes[i]) if i < len(codes) and codes[i] is not None else 0
        parsed_d = dt.date.fromisoformat(d_str)
        days.append(
            {
                "date": d_str,
                "label": parsed_d.strftime("%a, %d %b"),
                "temp_max": max_t[i] if i < len(max_t) else None,
                "temp_min": min_t[i] if i < len(min_t) else None,
                "rain_mm": rain_sum[i] if i < len(rain_sum) else 0.0,
                "rain_prob_pct": rain_prob[i] if i < len(rain_prob) else 0,
                "condition": WMO_CODES.get(code, "Clear"),
            }
        )

    total_rain_7d = round(sum(float(d["rain_mm"] or 0.0) for d in days), 1)
    max_temp_7d = max((float(d["temp_max"]) for d in days if d["temp_max"] is not None), default=30.0)
    rainy_days = sum(1 for d in days if float(d["rain_mm"] or 0.0) >= 2.0 or int(d["rain_prob_pct"] or 0) >= 50)

    if total_rain_7d >= 20.0 or rainy_days >= 3:
        risk_level = "HIGH_RAIN"
        advisory = (
            f"Heavy/frequent rain expected ({total_rain_7d} mm over 7 days). "
            "Cover harvested grain with tarpaulin, plan dry transport, and sell perishable crops early."
        )
    elif max_temp_7d >= 38.0:
        risk_level = "HEAT_SPOILAGE"
        advisory = (
            f"High heat forecast (up to {max_temp_7d:.1f}°C). "
            "Perishable vegetables/fruits face faster spoilage — prefer morning transport and timely sales."
        )
    else:
        risk_level = "FAVOURABLE"
        advisory = (
            f"Mostly favourable dry window ({total_rain_7d} mm rain expected in 7 days). "
            "Good conditions for harvest transport and comparing nearby mandis."
        )

    cur_code = int(cur.get("weather_code", 0) or 0)
    payload = {
        "location": resolved["label"],
        "lat": rlat,
        "lon": rlon,
        "fetched_at": _now_iso(),
        "current": {
            "temp_c": cur.get("temperature_2m"),
            "humidity_pct": cur.get("relative_humidity_2m"),
            "precipitation_mm": cur.get("precipitation", 0.0),
            "wind_kmh": cur.get("wind_speed_10m"),
            "condition": WMO_CODES.get(cur_code, "Clear"),
        },
        "summary": {
            "risk_level": risk_level,
            "total_rain_7d_mm": total_rain_7d,
            "rainy_days_count": rainy_days,
            "max_temp_7d_c": round(max_temp_7d, 1),
            "advisory": advisory,
        },
        "daily": days,
    }
    _WEATHER_CACHE[cache_key] = (time.time(), payload)
    return payload


def _get_latest_price_for_crop(crop_name: str) -> tuple[float | None, str]:
    resolved = resolve_crop_name(crop_name) or crop_name
    live = get_live_prices()
    # Prefer live data.gov.in price if present
    target_norm = resolved.lower()
    matching_live = [
        float(r["modal_price"])
        for r in live.get("records", [])
        if r.get("modal_price") is not None
        and target_norm in str(r.get("commodity", "")).lower()
    ]
    if matching_live:
        return round(sum(matching_live) / len(matching_live), 2), "data.gov.in Live"

    # Otherwise fall back to the latest Dec-2026 dataset price
    for item in list_all_crops(region="All"):
        if item["commodity"].lower() == target_norm:
            return float(item["today"]), "Dataset (Dec-2026)"
    return None, "Unavailable"


def _build_notification_links(alert: dict[str, Any], current_price: float) -> dict[str, str]:
    cond_word = "reached/exceeded" if alert["condition"] == "above" else "dropped to/below"
    message = (
        f"CropBridge AI Alert: {alert['crop']} price is now Rs.{current_price:,.2f}/q "
        f"({cond_word} your target of Rs.{alert['target_price']:,.2f}/q)."
    )
    clean_phone = re.sub(r"\D", "", str(alert.get("phone", "")))
    if len(clean_phone) == 10:
        clean_phone = "91" + clean_phone
    encoded_msg = urllib.parse.quote(message)
    wa_url = (
        f"https://wa.me/{clean_phone}?text={encoded_msg}"
        if clean_phone
        else f"https://wa.me/?text={encoded_msg}"
    )
    sms_url = f"sms:{clean_phone}?body={encoded_msg}" if clean_phone else f"sms:?body={encoded_msg}"
    return {
        "message": message,
        "whatsapp_url": wa_url,
        "sms_url": sms_url,
    }


def _mask_phone_number(phone: Any) -> str:
    digits = re.sub(r"\D", "", str(phone or ""))
    if not digits:
        return ""
    if len(digits) <= 4:
        return "*" * len(digits)
    return ("*" * (len(digits) - 4)) + digits[-4:]


def _mask_alert_contact(alert: dict[str, Any]) -> dict[str, Any]:
    """Return a copy of an alert with raw farmer phone numbers masked for FPO oversight."""
    copy_a = dict(alert)
    raw_phone = copy_a.get("phone", "")
    copy_a["phone"] = _mask_phone_number(raw_phone)
    if isinstance(copy_a.get("notification"), dict):
        notif = dict(copy_a["notification"])
        # Strip phone digits from wa.me/sms links for non-owner oversight views
        notif["whatsapp_url"] = re.sub(r"wa\.me/\d+", "wa.me/", str(notif.get("whatsapp_url", "")))
        notif["sms_url"] = re.sub(r"sms:\d+", "sms:", str(notif.get("sms_url", "")))
        copy_a["notification"] = notif
    return copy_a


def get_alert_by_id(alert_id: str) -> dict[str, Any] | None:
    for a in list_alerts():
        if a.get("id") == alert_id:
            return a
    return None


def alert_belongs_to(alert: dict[str, Any], user_id: str, user_email: str = "") -> bool:
    owner_id = str(alert.get("owner_id") or "").strip()
    if not owner_id:
        # Preserve legacy pre-R4 alerts under the demo farmer account so existing demo data stays visible
        return user_id == "user_demo_farmer" or user_email.strip().lower() == "farmer@cropbridge.in"
    return owner_id == user_id


def list_alerts(
    owner_id: str | None = None,
    owner_email: str = "",
    role: str = "admin",
    mask_contact: bool = False,
) -> list[dict[str, Any]]:
    alerts = _read_json(ALERTS_PATH, [])
    if not isinstance(alerts, list):
        return []
    role_norm = str(role or "admin").lower()
    if role_norm == "farmer" and owner_id:
        alerts = [a for a in alerts if alert_belongs_to(a, owner_id, owner_email)]
    if mask_contact:
        return [_mask_alert_contact(a) for a in alerts]
    return alerts


def create_alert(
    crop: str,
    target_price: float,
    condition: str = "above",
    phone: str = "",
    note: str = "",
    owner_id: str = "",
    owner_email: str = "",
) -> dict[str, Any]:
    resolved_crop = resolve_crop_name(crop) or crop.strip()
    if not resolved_crop:
        raise ValueError("Please select a crop.")
    if target_price <= 0 or target_price > 10_000_000:
        raise ValueError("Target price must be between Rs.1 and Rs.1,00,00,000.")
    clean_phone = re.sub(r"[^\d+]", "", str(phone or "").strip())[:15]
    if clean_phone and len(re.sub(r"\D", "", clean_phone)) < 10:
        raise ValueError("Please enter a valid 10-digit phone/WhatsApp number or leave it blank.")
    clean_note = re.sub(r"[\x00-\x1f\x7f]", "", str(note or "")).strip()[:200]
    clean_cond = "below" if str(condition).lower() == "below" else "above"
    current_price, source = _get_latest_price_for_crop(resolved_crop)

    alert = {
        "id": f"alert_{int(time.time() * 1000)}",
        "crop": resolved_crop,
        "target_price": round(float(target_price), 2),
        "condition": clean_cond,
        "phone": clean_phone,
        "note": clean_note,
        "owner_id": str(owner_id or "").strip(),
        "owner_email": str(owner_email or "").strip().lower(),
        "current_price": current_price,
        "price_source": source,
        "status": "ACTIVE",
        "created_at": _now_iso(),
        "triggered_at": None,
        "notification": None,
    }

    alerts = _read_json(ALERTS_PATH, [])
    if not isinstance(alerts, list):
        alerts = []
    alerts.insert(0, alert)
    _write_json(ALERTS_PATH, alerts)
    return alert


def delete_alert(alert_id: str) -> bool:
    alerts = list_alerts()
    remaining = [a for a in alerts if a.get("id") != alert_id]
    if len(remaining) == len(alerts):
        return False
    _write_json(ALERTS_PATH, remaining)
    return True


def mark_alert_sold(alert_id: str) -> dict[str, Any] | None:
    alerts = list_alerts()
    found = None
    for a in alerts:
        if a.get("id") == alert_id:
            a["status"] = "SOLD"
            a["sold_at"] = _now_iso()
            found = a
            break
    if not found:
        return None
    _write_json(ALERTS_PATH, alerts)
    return found


def evaluate_alerts(simulate_alert_id: str | None = None, simulate_price: float | None = None) -> dict[str, Any]:
    """Check all alerts against latest prices (or simulate a specific price for MC-3 demo)."""
    alerts = list_alerts()
    newly_triggered = []
    updated_alerts = []

    for a in alerts:
        cur_price, source = _get_latest_price_for_crop(a["crop"])
        if simulate_alert_id and a["id"] == simulate_alert_id and simulate_price is not None:
            cur_price = round(float(simulate_price), 2)
            source = "Demo Simulation"

        if cur_price is not None:
            a["current_price"] = cur_price
            a["price_source"] = source
            # Preserve already-SOLD alerts unless explicitly simulated for MC-3 demo
            if a.get("status") == "SOLD" and simulate_alert_id != a["id"]:
                updated_alerts.append(a)
                continue
            hit = (
                (a["condition"] == "above" and cur_price >= float(a["target_price"]))
                or (a["condition"] == "below" and cur_price <= float(a["target_price"]))
            )
            if hit:
                was_triggered = a.get("status") == "TRIGGERED"
                a["status"] = "TRIGGERED"
                a["triggered_at"] = a.get("triggered_at") or _now_iso()
                a["notification"] = _build_notification_links(a, cur_price)
                if not was_triggered or simulate_alert_id == a["id"]:
                    newly_triggered.append(a)
        updated_alerts.append(a)

    _write_json(ALERTS_PATH, updated_alerts)
    return {
        "alerts": updated_alerts,
        "newly_triggered": newly_triggered,
        "checked_at": _now_iso(),
    }
