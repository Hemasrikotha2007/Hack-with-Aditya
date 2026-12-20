"""
Role-specific backend helpers (strictly additive — does not change existing Farmer R1-R5 logic):
- 3-times-a-day notification slot manager (Morning 08:00, Afternoon 14:00, Night 20:00)
- Persisted platform features / updates store for Admin role (platform_features.json)
"""

from __future__ import annotations

import datetime as dt
import json
import os
import secrets
import threading
import time
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent
FEATURES_PATH = ROOT / "platform_features.json"
NOTIF_SLOTS_PATH = ROOT / "notification_slots.json"
_LOCK = threading.Lock()

DAILY_SLOTS = [
    {"id": "morning", "label": "Morning", "hour": 8, "start": 0, "end": 11},
    {"id": "afternoon", "label": "Afternoon", "hour": 14, "start": 12, "end": 17},
    {"id": "night", "label": "Night", "hour": 20, "start": 18, "end": 23},
]

DEFAULT_FEATURES = [
    {
        "id": "feat_r1_advisor",
        "title": "R1: Mandi Sell-or-Hold Advisor",
        "description": "Compares 5 nearest real APMC mandis with fuel/transport, commission, invoices, and India map tracing.",
        "status": "LIVE",
        "enabled": True,
        "updated_at": "2026-12-20T08:00:00+05:30",
    },
    {
        "id": "feat_r2_forecast",
        "title": "R2: LightGBM 7-Day Forecast & Backtest",
        "description": "178 crops trained on 2 years of data (97.56% accuracy, MAPE 2.44%, Low/Expected/High intervals).",
        "status": "LIVE",
        "enabled": True,
        "updated_at": "2026-12-20T08:00:00+05:30",
    },
    {
        "id": "feat_r3_pipeline",
        "title": "R3: Live Data Pipeline & 3x/Day Alerts",
        "description": "data.gov.in Agmarknet sync, Open-Meteo weather, >48h stale warning, Morning/Afternoon/Night alerts.",
        "status": "LIVE",
        "enabled": True,
        "updated_at": "2026-12-20T08:00:00+05:30",
    },
    {
        "id": "feat_r4_security",
        "title": "R4: RBAC, JWT, Rate Limits & Audit Log",
        "description": "bcrypt hashing, role-scoped APIs (403), rate limiting (429), JWT revocation, Unique Farmer IDs.",
        "status": "LIVE",
        "enabled": True,
        "updated_at": "2026-12-20T08:00:00+05:30",
    },
    {
        "id": "feat_r5_i18n_voice",
        "title": "R5: EN/TE/HI Translations, Voice TTS & STT",
        "description": "Full English/Telugu/Hindi UI, localized market names, fluent gTTS voice output, mic input & onboarding.",
        "status": "LIVE",
        "enabled": True,
        "updated_at": "2026-12-20T08:00:00+05:30",
    },
]

VALID_STATUSES = {"LIVE", "BETA", "PLANNED", "MAINTENANCE"}


def _now_local() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc).astimezone()


def _now_iso() -> str:
    return _now_local().isoformat(timespec="seconds")


def _read_json(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def _write_json_atomic(path: Path, payload: Any) -> None:
    tmp = path.with_suffix(path.suffix + f".{os.getpid()}.{secrets.token_hex(3)}.tmp")
    tmp.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    os.replace(tmp, path)


def get_current_slot(now: dt.datetime | None = None) -> dict[str, Any]:
    cur = now or _now_local()
    hr = cur.hour
    for slot in DAILY_SLOTS:
        if slot["start"] <= hr <= slot["end"]:
            return {
                "date": cur.date().isoformat(),
                "slot": slot["id"],
                "label": slot["label"],
                "slot_key": f"{cur.date().isoformat()}:{slot['id']}",
            }
    return {
        "date": cur.date().isoformat(),
        "slot": "morning",
        "label": "Morning",
        "slot_key": f"{cur.date().isoformat()}:morning",
    }


def get_notification_schedule_status() -> dict[str, Any]:
    cur = get_current_slot()
    with _LOCK:
        log = _read_json(NOTIF_SLOTS_PATH, {})
        if not isinstance(log, dict):
            log = {}
    today_sent = log.get(cur["date"], [])
    if not isinstance(today_sent, list):
        today_sent = []
    return {
        "max_per_day": 3,
        "times": ["08:00 AM (Morning)", "02:00 PM (Afternoon)", "08:00 PM (Night)"],
        "current_slot": cur["slot"],
        "current_label": cur["label"],
        "slot_key": cur["slot_key"],
        "sent_today": today_sent,
        "remaining_today": max(0, 3 - len(today_sent)),
        "current_slot_sent": cur["slot"] in today_sent,
    }


def try_consume_notification_slot(slot_override: str | None = None) -> tuple[bool, dict[str, Any]]:
    """Allow scheduled notification dispatch ONLY once per slot (max 3/day: morning, afternoon, night)."""
    cur = get_current_slot()
    slot_id = slot_override if slot_override in {"morning", "afternoon", "night"} else cur["slot"]
    today_key = cur["date"]
    with _LOCK:
        log = _read_json(NOTIF_SLOTS_PATH, {})
        if not isinstance(log, dict):
            log = {}
        today_sent = log.get(today_key, [])
        if not isinstance(today_sent, list):
            today_sent = []
        if slot_id in today_sent or len(today_sent) >= 3:
            return False, get_notification_schedule_status()
        today_sent.append(slot_id)
        log[today_key] = today_sent
        # Keep last 14 days only
        keys_sorted = sorted(log.keys())[-14:]
        log = {k: log[k] for k in keys_sorted}
        _write_json_atomic(NOTIF_SLOTS_PATH, log)
    return True, get_notification_schedule_status()


def list_features() -> list[dict[str, Any]]:
    with _LOCK:
        items = _read_json(FEATURES_PATH, None)
        if not isinstance(items, list) or not items:
            _write_json_atomic(FEATURES_PATH, DEFAULT_FEATURES)
            return list(DEFAULT_FEATURES)
        return items


def add_feature(title: str, description: str, status: str = "PLANNED", enabled: bool = True) -> dict[str, Any]:
    clean_title = str(title or "").strip()[:90]
    clean_desc = str(description or "").strip()[:280]
    clean_status = str(status or "PLANNED").strip().upper()
    if len(clean_title) < 3:
        raise ValueError("Feature title must be at least 3 characters.")
    if len(clean_desc) < 5:
        raise ValueError("Feature description must be at least 5 characters.")
    if clean_status not in VALID_STATUSES:
        clean_status = "PLANNED"
    item = {
        "id": f"feat_{int(time.time() * 1000)}_{secrets.token_hex(2)}",
        "title": clean_title,
        "description": clean_desc,
        "status": clean_status,
        "enabled": bool(enabled),
        "updated_at": _now_iso(),
    }
    with _LOCK:
        items = _read_json(FEATURES_PATH, None)
        if not isinstance(items, list) or not items:
            items = list(DEFAULT_FEATURES)
        items.insert(0, item)
        _write_json_atomic(FEATURES_PATH, items)
    return item


def update_feature(feature_id: str, updates: dict[str, Any]) -> dict[str, Any] | None:
    with _LOCK:
        items = _read_json(FEATURES_PATH, None)
        if not isinstance(items, list) or not items:
            items = list(DEFAULT_FEATURES)
        found = None
        for idx, it in enumerate(items):
            if it.get("id") == feature_id:
                new_it = dict(it)
                if "title" in updates and str(updates["title"]).strip():
                    new_it["title"] = str(updates["title"]).strip()[:90]
                if "description" in updates and str(updates["description"]).strip():
                    new_it["description"] = str(updates["description"]).strip()[:280]
                if "status" in updates:
                    st = str(updates["status"]).strip().upper()
                    if st in VALID_STATUSES:
                        new_it["status"] = st
                if "enabled" in updates:
                    new_it["enabled"] = bool(updates["enabled"])
                new_it["updated_at"] = _now_iso()
                items[idx] = new_it
                found = new_it
                break
        if found:
            _write_json_atomic(FEATURES_PATH, items)
        return found


def delete_feature(feature_id: str) -> bool:
    with _LOCK:
        items = _read_json(FEATURES_PATH, None)
        if not isinstance(items, list) or not items:
            items = list(DEFAULT_FEATURES)
        remaining = [it for it in items if it.get("id") != feature_id]
        if len(remaining) == len(items):
            return False
        _write_json_atomic(FEATURES_PATH, remaining)
        return True
