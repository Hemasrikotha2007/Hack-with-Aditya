import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  ExternalLink,
  Fuel,
  Info,
  Loader2,
  MapPin,
  Navigation,
  Truck,
} from "lucide-react";
import { CROP_DATA, formatRupees } from "../data/cropsData";
import { MandiMap } from "../components/MandiMap";
import { useLanguage } from "../i18n/LanguageContext";
import { localizeMarketText } from "../i18n/localizeNames";
import { SpeakButton } from "../components/SpeakButton";
import { VoiceInputButton } from "../components/VoiceInputButton";

const API_URL = "http://127.0.0.1:5000";
const COMPARE_BUFFER_MS = 2;

const VEHICLE_OPTIONS = [
  { id: "auto", label: "Auto / 3-Wheeler", cap: "Up to 500 kg", mileage: { diesel: 28, petrol: 24 } },
  { id: "van", label: "Van / Pickup", cap: "Up to 1.5 t", mileage: { diesel: 16, petrol: 13 } },
  { id: "tractor", label: "Tractor Trolley", cap: "Up to 4 t", mileage: { diesel: 9, petrol: 7.5 } },
  { id: "truck", label: "Lorry / Truck", cap: "Up to 10 t", mileage: { diesel: 5.5, petrol: 4.5 } },
  { id: "ev", label: "EV / E-Cart", cap: "Up to 1 t • Electric", isEv: true },
  { id: "own", label: "Own Transport", cap: "No hired fee (₹0)", isOwn: true },
];

const QUICK_LOCATIONS = ["Surampalem", "Kakinada", "Guntur", "Ludhiana", "Indore", "Nashik"];

const UNIT_OPTIONS = [
  { id: "kg", label: "kg", factorToKg: 1, presets: [100, 500, 1000, 2000] },
  { id: "quintal", label: "Quintal", factorToKg: 100, presets: [1, 5, 10, 20] },
  { id: "tonne", label: "Tonne", factorToKg: 1000, presets: [0.5, 1, 2, 5] },
];

function getUnitFactor(unit) {
  return UNIT_OPTIONS.find((u) => u.id === unit)?.factorToKg || 1;
}

function formatQtyDisplay(kg, unit) {
  const factor = getUnitFactor(unit);
  const val = kg / factor;
  return `${Number(val.toFixed(2)).toLocaleString("en-IN")} ${unit === "kg" ? "kg" : unit}${val !== 1 && unit !== "kg" ? "s" : ""}`;
}

const ACTION_META = {
  SELL_NOW: {
    label: "SELL NOW",
    className: "advice-sell",
    icon: CheckCircle2,
  },
  HOLD: {
    label: "HOLD FOR 3–5 DAYS",
    className: "advice-hold",
    icon: Clock,
  },
  MOVE_MANDI: {
    label: "MOVE TO ANOTHER MANDI",
    className: "advice-move",
    icon: Navigation,
  },
};

export function MandiAdvisorPanel({ initialCropId = "paddy", sharedLocation = "", onLocationChange }) {
  const { lang, t } = useLanguage();
  const lm = (txt) => localizeMarketText(txt, lang);
  const [crop, setCrop] = useState("Rice");
  const [cropList, setCropList] = useState(CROP_DATA);
  const [quantity, setQuantity] = useState("1000");
  const [quantityUnit, setQuantityUnit] = useState("kg"); // "kg" | "quintal" | "tonne"
  const [location, setLocation] = useState(sharedLocation || "Surampalem");
  const [coords, setCoords] = useState(null);
  const [vehicleType, setVehicleType] = useState("van");
  const [fuelType, setFuelType] = useState("diesel");
  const [fuelPrice, setFuelPrice] = useState("");

  const [locationLoading, setLocationLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [chosenMandiId, setChosenMandiId] = useState(null);

  useEffect(() => {
    fetch(`${API_URL}/api/r2/crops?region=All`)
      .then((r) => r.json())
      .then((json) => {
        if (Array.isArray(json.crops) && json.crops.length) {
          setCropList(json.crops);
        }
      })
      .catch(() => {
        // Keep embedded CROP_DATA fallback
      });
  }, []);

  useEffect(() => {
    const match = cropList.find((c) => c.id === initialCropId);
    if (match) {
      setCrop(match.commodity);
    }
  }, [initialCropId, cropList]);

  const quickCities = QUICK_LOCATIONS;
  const isOwnTransport = vehicleType === "own";
  const isEvTransport = vehicleType === "ev";
  const currentUnitMeta = UNIT_OPTIONS.find((u) => u.id === quantityUnit) || UNIT_OPTIONS[0];
  const currentQtyKg = Number(quantity) * currentUnitMeta.factorToKg;
  const isQtyBelowMin =
    quantity.trim() === "" || !Number.isFinite(currentQtyKg) || currentQtyKg < 100;

  function handleUnitSwitch(nextUnit) {
    if (nextUnit === quantityUnit) return;
    const oldFactor = getUnitFactor(quantityUnit);
    const newFactor = getUnitFactor(nextUnit);
    const numeric = Number(quantity);
    if (Number.isFinite(numeric) && numeric > 0) {
      const converted = (numeric * oldFactor) / newFactor;
      setQuantity(String(Number(converted.toFixed(3))));
    }
    setQuantityUnit(nextUnit);
  }

  async function runAdvisor(overrides = {}) {
    const targetCrop = overrides.crop ?? crop;
    const targetUnit = overrides.quantityUnit ?? quantityUnit;
    const rawQty = Number(overrides.quantity ?? quantity);
    const targetQty = rawQty * getUnitFactor(targetUnit);
    const targetLoc = (overrides.location ?? location).trim();
    const targetCoords = overrides.coords !== undefined ? overrides.coords : coords;
    const targetVehicle = overrides.vehicleType ?? vehicleType;
    const targetFuel = overrides.fuelType ?? fuelType;
    const targetFuelPrice = overrides.fuelPrice !== undefined ? overrides.fuelPrice : fuelPrice;

    setError("");

    if (!targetCrop) {
      setError("Please select a crop.");
      return;
    }
    if (!Number.isFinite(targetQty) || targetQty < 100) {
      setError("Quantity must be at least 100 kg (1 quintal / 0.1 tonne).");
      return;
    }
    if (!targetLoc && !targetCoords) {
      setError("Please enter your village or district (or tap Detect).");
      return;
    }

    setLoading(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, COMPARE_BUFFER_MS));
      const res = await fetch(`${API_URL}/api/r1/advise`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          crop: targetCrop,
          quantity_kg: targetQty,
          location: targetLoc,
          lat: targetCoords?.lat ?? null,
          lon: targetCoords?.lon ?? null,
          region: "All",
          vehicle_type: targetVehicle,
          fuel_type: targetVehicle === "own" ? "own" : targetVehicle === "ev" ? "electric" : targetFuel,
          fuel_price:
            targetVehicle === "own" || targetVehicle === "ev"
              ? null
              : targetFuelPrice !== ""
                ? Number(targetFuelPrice)
                : null,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not get mandi recommendations. Try again.");
        setLoading(false);
        return;
      }

      setResult(data);
      setChosenMandiId(data.recommended_mandi_id);
      if (targetLoc) onLocationChange?.(targetLoc);
    } catch {
      setError(
        "Cannot reach Flask R1 advisor at http://127.0.0.1:5000. Make sure python app.py is running."
      );
    } finally {
      setLoading(false);
    }
  }

  // Run once automatically so the demo page immediately displays rich R1 advice
  useEffect(() => {
    runAdvisor();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Automatically refresh Profit Ranking & mandis whenever Village/District text changes
  useEffect(() => {
    const trimmed = location.trim();
    if (trimmed.length < 3 || coords || isQtyBelowMin) return;
    if (result && result.location?.label?.toLowerCase().includes(trimmed.toLowerCase())) {
      return;
    }
    const timer = setTimeout(() => {
      runAdvisor({ location: trimmed, coords: null });
    }, 650);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location]);

  function handleDetectLocation() {
    setError("");
    if (!navigator.geolocation) {
      setError("Location detection is not supported on this device. Enter your district manually.");
      return;
    }

    setLocationLoading(true);
    navigator.geolocation.getCurrentPosition(
      async ({ coords: pos }) => {
        const nextCoords = { lat: pos.latitude, lon: pos.longitude };
        setCoords(nextCoords);
        let label = `${pos.latitude.toFixed(3)}, ${pos.longitude.toFixed(3)}`;
        try {
          const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${pos.latitude}&lon=${pos.longitude}`;
          const res = await fetch(url);
          if (res.ok) {
            const data = await res.json();
            const addr = data.address || {};
            const place =
              addr.village ||
              addr.town ||
              addr.city ||
              addr.suburb ||
              addr.state_district ||
              addr.state;
            if (place) {
              label = [place, addr.state]
                .filter(Boolean)
                .filter((v, i, arr) => arr.indexOf(v) === i)
                .join(", ");
            }
          }
        } catch {
          // Use coordinate label gracefully
        }
        setLocation(label);
        setLocationLoading(false);
        runAdvisor({ location: label, coords: nextCoords });
      },
      () => {
        setLocationLoading(false);
        setError("Location permission denied. Type your village or district manually.");
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
  }

  const chosenMandi = useMemo(() => {
    if (!result) return null;
    return (
      result.mandis.find((m) => m.id === chosenMandiId) ||
      result.mandis.find((m) => m.id === result.recommended_mandi_id) ||
      result.mandis[0]
    );
  }, [result, chosenMandiId]);

  const mandisByProfit = useMemo(() => {
    if (!result?.mandis?.length) return [];
    return [...result.mandis].sort((a, b) => b.net_return - a.net_return);
  }, [result]);

  // Composite ranking & Benchmark: Max Profit (50%) + Min Transport (25%) + Min Distance (25%)
  const rankingMeta = useMemo(() => {
    if (!mandisByProfit.length) return null;
    const count = mandisByProfit.length;
    const maxN = Math.max(...mandisByProfit.map((m) => m.net_return));
    const minN = Math.min(...mandisByProfit.map((m) => m.net_return));
    const maxT = Math.max(...mandisByProfit.map((m) => m.transport_cost));
    const minT = Math.min(...mandisByProfit.map((m) => m.transport_cost));
    const maxD = Math.max(...mandisByProfit.map((m) => m.distance_km));
    const minD = Math.min(...mandisByProfit.map((m) => m.distance_km));

    const avgNet = mandisByProfit.reduce((s, m) => s + m.net_return, 0) / count;
    const avgTransport = mandisByProfit.reduce((s, m) => s + m.transport_cost, 0) / count;
    const avgDistance = mandisByProfit.reduce((s, m) => s + m.distance_km, 0) / count;

    const scored = mandisByProfit.map((m) => {
      const profitScore = maxN > minN ? (m.net_return - minN) / (maxN - minN) : 1;
      const transportScore = maxT > minT ? (maxT - m.transport_cost) / (maxT - minT) : 1;
      const distanceScore = maxD > minD ? (maxD - m.distance_km) / (maxD - minD) : 1;
      const overallScore = Math.round(
        (0.5 * profitScore + 0.25 * transportScore + 0.25 * distanceScore) * 100
      );
      return {
        ...m,
        overallScore,
        isMaxProfit: m.net_return === maxN,
        isMinTransport: m.transport_cost === minT,
        isMinDistance: m.distance_km === minD,
        vsBenchmark: m.net_return - avgNet,
      };
    });

    const bestOverallId = scored.reduce(
      (best, cur) => (cur.overallScore > best.overallScore ? cur : best),
      scored[0]
    ).id;

    const spread = maxN - minN;
    const benchmarkPct =
      spread > 0 ? Math.max(38, Math.round(38 + ((avgNet - minN) / spread) * 62)) : 100;

    return {
      scored,
      bestOverallId,
      bestOverall: scored.find((m) => m.id === bestOverallId),
      avgNet,
      avgTransport,
      avgDistance,
      benchmarkPct,
    };
  }, [mandisByProfit]);

  const maxNet = useMemo(() => {
    if (!mandisByProfit.length) return 1;
    return Math.max(...mandisByProfit.map((m) => Math.max(m.net_return, 1)));
  }, [mandisByProfit]);

  const minNet = useMemo(() => {
    if (!mandisByProfit.length) return 0;
    return Math.min(...mandisByProfit.map((m) => m.net_return));
  }, [mandisByProfit]);

  const actionInfo = result
    ? ACTION_META[result.advice.action] || ACTION_META.SELL_NOW
    : null;
  const ActionIcon = actionInfo?.icon || CheckCircle2;

  const isHoldingChosen =
    result?.advice.action === "HOLD" &&
    chosenMandi?.id === result.recommended_mandi_id &&
    result.advice.expected_hold_net_return !== null;

  const actionLabel =
    result?.advice.action === "HOLD"
      ? t("actionHold")
      : result?.advice.action === "MOVE_MANDI"
        ? t("actionMove")
        : t("actionSellNow");

  const vehicleLabel = (id) => {
    if (id === "auto") return t("vehAuto");
    if (id === "van") return t("vehVan");
    if (id === "tractor") return t("vehTractor");
    if (id === "truck") return t("vehTruck");
    if (id === "ev") return t("vehEv");
    return t("vehOwn");
  };

  const unitLabel = (id) => {
    if (id === "quintal") return t("unitQuintal");
    if (id === "tonne") return t("unitTonne");
    return t("unitKg");
  };

  const advisorSpeech =
    result && chosenMandi
      ? t("advisorSpeech", {
          qty: formatQtyDisplay(result.quantity_kg, quantityUnit),
          crop: result.crop.commodity,
          loc: lm(result.location.label),
          action: actionLabel,
          mandi: lm(chosenMandi.name),
          dist: chosenMandi.distance_km,
          profit: Math.round(
            Number(
              isHoldingChosen
                ? result.advice.expected_hold_net_return
                : chosenMandi.net_return
            )
          ),
          reason: result.advice.reasons?.[0] || "",
        })
      : "";

  return (
    <div className="r1-stack">
      <div className="r1-header">
        <span className="r1-badge">{t("advisorBadge")}</span>
        <h1 className="auth-title" style={{ fontSize: 22 }}>
          {t("advisorTitle")}
        </h1>
        <p className="field-hint">{t("advisorSub")}</p>
      </div>

      {/* 3-Input Form Card */}
      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault();
          runAdvisor();
        }}
      >
        <div className="field-group">
          <label htmlFor="r1-crop" className="field-label">
            {t("fieldCrop")}
          </label>
          <div className="voice-input-row" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: 6, alignItems: "center" }}>
            <select
              id="r1-crop"
              className="text-input"
              value={crop}
              onChange={(e) => setCrop(e.target.value)}
            >
              {cropList.map((item) => (
                <option key={item.id} value={item.commodity}>
                  {item.commodity} ({formatRupees(item.today)}/q)
                </option>
              ))}
            </select>
            <VoiceInputButton
              mode="crop"
              options={cropList.map((item) => item.commodity)}
              onValue={(val) => setCrop(val)}
            />
          </div>
        </div>

        <div className="field-group">
          <div className="field-label-row">
            <label htmlFor="r1-qty" className="field-label">
              {t("fieldQuantity")} ({unitLabel(currentUnitMeta.id)})
            </label>
            <div className="unit-toggle" role="radiogroup" aria-label={t("fieldQuantity")}>
              {UNIT_OPTIONS.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  role="radio"
                  aria-checked={quantityUnit === u.id}
                  className={`unit-pill ${quantityUnit === u.id ? "active" : ""}`}
                  onClick={() => handleUnitSwitch(u.id)}
                >
                  {unitLabel(u.id)}
                </button>
              ))}
            </div>
          </div>
          <div className="voice-input-row" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: 6, alignItems: "center" }}>
            <input
              id="r1-qty"
              type="number"
              min={quantityUnit === "kg" ? 100 : quantityUnit === "quintal" ? 1 : 0.1}
              step="any"
              className={`text-input ${isQtyBelowMin ? "input-error" : ""}`}
              aria-invalid={isQtyBelowMin}
              placeholder={`Min ${quantityUnit === "kg" ? "100 kg" : quantityUnit === "quintal" ? "1 quintal" : "0.1 tonne"}`}
              value={quantity}
              onChange={(e) => {
                setQuantity(e.target.value);
                if (error) setError("");
              }}
            />
            <VoiceInputButton
              mode="number"
              onValue={(val) => {
                setQuantity(val);
                if (error) setError("");
              }}
            />
          </div>
          {isQtyBelowMin && (
            <span className="field-error-text" role="alert">
              {t("minQtyError")}
            </span>
          )}
          <div className="preset-row">
            {currentUnitMeta.presets.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`preset-chip ${Number(quantity) === preset ? "active" : ""}`}
                onClick={() => setQuantity(String(preset))}
              >
                {preset} {currentUnitMeta.label === "kg" ? "kg" : preset === 1 ? currentUnitMeta.label : `${currentUnitMeta.label}s`}
              </button>
            ))}
          </div>
          {Number.isFinite(currentQtyKg) && currentQtyKg > 0 && (
            <span className="field-hint">
              Equals: <strong>{currentQtyKg.toLocaleString("en-IN")} kg</strong> •{" "}
              <strong>{Number((currentQtyKg / 100).toFixed(2))} quintals</strong> •{" "}
              <strong>{Number((currentQtyKg / 1000).toFixed(3))} tonnes</strong>
            </span>
          )}
        </div>

        <div className="field-group">
          <label htmlFor="r1-location" className="field-label">
            {t("fieldLocation")}
          </label>
          <div
            className="location-row"
            style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto auto", gap: 6, alignItems: "center" }}
          >
            <input
              id="r1-location"
              type="text"
              className="text-input"
              placeholder="e.g. Guntur, Warangal, Ludhiana"
              value={location}
              onChange={(e) => {
                setLocation(e.target.value);
                setCoords(null);
              }}
            />
            <button
              type="button"
              className="detect-btn"
              onClick={handleDetectLocation}
              disabled={locationLoading}
              style={{ height: 44, padding: "0 10px" }}
            >
              <MapPin size={15} aria-hidden="true" />
              {locationLoading ? "..." : t("detect")}
            </button>
            <VoiceInputButton
              mode="text"
              onValue={(val) => {
                setLocation(val);
                setCoords(null);
                runAdvisor({ location: val, coords: null });
              }}
            />
          </div>
          <div className="chip-scroll">
            {quickCities.map((city) => (
              <button
                key={city}
                type="button"
                className={`preset-chip ${
                  location.toLowerCase() === city.toLowerCase() ? "active" : ""
                }`}
                onClick={() => {
                  setLocation(city);
                  setCoords(null);
                  runAdvisor({ location: city, coords: null });
                }}
              >
                {city}
              </button>
            ))}
          </div>
        </div>

        <div className="field-group">
          <span className="field-label">{t("fieldTransport")}</span>
          <div className="vehicle-grid">
            {VEHICLE_OPTIONS.map((v) => (
              <button
                key={v.id}
                type="button"
                className={`vehicle-card ${vehicleType === v.id ? "selected" : ""}`}
                onClick={() => {
                  setVehicleType(v.id);
                  runAdvisor({ vehicleType: v.id });
                }}
                aria-pressed={vehicleType === v.id}
              >
                <strong>{vehicleLabel(v.id)}</strong>
                <small>
                  {v.isOwn || v.isEv
                    ? v.cap
                    : `${v.cap} • ${v.mileage[fuelType]} km/L`}
                </small>
              </button>
            ))}
          </div>
        </div>

        {isOwnTransport ? (
          <div className="alert-box info">
            <span>{t("ownTransportNote")}</span>
          </div>
        ) : isEvTransport ? (
          <div className="alert-box info">
            <span>{t("evTransportNote")}</span>
          </div>
        ) : (
          <div className="field-group">
            <div className="field-label-row">
              <label htmlFor="fuel-price" className="field-label">
                {t("fieldFuel")}
              </label>
              {result?.cost_settings?.detected_state && (
                <span className="field-hint">
                  {result.cost_settings.detected_state}
                </span>
              )}
            </div>
            <div className="fuel-row">
              <div className="fuel-toggle">
                {["diesel", "petrol"].map((ft) => (
                  <button
                    key={ft}
                    type="button"
                    className={`fuel-pill ${fuelType === ft ? "active" : ""}`}
                    onClick={() => {
                      setFuelType(ft);
                      setFuelPrice("");
                      runAdvisor({ fuelType: ft, fuelPrice: "" });
                    }}
                    aria-pressed={fuelType === ft}
                  >
                    <Fuel size={13} aria-hidden="true" /> {ft === "diesel" ? t("diesel") : t("petrol")}
                  </button>
                ))}
              </div>
              <div className="voice-input-row">
                <input
                  id="fuel-price"
                  type="number"
                  min="1"
                  step="0.1"
                  className="text-input fuel-input"
                  placeholder={
                    result?.cost_settings?.default_fuel_price
                      ? `₹${result.cost_settings.default_fuel_price}`
                      : "Auto ₹/L"
                  }
                  value={fuelPrice}
                  onChange={(e) => setFuelPrice(e.target.value)}
                />
                <VoiceInputButton mode="number" onValue={(val) => setFuelPrice(val)} />
              </div>
            </div>
            <span className="field-hint">
              {t("fuelHint", { fuel: fuelType === "diesel" ? t("diesel") : t("petrol") })}
            </span>
          </div>
        )}

        {error && (
          <div className="alert-box error" role="alert">
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          className="primary-btn"
          disabled={loading || isQtyBelowMin}
          style={
            isQtyBelowMin
              ? { background: "#c97a7a", cursor: "not-allowed", opacity: 0.85 }
              : undefined
          }
        >
          {loading && !isQtyBelowMin && <Loader2 size={18} className="spin-icon" aria-hidden="true" />}
          {isQtyBelowMin
            ? t("enterMinQtyBtn")
            : loading
              ? t("comparingMandis")
              : t("compareBtn")}
          {!loading && !isQtyBelowMin && <ArrowRight size={16} aria-hidden="true" />}
        </button>
      </form>

      {/* Results — hidden & blocked when quantity is below 100 kg minimum */}
      {!isQtyBelowMin && result && actionInfo && chosenMandi && (
        <>
          {/* 1. Interactive Indian Map with live mandi pin tracing */}
          <MandiMap
            origin={result.location}
            mandis={result.mandis}
            chosenMandiId={chosenMandi.id}
            onSelectMandi={setChosenMandiId}
          />

          {/* 2. Visual Net Return Bar Comparison with Best Overall highlight & Benchmark */}
          <section className="card">
            <div className="revenue-top" style={{ alignItems: "flex-start" }}>
              <div>
                <h3 className="section-title" style={{ fontSize: 15.5 }}>
                  {t("profitRanking")} — {lm(result.location.label)}
                </h3>
                <span className="field-hint">
                  Based on {loading ? `updating for "${location.trim()}"...` : `selected village/district (${formatQtyDisplay(result.quantity_kg, quantityUnit)})`}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                {rankingMeta?.bestOverall && (
                  <SpeakButton
                    text={t("rankingSpeech", {
                      mandi: lm(rankingMeta.bestOverall.name),
                      score: rankingMeta.bestOverall.overallScore,
                      dist: rankingMeta.bestOverall.distance_km,
                      tr: Math.round(Number(rankingMeta.bestOverall.transport_cost || 0)),
                      net: Math.round(Number(rankingMeta.bestOverall.net_return || 0)),
                    })}
                    compact
                  />
                )}
                <span className="rank-weight-chip">Profit + Transport + Distance</span>
              </div>
            </div>

            {rankingMeta && (
              <>
                {/* Best Overall Winner Banner */}
                {rankingMeta.bestOverall && (
                  <button
                    type="button"
                    className="best-overall-banner"
                    onClick={() => setChosenMandiId(rankingMeta.bestOverall.id)}
                  >
                    <div className="best-overall-top">
                      <span className="best-overall-tag">
                        <Award size={12} aria-hidden="true" /> {t("bestOverall")}
                      </span>
                      <strong>{rankingMeta.bestOverall.overallScore}/100</strong>
                    </div>
                    <div className="best-overall-name">{lm(rankingMeta.bestOverall.name)}</div>
                    <small>
                      {rankingMeta.bestOverall.distance_km} km • Transport:{" "}
                      {formatRupees(rankingMeta.bestOverall.transport_cost)} • Net Profit:{" "}
                      <b>{formatRupees(rankingMeta.bestOverall.net_return)}</b>
                    </small>
                  </button>
                )}

                {/* Benchmark Summary Strip */}
                <div className="benchmark-strip">
                  <div>
                    <span>Benchmark Net</span>
                    <strong>{formatRupees(rankingMeta.avgNet)}</strong>
                  </div>
                  <div>
                    <span>Avg Transport</span>
                    <strong>{formatRupees(rankingMeta.avgTransport)}</strong>
                  </div>
                  <div>
                    <span>Avg Distance</span>
                    <strong>{rankingMeta.avgDistance.toFixed(1)} km</strong>
                  </div>
                </div>

                <div className="bar-list">
                  {rankingMeta.scored.map((mandi) => {
                    const spread = maxNet - minNet;
                    const widthPct =
                      spread > 0
                        ? Math.max(38, Math.round(38 + ((mandi.net_return - minNet) / spread) * 62))
                        : 100;
                    const isOverallWinner = mandi.id === rankingMeta.bestOverallId;
                    return (
                      <button
                        key={mandi.id}
                        type="button"
                        className={`bar-item ${isOverallWinner ? "overall-best" : ""} ${
                          chosenMandi.id === mandi.id ? "selected" : ""
                        }`}
                        onClick={() => setChosenMandiId(mandi.id)}
                      >
                        <div className="bar-label-row">
                          <div className="bar-mandi-info">
                            <strong>
                              {lm(mandi.name)} {isOverallWinner ? "★" : ""}
                            </strong>
                            <small>
                              {lm(mandi.area)}, {lm(mandi.city)} • {mandi.distance_km} km • Tr:{" "}
                              {formatRupees(mandi.transport_cost)} •{" "}
                              <b>{formatRupees(mandi.predicted_price ?? mandi.latest_price)}/q</b>
                            </small>
                          </div>
                          <div style={{ textAlign: "right", flexShrink: 0 }}>
                            <span className="bar-net-val">{formatRupees(mandi.net_return)}</span>
                            <small
                              className={`bench-diff ${
                                mandi.vsBenchmark >= 0 ? "text-up" : "text-down"
                              }`}
                            >
                              {mandi.vsBenchmark >= 0 ? "+" : "−"}
                              {formatRupees(Math.abs(mandi.vsBenchmark))} vs avg
                            </small>
                          </div>
                        </div>

                        <div className="rank-chip-row">
                          {isOverallWinner && (
                            <span className="rank-chip overall">
                              Best Overall ({mandi.overallScore}/100)
                            </span>
                          )}
                          {mandi.isMaxProfit && (
                            <span className="rank-chip profit">Max Profit</span>
                          )}
                          {mandi.isMinTransport && (
                            <span className="rank-chip transport">Min Transport</span>
                          )}
                          {mandi.isMinDistance && (
                            <span className="rank-chip distance">Min Distance</span>
                          )}
                        </div>

                        <div className="bar-track" style={{ position: "relative" }}>
                          <div
                            className={`bar-fill ${
                              isOverallWinner ? "overall" : mandi.is_best_net ? "best" : ""
                            }`}
                            style={{ width: `${widthPct}%` }}
                          />
                          <div
                            className="benchmark-line"
                            style={{ left: `${rankingMeta.benchmarkPct}%` }}
                            title={`Benchmark Avg: ${formatRupees(rankingMeta.avgNet)}`}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
                <span className="field-hint">
                  Dashed line marks the 5-market <strong>Benchmark</strong> average (
                  {formatRupees(rankingMeta.avgNet)}). Score weights: 50% Max Profit, 25% Min
                  Transport, 25% Min Distance.
                </span>
              </>
            )}
          </section>

          {/* 3. Nearest 5 Mandis Detailed Invoice Cards (sorted Nearest -> Farthest) */}
          <div className="section-heading">
            <h2 className="section-title">Market-Wise Profit Invoices</h2>
            <span className="field-hint">
              For {result.quantity_quintals} q ({result.quantity_kg.toLocaleString("en-IN")} kg)
            </span>
          </div>

          {result.mandis.map((mandi, index) => {
            const isSelected = chosenMandi.id === mandi.id;
            const routeUrl = `https://www.google.com/maps/dir/?api=1&origin=${result.location.lat},${result.location.lon}&destination=${mandi.lat},${mandi.lon}&travelmode=driving`;
            return (
              <div
                key={mandi.id}
                role="button"
                tabIndex={0}
                className={`mandi-card ${isSelected ? "selected" : ""} ${
                  mandi.is_best_net ? "best" : ""
                }`}
                onClick={() => setChosenMandiId(mandi.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") setChosenMandiId(mandi.id);
                }}
              >
                <div className="mandi-card-top">
                  <div>
                    <div className="mandi-rank-row">
                      <span className="rank-num">#{index + 1}</span>
                      <span className="mandi-name">{lm(mandi.name)}</span>
                    </div>
                    <div className="mandi-sub">
                      <Truck size={12} /> {lm(mandi.area)}, {lm(mandi.city)} • {mandi.distance_km} km
                    </div>
                  </div>
                  <div className="crop-price">
                    <strong>{formatRupees(mandi.net_return)}</strong>
                    <span>Net Profit</span>
                  </div>
                </div>

                <div className="mandi-badges">
                  {mandi.is_best_net && (
                    <span className="best-tag">
                      <Award size={12} aria-hidden="true" /> {t("mostProfitable")}
                    </span>
                  )}
                  {mandi.is_nearest && <span className="nearest-tag">{t("nearestTag")}</span>}
                  {!mandi.is_nearest && (
                    <span
                      className={`trend-pill ${
                        mandi.extra_vs_nearest > 0
                          ? "up"
                          : mandi.extra_vs_nearest < 0
                            ? "down"
                            : "flat"
                      }`}
                    >
                      {mandi.extra_vs_nearest >= 0 ? "+" : "−"}
                      {formatRupees(Math.abs(mandi.extra_vs_nearest))} vs nearest
                    </span>
                  )}
                  <a
                    href={routeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="trace-link"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <ExternalLink size={11} aria-hidden="true" /> {t("traceRoute")}
                  </a>
                  <SpeakButton
                    text={t("invoiceSpeech", {
                      mandi: lm(mandi.name),
                      dist: mandi.distance_km,
                      gross: Math.round(Number(mandi.gross_revenue || 0)),
                      cost: Math.round(Number(mandi.total_costs || 0)),
                      net: Math.round(Number(mandi.net_return || 0)),
                    })}
                    compact
                  />
                </div>

                {/* Itemized Market Invoice: Total Crop Price first, then Per Quintal rate, then expenses */}
                <div className="invoice-box">
                  <div className="invoice-title">
                    Invoice for {formatQtyDisplay(result.quantity_kg, quantityUnit)} (
                    {result.quantity_quintals} q)
                  </div>
                  <div className="invoice-row gross">
                    <span>{t("totalCropPrice")}</span>
                    <strong>{formatRupees(mandi.gross_revenue)}</strong>
                  </div>
                  <div className="invoice-row rate">
                    <span>{t("perQuintalCharge")}</span>
                    <strong>
                      {formatRupees(mandi.predicted_price ?? mandi.latest_price)} / q
                    </strong>
                  </div>
                  <div className="invoice-row rate">
                    <span>{t("todayRateRef")}</span>
                    <span>
                      {formatRupees(mandi.latest_price)} / q (
                      {formatRupees(mandi.today_gross_revenue)})
                    </span>
                  </div>
                  <div className="invoice-row cost">
                    <span>
                      {result.cost_settings?.is_own
                        ? "Own Transport (Fuel/Hired Cost)"
                        : result.cost_settings?.is_ev
                          ? `EV Charging (${mandi.round_trip_km ?? mandi.distance_km * 2} km × ₹${result.cost_settings?.fuel_price}/km)`
                          : `Fuel (${mandi.round_trip_km ?? mandi.distance_km * 2} km, ${mandi.fuel_litres ?? 0} L ${result.cost_settings?.fuel_type} @ ₹${result.cost_settings?.fuel_price}/L)`}
                    </span>
                    <span>
                      {result.cost_settings?.is_own
                        ? "₹0.00"
                        : `−${formatRupees(mandi.fuel_cost ?? mandi.transport_cost)}`}
                    </span>
                  </div>
                  <div className="invoice-row cost">
                    <span>
                      {result.cost_settings?.is_own
                        ? "Own Vehicle Fee"
                        : `${result.cost_settings?.vehicle_short || "Vehicle"} Driver/Trip Fee (${result.cost_settings?.trips || 1} trip${(result.cost_settings?.trips || 1) > 1 ? "s" : ""})`}
                    </span>
                    <span>
                      {result.cost_settings?.is_own
                        ? "₹0.00"
                        : `−${formatRupees(mandi.vehicle_base_cost ?? 0)}`}
                    </span>
                  </div>
                  <div className="invoice-row cost">
                    <span>{t("commissionLabel")} ({mandi.commission_pct}%)</span>
                    <span>−{formatRupees(mandi.commission_cost)}</span>
                  </div>
                  <div className="invoice-row cost">
                    <span>
                      {t("handlingLabel")} (₹{mandi.handling_rs_q}/q × {result.quantity_quintals} q)
                    </span>
                    <span>−{formatRupees(mandi.handling_cost)}</span>
                  </div>
                  <div className="invoice-row subtotal">
                    <span>{t("totalExpenses")}</span>
                    <strong>−{formatRupees(mandi.total_costs)}</strong>
                  </div>
                  <div className="invoice-row total">
                    <span>{t("finalNetProfit")}</span>
                    <strong>{formatRupees(mandi.net_return)}</strong>
                  </div>
                  <div className="invoice-note">
                    {t("netPerQuintal")}: <b>{formatRupees(mandi.net_per_quintal)}/q</b>
                  </div>
                </div>
              </div>
            );
          })}

          {/* 4. Final Profit Summary Card (for chosen market & entered quantity) */}
          <section className="revenue-hero">
            <div className="revenue-top">
              <span className="result-label">
                {isHoldingChosen
                  ? t("predictedProfitHold", { city: lm(chosenMandi.city) })
                  : `${t("selectedSummary")} (${lm(chosenMandi.city)})`}
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <SpeakButton
                  text={t("summarySpeech", {
                    mandi: lm(chosenMandi.name),
                    qty: formatQtyDisplay(result.quantity_kg, quantityUnit),
                    net: Math.round(
                      Number(
                        isHoldingChosen
                          ? result.advice.expected_hold_net_return
                          : chosenMandi.net_return
                      )
                    ),
                    gross: Math.round(Number(chosenMandi.gross_revenue || 0)),
                  })}
                  compact
                />
                {chosenMandi.is_best_net && (
                  <span className="best-tag">
                    <Award size={12} aria-hidden="true" /> {t("mostProfitable")}
                  </span>
                )}
              </div>
            </div>
            <strong className="result-value">
              {formatRupees(
                isHoldingChosen
                  ? result.advice.expected_hold_net_return
                  : chosenMandi.net_return
              )}
            </strong>
            <span className="field-hint">
              For{" "}
              <strong>
                {formatQtyDisplay(result.quantity_kg, quantityUnit)} ({result.quantity_quintals} q)
              </strong>{" "}
              of {result.crop.commodity} • Total crop price:{" "}
              <strong>{formatRupees(chosenMandi.gross_revenue)}</strong> (
              {formatRupees(chosenMandi.predicted_price ?? chosenMandi.latest_price)}/q)
              {isHoldingChosen && result.advice.expected_hold_gain !== null && (
                <> • Includes +{formatRupees(result.advice.expected_hold_gain)} est. hold gain</>
              )}
            </span>

            <div className="cost-breakdown-grid">
              <div className="cost-cell">
                <span>Total Crop Value</span>
                <strong>{formatRupees(chosenMandi.gross_revenue)}</strong>
                <small className="cost-sub">
                  {formatRupees(chosenMandi.predicted_price ?? chosenMandi.latest_price)} / quintal
                </small>
              </div>
              <div className="cost-cell">
                <span>
                  {result.cost_settings?.vehicle_short || "Vehicle"}{" "}
                  {result.cost_settings?.is_own ? "(Own)" : `(${chosenMandi.distance_km} km × 2)`}
                </span>
                <strong className={result.cost_settings?.is_own ? "text-up" : "text-down"}>
                  {result.cost_settings?.is_own
                    ? "₹0.00"
                    : `−${formatRupees(chosenMandi.transport_cost)}`}
                </strong>
                {result.cost_settings?.is_own ? (
                  <small className="cost-sub">No hired transport fee</small>
                ) : result.cost_settings?.is_ev ? (
                  <small className="cost-sub">
                    EV charging @ ₹{result.cost_settings?.fuel_price}/km + ₹
                    {chosenMandi.vehicle_base_cost} fee
                  </small>
                ) : chosenMandi.fuel_litres !== undefined ? (
                  <small className="cost-sub">
                    {chosenMandi.fuel_litres} L {result.cost_settings?.fuel_type} @ ₹
                    {result.cost_settings?.fuel_price}/L + ₹{chosenMandi.vehicle_base_cost} fee
                  </small>
                ) : null}
              </div>
              <div className="cost-cell">
                <span>Commission ({chosenMandi.commission_pct}%)</span>
                <strong className="text-down">
                  −{formatRupees(chosenMandi.commission_cost)}
                </strong>
              </div>
              <div className="cost-cell">
                <span>Handling / Hamali</span>
                <strong className="text-down">
                  −{formatRupees(chosenMandi.handling_cost)}
                </strong>
              </div>
            </div>
          </section>

          {/* 5. Suggested Market / Advisor Box (moved to the LAST section of the page!) */}
          <section className={`advice-card ${actionInfo.className}`}>
            <div className="advice-top-row">
              <span className="advice-pill">
                <ActionIcon size={14} aria-hidden="true" /> {actionLabel}
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <SpeakButton text={advisorSpeech} ariaLabel={t("speakAdviceLabel")} compact />
                <span className="advice-loc">{lm(result.location.label)}</span>
              </div>
            </div>
            <h2 className="advice-headline">{lm(result.advice.headline)}</h2>

            <div className="comparison-grid" style={{ marginTop: 2 }}>
              <div className="comparison-box" style={{ background: "rgba(255,255,255,0.75)" }}>
                <span>Total Value ({result.quantity_quintals} q)</span>
                <strong>
                  {formatRupees(result.crop.predicted_base_price * result.quantity_quintals)}
                </strong>
                <small className="cost-sub">
                  {formatRupees(result.crop.predicted_base_price)}/q ({result.crop.prediction_source})
                </small>
              </div>
              <div className="comparison-box" style={{ background: "rgba(255,255,255,0.75)" }}>
                <span>Today&apos;s Total Value</span>
                <strong>
                  {formatRupees(result.crop.base_price * result.quantity_quintals)}
                </strong>
                <small className="cost-sub">
                  {formatRupees(result.crop.base_price)}/q today
                </small>
              </div>
              {result.comparison && (
                <>
                  <div className="comparison-box" style={{ background: "rgba(255,255,255,0.75)" }}>
                    <span>{t("transportSaved")}</span>
                    <strong className="text-up">
                      {formatRupees(result.comparison.transport_saved_vs_farthest)}
                    </strong>
                  </div>
                  <div className="comparison-box" style={{ background: "rgba(255,255,255,0.75)" }}>
                    <span>{t("higherPredPrice")}</span>
                    <strong className="text-up">
                      +{formatRupees(result.comparison.price_gain_vs_lowest)}/q
                    </strong>
                  </div>
                </>
              )}
            </div>

            <ul className="advice-reasons">
              {result.advice.reasons.map((reason, index) => (
                <li key={index}>{reason}</li>
              ))}
            </ul>
          </section>

          <div className="disclaimer-box">
            <Info size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{result.data_note}</span>
          </div>
        </>
      )}
    </div>
  );
}
