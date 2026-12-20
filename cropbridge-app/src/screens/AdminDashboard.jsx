import { useState } from "react";
import {
  CheckCircle2,
  Cpu,
  PlusCircle,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { getAuthHeaders } from "../services/authService";
import { SpeakButton } from "../components/SpeakButton";

const API_URL = "http://127.0.0.1:5000";

const STATUS_OPTIONS = ["LIVE", "BETA", "PLANNED", "MAINTENANCE"];

export function AdminDashboard({
  mode = "overview", // "overview" | "users" | "updates"
  overview,
  onOverviewChange,
  loading,
}) {
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [status, setStatus] = useState("PLANNED");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const summary = overview?.summary;
  const farmers = overview?.farmers || [];
  const fpos = overview?.fpos || [];
  const features = overview?.features || [];
  const schedule = overview?.notification_schedule;

  async function handleAddFeature(e) {
    e.preventDefault();
    setMsg("");
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/features`, {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ title, description: desc, status, enabled: true }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg(json.error || "Could not add feature.");
        return;
      }
      onOverviewChange?.((prev) => ({ ...prev, features: json.features || [] }));
      setTitle("");
      setDesc("");
      setStatus("PLANNED");
      setMsg("Feature added and written to audit log!");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleFeature(feat) {
    const res = await fetch(`${API_URL}/api/admin/features/${feat.id}`, {
      method: "PATCH",
      headers: getAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ enabled: !feat.enabled }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      onOverviewChange?.((prev) => ({ ...prev, features: json.features || [] }));
    }
  }

  async function handleDeleteFeature(featId) {
    const res = await fetch(`${API_URL}/api/admin/features/${featId}`, {
      method: "DELETE",
      headers: getAuthHeaders(),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      onOverviewChange?.((prev) => ({ ...prev, features: json.features || [] }));
    }
  }

  if (loading && !overview) {
    return (
      <div className="card" style={{ textAlign: "center", color: "var(--muted)" }}>
        Loading Admin Control Console...
      </div>
    );
  }

  return (
    <div className="r1-stack">
      {/* Pin-to-Pin CropBridge AI Overview + Accuracy */}
      {mode === "overview" && summary && (
        <>
          <section className="hero-card admin-hero">
            <span className="hero-eyebrow">Admin Control Console</span>
            <h1 className="hero-title" style={{ fontSize: 22 }}>
              CropBridge AI — Pin-to-Pin Overview
            </h1>
            <p className="hero-text">
              End-to-end system architecture, LightGBM accuracy, role directories, and live feature management.
            </p>
            <SpeakButton
              text={`CropBridge AI Admin overview. LightGBM accuracy is ${summary.model_accuracy_pct} percent with MAPE ${summary.model_mape_pct} percent. ${summary.crops_passing_12_pct} out of ${summary.total_crops} crops pass the 12 percent benchmark. Currently ${summary.total_farmers} farmers and ${summary.total_fpos} FPO officers are registered.`}
              compact
            />
          </section>

          <section className="metrics-grid">
            <div className="metric-box highlight">
              <span>ML Accuracy</span>
              <strong>{summary.model_accuracy_pct}%</strong>
              <small>MAPE: {summary.model_mape_pct}%</small>
            </div>
            <div className="metric-box">
              <span>R² Score</span>
              <strong>{summary.model_r2}</strong>
              <small>{summary.crops_passing_12_pct}/{summary.total_crops} pass</small>
            </div>
            <div className="metric-box">
              <span>Farmers / FPOs</span>
              <strong>{summary.total_farmers} / {summary.total_fpos}</strong>
              <small>{summary.total_sold} sold crops</small>
            </div>
            <div className="metric-box">
              <span>Mandis / Rows</span>
              <strong>{summary.mandis_curated}+</strong>
              <small>{summary.raw_rows?.toLocaleString("en-IN")} rows</small>
            </div>
          </section>

          <section className="card">
            <h2 className="section-title" style={{ fontSize: 15.5, display: "flex", alignItems: "center", gap: 6 }}>
              <Cpu size={16} color="#92400e" aria-hidden="true" /> Complete Pin-to-Pin Architecture
            </h2>
            <div className="log-list">
              <div className="log-row">
                <div className="log-row-top">
                  <strong>R1 • Mandi Sell-or-Hold Advisor</strong>
                  <span className="log-status ok">4/4</span>
                </div>
                <span className="field-hint">
                  214+ real APMC/herbal mandis + OSM Nominatim fallback, Leaflet India map, vehicle/EV/own transport, itemized invoices, 100 kg minimum.
                </span>
              </div>
              <div className="log-row">
                <div className="log-row-top">
                  <strong>R2 • LightGBM 7-Day Forecast</strong>
                  <span className="log-status ok">{summary.model_accuracy_pct}% Acc</span>
                </div>
                <span className="field-hint">
                  {summary.model_library} • {summary.date_range} (Holdout: {summary.test_period}) • MAE ₹{summary.model_mae}/q • RMSE ₹{summary.model_rmse}/q • {summary.crops_passing_12_pct}/{summary.total_crops} pass MAPE ≤ 12%.
                </span>
              </div>
              <div className="log-row">
                <div className="log-row-top">
                  <strong>R3 • Live Data &amp; 3×/Day Alerts</strong>
                  <span className="log-status ok">LIVE</span>
                </div>
                <span className="field-hint">
                  data.gov.in Agmarknet API + Open-Meteo weather • {'>'}48h stale warning • WhatsApp/SMS/Push • Notifications restricted to 08:00 AM, 02:00 PM &amp; 08:00 PM.
                </span>
              </div>
              <div className="log-row">
                <div className="log-row-top">
                  <strong>R4 • RBAC, Security &amp; Audit</strong>
                  <span className="log-status ok">SECURE</span>
                </div>
                <span className="field-hint">
                  bcrypt ($2b$), JWT with server-side revocation, `.env` secrets, 403 RBAC, 429 rate limits, 64 KB cap, Unique Farmer IDs, Admin Audit Log.
                </span>
              </div>
              <div className="log-row">
                <div className="log-row-top">
                  <strong>R5 • Multilingual &amp; Voice AI</strong>
                  <span className="log-status ok">EN/TE/HI</span>
                </div>
                <span className="field-hint">
                  258+ keys in English/Telugu/Hindi, localized market names, fluent `gTTS` audio output, SpeechRecognition mic input, 5-step onboarding, 360px ready.
                </span>
              </div>
            </div>
          </section>

          {schedule && (
            <section className="card">
              <h3 className="section-title" style={{ fontSize: 15 }}>
                Notification Schedule (Max 3× / Day)
              </h3>
              <div className="sec-chip-row">
                {schedule.times.map((tm) => (
                  <span key={tm} className="sec-chip">{tm}</span>
                ))}
              </div>
              <span className="field-hint">
                Sent today: <b>{schedule.sent_today?.length || 0}/3</b> • Remaining: <b>{schedule.remaining_today}</b>
              </span>
            </section>
          )}
        </>
      )}

      {/* All Farmers & FPO Officers Directory */}
      {mode === "users" && (
        <>
          <div className="r1-header">
            <span className="r1-badge" style={{ background: "#92400e" }}>ADMIN DIRECTORY</span>
            <h1 className="auth-title" style={{ fontSize: 22 }}>
              Farmers &amp; FPO Officers
            </h1>
            <p className="field-hint">
              Passwords and raw phone numbers are strictly stripped from all API responses.
            </p>
          </div>

          <section className="card">
            <div className="revenue-top">
              <h2 className="section-title" style={{ fontSize: 15.5, display: "flex", alignItems: "center", gap: 6 }}>
                <ShieldCheck size={16} color="#1e40af" aria-hidden="true" /> FPO Officers
              </h2>
              <span className="nearest-tag">{fpos.length}</span>
            </div>
            {fpos.length === 0 ? (
              <p className="field-hint">No FPO Officers registered yet.</p>
            ) : (
              <div className="audit-list">
                {fpos.map((o) => (
                  <div key={o.id} className="audit-item">
                    <div className="log-row-top">
                      <strong>{o.full_name}</strong>
                      <span className="log-status ok">{o.farmers_in_area} farmer(s)</span>
                    </div>
                    <span className="field-hint">{o.email} • Area: <b>{o.location || "—"}</b></span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <div className="revenue-top">
              <h2 className="section-title" style={{ fontSize: 15.5, display: "flex", alignItems: "center", gap: 6 }}>
                <Users size={16} color="#2f6b3e" aria-hidden="true" /> All Farmers
              </h2>
              <span className="best-tag">{farmers.length}</span>
            </div>
            <div className="audit-list">
              {farmers.map((f) => (
                <div key={f.id} className="audit-item">
                  <div className="log-row-top" style={{ flexWrap: "wrap", gap: 4 }}>
                    <strong>{f.full_name}</strong>
                    <span className="best-tag" style={{ fontSize: 10.5 }}>{f.farmer_id || f.id}</span>
                  </div>
                  <span className="field-hint">{f.email} • <b>{f.location || "—"}</b></span>
                  <span className="field-hint">
                    Alerts: {f.alerts_total} • Ready: {f.alerts_triggered} • Sold: {f.alerts_sold}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      {/* Feature Flags & Updates Manager */}
      {mode === "updates" && (
        <>
          <div className="r1-header">
            <span className="r1-badge" style={{ background: "#92400e" }}>ADMIN UPDATES</span>
            <h1 className="auth-title" style={{ fontSize: 22 }}>
              Add or Update Features
            </h1>
            <p className="field-hint">
              Publish roadmap updates, announcements, or toggle platform features. All changes are audit-logged.
            </p>
          </div>

          <form className="card" onSubmit={handleAddFeature}>
            <h2 className="section-title" style={{ fontSize: 15.5, display: "flex", alignItems: "center", gap: 6 }}>
              <PlusCircle size={16} color="#2f6b3e" aria-hidden="true" /> Add New Feature / Update
            </h2>
            <input
              type="text"
              className="text-input"
              aria-label="Feature title"
              placeholder="Feature title (e.g. Soil Health Card Sync)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <input
              type="text"
              className="text-input"
              aria-label="Feature description"
              placeholder="Short description of what this feature adds"
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
            />
            <select
              className="text-input"
              aria-label="Feature status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
            {msg && <div className="alert-box success">{msg}</div>}
            <button type="submit" className="primary-btn" disabled={busy}>
              <Sparkles size={16} aria-hidden="true" /> {busy ? "Saving..." : "Add Feature"}
            </button>
          </form>

          <section className="card">
            <h3 className="section-title" style={{ fontSize: 15.5 }}>
              Active Roadmap &amp; Modules ({features.length})
            </h3>
            <div className="log-list">
              {features.map((feat) => (
                <div key={feat.id} className="log-row">
                  <div className="log-row-top" style={{ flexWrap: "wrap", gap: 4 }}>
                    <strong>{feat.title}</strong>
                    <span className={`log-status ${feat.enabled ? "ok" : "warn"}`}>
                      {feat.enabled ? feat.status : "DISABLED"}
                    </span>
                  </div>
                  <div className="field-hint">{feat.description}</div>
                  <div className="alert-actions-row">
                    <button
                      type="button"
                      className="mini-action-btn trigger"
                      onClick={() => handleToggleFeature(feat)}
                    >
                      <CheckCircle2 size={12} aria-hidden="true" /> {feat.enabled ? "Disable" : "Enable"}
                    </button>
                    <button
                      type="button"
                      className="mini-action-btn del"
                      aria-label={`Delete ${feat.title}`}
                      onClick={() => handleDeleteFeature(feat.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
