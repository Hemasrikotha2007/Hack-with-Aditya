"""
R4: Role-Based Access Control (RBAC), bcrypt Password Security, JWT Auth
(with server-side revocation), Input Validation, and Admin-Viewable Audit Logging.
"""

from __future__ import annotations

import datetime as dt
import functools
import json
import logging
import math
import os
import re
import secrets
import threading
import time
from pathlib import Path
from typing import Any

import bcrypt
import jwt
from flask import g, jsonify, request

ROOT = Path(__file__).resolve().parent
USERS_DB_PATH = ROOT / "users_db.json"
AUDIT_LOG_PATH = ROOT / "audit_log.json"

MAX_AUDIT_ENTRIES = 200
JWT_ALGORITHM = "HS256"
JWT_EXPIRY_HOURS = 12

VALID_ROLES = {"farmer", "fpo_officer", "admin"}
PUBLIC_SIGNUP_ROLES = {"farmer", "fpo_officer"}  # Never allow self-signup as admin

EMAIL_REGEX = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
ALERT_ID_REGEX = re.compile(r"^[A-Za-z0-9_\-]{4,64}$")

_FILE_LOCK = threading.Lock()
_REVOKED_LOCK = threading.Lock()
_REVOKED_JTIS: dict[str, float] = {}  # { jti: exp_timestamp }
_EPHEMERAL_SECRET: str | None = None
_LOG = logging.getLogger("cropbridge.security")

# Demo account metadata — initial passwords are read strictly from .env (no hardcoded secrets)
DEMO_ACCOUNT_DEFS = [
    {
        "id": "user_demo_farmer",
        "full_name": "Ramesh Kumar",
        "email": "farmer@cropbridge.in",
        "env_password_key": "DEMO_FARMER_PASSWORD",
        "role": "farmer",
    },
    {
        "id": "user_demo_fpo",
        "full_name": "Priya Nair (FPO)",
        "email": "fpo@cropbridge.in",
        "env_password_key": "DEMO_FPO_PASSWORD",
        "role": "fpo_officer",
    },
    {
        "id": "user_demo_admin",
        "full_name": "CropBridge Admin",
        "email": "admin@cropbridge.in",
        "env_password_key": "DEMO_ADMIN_PASSWORD",
        "role": "admin",
    },
]


def _now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).astimezone().isoformat(timespec="seconds")


def get_jwt_secret() -> str:
    """Load JWT_SECRET from environment (.env only). Fall back to ephemeral secret with warning."""
    global _EPHEMERAL_SECRET
    env_secret = os.environ.get("JWT_SECRET", "").strip()
    if env_secret:
        return env_secret
    if _EPHEMERAL_SECRET is None:
        _LOG.warning("JWT_SECRET is not set in .env; using ephemeral in-memory secret for this process.")
        _EPHEMERAL_SECRET = secrets.token_hex(32)
    return _EPHEMERAL_SECRET


def hash_password(plain_password: str) -> str:
    salt = bcrypt.gensalt(rounds=10)
    return bcrypt.hashpw(plain_password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    if not plain_password or not password_hash:
        return False
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), password_hash.encode("utf-8"))
    except (ValueError, TypeError):
        return False


def _read_json(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def _write_json_atomic(path: Path, payload: Any) -> None:
    tmp_path = path.with_suffix(path.suffix + f".{os.getpid()}.{secrets.token_hex(3)}.tmp")
    tmp_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    os.replace(tmp_path, path)


def _next_farmer_id(users: list[dict[str, Any]]) -> str:
    max_num = 1000
    for u in users:
        fid = str(u.get("farmer_id") or "")
        m = re.match(r"^CB-FMR-(\d+)$", fid)
        if m:
            max_num = max(max_num, int(m.group(1)))
    return f"CB-FMR-{max_num + 1}"


def _location_tokens(loc: Any) -> set[str]:
    text = str(loc or "").strip().lower()
    if not text:
        return set()
    parts = [p.strip() for p in re.split(r"[,;/\-]+", text) if p.strip()]
    stop = {"india", "district", "dist", "village", "mandal", "city", "town"}
    return {p for p in parts if len(p) >= 2 and p not in stop}


def locations_match(fpo_location: Any, farmer_location: Any) -> bool:
    """Return True if a farmer belongs to the FPO officer's respective place (district/city/state)."""
    fpo_toks = _location_tokens(fpo_location)
    farmer_toks = _location_tokens(farmer_location)
    if not fpo_toks or not farmer_toks:
        return False
    # Exact part match (e.g. "guntur" in both, or "andhra pradesh" in both)
    if fpo_toks & farmer_toks:
        return True
    # Substring fallback for single-token queries like "guntur" vs "tenali guntur"
    for a in fpo_toks:
        for b in farmer_toks:
            if len(a) >= 4 and len(b) >= 4 and (a in b or b in a):
                return True
    return False


def sanitize_user(user: dict[str, Any] | None) -> dict[str, Any] | None:
    """Strip password hashes and internal secrets before returning user data."""
    if not isinstance(user, dict):
        return None
    role = str(user.get("role", "farmer")).lower()
    return {
        "id": user.get("id", ""),
        "farmer_id": user.get("farmer_id", "") if role == "farmer" else "",
        "full_name": user.get("full_name", ""),
        "fullName": user.get("full_name", ""),
        "email": user.get("email", ""),
        "role": role,
        "location": user.get("location", ""),
        "created_at": user.get("created_at"),
        "updated_at": user.get("updated_at"),
    }


def load_users() -> list[dict[str, Any]]:
    with _FILE_LOCK:
        users = _read_json(USERS_DB_PATH, [])
        if not isinstance(users, list):
            users = []
        changed = False
        existing_emails = {str(u.get("email", "")).strip().lower() for u in users}
        for demo in DEMO_ACCOUNT_DEFS:
            if demo["email"] in existing_emails:
                continue
            seed_password = os.environ.get(demo["env_password_key"], "").strip()
            if not seed_password:
                continue
            users.append(
                {
                    "id": demo["id"],
                    "full_name": demo["full_name"],
                    "email": demo["email"],
                    "password_hash": hash_password(seed_password),
                    "role": demo["role"],
                    "location": "Guntur, Andhra Pradesh" if demo["role"] in ("farmer", "fpo_officer") else "",
                    "created_at": _now_iso(),
                    "is_demo": True,
                }
            )
            changed = True

        # Backfill persistent Unique Farmer IDs & default location for existing accounts
        for u in users:
            role = str(u.get("role", "farmer")).lower()
            if role == "farmer" and not u.get("farmer_id"):
                u["farmer_id"] = _next_farmer_id(users)
                changed = True
            if role in ("farmer", "fpo_officer") and not str(u.get("location") or "").strip():
                u["location"] = "Guntur, Andhra Pradesh"
                changed = True

        if changed:
            _write_json_atomic(USERS_DB_PATH, users)
        return users


def save_users(users: list[dict[str, Any]]) -> None:
    with _FILE_LOCK:
        _write_json_atomic(USERS_DB_PATH, users)


def find_user_by_email(email: str) -> dict[str, Any] | None:
    target = str(email or "").strip().lower()
    if not target:
        return None
    for u in load_users():
        if str(u.get("email", "")).strip().lower() == target:
            return u
    return None


def find_user_by_id(user_id: str) -> dict[str, Any] | None:
    target = str(user_id or "").strip()
    if not target:
        return None
    for u in load_users():
        if str(u.get("id", "")).strip() == target:
            return u
    return None


def register_user(
    full_name: str,
    email: str,
    password: str,
    confirm_password: str,
    role: str = "farmer",
    location: str = "",
) -> dict[str, Any]:
    clean_name = clean_text(full_name, max_len=80)
    clean_email = str(email or "").strip().lower()
    clean_password = str(password or "").strip()
    clean_confirm = str(confirm_password or "").strip()
    clean_role = str(role or "farmer").strip().lower()
    clean_loc = clean_text(location, max_len=120)

    if len(clean_name) < 2:
        raise ValueError("Please enter your full name (at least 2 characters).")
    if not EMAIL_REGEX.match(clean_email) or len(clean_email) > 120:
        raise ValueError("Please enter a valid email address (for example: name@gmail.com).")
    if clean_role == "admin":
        raise ValueError("Admin accounts cannot be created through public sign up.")
    if clean_role not in PUBLIC_SIGNUP_ROLES:
        raise ValueError("Invalid role selected. Choose Farmer or FPO Officer.")
    if len(clean_password) < 8 or len(clean_password) > 128:
        raise ValueError("Password must be between 8 and 128 characters long.")
    if clean_password != clean_confirm:
        raise ValueError("Your passwords do not match. Check both fields carefully.")

    users = load_users()
    if any(str(u.get("email", "")).strip().lower() == clean_email for u in users):
        raise ValueError("An account with this email already exists. Please log in instead.")

    new_user = {
        "id": f"user_{int(time.time() * 1000)}_{secrets.token_hex(3)}",
        "full_name": clean_name,
        "email": clean_email,
        "password_hash": hash_password(clean_password),
        "role": clean_role,
        "location": clean_loc or ("Guntur, Andhra Pradesh" if clean_role in ("farmer", "fpo_officer") else ""),
        "created_at": _now_iso(),
    }
    if clean_role == "farmer":
        new_user["farmer_id"] = _next_farmer_id(users)
    users.append(new_user)
    save_users(users)
    return new_user


def update_user_location(user_id: str, location: str) -> dict[str, Any]:
    clean_loc = clean_text(location, max_len=120)
    if len(clean_loc) < 2:
        raise ValueError("Please enter a valid village, district, or state.")
    users = load_users()
    for idx, u in enumerate(users):
        if str(u.get("id", "")).strip() == str(user_id).strip():
            users[idx] = {
                **u,
                "location": clean_loc,
                "updated_at": _now_iso(),
            }
            save_users(users)
            return users[idx]
    raise ValueError("Account not found.")


def authenticate_user(identifier: str, password: str) -> dict[str, Any] | None:
    clean_id = str(identifier or "").strip().lower()
    clean_password = str(password or "").strip()
    if not clean_id or not clean_password or len(clean_password) > 128:
        return None

    users = load_users()
    matches = [
        u
        for u in users
        if str(u.get("email", "")).strip().lower() == clean_id
        or str(u.get("full_name", "")).strip().lower() == clean_id
    ]
    for candidate in matches:
        if verify_password(clean_password, str(candidate.get("password_hash", ""))):
            return candidate
    return None


def update_user_password(email: str, new_password: str, confirm_password: str) -> dict[str, Any]:
    clean_email = str(email or "").strip().lower()
    clean_new = str(new_password or "").strip()
    clean_confirm = str(confirm_password or "").strip()

    if not EMAIL_REGEX.match(clean_email):
        raise ValueError("Please provide a valid email address.")
    if len(clean_new) < 8 or len(clean_new) > 128:
        raise ValueError("New password must be between 8 and 128 characters long.")
    if clean_new != clean_confirm:
        raise ValueError("Passwords do not match. Please type the same password in both boxes.")

    users = load_users()
    for idx, u in enumerate(users):
        if str(u.get("email", "")).strip().lower() == clean_email:
            users[idx] = {
                **u,
                "password_hash": hash_password(clean_new),
                "updated_at": _now_iso(),
            }
            save_users(users)
            return users[idx]
    raise ValueError("No account found with that email address.")


def create_access_token(user: dict[str, Any]) -> str:
    now = dt.datetime.now(dt.timezone.utc)
    payload = {
        "jti": secrets.token_hex(16),
        "sub": str(user["id"]),
        "email": str(user["email"]),
        "full_name": str(user.get("full_name", "")),
        "role": str(user.get("role", "farmer")),
        "iat": int(now.timestamp()),
        "exp": int((now + dt.timedelta(hours=JWT_EXPIRY_HOURS)).timestamp()),
    }
    return jwt.encode(payload, get_jwt_secret(), algorithm=JWT_ALGORITHM)


def decode_access_token(token: str) -> dict[str, Any]:
    return jwt.decode(token, get_jwt_secret(), algorithms=[JWT_ALGORITHM])


def _prune_revoked_locked(now_ts: float) -> None:
    expired = [jti for jti, exp in _REVOKED_JTIS.items() if exp <= now_ts]
    for jti in expired:
        _REVOKED_JTIS.pop(jti, None)


def revoke_token_jti(jti: str | None, exp: float | int | None = None) -> None:
    if not jti:
        return
    now_ts = time.time()
    expiry = float(exp) if exp else (now_ts + JWT_EXPIRY_HOURS * 3600)
    with _REVOKED_LOCK:
        _prune_revoked_locked(now_ts)
        _REVOKED_JTIS[str(jti)] = expiry


def is_token_revoked(jti: str | None) -> bool:
    if not jti:
        return False
    now_ts = time.time()
    with _REVOKED_LOCK:
        _prune_revoked_locked(now_ts)
        return str(jti) in _REVOKED_JTIS


def _extract_bearer_token() -> str | None:
    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        return None
    token = auth_header[7:].strip()
    return token or None


def clean_text(value: Any, max_len: int = 120) -> str:
    """Remove control chars and enforce maximum text length."""
    text = re.sub(r"[\x00-\x1f\x7f]", "", str("" if value is None else value)).strip()
    return text[:max_len]


def is_valid_alert_id(alert_id: Any) -> bool:
    return bool(ALERT_ID_REGEX.match(str(alert_id or "").strip()))


def validate_lat_lon(lat: Any, lon: Any) -> tuple[float | None, float | None]:
    """Validate optional latitude/longitude pair strictly."""
    if lat is None and lon is None:
        return None, None
    if lat is None or lon is None:
        raise ValueError("Both latitude and longitude must be provided together.")
    try:
        lat_val = float(lat)
        lon_val = float(lon)
    except (TypeError, ValueError):
        raise ValueError("Latitude and longitude must be valid numbers.")
    if not (math.isfinite(lat_val) and math.isfinite(lon_val)):
        raise ValueError("Latitude and longitude must be finite numbers.")
    if not (-90.0 <= lat_val <= 90.0 and -180.0 <= lon_val <= 180.0):
        raise ValueError("Latitude must be between -90 and 90, and longitude between -180 and 180.")
    return lat_val, lon_val


def mask_phone(phone: Any) -> str:
    digits = re.sub(r"\D", "", str(phone or ""))
    if not digits:
        return ""
    if len(digits) <= 4:
        return "*" * len(digits)
    return ("*" * (len(digits) - 4)) + digits[-4:]


def _redact_text(text: Any, max_len: int = 240) -> str:
    clean = re.sub(r"[\x00-\x1f\x7f]", " ", str(text or "")).strip()
    clean = re.sub(r"(Bearer\s+)[A-Za-z0-9._\-]+", r"\1[REDACTED]", clean, flags=re.IGNORECASE)
    clean = re.sub(r"\$2[aby]\$\d+\$[A-Za-z0-9./]+", "[REDACTED_HASH]", clean)
    clean = re.sub(r"(api[-_]?key=)[^&\s]+", r"\1[REDACTED]", clean, flags=re.IGNORECASE)
    clean = re.sub(r"(password|secret|token|otp)=([^\s&]+)", r"\1=[REDACTED]", clean, flags=re.IGNORECASE)
    for env_key in ("DATA_GOV_API_KEY", "JWT_SECRET", "SMTP_PASSWORD"):
        secret_val = os.environ.get(env_key, "").strip()
        if secret_val and len(secret_val) >= 6 and secret_val in clean:
            clean = clean.replace(secret_val, "[REDACTED_SECRET]")
    return clean[:max_len]


def get_client_ip() -> str:
    return (request.remote_addr or "unknown")[:64] if request else "system"


def log_audit(
    action: str,
    user_email: str = "anonymous",
    role: str = "anonymous",
    status: str = "OK",
    details: str = "",
    ip: str | None = None,
) -> dict[str, Any]:
    """Append a sanitized event to audit_log.json (never records passwords, tokens, OTPs, or keys)."""
    safe_action = clean_text(action, max_len=60).upper()
    safe_role = clean_text(role or "anonymous", 24).lower()
    if safe_role not in VALID_ROLES and safe_role not in {"anonymous", "unknown", "system"}:
        safe_role = "unknown"
    entry = {
        "id": f"aud_{int(time.time() * 1000)}_{secrets.token_hex(2)}",
        "timestamp": _now_iso(),
        "user": _redact_text(user_email or "anonymous", 120),
        "role": safe_role,
        "action": safe_action,
        "status": clean_text(status or "OK", 24).upper(),
        "details": _redact_text(details, 220),
        "ip": clean_text(ip if ip is not None else get_client_ip(), 64),
    }
    with _FILE_LOCK:
        logs = _read_json(AUDIT_LOG_PATH, [])
        if not isinstance(logs, list):
            logs = []
        logs.insert(0, entry)
        logs = logs[:MAX_AUDIT_ENTRIES]
        _write_json_atomic(AUDIT_LOG_PATH, logs)
    return entry


def get_audit_logs(limit: int = 100) -> list[dict[str, Any]]:
    capped = max(1, min(int(limit or 100), MAX_AUDIT_ENTRIES))
    with _FILE_LOCK:
        logs = _read_json(AUDIT_LOG_PATH, [])
        return logs[:capped] if isinstance(logs, list) else []


def require_auth(fn):
    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        token = _extract_bearer_token()
        if not token:
            return jsonify({"error": "Authentication required. Please log in."}), 401
        try:
            claims = decode_access_token(token)
        except jwt.ExpiredSignatureError:
            log_audit(
                action="TOKEN_EXPIRED",
                user_email="anonymous",
                role="anonymous",
                status="DENIED",
                details=f"Expired JWT on {request.method} {request.path}",
            )
            return jsonify({"error": "Your session has expired. Please log in again."}), 401
        except jwt.InvalidTokenError:
            log_audit(
                action="INVALID_TOKEN",
                user_email="anonymous",
                role="anonymous",
                status="DENIED",
                details=f"Invalid JWT on {request.method} {request.path}",
            )
            return jsonify({"error": "Invalid authentication token. Please log in again."}), 401

        if is_token_revoked(claims.get("jti")):
            log_audit(
                action="REVOKED_TOKEN",
                user_email=str(claims.get("email", "anonymous")),
                role=str(claims.get("role", "unknown")),
                status="DENIED",
                details=f"Logged-out JWT rejected on {request.method} {request.path}",
            )
            return jsonify({"error": "Your session has been logged out. Please log in again."}), 401

        user = find_user_by_id(claims.get("sub", ""))
        if not user:
            return jsonify({"error": "Account not found. Please log in again."}), 401

        g.current_user = user
        g.current_claims = claims
        return fn(*args, **kwargs)

    return wrapper


def require_roles(*allowed_roles: str):
    allowed = {r.lower() for r in allowed_roles}

    def decorator(fn):
        @functools.wraps(fn)
        @require_auth
        def wrapper(*args, **kwargs):
            user = g.current_user
            role = str(user.get("role", "")).lower()
            if role not in allowed:
                log_audit(
                    action="FORBIDDEN_ACCESS",
                    user_email=user.get("email", "unknown"),
                    role=role,
                    status="DENIED",
                    details=f"Tried {request.method} {request.path} (requires {', '.join(sorted(allowed))})",
                )
                return jsonify({
                    "error": f"Forbidden: your role '{role}' cannot access this action. Required role: {', '.join(sorted(allowed))}."
                }), 403
            return fn(*args, **kwargs)

        return wrapper

    return decorator
