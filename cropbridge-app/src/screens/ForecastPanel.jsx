import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  BarChart3,
  Calendar,
  CloudRain,
  MapPin,
  TrendingDown,
  TrendingUp,
  Minus,
  Info,
  Target,
} from "lucide-react";
import { formatRupees } from "../data/cropsData";
import { useLanguage } from "../i18n/LanguageContext";
import { SpeakButton } from "../components/SpeakButton";
import { VoiceInputButton } from "../components/VoiceInputButton";

const API_URL = "http://127.0.0.1:5000";

function BacktestChart({ data }) {
  const [hoverIdx, setHoverIdx] = useState(null);

  const chart = useMemo(() => {
    if (!data?.length) return null;
    const W = 380;
    const H = 200;
    const padL = 48;
    const padR = 14;
    const padT = 18;
    const padB = 34;

    const values = data.flatMap((d) => [d.actual_price, d.predicted_price]);
    const rawMin = Math.min(...values);
    const rawMax = Math.max(...values);
    const margin = Math.max((rawMax - rawMin) * 0.14, rawMin * 0.02, 10);
    const yMin = rawMin - margin;
    const yMax = rawMax + margin;

    const xOf = (i) =>
      data.length === 1 ? W / 2 : padL + (i / (data.length - 1)) * (W - padL - padR);
    const yOf = (v) => padT + ((yMax - v) / (yMax - yMin)) * (H - padT - padB);

    const actualPath = data
      .map((d, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(d.actual_price).toFixed(1)}`)
      .join(" ");
    const predPath = data
      .map(
        (d, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(d.predicted_price).toFixed(1)}`
      )
      .join(" ");

    const firstTestIdx = data.findIndex((d) => d.is_test);
    const testStartX = firstTestIdx >= 0 ? xOf(firstTestIdx) : null;

    const yTicks = [0, 0.5, 1].map((t) => {
      const val = yMin + t * (yMax - yMin);
      return { y: yOf(val), label: `₹${Math.round(val).toLocaleString("en-IN")}` };
    });

    return { W, H, padL, padR, padT, padB, xOf, yOf, actualPath, predPath, testStartX, yTicks };
  }, [data]);

  if (!chart) return null;
  const active = hoverIdx !== null ? data[hoverIdx] : data[data.length - 1];

  return (
    <div className="svg-chart-wrap">
      {active && (
        <div className="chart-readout">
          <strong>{active.month}</strong>
          {active.is_test && <span className="holdout-chip">Holdout Test</span>}
          <span>
            Actual: <b style={{ color: "#2f6b3e" }}>{formatRupees(active.actual_price)}</b>
          </span>
          <span>
            Pred: <b style={{ color: "#d97706" }}>{formatRupees(active.predicted_price)}</b>
          </span>
          <span>Err: {active.error_pct}%</span>
        </div>
      )}

      <svg
        viewBox={`0 0 ${chart.W} ${chart.H}`}
        className="svg-chart"
        role="img"
        aria-label="Backtest chart comparing actual vs LightGBM predicted prices"
      >
        {chart.testStartX !== null && (
          <g>
            <rect
              x={chart.testStartX}
              y={chart.padT}
              width={chart.W - chart.padR - chart.testStartX}
              height={chart.H - chart.padT - chart.padB}
              fill="rgba(217, 119, 6, 0.08)"
            />
            <line
              x1={chart.testStartX}
              y1={chart.padT}
              x2={chart.testStartX}
              y2={chart.H - chart.padB}
              stroke="#d97706"
              strokeWidth="1"
              strokeDasharray="3,3"
            />
            <text
              x={chart.testStartX + 4}
              y={chart.padT + 10}
              fontSize="8.5"
              fontWeight="700"
              fill="#b45309"
            >
              Test Period
            </text>
          </g>
        )}

        {chart.yTicks.map((tk, i) => (
          <g key={i}>
            <line
              x1={chart.padL}
              y1={tk.y}
              x2={chart.W - chart.padR}
              y2={tk.y}
              stroke="#e3ebe4"
              strokeWidth="1"
            />
            <text
              x={chart.padL - 5}
              y={tk.y + 3}
              textAnchor="end"
              fontSize="8.5"
              fill="#5c6f63"
            >
              {tk.label}
            </text>
          </g>
        ))}

        <path d={chart.actualPath} fill="none" stroke="#2f6b3e" strokeWidth="2.4" />
        <path
          d={chart.predPath}
          fill="none"
          stroke="#d97706"
          strokeWidth="2.2"
          strokeDasharray="5,4"
        />

        {data.map((d, i) => {
          const cx = chart.xOf(i);
          const cyA = chart.yOf(d.actual_price);
          const cyP = chart.yOf(d.predicted_price);
          const isActive = hoverIdx === i;
          return (
            <g
              key={d.month}
              onMouseEnter={() => setHoverIdx(i)}
              onClick={() => setHoverIdx(i)}
              style={{ cursor: "pointer" }}
            >
              <rect
                x={cx - 8}
                y={chart.padT}
                width="16"
                height={chart.H - chart.padT - chart.padB}
                fill="transparent"
              />
              <circle cx={cx} cy={cyA} r={isActive ? 4.2 : 2.3} fill="#2f6b3e" />
              <circle cx={cx} cy={cyP} r={isActive ? 4.2 : 2.1} fill="#d97706" />
              {(i === 0 || i === data.length - 1 || i % Math.ceil(data.length / 4) === 0) && (
                <text
                  x={cx}
                  y={chart.H - 12}
                  textAnchor="middle"
                  fontSize="8.2"
                  fill="#5c6f63"
                >
                  {d.month.replace("-20", " '")}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <div className="chart-legend">
        <span>
          <i className="leg-line actual" /> Actual Price
        </span>
        <span>
          <i className="leg-line pred" /> LightGBM Predicted
        </span>
        <span>
          <i className="leg-box test" /> Holdout Test (Sep–Dec 2026)
        </span>
      </div>
    </div>
  );
}

function SingleSeriesChart({
  title,
  ariaLabel,
  points,
  color,
  dashed = false,
  band = false,
  legendLabel,
  badgeBg,
}) {
  const [hoverIdx, setHoverIdx] = useState(null);

  const chart = useMemo(() => {
    if (!points?.length) return null;
    const W = 380;
    const H = 175;
    const padL = 48;
    const padR = 14;
    const padT = 18;
    const padB = 34;

    const values = band
      ? points.flatMap((p) => [p.low_price, p.high_price])
      : points.map((p) => p.value);
    const rawMin = Math.min(...values);
    const rawMax = Math.max(...values);
    const margin = Math.max((rawMax - rawMin) * 0.18, rawMin * 0.012, 6);
    const yMin = rawMin - margin;
    const yMax = rawMax + margin;

    const xOf = (i) =>
      points.length === 1 ? W / 2 : padL + (i / (points.length - 1)) * (W - padL - padR);
    const yOf = (v) => padT + ((yMax - v) / (yMax - yMin)) * (H - padT - padB);

    const linePath = points
      .map((p, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(p.value).toFixed(1)}`)
      .join(" ");

    let bandPath = null;
    if (band) {
      const upper = points.map((p, i) => `${xOf(i).toFixed(1)},${yOf(p.high_price).toFixed(1)}`);
      const lower = [...points]
        .reverse()
        .map((p, i) => `${xOf(points.length - 1 - i).toFixed(1)},${yOf(p.low_price).toFixed(1)}`);
      bandPath = `M${upper.join(" L")} L${lower.join(" L")} Z`;
    }

    const yTicks = [0, 0.5, 1].map((t) => {
      const val = yMin + t * (yMax - yMin);
      return { y: yOf(val), label: `₹${Math.round(val).toLocaleString("en-IN")}` };
    });

    return { W, H, padL, padR, padT, padB, xOf, yOf, linePath, bandPath, yTicks };
  }, [points, band]);

  if (!chart) return null;
  const active = hoverIdx !== null ? points[hoverIdx] : points[points.length - 1];

  return (
    <div className="svg-chart-wrap">
      <div className="chart-readout">
        <strong>{title}</strong>
        <span
          className="holdout-chip"
          style={{ color, background: badgeBg }}
        >
          {active.fullLabel}
        </span>
        <span>
          <b style={{ color }}>{formatRupees(active.value)}/q</b>
        </span>
        {band && active.low_price !== undefined && active.high_price !== undefined && (
          <span style={{ fontSize: 11, color: "var(--muted)" }}>
            Low: <b>{formatRupees(active.low_price)}</b> • High: <b>{formatRupees(active.high_price)}</b>
          </span>
        )}
      </div>

      <svg viewBox={`0 0 ${chart.W} ${chart.H}`} className="svg-chart" role="img" aria-label={ariaLabel}>
        {chart.yTicks.map((tk, i) => (
          <g key={i}>
            <line
              x1={chart.padL}
              y1={tk.y}
              x2={chart.W - chart.padR}
              y2={tk.y}
              stroke="#e3ebe4"
              strokeWidth="1"
            />
            <text
              x={chart.padL - 5}
              y={tk.y + 3}
              textAnchor="end"
              fontSize="8.5"
              fill="#5c6f63"
            >
              {tk.label}
            </text>
          </g>
        ))}

        {band && chart.bandPath && (
          <path d={chart.bandPath} fill="rgba(47, 107, 62, 0.14)" />
        )}
        <path
          d={chart.linePath}
          fill="none"
          stroke={color}
          strokeWidth="2.4"
          strokeDasharray={dashed ? "5,4" : undefined}
        />

        {points.map((p, i) => {
          const cx = chart.xOf(i);
          const cy = chart.yOf(p.value);
          const isActive = hoverIdx === i;
          return (
            <g
              key={i}
              onMouseEnter={() => setHoverIdx(i)}
              onClick={() => setHoverIdx(i)}
              style={{ cursor: "pointer" }}
            >
              <rect
                x={cx - 10}
                y={chart.padT}
                width="20"
                height={chart.H - chart.padT - chart.padB}
                fill="transparent"
              />
              <circle
                cx={cx}
                cy={cy}
                r={isActive ? 4.4 : 2.9}
                fill={color}
                stroke="#ffffff"
                strokeWidth="1.2"
              />
              <text
                x={cx}
                y={chart.H - 12}
                textAnchor="middle"
                fontSize="8"
                fill="#5c6f63"
              >
                {p.label}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="chart-legend">
        <span>
          <i className={`leg-line ${dashed ? "pred" : "actual"}`} /> {legendLabel}
        </span>
        {band && (
          <span>
            <i className="leg-box band" /> Confidence Range (±MAPE)
          </span>
        )}
      </div>
    </div>
  );
}

function Forecast7DayChart({ currentPrice, forecast, backtest = [] }) {
  const { t } = useLanguage();
  const { forecastPoints, precastPoints } = useMemo(() => {
    if (!forecast?.length) return { forecastPoints: [], precastPoints: [] };

    const recent = (backtest || []).slice(-3);
    let monthlySlope = 0;
    if (recent.length >= 2) {
      const first = recent[0].actual_price;
      const last = recent[recent.length - 1].actual_price;
      monthlySlope = (last - first) / Math.max(1, recent.length - 1);
    }

    const fPts = [
      {
        label: "Today",
        fullLabel: "Today",
        value: currentPrice,
        low_price: currentPrice,
        high_price: currentPrice,
      },
      ...forecast.map((d) => ({
        label: d.display_date,
        fullLabel: `${d.label} (${d.weekday}, ${d.display_date})`,
        value: d.predicted_price,
        low_price: d.low_price,
        high_price: d.high_price,
      })),
    ];

    const pPts = [
      {
        label: "Today",
        fullLabel: "Today",
        value: currentPrice,
      },
      ...forecast.map((d) => ({
        label: d.display_date,
        fullLabel: `${d.label} (${d.weekday}, ${d.display_date})`,
        value: Math.max(1, Number((currentPrice + monthlySlope * (d.day / 30)).toFixed(2))),
      })),
    ];

    return { forecastPoints: fPts, precastPoints: pPts };
  }, [currentPrice, forecast, backtest]);

  if (!forecastPoints.length) return null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <SingleSeriesChart
        title={t("forecastGraphTitle")}
        ariaLabel={t("forecastGraphTitle")}
        points={forecastPoints}
        color="#2f6b3e"
        band
        legendLabel={t("forecastLegend")}
        badgeBg="#e8f5eb"
      />
      <SingleSeriesChart
        title={t("precastGraphTitle")}
        ariaLabel={t("precastGraphTitle")}
        points={precastPoints}
        color="#d97706"
        dashed
        legendLabel={t("precastLegend")}
        badgeBg="#fef3c7"
      />
    </div>
  );
}

export function ForecastPanel({ initialCrop = "Rice", sharedLocation = "", onLocationChange }) {
  const { t } = useLanguage();
  const [crops, setCrops] = useState([]);
  const [selectedCrop, setSelectedCrop] = useState(initialCrop);
  const [location, setLocation] = useState(sharedLocation || "");
  const [locLoading, setLocLoading] = useState(false);
  const [forecastRegion, setForecastRegion] = useState("All");
  const [data, setData] = useState(null);
  const [report, setReport] = useState(null);
  const [weatherCtx, setWeatherCtx] = useState(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (sharedLocation && !location) {
      setLocation(sharedLocation);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharedLocation]);

  useEffect(() => {
    fetch(`${API_URL}/api/r2/crops?region=All`)
      .then((r) => r.json())
      .then((json) => {
        if (Array.isArray(json.crops) && json.crops.length) {
          setCrops(json.crops);
        }
      })
      .catch(() => {});
    fetch(`${API_URL}/api/r2/backtest-report`)
      .then((r) => r.json())
      .then((json) => {
        if (Array.isArray(json.core_report)) setReport(json);
      })
      .catch(() => {});
  }, []);

  async function loadLocationWeather(locText, coords = null) {
    const clean = String(locText ?? "").trim();
    if (!clean && !coords) {
      setWeatherCtx(null);
      setForecastRegion("All");
      return;
    }
    setWeatherError("");
    setWeatherLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/r3/weather`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          location: clean,
          lat: coords?.lat ?? null,
          lon: coords?.lon ?? null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setWeatherError(json.error || "Could not fetch weather for this location.");
        setWeatherLoading(false);
        return;
      }
      setWeatherCtx(json);
      if (clean) onLocationChange?.(clean);
      // Dynamically pick North or South forecast series based on resolved latitude
      if (typeof json.lat === "number") {
        setForecastRegion(json.lat >= 20.5 ? "North" : "South");
      }
    } catch {
      setWeatherError("Could not reach weather service.");
    } finally {
      setWeatherLoading(false);
    }
  }

  useEffect(() => {
    if (sharedLocation) {
      loadLocationWeather(sharedLocation);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleDetectLocation() {
    setWeatherError("");
    if (!navigator.geolocation) {
      setWeatherError("Location detection is not supported. Enter your village/district manually.");
      return;
    }
    setLocLoading(true);
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        let label = `${coords.latitude.toFixed(3)}, ${coords.longitude.toFixed(3)}`;
        try {
          const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${coords.latitude}&lon=${coords.longitude}`;
          const r = await fetch(url);
          if (r.ok) {
            const d = await r.json();
            const a = d.address || {};
            const place = a.village || a.town || a.city || a.suburb || a.state_district || a.state;
            if (place) {
              label = [place, a.state].filter(Boolean).filter((v, i, arr) => arr.indexOf(v) === i).join(", ");
            }
          }
        } catch {
          // keep coordinate label
        }
        setLocation(label);
        setLocLoading(false);
        loadLocationWeather(label, { lat: coords.latitude, lon: coords.longitude });
      },
      () => {
        setLocLoading(false);
        setWeatherError("Location permission denied. Enter your village or district manually.");
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
  }

  async function runForecast(targetCrop = selectedCrop, targetRegion = forecastRegion) {
    setError("");
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/r2/forecast`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ crop: targetCrop, region: targetRegion }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Could not load LightGBM forecast.");
        setLoading(false);
        return;
      }
      setData(json);
    } catch {
      setError(
        "Cannot reach Flask LightGBM server at http://127.0.0.1:5000. Make sure python app.py is running."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    runForecast(selectedCrop, forecastRegion);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCrop, forecastRegion]);

  const trendMeta =
    data?.market_situation?.trend === "RISING"
      ? { icon: TrendingUp, cls: "trend-up", label: t("trendRising") }
      : data?.market_situation?.trend === "FALLING"
        ? { icon: TrendingDown, cls: "trend-down", label: t("trendFalling") }
        : { icon: Minus, cls: "trend-flat", label: t("trendStable") };
  const TrendIcon = trendMeta.icon;
  const lastDay = data?.forecast_7d?.[data.forecast_7d.length - 1];
  const forecastSpeech = data
    ? t("forecastSpeech", {
        crop: data.crop,
        now: Math.round(Number(data.current_price || 0)),
        day7: Math.round(Number(data.day_7_price || 0)),
        low: Math.round(Number(lastDay?.low_price || data.day_7_price || 0)),
        high: Math.round(Number(lastDay?.high_price || data.day_7_price || 0)),
        trend: trendMeta.label,
        rec: data.market_situation?.recommendation || "",
      })
    : "";

  return (
    <div className="r1-stack">
      <div className="r1-header">
        <span className="r1-badge">{t("forecastBadge")}</span>
        <h1 className="auth-title" style={{ fontSize: 22 }}>
          {t("forecastTitle")}
        </h1>
        <p className="field-hint">{t("forecastSub")}</p>
      </div>

      {/* Controls Card */}
      <div className="card">
        <div className="field-group">
          <label htmlFor="fc-crop" className="field-label">
            {t("selectCropCount", { count: crops.length || 178 })}
          </label>
          <div className="voice-input-row" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: 6, alignItems: "center" }}>
            <select
              id="fc-crop"
              className="text-input"
              value={selectedCrop}
              onChange={(e) => setSelectedCrop(e.target.value)}
            >
              {crops.length > 0 ? (
                crops.map((c) => (
                  <option key={c.id} value={c.commodity}>
                    {c.commodity} — {c.group} ({formatRupees(c.today)}/q)
                  </option>
                ))
              ) : (
                <option value={selectedCrop}>{selectedCrop}</option>
              )}
            </select>
            <VoiceInputButton
              mode="crop"
              options={crops.map((c) => c.commodity)}
              onValue={(val) => setSelectedCrop(val)}
            />
          </div>
        </div>

        <form
          className="field-group"
          onSubmit={(e) => {
            e.preventDefault();
            loadLocationWeather(location);
          }}
        >
          <label htmlFor="fc-loc" className="field-label">
            {t("dynamicLocLabel")}
          </label>
          <div
            className="location-row"
            style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto auto", gap: 6, alignItems: "center" }}
          >
            <input
              id="fc-loc"
              type="text"
              className="text-input"
              placeholder={t("dynamicLocPh")}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            />
            <button
              type="button"
              className="detect-btn"
              onClick={handleDetectLocation}
              disabled={locLoading}
              style={{ height: 44, padding: "0 10px" }}
            >
              <MapPin size={15} aria-hidden="true" />
              {locLoading ? "..." : t("detect")}
            </button>
            <VoiceInputButton
              mode="text"
              onValue={(val) => {
                setLocation(val);
                loadLocationWeather(val);
              }}
            />
          </div>
          <button
            type="submit"
            className="secondary-btn"
            style={{ height: 42, fontSize: 13.5 }}
            disabled={weatherLoading || !location.trim()}
          >
            {weatherLoading ? t("updatingForLoc") : t("updateForLoc")}
          </button>
          {weatherError && <span className="field-error-text">{weatherError}</span>}
        </form>
      </div>

      {error && (
        <div className="alert-box error" role="alert">
          <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{error}</span>
        </div>
      )}

      {loading && !data && (
        <div className="card" style={{ textAlign: "center", color: "var(--muted)" }}>
          {t("runningForecast")}
        </div>
      )}

      {data && (
        <>
          {/* Model Accuracy Card */}
          <section className="card">
            <div className="revenue-top">
              <h3 className="section-title" style={{ fontSize: 15.5, display: "flex", alignItems: "center", gap: 6 }}>
                <Target size={16} color="#2f6b3e" aria-hidden="true" /> {t("modelAccuracyTitle")}
              </h3>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <SpeakButton
                  text={t("accuracySpeech", {
                    acc: data.model_metrics.accuracy_pct,
                    mape: data.model_metrics.mape_pct,
                    r2: data.model_metrics.r2_score,
                  })}
                  compact
                />
                <span className="best-tag">{data.model_metrics.library}</span>
              </div>
            </div>

            <div className="metrics-grid">
              <div className="metric-box highlight">
                <span>{t("modelAccuracyLabel")}</span>
                <strong>{data.model_metrics.accuracy_pct}%</strong>
                <small>MAPE: {data.model_metrics.mape_pct}%</small>
              </div>
              <div className="metric-box">
                <span>{t("r2ScoreLabel")}</span>
                <strong>{data.model_metrics.r2_score}</strong>
                <small>Sep–Dec &apos;26</small>
              </div>
              <div className="metric-box">
                <span>{t("maeRmseLabel")}</span>
                <strong>₹{data.model_metrics.mae_inr_per_quintal}</strong>
                <small>RMSE: ₹{data.model_metrics.rmse_inr_per_quintal}/q</small>
              </div>
              <div className="metric-box">
                <span>{data.crop} {t("backtestLabel")}</span>
                <strong>{data.crop_backtest_metrics.accuracy_pct}%</strong>
                <small>MAE: ₹{data.crop_backtest_metrics.mae_inr_per_quintal}/q</small>
              </div>
            </div>
          </section>

          {/* Live Open-Meteo Weather Context inside 7-Day Forecast (dynamic!) */}
          {weatherCtx ? (
            <section className="card">
              <div className="revenue-top">
                <h3 className="section-title" style={{ fontSize: 15, display: "flex", alignItems: "center", gap: 6 }}>
                  <CloudRain size={16} color="#1463a5" aria-hidden="true" /> {t("weatherCtxTitle")}
                </h3>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <SpeakButton
                  text={t("weatherSpeech", {
                    loc: weatherCtx.location,
                    temp: Math.round(Number(weatherCtx.current.temp_c || 0)),
                    hum: Math.round(Number(weatherCtx.current.humidity_pct || 0)),
                    rain: weatherCtx.summary.total_rain_7d_mm,
                    adv: weatherCtx.summary.advisory,
                  })}
                  compact
                />
                <span className="nearest-tag">Open-Meteo</span>
              </div>
              </div>
              <div className="field-hint">
                <strong>{weatherCtx.location}:</strong> {weatherCtx.current.temp_c}°C,{" "}
                {weatherCtx.current.condition}, {weatherCtx.current.humidity_pct}% {t("humidity")} •{" "}
                7d {t("rain")}: <b>{weatherCtx.summary.total_rain_7d_mm} mm</b>
              </div>
              <div className="alert-box info">
                <span>{weatherCtx.summary.advisory}</span>
              </div>
            </section>
          ) : (
            <section className="card">
              <div className="field-hint">{t("weatherEmptyHint")}</div>
            </section>
          )}

          {/* Present Market Situation */}
          <section className={`situation-card ${trendMeta.cls}`}>
            <div className="advice-top-row">
              <span className="advice-pill">
                <TrendIcon size={14} aria-hidden="true" /> {t("marketTrendLabel")}: {trendMeta.label}
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <SpeakButton text={forecastSpeech} compact />
                <span className="advice-loc">
                  {weatherCtx ? `${weatherCtx.location} (${data.region})` : t("allIndia")}
                </span>
              </div>
            </div>
            <h2 className="advice-headline">
              {formatRupees(data.current_price)} → {formatRupees(data.day_7_price)} / q
              <small style={{ display: "block", fontSize: 13, fontWeight: 600, marginTop: 2 }}>
                {t("expected7dChange")}:{" "}
                {data.expected_7d_change >= 0 ? "+" : "−"}
                {formatRupees(Math.abs(data.expected_7d_change))} (
                {data.expected_7d_change_pct >= 0 ? "+" : ""}
                {data.expected_7d_change_pct}%)
              </small>
            </h2>
            <p style={{ fontSize: 13, lineHeight: 1.45 }}>
              <strong>{data.market_situation.summary}</strong>{" "}
              {data.market_situation.recommendation}
            </p>
            <span className="field-hint" style={{ color: "inherit", opacity: 0.85 }}>
              <Activity size={12} aria-hidden="true" style={{ verticalAlign: "middle", marginRight: 4 }} />
              {data.market_situation.supply_status} • Volatility:{" "}
              {data.market_situation.recent_volatility_pct}%
            </span>
          </section>

          {/* Next 7 Days Price Forecast Chart & Table */}
          <section className="card">
            <h3 className="section-title" style={{ fontSize: 15.5, display: "flex", alignItems: "center", gap: 6 }}>
              <Calendar size={16} color="#2f6b3e" aria-hidden="true" /> {t("next7dTitle")} — {data.crop}
            </h3>
            <Forecast7DayChart
              currentPrice={data.current_price}
              forecast={data.forecast_7d}
              backtest={data.backtest}
            />

            <div className="forecast-list">
              {data.forecast_7d.map((day) => (
                <div key={day.day} className="forecast-row">
                  <div>
                    <strong>
                      {day.label} ({day.weekday}, {day.display_date})
                    </strong>
                    <small className="interval-line">
                      {t("lowLabel")}: <b>{formatRupees(day.low_price)}</b> • {t("highLabel")}:{" "}
                      <b>{formatRupees(day.high_price)}</b>
                    </small>
                  </div>
                  <div className="forecast-price-col">
                    <small style={{ display: "block", fontSize: 10 }}>{t("expectedLabel")}</small>
                    <strong>{formatRupees(day.predicted_price)}/q</strong>
                    <span
                      className={
                        day.change_pct > 0
                          ? "text-up"
                          : day.change_pct < 0
                            ? "text-down"
                            : ""
                      }
                    >
                      {day.change_pct >= 0 ? "+" : ""}
                      {day.change_pct}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Historical Backtest Chart */}
          <section className="card">
            <h3 className="section-title" style={{ fontSize: 15.5, display: "flex", alignItems: "center", gap: 6 }}>
              <BarChart3 size={16} color="#2f6b3e" aria-hidden="true" /> {t("backtestChartTitle")}
            </h3>
            <p className="field-hint">{t("backtestChartSub")}</p>
            <BacktestChart data={data.backtest} />
          </section>

          {/* Per-Crop Backtest Validation Report (MAPE <= 12%) */}
          {report && (
            <section className="card">
              <div className="revenue-top">
                <h3 className="section-title" style={{ fontSize: 15.5 }}>
                  {t("backtestReportTitle", { pct: report.threshold_mape_pct })}
                </h3>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <SpeakButton
                    text={t("backtestSpeech", {
                      passed: report.crops_passing_12_pct,
                      total: report.total_crops,
                      mape: report.overall_mape_pct,
                    })}
                    compact
                  />
                  <span className="best-tag">
                    {report.crops_passing_12_pct}/{report.total_crops} PASS
                  </span>
                </div>
              </div>
              <p className="field-hint">
                <strong>{report.holdout_period}</strong> • <strong>{report.date_range}</strong> • MAPE:{" "}
                <strong>{report.overall_mape_pct}%</strong>
              </p>
              <div className="report-table">
                <div className="report-row report-head">
                  <span>{t("cropCol")}</span>
                  <span>{t("mapeCol")}</span>
                  <span>{t("maeCol")}</span>
                  <span>{t("statusCol")}</span>
                </div>
                {report.core_report.map((row) => (
                  <div key={row.crop} className="report-row">
                    <strong>{row.crop}</strong>
                    <span>{row.mape_pct}%</span>
                    <span>₹{row.mae_inr_per_quintal}/q</span>
                    <span className={`log-status ${row.passes_12_pct ? "ok" : "err"}`}>
                      {row.passes_12_pct ? "PASS" : "FAIL"}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <div className="disclaimer-box">
            <Info size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{data.note}</span>
          </div>
        </>
      )}
    </div>
  );
}
