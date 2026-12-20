import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Bell,
  BellRing,
  CheckCircle2,
  CloudRain,
  Clock,
  Loader2,
  MessageCircle,
  MessageSquare,
  RefreshCw,
  Trash2,
  Zap,
  Thermometer,
  Wind,
  Droplets,
} from "lucide-react";
import { formatRupees } from "../data/cropsData";
import { getAuthHeaders } from "../services/authService";
import { useLanguage } from "../i18n/LanguageContext";
import { localizeMarketText } from "../i18n/localizeNames";
import { SpeakButton } from "../components/SpeakButton";
import { VoiceInputButton } from "../components/VoiceInputButton";

const API_URL = "http://127.0.0.1:5000";

function formatTimestamp(iso) {
  if (!iso) return "Not yet";
  try {
    return new Date(iso).toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function LiveAlertsPanel({ sharedLocation = "", onLocationChange, onAlertTriggered }) {
  const { lang, t } = useLanguage();
  const [freshness, setFreshness] = useState(null);
  const [fetchLog, setFetchLog] = useState([]);
  const [liveRecords, setLiveRecords] = useState([]);
  const [fetchingNow, setFetchingNow] = useState(false);
  const [fetchError, setFetchError] = useState("");

  const [weatherLoc, setWeatherLoc] = useState(sharedLocation || "");
  const [weather, setWeather] = useState(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState("");

  const [crops, setCrops] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [alertCrop, setAlertCrop] = useState("Rice");
  const [alertCondition, setAlertCondition] = useState("above");
  const [alertTarget, setAlertTarget] = useState("4500");
  const [alertPhone, setAlertPhone] = useState("");
  const [alertBanner, setAlertBanner] = useState("");
  const [alertBannerType, setAlertBannerType] = useState("success");
  const [checkingAlerts, setCheckingAlerts] = useState(false);
  const [pushPerm, setPushPerm] = useState(() =>
    typeof Notification !== "undefined" ? Notification.permission : "unsupported"
  );

  async function loadFreshness() {
    try {
      const res = await fetch(`${API_URL}/api/r3/freshness`);
      if (!res.ok) return;
      const json = await res.json();
      setFreshness(json.freshness);
      setFetchLog(json.fetch_log || []);
    } catch {
      // handled cleanly by UI state
    }
  }

  async function loadAlerts() {
    try {
      const res = await fetch(`${API_URL}/api/r3/alerts`, {
        headers: getAuthHeaders(),
      });
      if (!res.ok) return;
      const json = await res.json();
      setAlerts(json.alerts || []);
    } catch {
      // ignore
    }
  }

  async function loadWeather(loc = weatherLoc) {
    const clean = String(loc ?? "").trim();
    if (!clean) {
      setWeather(null);
      return;
    }
    setWeatherError("");
    setWeatherLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/r3/weather`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ location: clean }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setWeatherError(json.error || "Could not load weather data.");
        setWeatherLoading(false);
        return;
      }
      setWeather(json);
      onLocationChange?.(clean);
    } catch {
      setWeatherError("Cannot reach weather endpoint. Make sure python app.py is running.");
    } finally {
      setWeatherLoading(false);
    }
  }

  useEffect(() => {
    loadFreshness();
    loadAlerts();
    if (sharedLocation) {
      setWeatherLoc(sharedLocation);
      loadWeather(sharedLocation);
    }
    fetch(`${API_URL}/api/r2/crops?region=All`)
      .then((r) => r.json())
      .then((j) => {
        if (Array.isArray(j.crops)) setCrops(j.crops);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleRunFetchNow() {
    setFetchingNow(true);
    setFetchError("");
    try {
      const res = await fetch(`${API_URL}/api/r3/fetch-now`, {
        method: "POST",
        headers: getAuthHeaders(),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFetchError(
          res.status === 403
            ? t("fetchForbiddenNote")
            : json.error || `Request failed (HTTP ${res.status}).`
        );
        return;
      }
      if (json.freshness) setFreshness(json.freshness);
      if (Array.isArray(json.fetch_log)) setFetchLog(json.fetch_log);
      if (Array.isArray(json.live_records)) setLiveRecords(json.live_records);
      if (json.triggered_alerts?.length) {
        fireBrowserPush(json.triggered_alerts[0]);
        onAlertTriggered?.(json.triggered_alerts[0]);
      }
    } finally {
      setFetchingNow(false);
    }
  }

  function fireBrowserPush(alert) {
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      try {
        new Notification("CropBridge AI Price Alert", {
          body: alert.notification?.message || `${alert.crop} hit Rs.${alert.current_price}/q!`,
        });
      } catch {
        // ignore
      }
    }
  }

  async function handleEnablePush() {
    if (typeof Notification === "undefined") {
      setPushPerm("unsupported");
      return;
    }
    const perm = await Notification.requestPermission();
    setPushPerm(perm);
  }

  async function handleCreateAlert(e) {
    e.preventDefault();
    setAlertBanner("");
    const num = Number(alertTarget);
    if (!Number.isFinite(num) || num <= 0) {
      setAlertBannerType("error");
      setAlertBanner("Enter a valid target price greater than ₹0.");
      return;
    }
    const res = await fetch(`${API_URL}/api/r3/alerts`, {
      method: "POST",
      headers: getAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        crop: alertCrop,
        condition: alertCondition,
        target_price: num,
        phone: alertPhone,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      setAlerts(json.alerts || []);
      setAlertBannerType("success");
      setAlertBanner(`Alert saved for ${alertCrop} (${alertCondition} ₹${num}/q).`);
    } else {
      setAlertBannerType("error");
      setAlertBanner(json.error || "Could not save alert.");
    }
  }

  async function handleDeleteAlert(id) {
    const res = await fetch(`${API_URL}/api/r3/alerts/${id}`, {
      method: "DELETE",
      headers: getAuthHeaders(),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      setAlerts(json.alerts || []);
    } else if (json.error) {
      setAlertBannerType("error");
      setAlertBanner(`HTTP ${res.status}: ${json.error}`);
    }
  }

  async function handleCheckAlerts(simulateAlert = null) {
    setCheckingAlerts(true);
    setAlertBanner("");
    try {
      const body = simulateAlert
        ? {
            simulate_alert_id: simulateAlert.id,
            simulate_price:
              simulateAlert.condition === "above"
                ? Number(simulateAlert.target_price) + 120
                : Math.max(100, Number(simulateAlert.target_price) - 120),
          }
        : {};
      const res = await fetch(`${API_URL}/api/r3/alerts/check`, {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAlertBannerType("error");
        setAlertBanner(`HTTP ${res.status}: ${json.error || "Could not check alerts."}`);
        return;
      }
      setAlerts(json.alerts || []);
      if (json.newly_triggered?.length) {
        const first = json.newly_triggered[0];
        setAlertBannerType("success");
        setAlertBanner(`Alert Triggered! ${first.notification?.message}`);
        fireBrowserPush(first);
        onAlertTriggered?.(first);
      } else {
        setAlertBannerType("success");
        setAlertBanner("All alerts checked. None reached target price yet.");
      }
    } finally {
      setCheckingAlerts(false);
    }
  }

  return (
    <div className="r1-stack">
      <div className="r1-header">
        <span className="r1-badge">{t("liveBadge")}</span>
        <h1 className="auth-title" style={{ fontSize: 22 }}>
          {t("liveTitle")}
        </h1>
        <p className="field-hint">{t("liveSub")}</p>
      </div>

      {/* 1. Data Freshness Card (>48h Warning) */}
      <section className={`card freshness-card ${freshness?.is_stale ? "stale" : "fresh"}`}>
        <div className="revenue-top">
          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
            {freshness?.is_stale ? (
              <AlertTriangle size={18} color="#b42318" aria-hidden="true" />
            ) : (
              <CheckCircle2 size={18} color="#1f6b36" aria-hidden="true" />
            )}
            <h3 className="section-title" style={{ fontSize: 15.5 }}>
              {t("freshnessTitle")}
            </h3>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {freshness && (
              <SpeakButton
                text={t("freshnessSpeech", {
                  source: freshness.source,
                  date: freshness.data_date,
                  status: freshness.is_stale ? t("staleFull") : t("freshLabel"),
                })}
                compact
              />
            )}
            <span className={`fresh-pill ${freshness?.is_stale ? "stale" : "fresh"}`}>
              {freshness?.is_stale ? t("staleFull") : t("freshLabel")}
            </span>
          </div>
        </div>

        <div className="fresh-meta">
          <div>
            <span>{t("sourceLabel")}</span>
            <strong>{freshness?.source || "..."}</strong>
          </div>
          <div>
            <span>{t("dataDateLabel")}</span>
            <strong>{freshness?.data_date || "—"}</strong>
          </div>
          <div>
            <span>{t("ageLabel")}</span>
            <strong>
              {freshness?.age_hours !== null && freshness?.age_hours !== undefined
                ? `${freshness.age_hours}h`
                : "—"}
            </strong>
          </div>
          <div>
            <span>{t("nextAutoFetch")}</span>
            <strong>{formatTimestamp(freshness?.next_scheduled_run)}</strong>
          </div>
        </div>

        {freshness?.warning && (
          <div className="alert-box error" role="alert">
            <AlertTriangle size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{freshness.warning}</span>
          </div>
        )}

        <button
          type="button"
          className="primary-btn"
          onClick={handleRunFetchNow}
          disabled={fetchingNow}
        >
          {fetchingNow ? <Loader2 size={16} className="spin-icon" aria-hidden="true" /> : <RefreshCw size={16} aria-hidden="true" />}
          {fetchingNow ? t("fetchingData") : t("runFetchNow")}
        </button>

        {fetchError && (
          <div className="alert-box error" role="alert">
            <AlertTriangle size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{fetchError}</span>
          </div>
        )}

        {!freshness?.has_api_key && (
          <span className="field-hint">
            <code>DATA_GOV_API_KEY</code> → <code>.env</code>
          </span>
        )}
      </section>

      {/* 2. Fetched Live Crops (all records fetched by the system so far) */}
      <section className="card">
        <div className="revenue-top">
          <h3 className="section-title" style={{ fontSize: 15.5 }}>
            {t("fetchedCropsTitle")}
          </h3>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {liveRecords.length > 0 && (
              <SpeakButton
                text={t("fetchedListSpeech", {
                  count: liveRecords.length,
                  sample: liveRecords
                    .slice(0, 3)
                    .map((r) => `${r.commodity} ${Math.round(Number(r.modal_price || 0))}`)
                    .join(", "),
                })}
                compact
              />
            )}
            <span className="best-tag">
              {liveRecords.length} {t("recordsLabel")}
            </span>
          </div>
        </div>
        <p className="field-hint">{t("fetchedCropsSub")}</p>

        {liveRecords.length === 0 ? (
          <p className="field-hint">{t("noFetchedCrops")}</p>
        ) : (
          <div className="log-list" style={{ maxHeight: 320, overflowY: "auto" }}>
            {liveRecords.map((rec, idx) => (
              <div key={`${rec.commodity}-${rec.market}-${rec.arrival_date}-${idx}`} className="log-row">
                <div className="log-row-top">
                  <strong style={{ fontSize: 13.5, color: "var(--ink)" }}>
                    {rec.commodity}
                    {rec.variety && rec.variety !== rec.commodity ? ` (${rec.variety})` : ""}
                  </strong>
                  <strong style={{ fontSize: 13, color: "#2f6b3e", whiteSpace: "nowrap" }}>
                    {rec.modal_price !== null && rec.modal_price !== undefined
                      ? `${formatRupees(rec.modal_price)}/q`
                      : "—"}
                  </strong>
                </div>
                <div className="field-hint">
                  {[rec.market, rec.district, rec.state]
                    .filter(Boolean)
                    .map((p) => localizeMarketText(p, lang))
                    .join(", ")}
                </div>
                <div className="log-row-top" style={{ marginTop: 2 }}>
                  <span className="field-hint">
                    {rec.min_price !== null && rec.max_price !== null && rec.min_price !== undefined && rec.max_price !== undefined
                      ? `${t("minMaxLabel")}: ₹${rec.min_price}–₹${rec.max_price}/q`
                      : t("modalPriceLabel")}
                  </span>
                  <span className="nearest-tag" style={{ fontSize: 10 }}>
                    {rec.arrival_date}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Scheduled Fetch Log */}
      <section className="card">
        <div className="revenue-top">
          <h3 className="section-title" style={{ fontSize: 15.5, display: "flex", alignItems: "center", gap: 6 }}>
            <Clock size={16} color="#2f6b3e" aria-hidden="true" /> {t("fetchLogTitle")}
          </h3>
          <span className="field-hint">{t("dailyAt8")}</span>
        </div>

        {fetchLog.length === 0 ? (
          <p className="field-hint">{t("noFetchYet")}</p>
        ) : (
          <div className="log-list">
            {fetchLog.slice(0, 5).map((entry) => (
              <div key={entry.id} className="log-row">
                <div className="log-row-top">
                  <span
                    className={`log-status ${
                      entry.status === "SUCCESS" || entry.status === "LOCAL_SYNC"
                        ? "ok"
                        : entry.status === "NO_API_KEY"
                          ? "warn"
                          : "err"
                    }`}
                  >
                    {entry.status}
                  </span>
                  <span className="field-hint">
                    {entry.trigger} • {formatTimestamp(entry.timestamp)}
                  </span>
                </div>
                <div className="log-row-msg">
                  {entry.status === "SUCCESS"
                    ? `Fetched ${entry.records_fetched} live records (date: ${entry.data_date}, HTTP ${entry.http_status}).`
                    : entry.error}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Live Weather Context (Open-Meteo) */}
      <section className="card">
        <div className="revenue-top">
          <h3 className="section-title" style={{ fontSize: 15.5, display: "flex", alignItems: "center", gap: 6 }}>
            <CloudRain size={16} color="#1463a5" aria-hidden="true" /> {t("liveWeatherTitle")}
          </h3>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {weather && (
              <SpeakButton
                text={t("weatherSpeech", {
                  loc: weather.location,
                  temp: Math.round(Number(weather.current.temp_c || 0)),
                  hum: Math.round(Number(weather.current.humidity_pct || 0)),
                  rain: weather.summary.total_rain_7d_mm,
                  adv: weather.summary.advisory,
                })}
                compact
              />
            )}
            <span className="nearest-tag">Live</span>
          </div>
        </div>

        <form
          className="voice-input-row"
          onSubmit={(e) => {
            e.preventDefault();
            loadWeather(weatherLoc);
          }}
        >
          <div className="location-row">
            <input
              type="text"
              className="text-input"
              aria-label={t("dynamicLocLabel")}
              placeholder={t("dynamicLocPh")}
              value={weatherLoc}
              onChange={(e) => setWeatherLoc(e.target.value)}
            />
            <button type="submit" className="detect-btn" disabled={weatherLoading}>
              {weatherLoading ? "..." : t("checkBtn")}
            </button>
          </div>
          <VoiceInputButton
            mode="text"
            onValue={(val) => {
              setWeatherLoc(val);
              loadWeather(val);
            }}
          />
        </form>

        {weatherError && (
          <div className="alert-box error">{weatherError}</div>
        )}

        {weather && (
          <>
            <div className="weather-now-grid">
              <div>
                <Thermometer size={15} color="#d97706" aria-hidden="true" />
                <strong>{weather.current.temp_c}°C</strong>
                <small>{weather.current.condition}</small>
              </div>
              <div>
                <Droplets size={15} color="#1463a5" aria-hidden="true" />
                <strong>{weather.current.humidity_pct}%</strong>
                <small>{t("humidity")}</small>
              </div>
              <div>
                <Wind size={15} color="#5c6f63" aria-hidden="true" />
                <strong>{weather.current.wind_kmh} km/h</strong>
                <small>{t("wind")}</small>
              </div>
            </div>

            <div className="alert-box info">
              <span>
                <strong>{weather.location}:</strong> {weather.summary.advisory}
              </span>
            </div>

            <div className="weather-strip">
              {weather.daily.map((d) => (
                <div key={d.date} className="weather-day">
                  <span>{d.label.split(",")[0]}</span>
                  <strong>{Math.round(d.temp_max)}°</strong>
                  <small>{d.rain_prob_pct}% {t("rain")}</small>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* 4. Target Price Alerts (WhatsApp / SMS / Push) */}
      <section className="card">
        <div className="revenue-top">
          <h3 className="section-title" style={{ fontSize: 15.5, display: "flex", alignItems: "center", gap: 6 }}>
            <BellRing size={16} color="#2f6b3e" aria-hidden="true" /> {t("alertsTitle")}
          </h3>
          {pushPerm !== "granted" && pushPerm !== "unsupported" && (
            <button type="button" className="text-link" onClick={handleEnablePush}>
              {t("enablePush")}
            </button>
          )}
        </div>

        <form className="auth-form" style={{ gap: 10 }} onSubmit={handleCreateAlert}>
          <div className="field-group">
            <label htmlFor="al-crop" className="field-label">{t("cropLabel")}</label>
            <div className="voice-input-row">
              <select
                id="al-crop"
                className="text-input"
                value={alertCrop}
                onChange={(e) => setAlertCrop(e.target.value)}
              >
                {crops.length > 0 ? (
                  crops.map((c) => (
                    <option key={c.id} value={c.commodity}>
                      {c.commodity} ({formatRupees(c.today)}/q)
                    </option>
                  ))
                ) : (
                  <option value="Rice">Rice</option>
                )}
              </select>
              <VoiceInputButton
                mode="crop"
                options={crops.length > 0 ? crops.map((c) => c.commodity) : ["Rice"]}
                onValue={(val) => setAlertCrop(val)}
              />
            </div>
          </div>

          <div className="fuel-row" style={{ gridTemplateColumns: "1fr 1fr" }}>
            <select
              className="text-input"
              aria-label="Alert condition"
              value={alertCondition}
              onChange={(e) => setAlertCondition(e.target.value)}
            >
              <option value="above">{t("priceAbove")}</option>
              <option value="below">{t("priceBelow")}</option>
            </select>
            <div className="voice-input-row">
              <input
                type="number"
                className="text-input"
                aria-label={t("targetPricePh")}
                placeholder={t("targetPricePh")}
                value={alertTarget}
                onChange={(e) => setAlertTarget(e.target.value)}
              />
              <VoiceInputButton mode="number" onValue={(val) => setAlertTarget(val)} />
            </div>
          </div>

          <div className="voice-input-row">
            <input
              type="tel"
              className="text-input"
              aria-label={t("phonePh")}
              placeholder={t("phonePh")}
              value={alertPhone}
              onChange={(e) => setAlertPhone(e.target.value)}
            />
            <VoiceInputButton mode="phone" onValue={(val) => setAlertPhone(val)} />
          </div>

          <div className="hero-cta-row">
            <button type="submit" className="primary-btn" style={{ height: 46, fontSize: 14 }}>
              <Bell size={15} aria-hidden="true" /> {t("setAlertBtn")}
            </button>
            <button
              type="button"
              className="secondary-btn"
              style={{ height: 46, fontSize: 14 }}
              onClick={() => handleCheckAlerts()}
              disabled={checkingAlerts || !alerts.length}
            >
              {checkingAlerts ? t("checkingBtn") : t("checkNowBtn")}
            </button>
          </div>
        </form>

        {alertBanner && (
          <div className={`alert-box ${alertBannerType === "error" ? "error" : "success"}`} role="status">
            <span>{alertBanner}</span>
          </div>
        )}

        {alerts.length === 0 ? (
          <p className="field-hint">{t("noAlertsYet")}</p>
        ) : (
          <div className="log-list">
            {alerts.map((a) => {
              const statusText =
                a.status === "SOLD"
                  ? t("statusSold")
                  : a.status === "TRIGGERED"
                    ? t("statusTriggered")
                    : t("statusActive");
              const speechMsg = t("alertSpeech", {
                crop: a.crop,
                cur: Math.round(Number(a.current_price || 0)),
                target: Math.round(Number(a.target_price || 0)),
                status: statusText,
              });
              return (
                <div key={a.id} className={`alert-item-card ${a.status === "TRIGGERED" ? "triggered" : ""}`}>
                  <div className="log-row-top">
                    <strong>
                      {a.crop} ({a.condition === "above" ? "≥" : "≤"} {formatRupees(a.target_price)}/q)
                    </strong>
                    <span className={`log-status ${a.status === "TRIGGERED" || a.status === "SOLD" ? "ok" : "warn"}`}>
                      {statusText}
                    </span>
                  </div>
                  <div className="field-hint">
                    {t("latestLabel")}: <b>{formatRupees(a.current_price)}/q</b> ({a.price_source})
                  </div>

                  <div className="alert-actions-row">
                    <SpeakButton text={speechMsg} compact />
                    <button
                      type="button"
                      className="mini-action-btn trigger"
                      onClick={() => handleCheckAlerts(a)}
                    >
                      <Zap size={12} aria-hidden="true" /> {t("triggerDemoAlert")}
                    </button>
                    {a.notification?.whatsapp_url && (
                      <a
                        href={a.notification.whatsapp_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mini-action-btn wa"
                      >
                        <MessageCircle size={12} aria-hidden="true" /> {t("whatsApp")}
                      </a>
                    )}
                    {a.notification?.sms_url && (
                      <a href={a.notification.sms_url} className="mini-action-btn sms">
                        <MessageSquare size={12} aria-hidden="true" /> {t("sms")}
                      </a>
                    )}
                    <button
                      type="button"
                      className="mini-action-btn del"
                      onClick={() => handleDeleteAlert(a.id)}
                      aria-label={t("deleteAlert")}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
