import { useState } from "react";
import {
  BellRing,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  MapPin,
  Sprout,
  TrendingUp,
  Users,
} from "lucide-react";
import { formatRupees } from "../data/cropsData";
import { useLanguage } from "../i18n/LanguageContext";
import { localizeMarketText } from "../i18n/localizeNames";
import { SpeakButton } from "../components/SpeakButton";

function CollapsibleFarmerCard({ farmer, expanded, onToggle, lang, t }) {
  const readyCount = Number(farmer.ready_to_sell_count || farmer.alerts_triggered || 0);
  const soldCount = Number(farmer.alerts_sold || 0);
  const badgeText =
    readyCount > 0
      ? `Ready to Sell (${readyCount})`
      : soldCount > 0
        ? `Sold (${soldCount})`
        : "Not Ready Yet";
  const badgeClass = readyCount > 0 ? "ok" : soldCount > 0 ? "ok" : "warn";

  return (
    <div
      className="fpo-collapse-card"
      onMouseEnter={() => {
        if (!expanded) onToggle(farmer.id, true);
      }}
    >
      <button
        type="button"
        className="fpo-collapse-head"
        onClick={() => onToggle(farmer.id)}
        aria-expanded={expanded}
      >
        <span className="fpo-col-pill id-pill">
          {farmer.farmer_id || farmer.id}
        </span>
        <span className={`fpo-col-pill status-pill ${badgeClass}`}>
          {badgeText}
        </span>
        {expanded ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
      </button>

      {expanded && (
        <div className="fpo-collapse-body">
          <div className="log-row-top">
            <strong>{farmer.full_name}</strong>
            <span className="field-hint">{localizeMarketText(farmer.location || "—", lang)}</span>
          </div>
          <div className="field-hint">{farmer.email}</div>
          <div className="field-hint">
            {t("statusActive")}: <b>{farmer.alerts_active}</b> • {t("statusTriggered")}:{" "}
            <b>{farmer.alerts_triggered}</b> • {t("statusSold")}: <b>{farmer.alerts_sold}</b>
          </div>

          {Array.isArray(farmer.recent_alerts) && farmer.recent_alerts.length > 0 && (
            <div className="fpo-sub-list">
              <strong style={{ fontSize: 11, color: "var(--primary)" }}>Target Prices &amp; Alerts</strong>
              {farmer.recent_alerts.map((al) => (
                <div key={al.id} className="fpo-sub-row">
                  <span>
                    <b>{al.crop}</b> ({al.condition === "above" ? "≥" : "≤"} {formatRupees(al.target_price)}/q)
                    {al.phone_masked ? ` • ${al.phone_masked}` : ""}
                  </span>
                  <span className={`log-status ${al.status === "SOLD" || al.status === "TRIGGERED" ? "ok" : "warn"}`}>
                    {al.status === "SOLD"
                      ? t("statusSold")
                      : al.status === "TRIGGERED"
                        ? "Ready"
                        : t("statusActive")}
                  </span>
                </div>
              ))}
            </div>
          )}

          {Array.isArray(farmer.sold_crops) && farmer.sold_crops.length > 0 && (
            <div className="fpo-sub-list sold">
              <strong style={{ fontSize: 11, color: "#1f6b36" }}>Sold Crops</strong>
              {farmer.sold_crops.map((s) => (
                <div key={s.id} className="fpo-sub-row">
                  <span>
                    <b>{s.crop}</b> — {s.sold_price ? `${formatRupees(s.sold_price)}/q` : "—"}
                  </span>
                  <span style={{ fontWeight: 700, color: "#1f6b36" }}>{t("statusSold")}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function FpoDashboard({
  mode = "home", // "home" | "farmers" | "alerts"
  user,
  data,
  loading,
  onNavigate,
}) {
  const { lang, t } = useLanguage();
  const [expandedMap, setExpandedMap] = useState({});

  const farmers = data?.farmers || [];
  const readyAlerts = data?.ready_to_sell_alerts || [];
  const topCrops = data?.top_area_crops || [];
  const schedule = data?.notification_schedule;
  const area = data?.area_filter || user?.location || "Assigned Area";
  const localArea = localizeMarketText(area, lang);

  const totalReady = readyAlerts.filter((a) => a.status === "TRIGGERED").length;
  const totalSold = readyAlerts.filter((a) => a.status === "SOLD").length;
  const totalActive = farmers.reduce((s, f) => s + Number(f.alerts_active || 0), 0);

  function toggleFarmer(id, forceOpen = false) {
    setExpandedMap((prev) => ({
      ...prev,
      [id]: forceOpen ? true : !prev[id],
    }));
  }

  if (loading && !data) {
    return (
      <div className="card" style={{ textAlign: "center", color: "var(--muted)" }}>
        Loading FPO district dashboard...
      </div>
    );
  }

  return (
    <div className="r1-stack">
      {/* Unique FPO Home Layout */}
      {mode === "home" && (
        <>
          <section className="hero-card fpo-hero">
            <span className="hero-eyebrow">FPO Officer Console</span>
            <h1 className="hero-title" style={{ fontSize: 22 }}>
              <MapPin size={18} aria-hidden="true" style={{ verticalAlign: "middle", marginRight: 6 }} />
              {localArea}
            </h1>
            <p className="hero-text">
              District-scoped oversight of farmer IDs, top regional crops, and ready-to-sell alerts.
            </p>
            <div className="hero-cta-row">
              <button
                type="button"
                className="hero-btn-light"
                onClick={() => onNavigate("farmers")}
              >
                <Users size={15} aria-hidden="true" /> View Farmers
              </button>
              <button
                type="button"
                className="hero-btn-ghost"
                onClick={() => onNavigate("alerts")}
              >
                <BellRing size={15} aria-hidden="true" /> Ready to Sell
              </button>
            </div>
          </section>

          <section className="metrics-grid">
            <div className="metric-box highlight">
              <span>District Farmers</span>
              <strong>{farmers.length}</strong>
              <small>{localArea}</small>
            </div>
            <div className="metric-box">
              <span>Ready to Sell</span>
              <strong style={{ color: "#1f6b36" }}>{totalReady}</strong>
              <small>Target reached</small>
            </div>
            <div className="metric-box">
              <span>Sold Crops</span>
              <strong>{totalSold}</strong>
              <small>Completed</small>
            </div>
            <div className="metric-box">
              <span>Active Alerts</span>
              <strong>{totalActive}</strong>
              <small>Monitoring</small>
            </div>
          </section>

          {/* Top Crops Available in FPO's Area */}
          <section className="card">
            <div className="revenue-top">
              <h2 className="section-title" style={{ fontSize: 15.5, display: "flex", alignItems: "center", gap: 6 }}>
                <Sprout size={16} color="#1e40af" aria-hidden="true" /> Top Crops in {localArea}
              </h2>
              <span className="nearest-tag">{topCrops.length}</span>
            </div>
            <div className="log-list">
              {topCrops.map((c) => (
                <div key={c.commodity} className="log-row">
                  <div className="log-row-top">
                    <strong>{c.commodity}</strong>
                    <strong style={{ color: "#2f6b3e" }}>{formatRupees(c.price)}/q</strong>
                  </div>
                  <div className="log-row-top">
                    <span className="field-hint">{c.group}</span>
                    {c.farmer_listings > 0 && (
                      <span className="log-status ok">{c.farmer_listings} farmer alert(s)</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Quick Preview of Ready-to-Sell Farmers */}
          <section className="card">
            <div className="revenue-top">
              <h2 className="section-title" style={{ fontSize: 15.5, display: "flex", alignItems: "center", gap: 6 }}>
                <TrendingUp size={16} color="#1f6b36" aria-hidden="true" /> Ready to Sell Overview
              </h2>
              <button type="button" className="text-link" onClick={() => onNavigate("alerts")}>
                {t("viewAll")}
              </button>
            </div>
            {readyAlerts.length === 0 ? (
              <p className="field-hint">No farmers in your district are ready to sell yet.</p>
            ) : (
              <div className="log-list">
                {readyAlerts.slice(0, 4).map((al) => (
                  <div key={al.id} className="log-row">
                    <div className="log-row-top">
                      <strong>{al.farmer_id} • {al.crop}</strong>
                      <span className="log-status ok">
                        {al.status === "SOLD" ? t("statusSold") : "Ready"}
                      </span>
                    </div>
                    <span className="field-hint">
                      {al.farmer_name} • {formatRupees(al.current_price)}/q
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* Collapsible Two-Column Farmer Directory (Farmer ID | Ready to Sell) */}
      {mode === "farmers" && (
        <>
          <div className="r1-header">
            <span className="r1-badge" style={{ background: "#1e40af" }}>FPO • {localArea}</span>
            <h1 className="auth-title" style={{ fontSize: 22 }}>
              District Farmers ({farmers.length})
            </h1>
            <p className="field-hint">
              Tap or hover any row to expand farmer name, target prices, sold crops, and masked contact.
            </p>
          </div>

          <div className="fpo-col-header">
            <span>Farmer ID</span>
            <span>Ready to Sell</span>
          </div>

          {farmers.length === 0 ? (
            <div className="card">
              <p className="field-hint">No farmers registered in {localArea} yet.</p>
            </div>
          ) : (
            <div className="fpo-collapse-list">
              {farmers.map((f) => (
                <CollapsibleFarmerCard
                  key={f.id}
                  farmer={f}
                  expanded={Boolean(expandedMap[f.id])}
                  onToggle={toggleFarmer}
                  lang={lang}
                  t={t}
                />
              ))}
            </div>
          )}
        </>
      )}

      {/* Ready-to-Sell Farmer Alerts (NO target rate alert form for FPO) */}
      {mode === "alerts" && (
        <>
          <div className="r1-header">
            <span className="r1-badge" style={{ background: "#1e40af" }}>READY-TO-SELL ALERTS</span>
            <h1 className="auth-title" style={{ fontSize: 22 }}>
              Farmers Ready to Sell
            </h1>
            <p className="field-hint">
              FPO Officers do not set target price alerts — you receive automatic alerts showing which farmers are ready to sell which crops in {localArea}.
            </p>
          </div>

          {schedule && (
            <section className="card">
              <div className="revenue-top">
                <h3 className="section-title" style={{ fontSize: 14.5, display: "flex", alignItems: "center", gap: 6 }}>
                  <Clock size={15} color="#1e40af" aria-hidden="true" /> Daily Alert Schedule (3× / Day)
                </h3>
                <span className="nearest-tag">{schedule.sent_today?.length || 0}/3 sent</span>
              </div>
              <div className="sec-chip-row">
                {schedule.times.map((tm) => (
                  <span key={tm} className="sec-chip">{tm}</span>
                ))}
              </div>
            </section>
          )}

          {readyAlerts.length === 0 ? (
            <div className="card">
              <p className="field-hint">No ready-to-sell alerts in {localArea} right now.</p>
            </div>
          ) : (
            readyAlerts.map((al) => (
              <div key={al.id} className="alert-item-card triggered">
                <div className="log-row-top">
                  <strong>
                    {al.farmer_id} — {al.crop}
                  </strong>
                  <span className="log-status ok">
                    {al.status === "SOLD" ? t("statusSold") : "READY TO SELL"}
                  </span>
                </div>
                <div className="field-hint">
                  Farmer: <b>{al.farmer_name}</b> • {localizeMarketText(al.location, lang)}
                  {al.phone_masked ? ` • ${al.phone_masked}` : ""}
                </div>
                <div className="log-row-top" style={{ marginTop: 4 }}>
                  <span className="field-hint">
                    Target: {formatRupees(al.target_price)}/q • Now:{" "}
                    <b>{formatRupees(al.current_price)}/q</b>
                  </span>
                  <SpeakButton
                    text={`${al.farmer_name}, ID ${al.farmer_id}, ${al.status === "SOLD" ? "sold" : "is ready to sell"} ${al.crop} at ${Math.round(Number(al.current_price || 0))} rupees per quintal.`}
                    compact
                  />
                </div>
              </div>
            ))
          )}
        </>
      )}
    </div>
  );
}
