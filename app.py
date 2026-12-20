
from flask import Flask, g, request, jsonify
from flask_cors import CORS
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from werkzeug.exceptions import HTTPException
import joblib
import pandas as pd
import math
import os
import re
import secrets
import smtplib
import time
from email.message import EmailMessage
from pathlib import Path
from mandi_advisor import compute_mandi_advice, find_crop, load_crops
from lgbm_forecast import (
    forecast_and_backtest,
    get_metrics as get_lgbm_metrics,
    list_all_crops,
    predict_next_month,
)
from live_pipeline import (
    alert_belongs_to,
    create_alert,
    delete_alert,
    evaluate_alerts,
    fetch_agmarknet_daily,
    fetch_weather,
    get_alert_by_id,
    get_fetch_log,
    get_freshness,
    get_live_prices,
    list_alerts,
    mark_alert_sold,
)
from apscheduler.schedulers.background import BackgroundScheduler


def load_dotenv_file():
    """Load key=value pairs from .env in the project root without extra packages."""
    env_path = Path(__file__).resolve().parent / ".env"
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


load_dotenv_file()

from security import (
    authenticate_user,
    clean_text,
    create_access_token,
    find_user_by_email,
    get_audit_logs,
    is_valid_alert_id,
    load_users,
    locations_match,
    log_audit,
    register_user as sec_register_user,
    require_auth,
    require_roles,
    revoke_token_jti,
    sanitize_user,
    update_user_location,
    update_user_password,
    validate_lat_lon,
)
from platform_admin import (
    add_feature,
    delete_feature,
    get_notification_schedule_status,
    list_features,
    try_consume_notification_slot,
    update_feature,
)

app = Flask(__name__)
# Cap incoming request payload size (64 KB) to prevent oversized JSON DoS
app.config["MAX_CONTENT_LENGTH"] = 64 * 1024

_cors_env = os.environ.get("CORS_ORIGINS", "").strip()
_allowed_origins = (
    [o.strip() for o in _cors_env.split(",") if o.strip()]
    if _cors_env
    else [
        re.compile(r"^http://localhost:\d+$"),
        re.compile(r"^http://127\.0\.0\.1:\d+$"),
    ]
)
CORS(
    app,
    resources={r"/*": {"origins": _allowed_origins}},
    allow_headers=["Content-Type", "Authorization"],
    methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
)


@app.after_request
def apply_security_headers(response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    if request.path.startswith((
        "/api/auth/",
        "/api/admin/",
        "/api/fpo/",
        "/api/r3/alerts",
        "/send-otp",
        "/verify-otp",
    )):
        response.headers["Cache-Control"] = "no-store"
    return response

# R4: Rate limiter (returns HTTP 429 when exceeded)
limiter = Limiter(
    key_func=get_remote_address,
    app=app,
    default_limits=["120 per minute"],
    storage_uri="memory://",
)

# Seed demo accounts with bcrypt hashes on startup (idempotent)
load_users()

# In-memory OTP store: { normalized_email: { "code": str, "expires_at": float, "attempts": int } }
OTP_STORE = {}
# Single-use reset tokens issued strictly after successful 6-digit OTP verification
RESET_TOKENS = {}
OTP_TTL_SECONDS = 300  # 5 minutes
RESET_TOKEN_TTL_SECONDS = 600  # 10 minutes
OTP_MAX_ATTEMPTS = 5
EMAIL_REGEX = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


@app.errorhandler(429)
def handle_rate_limit(exc):
    user = getattr(g, "current_user", None)
    log_audit(
        action="RATE_LIMIT_HIT",
        user_email=(user or {}).get("email", "anonymous"),
        role=(user or {}).get("role", "anonymous"),
        status="BLOCKED",
        details=f"429 on {request.method} {request.path}: {getattr(exc, 'description', 'limit exceeded')}",
    )
    return jsonify({
        "error": "Too many requests. Rate limit exceeded — please wait a moment and try again.",
        "limit": str(getattr(exc, "description", "")),
    }), 429


@app.errorhandler(413)
def handle_payload_too_large(_exc):
    return jsonify({"error": "Request payload is too large (max 64 KB)."}), 413


@app.errorhandler(404)
def handle_not_found(_exc):
    return jsonify({"error": "Endpoint not found."}), 404


@app.errorhandler(HTTPException)
def handle_http_exception(exc):
    return jsonify({"error": exc.description or exc.name}), exc.code or 400


@app.errorhandler(Exception)
def handle_unexpected_error(_exc):
    app.logger.exception("Unhandled server exception")
    return jsonify({"error": "An unexpected error occurred. Please try again safely."}), 500


def send_otp_email(recipient_email: str, otp_code: str):
    """Send OTP via SMTP if SMTP_EMAIL and SMTP_PASSWORD env vars are configured."""
    smtp_email = os.environ.get("SMTP_EMAIL", "").strip()
    smtp_password = os.environ.get("SMTP_PASSWORD", "").strip()
    smtp_host = os.environ.get("SMTP_HOST", "smtp.gmail.com").strip()
    smtp_port = int(os.environ.get("SMTP_PORT", "465"))

    if not smtp_email or not smtp_password:
        return False, "SMTP credentials not configured"

    msg = EmailMessage()
    msg["Subject"] = f"CropBridge AI — Your verification code is {otp_code}"
    msg["From"] = smtp_email
    msg["To"] = recipient_email
    msg.set_content(
        f"Hello,\n\n"
        f"Your 6-digit CropBridge AI password reset code is:\n\n"
        f"    {otp_code}\n\n"
        f"This code expires in 5 minutes. If you did not request a password reset, "
        f"you can safely ignore this email.\n\n"
        f"— CropBridge AI"
    )

    with smtplib.SMTP_SSL(smtp_host, smtp_port, timeout=15) as server:
        server.login(smtp_email, smtp_password)
        server.send_message(msg)

    return True, "sent"

# Load the trained model only once when the server starts
MODEL_PATH = Path(__file__).resolve().parent / "crop_price_model.joblib"
saved = joblib.load(MODEL_PATH)
model = saved["model"]

FEATURES = [
    "previous_price",
    "price_two_days_ago",
    "previous_arrival",
    "msp",
]


@app.route("/", methods=["GET"])
def home():
    return jsonify({
        "message": "CropBridge AI prediction API is running",
        "status": "success"
    })


@app.route("/api/auth/register", methods=["POST"])
@limiter.limit("10 per minute")
def auth_register():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Please provide valid JSON input."}), 400
    try:
        user = sec_register_user(
            full_name=data.get("full_name") or data.get("fullName") or "",
            email=data.get("email") or "",
            password=data.get("password") or "",
            confirm_password=data.get("confirm_password") or data.get("confirmPassword") or "",
            role=data.get("role") or "farmer",
            location=data.get("location") or "",
        )
    except ValueError as exc:
        requested_role = clean_text(data.get("role", "farmer"), 24)
        log_audit(
            action="REGISTER_FAILED",
            user_email=clean_text(data.get("email", "unknown"), 120),
            role="anonymous",
            status="FAILED",
            details=f"{exc} (requested role: {requested_role})",
        )
        return jsonify({"error": str(exc)}), 400

    log_audit(
        action="REGISTER_USER",
        user_email=user["email"],
        role=user["role"],
        status="OK",
        details=f"Registered new {user['role']} account",
    )
    return jsonify({"ok": True, "user": sanitize_user(user)}), 201


@app.route("/api/auth/login", methods=["POST"])
@limiter.limit("10 per minute")
def auth_login():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Please provide valid JSON input."}), 400

    identifier = clean_text(data.get("identifier") or data.get("email") or "", 120)
    password = str(data.get("password") or "").strip()

    if not identifier:
        return jsonify({"error": "Please enter your full name or email address."}), 400
    if not password:
        return jsonify({"error": "Please enter your password."}), 400

    user = authenticate_user(identifier, password)
    if not user:
        log_audit(
            action="LOGIN_FAILED",
            user_email=identifier,
            role="unknown",
            status="FAILED",
            details="Invalid credentials",
        )
        return jsonify({"error": "Incorrect name/email or password. Try again or tap 'Forgot password?'."}), 401

    token = create_access_token(user)
    log_audit(
        action="LOGIN_SUCCESS",
        user_email=user["email"],
        role=user["role"],
        status="OK",
        details=f"Authenticated as {user['role']} (JWT issued)",
    )
    return jsonify({"ok": True, "token": token, "user": sanitize_user(user)})


@app.route("/api/auth/me", methods=["GET"])
@require_auth
def auth_me():
    return jsonify({"user": sanitize_user(g.current_user)})


@app.route("/api/auth/location", methods=["POST"])
@require_auth
@limiter.limit("20 per minute")
def auth_update_location():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Please provide valid JSON input."}), 400
    try:
        updated = update_user_location(g.current_user.get("id", ""), data.get("location", ""))
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    log_audit(
        action="LOCATION_UPDATED",
        user_email=updated.get("email", "unknown"),
        role=updated.get("role", "unknown"),
        status="OK",
        details=f"Updated area to {updated.get('location', '')}",
    )
    return jsonify({"ok": True, "user": sanitize_user(updated)})


@app.route("/api/auth/logout", methods=["POST"])
@require_auth
def auth_logout():
    claims = getattr(g, "current_claims", {}) or {}
    revoke_token_jti(claims.get("jti"), claims.get("exp"))
    log_audit(
        action="LOGOUT",
        user_email=g.current_user.get("email", "unknown"),
        role=g.current_user.get("role", "unknown"),
        status="OK",
        details="User signed out (JWT revoked server-side)",
    )
    return jsonify({"ok": True})


@app.route("/api/auth/reset-password", methods=["POST"])
@limiter.limit("10 per minute")
def auth_reset_password():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Please provide valid JSON input."}), 400

    email = str(data.get("email", "")).strip().lower()
    reset_token = str(data.get("reset_token") or data.get("resetToken") or "").strip()
    new_password = str(data.get("new_password") or data.get("newPassword") or "")
    confirm_password = str(data.get("confirm_password") or data.get("confirmPassword") or "")

    stored = RESET_TOKENS.get(email)
    if not stored or time.time() > stored["expires_at"] or not secrets.compare_digest(stored["token"], reset_token):
        RESET_TOKENS.pop(email, None) if stored and time.time() > stored["expires_at"] else None
        return jsonify({
            "error": "Password reset verification expired or missing. Please complete 6-digit OTP verification first."
        }), 403

    try:
        updated = update_user_password(email, new_password, confirm_password)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    RESET_TOKENS.pop(email, None)
    log_audit(
        action="PASSWORD_RESET",
        user_email=updated["email"],
        role=updated["role"],
        status="OK",
        details="Password updated with bcrypt hash after OTP verification",
    )
    return jsonify({"ok": True, "user": sanitize_user(updated)})


@app.route("/predict", methods=["POST"])
@limiter.limit("30 per minute")
def predict():
    try:
        data = request.get_json(silent=True)

        if not isinstance(data, dict):
            return jsonify({
                "error": "Please provide valid JSON input."
            }), 400

        values = {}

        for feature in FEATURES:
            if feature not in data:
                return jsonify({
                    "error": f"Missing required field: {feature}"
                }), 400

            try:
                value = float(data[feature])
            except (TypeError, ValueError):
                return jsonify({
                    "error": f"{feature} must be a number."
                }), 400

            if not math.isfinite(value):
                return jsonify({
                    "error": f"{feature} must be a finite number."
                }), 400

            if value < 0:
                return jsonify({
                    "error": f"{feature} cannot be negative."
                }), 400

            values[feature] = value

        # Create input in the same feature order used during training
        input_data = pd.DataFrame(
            [values],
            columns=FEATURES
        )

        # Run prediction without reloading the model
        prediction = float(model.predict(input_data)[0])

        if not math.isfinite(prediction):
            return jsonify({
                "error": "The model returned an invalid prediction."
            }), 500

        return jsonify({
            "predicted_price": round(prediction, 2),
            "unit": "rupees per quintal",
            "note": "Experimental estimate, not a guaranteed market price."
        })

    except Exception:
        app.logger.exception("Crop price prediction failed")
        return jsonify({
            "error": "Prediction failed. Please try again."
        }), 500


def _prune_expired_auth_stores():
    now_ts = time.time()
    for store in (OTP_STORE, RESET_TOKENS):
        expired_keys = [k for k, v in store.items() if v.get("expires_at", 0) <= now_ts]
        for k in expired_keys:
            store.pop(k, None)


@app.route("/send-otp", methods=["POST"])
@limiter.limit("5 per minute")
def send_otp():
    _prune_expired_auth_stores()
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON request."}), 400

    email = clean_text(data.get("email", ""), 120).lower()
    if not EMAIL_REGEX.match(email):
        return jsonify({"error": "Please provide a valid email address."}), 400

    if not find_user_by_email(email):
        log_audit(
            action="OTP_REQUEST_FAILED",
            user_email=email,
            role="anonymous",
            status="FAILED",
            details="Password reset OTP requested for unregistered email",
        )
        return jsonify({
            "sent": False,
            "error": "No account was found with that email address. Enter the exact email you used during Sign Up.",
        }), 404

    code = f"{secrets.randbelow(900000) + 100000}"
    OTP_STORE[email] = {
        "code": code,
        "expires_at": time.time() + OTP_TTL_SECONDS,
        "attempts": 0,
    }

    try:
        sent, reason = send_otp_email(email, code)
    except smtplib.SMTPAuthenticationError:
        OTP_STORE.pop(email, None)
        app.logger.exception("SMTP authentication failed")
        return jsonify({
            "sent": False,
            "error": (
                "Gmail login failed. Make sure SMTP_PASSWORD in .env is a "
                "16-character Google App Password (not your normal Gmail password)."
            ),
        }), 502
    except Exception:
        OTP_STORE.pop(email, None)
        app.logger.exception("Failed to send OTP email via SMTP")
        return jsonify({
            "sent": False,
            "error": "Could not send verification email right now. Check your internet connection and SMTP settings in .env.",
        }), 502

    if not sent:
        OTP_STORE.pop(email, None)
        return jsonify({
            "sent": False,
            "error": (
                f"Email sending is not configured ({reason}). "
                "Add SMTP_EMAIL and SMTP_PASSWORD to your .env file and restart python app.py."
            ),
        }), 503

    log_audit(
        action="OTP_SENT",
        user_email=email,
        role="anonymous",
        status="OK",
        details="6-digit password reset code sent via SMTP",
    )
    return jsonify({
        "sent": True,
        "delivery": "email",
        "expires_in": OTP_TTL_SECONDS,
        "message": f"A 6-digit verification code was sent to {email}.",
    })


@app.route("/verify-otp", methods=["POST"])
@limiter.limit("10 per minute")
def verify_otp():
    _prune_expired_auth_stores()
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON request."}), 400

    email = str(data.get("email", "")).strip().lower()
    otp = str(data.get("otp", "")).strip()

    if not EMAIL_REGEX.match(email):
        return jsonify({"error": "Please enter a valid email address."}), 400

    if not re.fullmatch(r"\d{6}", otp):
        return jsonify({"error": "Please enter the full 6-digit verification code."}), 400

    record = OTP_STORE.get(email)
    if not record:
        return jsonify({
            "verified": False,
            "error": "No active verification code found. Please request a new code.",
        }), 400

    if time.time() > record["expires_at"]:
        OTP_STORE.pop(email, None)
        return jsonify({
            "verified": False,
            "error": "Your verification code has expired. Please tap Resend Code.",
        }), 400

    if record["attempts"] >= OTP_MAX_ATTEMPTS:
        OTP_STORE.pop(email, None)
        return jsonify({
            "verified": False,
            "error": "Too many wrong attempts. Please request a new verification code.",
        }), 400

    if not secrets.compare_digest(record["code"], otp):
        record["attempts"] += 1
        remaining = OTP_MAX_ATTEMPTS - record["attempts"]
        log_audit(
            action="OTP_FAILED",
            user_email=email,
            role="anonymous",
            status="FAILED",
            details=f"Incorrect OTP entered ({remaining} attempts remaining)",
        )
        if remaining <= 0:
            OTP_STORE.pop(email, None)
            return jsonify({
                "verified": False,
                "remaining_attempts": 0,
                "error": "Too many wrong attempts. Please request a new verification code.",
            }), 400
        return jsonify({
            "verified": False,
            "remaining_attempts": remaining,
            "error": f"Incorrect verification code. {remaining} attempt(s) remaining.",
        }), 400

    OTP_STORE.pop(email, None)
    reset_token = secrets.token_urlsafe(32)
    RESET_TOKENS[email] = {
        "token": reset_token,
        "expires_at": time.time() + RESET_TOKEN_TTL_SECONDS,
    }
    log_audit(
        action="OTP_VERIFIED",
        user_email=email,
        role="anonymous",
        status="OK",
        details="6-digit OTP verified; single-use reset token issued",
    )
    return jsonify({
        "verified": True,
        "reset_token": reset_token,
        "message": "Verification code accepted. You can now set a new password.",
    })


@app.route("/api/r1/crops", methods=["GET"])
def r1_crops():
    """List all crops loaded from the Agmarknet CSV dataset."""
    return jsonify({"crops": load_crops()})


@app.route("/api/r1/advise", methods=["POST"])
@limiter.limit("30 per minute")
def r1_advise():
    """R1: Mandi-level sell-or-hold advisor returning nearest 5 mandis and advice."""
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Please provide valid JSON input."}), 400

    crop_name = clean_text(data.get("crop", ""), 80)
    location_text = clean_text(data.get("location", ""), 120)
    region = clean_text(data.get("region", ""), 60)

    try:
        quantity_kg = float(data.get("quantity_kg", 0))
    except (TypeError, ValueError):
        return jsonify({"error": "Quantity must be a valid number in kg."}), 400
    if not math.isfinite(quantity_kg) or quantity_kg > 10_000_000:
        return jsonify({"error": "Quantity must be a finite number between 100 kg and 10,000,000 kg."}), 400

    try:
        lat_val, lon_val = validate_lat_lon(data.get("lat"), data.get("lon"))
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    vehicle_type = clean_text(data.get("vehicle_type", "van"), 24).lower()
    fuel_type = clean_text(data.get("fuel_type", "diesel"), 24).lower()
    raw_fuel_price = data.get("fuel_price")
    try:
        fuel_price_val = (
            float(raw_fuel_price)
            if raw_fuel_price is not None and str(raw_fuel_price).strip() != ""
            else None
        )
    except (TypeError, ValueError):
        return jsonify({"error": "Fuel price must be a valid number."}), 400
    if fuel_price_val is not None and (not math.isfinite(fuel_price_val) or fuel_price_val <= 0 or fuel_price_val > 500):
        return jsonify({"error": "Fuel price must be a finite value between ₹1 and ₹500/L."}), 400

    try:
        predicted_base_price = None
        prediction_source = ""
        try:
            lgbm_pred = predict_next_month(crop_name, region=region)
            if lgbm_pred and lgbm_pred.get("predicted_next_month_price"):
                predicted_base_price = float(lgbm_pred["predicted_next_month_price"])
                prediction_source = "LightGBM GBDT"
        except Exception:
            app.logger.exception("LightGBM prediction fallback triggered")

        result = compute_mandi_advice(
            crop_query=crop_name,
            quantity_kg=quantity_kg,
            location_text=location_text,
            lat=lat_val,
            lon=lon_val,
            region=region,
            vehicle_type=vehicle_type,
            fuel_type=fuel_type,
            fuel_price=fuel_price_val,
            predicted_base_price=predicted_base_price,
            prediction_source=prediction_source,
        )
        return jsonify(result)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except Exception:
        app.logger.exception("R1 mandi advisor calculation failed")
        return jsonify({"error": "Could not compute mandi advice. Please try again."}), 500


@app.route("/api/r2/crops", methods=["GET"])
def r2_crops():
    """List all 178 crops from crop_dataset_2025_2026_all_crops.csv with latest prices."""
    region = request.args.get("region", "All")
    return jsonify({"crops": list_all_crops(region=region)})


@app.route("/api/r2/metrics", methods=["GET"])
def r2_metrics():
    """Return LightGBM GBDT holdout accuracy metrics and top feature importances."""
    return jsonify(get_lgbm_metrics())


@app.route("/api/r2/backtest-report", methods=["GET"])
def r2_backtest_report():
    """Return per-crop holdout MAPE <= 12% backtest report for MC-2 demo."""
    from lgbm_forecast import get_artifact
    art = get_artifact()
    cm = art.get("crop_metrics", {})
    core_crops = ["Rice", "Tomato", "Onion", "Cotton", "Groundnut"]
    rows = []
    for crop_name in core_crops:
        m = cm.get(crop_name)
        if not m:
            continue
        rows.append({
            "crop": crop_name,
            "mape_pct": m["mape_pct"],
            "accuracy_pct": m["accuracy_pct"],
            "mae_inr_per_quintal": m["mae"],
            "passes_12_pct": m["mape_pct"] <= 12.0,
        })
    passed_all = sum(1 for v in cm.values() if v.get("mape_pct", 999) <= 12.0)
    return jsonify({
        "threshold_mape_pct": 12.0,
        "holdout_period": art["metrics"].get("test_period", "Sep-2026 to Dec-2026"),
        "date_range": art["metrics"].get("date_range", "Jan-2025 to Dec-2026"),
        "total_crops": len(cm),
        "crops_passing_12_pct": passed_all,
        "overall_mape_pct": art["metrics"].get("mape_pct"),
        "core_report": rows,
    })


@app.route("/api/r2/forecast", methods=["POST"])
@limiter.limit("30 per minute")
def r2_forecast():
    """Return LightGBM 7-day price forecast, historical backtest chart series, and market situation."""
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Please provide valid JSON input."}), 400

    crop_name = clean_text(data.get("crop", ""), 80)
    region = clean_text(data.get("region", "All"), 60) or "All"
    start_date = data.get("start_date")
    clean_start = clean_text(start_date, 20) if start_date else None
    if clean_start and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", clean_start):
        return jsonify({"error": "start_date must be in YYYY-MM-DD format."}), 400

    if not crop_name:
        return jsonify({"error": "Please select a crop to forecast."}), 400

    try:
        result = forecast_and_backtest(
            crop_query=crop_name,
            region=region,
            start_date=clean_start,
        )
        return jsonify(result)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except Exception:
        app.logger.exception("R2 LightGBM forecast failed")
        return jsonify({"error": "Could not generate forecast. Please try again."}), 500


# R3: Daily automatic Agmarknet fetch scheduler (runs daily at 08:00 local time)
SCHEDULER = BackgroundScheduler(daemon=True)


def _get_next_run_iso():
    job = SCHEDULER.get_job("daily_agmarknet_fetch")
    if job and job.next_run_time:
        return job.next_run_time.isoformat(timespec="seconds")
    return None


@app.route("/api/r3/freshness", methods=["GET"])
def r3_freshness():
    """Return data freshness status (>48h warning), fetch log, fetched live crop records, and 3x/day schedule."""
    live_data = get_live_prices()
    return jsonify({
        "freshness": get_freshness(next_run_iso=_get_next_run_iso()),
        "fetch_log": get_fetch_log()[:10],
        "live_records": live_data.get("records", []),
        "notification_schedule": get_notification_schedule_status(),
    })


@app.route("/api/r3/notification-schedule", methods=["GET"])
def r3_notification_schedule():
    """Return the 3-times-a-day notification schedule (Morning, Afternoon, Night)."""
    return jsonify(get_notification_schedule_status())


@app.route("/api/r3/fetch-now", methods=["POST"])
@require_roles("farmer", "fpo_officer", "admin")
@limiter.limit("5 per minute")
def r3_fetch_now():
    """Trigger an immediate data.gov.in Agmarknet fetch (authenticated roles, rate-limited & audited)."""
    res = fetch_agmarknet_daily(trigger="manual")
    live_data = get_live_prices()
    res["freshness"] = get_freshness(next_run_iso=_get_next_run_iso())
    res["fetch_log"] = get_fetch_log()[:10]
    res["live_records"] = live_data.get("records", [])
    log_audit(
        action="FETCH_TRIGGERED",
        user_email=g.current_user.get("email", "unknown"),
        role=g.current_user.get("role", "unknown"),
        status=res.get("log_entry", {}).get("status", "OK"),
        details=f"Manual Agmarknet fetch ({res.get('log_entry', {}).get('records_fetched', 0)} records)",
    )
    return jsonify(res), 200


@app.route("/api/r3/weather", methods=["POST"])
@limiter.limit("30 per minute")
def r3_weather():
    """Fetch live Open-Meteo weather & 7-day harvest/spoilage context."""
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify({"error": "Please provide valid JSON input."}), 400
    location = clean_text(data.get("location", "Kakinada"), 120) or "Kakinada"
    try:
        lat_val, lon_val = validate_lat_lon(data.get("lat"), data.get("lon"))
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    try:
        return jsonify(fetch_weather(location_text=location, lat=lat_val, lon=lon_val))
    except Exception:
        app.logger.exception("Open-Meteo weather fetch failed")
        return jsonify({"error": "Could not fetch live weather from Open-Meteo right now."}), 502


def _alerts_for_current_user():
    user = g.current_user
    role = str(user.get("role", "farmer")).lower()
    return list_alerts(
        owner_id=user.get("id"),
        owner_email=user.get("email", ""),
        role=role,
        mask_contact=(role == "fpo_officer"),
    )


@app.route("/api/r3/alerts", methods=["GET", "POST"])
@require_auth
@limiter.limit("30 per minute")
def r3_alerts():
    user = g.current_user
    role = str(user.get("role", "farmer")).lower()

    if request.method == "GET":
        return jsonify({"alerts": _alerts_for_current_user()})

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON input."}), 400
    try:
        target_price = float(data.get("target_price", 0))
    except (TypeError, ValueError):
        return jsonify({"error": "Target price must be a valid number."}), 400
    if not math.isfinite(target_price):
        return jsonify({"error": "Target price must be a finite number."}), 400

    try:
        alert = create_alert(
            crop=clean_text(data.get("crop", ""), 80),
            target_price=target_price,
            condition=clean_text(data.get("condition", "above"), 16),
            phone=clean_text(data.get("phone", ""), 20),
            note=clean_text(data.get("note", ""), 200),
            owner_id=user.get("id", ""),
            owner_email=user.get("email", ""),
        )
        log_audit(
            action="ALERT_CREATED",
            user_email=user.get("email", "unknown"),
            role=role,
            status="OK",
            details=f"{alert['crop']} {alert['condition']} Rs.{alert['target_price']}/q",
        )
        return jsonify({"alert": alert, "alerts": _alerts_for_current_user()}), 201
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400


@app.route("/api/r3/alerts/<alert_id>", methods=["DELETE"])
@require_auth
@limiter.limit("20 per minute")
def r3_delete_alert(alert_id: str):
    if not is_valid_alert_id(alert_id):
        return jsonify({"error": "Invalid alert ID format."}), 400
    user = g.current_user
    role = str(user.get("role", "farmer")).lower()
    target = get_alert_by_id(alert_id)
    if not target:
        return jsonify({"error": "Alert not found."}), 404
    if role != "admin" and not alert_belongs_to(target, user.get("id", ""), user.get("email", "")):
        log_audit(
            action="FORBIDDEN_ACCESS",
            user_email=user.get("email", "unknown"),
            role=role,
            status="DENIED",
            details=f"Tried DELETE alert {alert_id} owned by another user",
        )
        return jsonify({"error": "Forbidden: you can only delete your own price alerts."}), 403

    delete_alert(alert_id)
    log_audit(
        action="ALERT_DELETED",
        user_email=user.get("email", "unknown"),
        role=role,
        status="OK",
        details=f"Deleted alert {alert_id} ({target.get('crop', '')})",
    )
    return jsonify({"deleted": True, "alerts": _alerts_for_current_user()})


@app.route("/api/r3/alerts/<alert_id>/sold", methods=["POST"])
@require_auth
@limiter.limit("20 per minute")
def r3_mark_alert_sold(alert_id: str):
    if not is_valid_alert_id(alert_id):
        return jsonify({"error": "Invalid alert ID format."}), 400
    user = g.current_user
    role = str(user.get("role", "farmer")).lower()
    target = get_alert_by_id(alert_id)
    if not target:
        return jsonify({"error": "Alert not found."}), 404
    if role != "admin" and not alert_belongs_to(target, user.get("id", ""), user.get("email", "")):
        log_audit(
            action="FORBIDDEN_ACCESS",
            user_email=user.get("email", "unknown"),
            role=role,
            status="DENIED",
            details=f"Tried marking SOLD on alert {alert_id} owned by another user",
        )
        return jsonify({"error": "Forbidden: you can only mark your own stock alert as sold."}), 403

    alert = mark_alert_sold(alert_id)
    log_audit(
        action="ALERT_MARKED_SOLD",
        user_email=user.get("email", "unknown"),
        role=role,
        status="OK",
        details=f"Marked {alert.get('crop', '')} alert {alert_id} as SOLD",
    )
    return jsonify({"alert": alert, "alerts": _alerts_for_current_user()})


@app.route("/api/r3/alerts/check", methods=["POST"])
@require_auth
@limiter.limit("15 per minute")
def r3_check_alerts():
    """Check alerts against latest prices (role-scoped; only owner or admin may simulate an alert)."""
    user = g.current_user
    role = str(user.get("role", "farmer")).lower()
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON input."}), 400
    sim_id = clean_text(data.get("simulate_alert_id"), 64) if data.get("simulate_alert_id") else None
    sim_price = data.get("simulate_price")

    if sim_id:
        if not is_valid_alert_id(sim_id):
            return jsonify({"error": "Invalid alert ID format."}), 400
        target = get_alert_by_id(sim_id)
        if not target:
            return jsonify({"error": "Alert not found."}), 404
        # Only the owning farmer or an admin may mutate/simulate an alert (FPO oversight is read-only)
        if role != "admin" and not alert_belongs_to(target, user.get("id", ""), user.get("email", "")):
            log_audit(
                action="FORBIDDEN_ACCESS",
                user_email=user.get("email", "unknown"),
                role=role,
                status="DENIED",
                details=f"Tried simulating alert {sim_id} owned by another user",
            )
            return jsonify({"error": "Forbidden: only the alert owner or admin can trigger a demo alert."}), 403

    sim_price_val = None
    if sim_price is not None:
        try:
            sim_price_val = float(sim_price)
        except (TypeError, ValueError):
            return jsonify({"error": "Simulated price must be a valid number."}), 400
        if not math.isfinite(sim_price_val) or sim_price_val <= 0 or sim_price_val > 10_000_000:
            return jsonify({"error": "Simulated price must be between ₹1 and ₹1,00,00,000."}), 400

    result = evaluate_alerts(simulate_alert_id=sim_id, simulate_price=sim_price_val)
    scoped_alerts = _alerts_for_current_user()
    scoped_ids = {a.get("id") for a in scoped_alerts}
    result["alerts"] = scoped_alerts
    result["newly_triggered"] = [a for a in result.get("newly_triggered", []) if a.get("id") in scoped_ids]
    if result.get("newly_triggered"):
        log_audit(
            action="ALERT_TRIGGERED",
            user_email=user.get("email", "unknown"),
            role=role,
            status="OK",
            details=f"Triggered {len(result['newly_triggered'])} alert(s): {', '.join(a.get('crop','') for a in result['newly_triggered'][:3])}",
        )
    return jsonify(result)


# R4: FPO Officer & Admin protected endpoints
@app.route("/api/fpo/farmers", methods=["GET"])
@require_roles("fpo_officer", "admin")
@limiter.limit("30 per minute")
def fpo_farmers():
    """FPO Officer & Admin overview of farmers scoped strictly to FPO's place, with Unique Farmer IDs and SOLD crops."""
    viewer = g.current_user
    viewer_role = str(viewer.get("role", "")).lower()
    viewer_location = str(viewer.get("location", "")).strip()

    all_users = load_users()
    all_alerts = list_alerts(role="admin")
    farmers_out = []
    ready_to_sell_alerts = []
    crop_counts: dict[str, int] = {}
    for u in all_users:
        if str(u.get("role", "")).lower() != "farmer":
            continue
        farmer_location = str(u.get("location", "")).strip()
        # Scope FPO Officer strictly to farmers from the FPO's respective place
        if viewer_role == "fpo_officer" and not locations_match(viewer_location, farmer_location):
            continue

        uid = u.get("id", "")
        u_email = str(u.get("email", "")).lower()
        owned = [a for a in all_alerts if alert_belongs_to(a, uid, u_email)]
        masked_owned = list_alerts(
            owner_id=uid,
            owner_email=u_email,
            role="farmer",
            mask_contact=True,
        )
        for a in masked_owned:
            cname = str(a.get("crop", "")).strip()
            if cname:
                crop_counts[cname] = crop_counts.get(cname, 0) + 1
            if a.get("status") in ("TRIGGERED", "SOLD"):
                ready_to_sell_alerts.append({
                    "id": a.get("id", ""),
                    "farmer_id": u.get("farmer_id", uid),
                    "farmer_name": u.get("full_name", ""),
                    "location": farmer_location,
                    "crop": cname,
                    "target_price": a.get("target_price"),
                    "current_price": a.get("current_price"),
                    "status": a.get("status"),
                    "phone_masked": a.get("phone", ""),
                    "at": a.get("sold_at") or a.get("triggered_at"),
                })
        sold_crops = [
            {
                "id": a.get("id", ""),
                "crop": a.get("crop", ""),
                "sold_price": a.get("current_price"),
                "target_price": a.get("target_price"),
                "sold_at": a.get("sold_at") or a.get("triggered_at"),
            }
            for a in masked_owned
            if a.get("status") == "SOLD"
        ]
        farmers_out.append({
            "id": uid,
            "farmer_id": u.get("farmer_id", ""),
            "full_name": u.get("full_name", ""),
            "email": u.get("email", ""),
            "role": "farmer",
            "location": farmer_location,
            "alerts_total": len(owned),
            "alerts_active": sum(1 for a in owned if a.get("status") == "ACTIVE"),
            "alerts_triggered": sum(1 for a in owned if a.get("status") == "TRIGGERED"),
            "alerts_sold": len(sold_crops),
            "ready_to_sell_count": sum(1 for a in owned if a.get("status") == "TRIGGERED"),
            "sold_crops": sold_crops,
            "recent_alerts": [
                {
                    "id": a.get("id", ""),
                    "crop": a.get("crop", ""),
                    "condition": a.get("condition", "above"),
                    "target_price": a.get("target_price"),
                    "current_price": a.get("current_price"),
                    "status": a.get("status", "ACTIVE"),
                    "phone_masked": a.get("phone", ""),
                }
                for a in masked_owned[:5]
            ],
        })

    # Compute top crops available in the FPO's area (combine farmer crops + live dataset)
    top_area_crops = []
    region_hint = "South" if any(k in viewer_location.lower() for k in ("andhra", "telangana", "guntur", "kakinada", "tamil", "kerala", "karnataka", "chennai", "hyderabad", "bengaluru", "kochi", "madurai", "puducherry")) else "North" if viewer_location else "All"
    for item in list_all_crops(region=region_hint)[:8]:
        top_area_crops.append({
            "commodity": item["commodity"],
            "group": item["group"],
            "price": item["today"],
            "farmer_listings": crop_counts.get(item["commodity"], 0),
        })

    log_audit(
        action="FPO_VIEW_FARMERS",
        user_email=viewer.get("email", "unknown"),
        role=viewer_role,
        status="OK",
        details=f"Viewed {len(farmers_out)} farmer profiles (area: {viewer_location or 'ALL'})",
    )
    return jsonify({
        "farmers": farmers_out,
        "count": len(farmers_out),
        "area_filter": viewer_location if viewer_role == "fpo_officer" else "All India",
        "ready_to_sell_alerts": ready_to_sell_alerts,
        "top_area_crops": top_area_crops,
        "notification_schedule": get_notification_schedule_status(),
    })


@app.route("/api/admin/users", methods=["GET"])
@require_roles("admin")
@limiter.limit("30 per minute")
def admin_users():
    """Admin-only sanitized user directory (password hashes strictly excluded)."""
    users = [sanitize_user(u) for u in load_users()]
    return jsonify({"users": users, "count": len(users)})


@app.route("/api/admin/audit-logs", methods=["GET"])
@require_roles("admin")
@limiter.limit("30 per minute")
def admin_audit_logs():
    """Admin-only audit trail showing user, timestamp, role, action, status, and IP."""
    try:
        limit = int(request.args.get("limit", 100))
    except (TypeError, ValueError):
        limit = 100
    logs = get_audit_logs(limit=limit)
    return jsonify({"logs": logs, "count": len(logs)})


@app.route("/api/admin/overview", methods=["GET"])
@require_roles("admin")
@limiter.limit("30 per minute")
def admin_overview():
    """Admin-only pin-to-pin CropBridge AI overview with accuracy, farmers, FPOs, and live counts."""
    all_users = load_users()
    all_alerts = list_alerts(role="admin")
    farmers = []
    fpos = []
    for u in all_users:
        r = str(u.get("role", "")).lower()
        if r == "farmer":
            uid = u.get("id", "")
            em = str(u.get("email", "")).lower()
            owned = [a for a in all_alerts if alert_belongs_to(a, uid, em)]
            farmers.append({
                **sanitize_user(u),
                "alerts_total": len(owned),
                "alerts_triggered": sum(1 for a in owned if a.get("status") == "TRIGGERED"),
                "alerts_sold": sum(1 for a in owned if a.get("status") == "SOLD"),
            })
        elif r == "fpo_officer":
            fpo_loc = str(u.get("location", "")).strip()
            managed = sum(
                1 for fu in all_users
                if str(fu.get("role", "")).lower() == "farmer"
                and locations_match(fpo_loc, fu.get("location", ""))
            )
            fpos.append({
                **sanitize_user(u),
                "farmers_in_area": managed,
            })

    lgbm = get_lgbm_metrics()
    from lgbm_forecast import get_artifact
    art = get_artifact()
    cm = art.get("crop_metrics", {})
    passing = sum(1 for v in cm.values() if v.get("mape_pct", 999) <= 12.0)

    return jsonify({
        "summary": {
            "total_farmers": len(farmers),
            "total_fpos": len(fpos),
            "total_alerts": len(all_alerts),
            "total_sold": sum(1 for a in all_alerts if a.get("status") == "SOLD"),
            "mandis_curated": 214,
            "total_crops": len(cm) or 178,
            "crops_passing_12_pct": passing,
            "model_accuracy_pct": lgbm.get("accuracy_pct"),
            "model_mape_pct": lgbm.get("mape_pct"),
            "model_r2": lgbm.get("r2_score"),
            "model_mae": lgbm.get("mae_inr_per_quintal"),
            "model_rmse": lgbm.get("rmse_inr_per_quintal"),
            "model_library": lgbm.get("library"),
            "date_range": lgbm.get("date_range"),
            "test_period": lgbm.get("test_period"),
            "raw_rows": lgbm.get("raw_rows"),
        },
        "farmers": farmers,
        "fpos": fpos,
        "notification_schedule": get_notification_schedule_status(),
        "features": list_features(),
    })


@app.route("/api/features", methods=["GET"])
def public_list_features():
    return jsonify({"features": list_features()})


@app.route("/api/admin/features", methods=["POST"])
@require_roles("admin")
@limiter.limit("20 per minute")
def admin_add_feature():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON input."}), 400
    try:
        item = add_feature(
            title=clean_text(data.get("title", ""), 90),
            description=clean_text(data.get("description", ""), 280),
            status=clean_text(data.get("status", "PLANNED"), 20),
            enabled=bool(data.get("enabled", True)),
        )
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    log_audit(
        action="FEATURE_ADDED",
        user_email=g.current_user.get("email", "unknown"),
        role="admin",
        status="OK",
        details=f"Added feature: {item['title']} ({item['status']})",
    )
    return jsonify({"feature": item, "features": list_features()}), 201


@app.route("/api/admin/features/<feature_id>", methods=["PATCH", "DELETE"])
@require_roles("admin")
@limiter.limit("20 per minute")
def admin_modify_feature(feature_id: str):
    if not is_valid_alert_id(feature_id):
        return jsonify({"error": "Invalid feature ID."}), 400
    if request.method == "DELETE":
        if not delete_feature(feature_id):
            return jsonify({"error": "Feature not found."}), 404
        log_audit(
            action="FEATURE_DELETED",
            user_email=g.current_user.get("email", "unknown"),
            role="admin",
            status="OK",
            details=f"Deleted feature {feature_id}",
        )
        return jsonify({"deleted": True, "features": list_features()})

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON input."}), 400
    updated = update_feature(feature_id, data)
    if not updated:
        return jsonify({"error": "Feature not found."}), 404
    log_audit(
        action="FEATURE_UPDATED",
        user_email=g.current_user.get("email", "unknown"),
        role="admin",
        status="OK",
        details=f"Updated {updated['title']} (status={updated['status']}, enabled={updated['enabled']})",
    )
    return jsonify({"feature": updated, "features": list_features()})


# R5: Real Telugu/Hindi/English TTS audio endpoint (fixes Windows missing te-IN voice pack)
_TTS_CACHE: dict[tuple[str, str], bytes] = {}
_TTS_ALLOWED_LANGS = {"en": "en", "te": "te", "hi": "hi"}


@app.route("/api/tts", methods=["POST"])
@limiter.limit("30 per minute")
def text_to_speech():
    """Synthesize fluent Telugu/Hindi/English MP3 audio so every browser reads the full script."""
    import io
    from flask import Response
    from gtts import gTTS

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON input."}), 400

    text = clean_text(data.get("text", ""), 500)
    lang_code = clean_text(data.get("lang", "en"), 10).lower()[:2]
    gtts_lang = _TTS_ALLOWED_LANGS.get(lang_code)

    if not text:
        return jsonify({"error": "Text is required for speech output."}), 400
    if not gtts_lang:
        return jsonify({"error": "Unsupported language. Use en, te, or hi."}), 400

    cache_key = (gtts_lang, text)
    audio_bytes = _TTS_CACHE.get(cache_key)
    if audio_bytes is None:
        try:
            buf = io.BytesIO()
            tld = "co.in" if gtts_lang == "en" else "com"
            gTTS(text=text, lang=gtts_lang, tld=tld).write_to_fp(buf)
            audio_bytes = buf.getvalue()
            if len(_TTS_CACHE) > 80:
                _TTS_CACHE.clear()
            _TTS_CACHE[cache_key] = audio_bytes
        except Exception:
            app.logger.exception("TTS synthesis failed")
            return jsonify({"error": "Voice synthesis is temporarily unavailable."}), 502

    return Response(
        audio_bytes,
        mimetype="audio/mpeg",
        headers={"Cache-Control": "public, max-age=3600"},
    )


@app.route("/api/r4/rate-limit-test", methods=["POST"])
@require_auth
@limiter.limit("3 per minute")
def r4_rate_limit_test():
    """Safe demo endpoint capped at 3 req/min so MC evaluators can trigger HTTP 429 cleanly."""
    log_audit(
        action="RATE_LIMIT_TEST",
        user_email=g.current_user.get("email", "unknown"),
        role=g.current_user.get("role", "unknown"),
        status="OK",
        details="Rate-limit test call succeeded (limit: 3/min)",
    )
    return jsonify({
        "ok": True,
        "message": "Request allowed! Tap rapidly 4 times within 1 minute to trigger HTTP 429.",
        "limit": "3 per minute",
    })


def _is_today_fetched() -> bool:
    import datetime as dt
    fresh = get_freshness()
    data_date = str(fresh.get("data_date") or "").strip()
    today = dt.date.today()
    for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y"):
        try:
            return dt.datetime.strptime(data_date, fmt).date() >= today
        except ValueError:
            continue
    return False


def _run_catchup_if_needed(force_after_8: bool = True):
    import datetime as dt
    if _is_today_fetched():
        return
    if force_after_8 and dt.datetime.now().hour < 8:
        return
    try:
        fetch_agmarknet_daily(trigger="scheduled")
    except Exception:
        app.logger.exception("Catch-up Agmarknet fetch failed")


def _scheduled_slot_fetch_and_notify():
    """Run strictly 3 times a day: Morning (08:00), Afternoon (14:00), Night (20:00)."""
    allowed, status = try_consume_notification_slot()
    if not allowed:
        return
    res = fetch_agmarknet_daily(trigger=f"scheduled-{status['current_slot']}")
    log_audit(
        action="SCHEDULED_NOTIFY_SLOT",
        user_email="system",
        role="system",
        status="OK",
        details=f"Dispatched {status['current_label']} notification batch ({len(res.get('triggered_alerts', []))} triggered)",
    )


def start_daily_scheduler():
    if not SCHEDULER.running:
        # 3 times a day only: Morning (08:00), Afternoon (14:00), Night (20:00)
        SCHEDULER.add_job(
            func=_scheduled_slot_fetch_and_notify,
            trigger="cron",
            hour="8,14,20",
            minute=0,
            id="daily_agmarknet_fetch",
            misfire_grace_time=3600 * 6,
            coalesce=True,
            replace_existing=True,
        )
        # Lightweight catch-up check every 15 min in case system slept past 08:00 / 14:00 / 20:00
        SCHEDULER.add_job(
            func=lambda: _run_catchup_if_needed(force_after_8=True),
            trigger="interval",
            minutes=15,
            id="daily_agmarknet_catchup",
            coalesce=True,
            replace_existing=True,
        )
        SCHEDULER.start()
        # Run immediate catch-up in background on startup if today's live data isn't fetched yet
        import threading
        threading.Thread(target=_run_catchup_if_needed, kwargs={"force_after_8": True}, daemon=True).start()


if __name__ == "__main__":
    start_daily_scheduler()
    app.run(host="127.0.0.1", port=5000, debug=False)
