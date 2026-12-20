import { useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  BellRing,
  Calculator,
  FileText,
  HelpCircle,
  Home,
  Lock,
  LogOut,
  MapPin,
  Search,
  ShieldCheck,
  Sprout,
  TrendingDown,
  TrendingUp,
  User,
  Users,
  ArrowRight,
  LineChart,
  Zap,
} from "lucide-react";
import {
  CROP_DATA,
  CROP_GROUPS,
  formatRupees,
  getTrendPercent,
} from "../data/cropsData";
import { getAuthHeaders, updateAccountLocation } from "../services/authService";
import { useLanguage } from "../i18n/LanguageContext";
import { LanguageSwitch } from "../components/LanguageSwitch";
import { OnboardingModal } from "../components/OnboardingModal";
import { SpeakButton } from "../components/SpeakButton";
import { VoiceInputButton } from "../components/VoiceInputButton";
import { MandiAdvisorPanel } from "./MandiAdvisorPanel";
import { ForecastPanel } from "./ForecastPanel";
import { LiveAlertsPanel } from "./LiveAlertsPanel";
import { FpoDashboard } from "./FpoDashboard";
import { AdminDashboard } from "./AdminDashboard";
import { ProfitPopupToast } from "../components/ProfitPopupToast";

const API_URL = "http://127.0.0.1:5000";
const ONBOARDING_KEY = "cropbridge_onboarding_done_v1";
const POPUP_SLOT_KEY = "cropbridge_popup_slot_v1";

function getClientSlotKey() {
  const now = new Date();
  const ymd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const hr = now.getHours();
  const slot = hr < 12 ? "morning" : hr < 18 ? "afternoon" : "night";
  return `${ymd}:${slot}`;
}

export function MainAppScreen({ user, onUserUpdate, onLogout }) {
  const { t } = useLanguage();
  const initialRole = String(user?.role || "farmer").toLowerCase();
  const [activeTab, setActiveTab] = useState(() =>
    initialRole === "admin" ? "admin_overview" : initialRole === "fpo_officer" ? "fpo_home" : "forecast"
  );
  const [onboardingOpen, setOnboardingOpen] = useState(() => {
    try {
      return window.localStorage.getItem(ONBOARDING_KEY) !== "true";
    } catch {
      return false;
    }
  });

  function closeOnboarding() {
    setOnboardingOpen(false);
    try {
      window.localStorage.setItem(ONBOARDING_KEY, "true");
    } catch {
      // ignore
    }
  }

  // Prices tab state
  const [search, setSearch] = useState("");
  const [selectedGroup, setSelectedGroup] = useState("All");

  // Selected crop handed to Advisor / Forecast
  const [selectedCropId, setSelectedCropId] = useState("paddy");
  const [selectedForecastCrop] = useState("Rice");

  // Shared farmer-selected location across Advisor, 7-Day Forecast, and Live Weather
  const [selectedLocation, setSelectedLocation] = useState(() => {
    try {
      return window.localStorage.getItem("cropbridge_last_location") || "";
    } catch {
      return "";
    }
  });

  function handleLocationChange(loc) {
    const clean = String(loc ?? "").trim();
    setSelectedLocation(clean);
    if (clean) {
      try {
        window.localStorage.setItem("cropbridge_last_location", clean);
      } catch {
        // ignore storage errors
      }
    }
  }

  // Amazon-style floating profit/target popup state
  const [popupAlert, setPopupAlert] = useState(null);
  const [freshness, setFreshness] = useState(null);
  const dismissedAlertIds = useRef(new Set());

  // R4 Security Dashboard state (inside Profile tab)
  const [rbacResult, setRbacResult] = useState(null);
  const [farmersList, setFarmersList] = useState([]);
  const [farmersArea, setFarmersArea] = useState("");
  const [farmersLoaded, setFarmersLoaded] = useState(false);
  const [fpoDashboardData, setFpoDashboardData] = useState(null);
  const [fpoLoading, setFpoLoading] = useState(false);
  const [adminOverview, setAdminOverview] = useState(null);
  const [adminLoading, setAdminLoading] = useState(false);
  const [auditLogs, setAuditLogs] = useState([]);
  const [secBusy, setSecBusy] = useState(false);
  const [profileLoc, setProfileLoc] = useState(user?.location || "");
  const [profileLocMsg, setProfileLocMsg] = useState("");

  const userRole = String(user?.role || "farmer").toLowerCase();

  useEffect(() => {
    setProfileLoc(user?.location || "");
  }, [user?.location]);

  async function loadFpoFarmers() {
    setFpoLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/fpo/farmers`, { headers: getAuthHeaders() });
      if (!res.ok) return;
      const json = await res.json();
      setFpoDashboardData(json);
      if (Array.isArray(json.farmers)) {
        setFarmersList(json.farmers);
        setFarmersArea(json.area_filter || user?.location || "");
      }
    } finally {
      setFarmersLoaded(true);
      setFpoLoading(false);
    }
  }

  async function loadAdminOverview() {
    setAdminLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/overview`, { headers: getAuthHeaders() });
      if (!res.ok) return;
      const json = await res.json();
      setAdminOverview(json);
    } finally {
      setAdminLoading(false);
    }
  }

  async function handleSaveProfileLocation(e) {
    e.preventDefault();
    setProfileLocMsg("");
    const res = await updateAccountLocation(profileLoc);
    if (!res.ok) {
      setProfileLocMsg(res.error);
      return;
    }
    onUserUpdate?.(res.user);
    setProfileLocMsg("Saved!");
    if (userRole === "fpo_officer") {
      loadFpoFarmers();
    }
  }

  // Auto-load role-specific dashboard data
  useEffect(() => {
    if (userRole === "fpo_officer") {
      loadFpoFarmers();
    } else if (userRole === "admin") {
      loadAdminOverview();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userRole, user?.location]);

  async function runSecurityCheck(label, url, options = {}) {
    setSecBusy(true);
    try {
      const res = await fetch(url, {
        ...options,
        headers: getAuthHeaders(options.headers || {}),
      });
      const json = await res.json().catch(() => ({}));
      setRbacResult({
        label,
        status: res.status,
        ok: res.ok,
        message:
          res.ok
            ? json.message ||
              (Array.isArray(json.logs)
                ? `Loaded ${json.logs.length} audit log entries.`
                : Array.isArray(json.farmers)
                  ? `Loaded ${json.farmers.length} sanitized farmer profiles.`
                  : "Access granted.")
            : json.error || `HTTP ${res.status}`,
      });
      if (res.ok && Array.isArray(json.farmers)) setFarmersList(json.farmers);
      if (res.ok && Array.isArray(json.logs)) setAuditLogs(json.logs);
    } catch {
      setRbacResult({
        label,
        status: 0,
        ok: false,
        message: "Cannot reach Flask server at http://127.0.0.1:5000.",
      });
    } finally {
      setSecBusy(false);
    }
  }

  function showProfitPopup(alert) {
    if (!alert) return;
    setPopupAlert(alert);
  }

  // Fetch data freshness badge globally so every screen shows date & >48h warning
  useEffect(() => {
    let cancelled = false;
    async function loadFreshness() {
      try {
        const res = await fetch(`${API_URL}/api/r3/freshness`);
        if (!res.ok) return;
        const json = await res.json();
        if (!cancelled && json.freshness) setFreshness(json.freshness);
      } catch {
        // ignore quietly
      }
    }
    loadFreshness();
    const timer = setInterval(loadFreshness, 60000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  // Poll for newly triggered target alerts AT MOST 3 times/day (Morning, Afternoon, Night slots)
  useEffect(() => {
    if (userRole === "admin") return; // Admin doesn't need farmer/FPO live price popups
    let cancelled = false;
    async function pollTriggered() {
      try {
        const slotKey = getClientSlotKey();
        const lastShownSlot = window.localStorage.getItem(POPUP_SLOT_KEY);
        if (lastShownSlot === slotKey) return;

        const res = await fetch(`${API_URL}/api/r3/alerts`, {
          headers: getAuthHeaders(),
        });
        if (!res.ok) return;
        const json = await res.json();
        if (cancelled) return;
        const triggered = (json.alerts || []).find(
          (a) => a.status === "TRIGGERED" && !dismissedAlertIds.current.has(a.id)
        );
        if (triggered) {
          window.localStorage.setItem(POPUP_SLOT_KEY, slotKey);
          setPopupAlert(triggered);
        }
      } catch {
        // ignore quietly when backend is busy
      }
    }
    pollTriggered();
    const interval = setInterval(pollTriggered, 60000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [userRole]);

  function handleDismissPopup() {
    if (popupAlert?.id) dismissedAlertIds.current.add(popupAlert.id);
    setPopupAlert(null);
  }

  function handlePopupCheckAdvisor(alert) {
    const slug = String(alert.crop || "rice").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    setSelectedCropId(slug);
    if (alert.id) dismissedAlertIds.current.add(alert.id);
    setPopupAlert(null);
    setActiveTab("advisor");
  }

  async function handlePopupMarkSold(alert) {
    if (alert.id) {
      dismissedAlertIds.current.add(alert.id);
      try {
        await fetch(`${API_URL}/api/r3/alerts/${alert.id}/sold`, {
          method: "POST",
          headers: getAuthHeaders(),
        });
      } catch {
        // ignore
      }
    }
    setPopupAlert(null);
  }

  const filteredCrops = useMemo(() => {
    const query = search.trim().toLowerCase();
    return CROP_DATA.filter((crop) => {
      const groupMatch = selectedGroup === "All" || crop.group === selectedGroup;
      const searchMatch =
        !query ||
        crop.commodity.toLowerCase().includes(query) ||
        crop.shortName.toLowerCase().includes(query) ||
        crop.group.toLowerCase().includes(query);
      return groupMatch && searchMatch;
    });
  }, [search, selectedGroup]);

  function jumpToAdvisor(cropId) {
    setSelectedCropId(cropId);
    setActiveTab("advisor");
  }

  const roleDisplay =
    userRole === "admin"
      ? t("roleAdmin")
      : userRole === "fpo_officer"
        ? t("roleFpo")
        : t("roleFarmer");

  return (
    <>
      <a href="#main-content" className="skip-link">
        {t("skipToContent")}
      </a>

      <header className="app-topbar">
        <div className="topbar-brand">
          <div className="topbar-logo" aria-hidden="true">
            <Sprout size={18} />
          </div>
          <div className="topbar-text">
            <div className="topbar-title">{t("appName")}</div>
            <div className="topbar-sub">{t("helloUser", { name: user.fullName })}</div>
          </div>
        </div>
        {freshness && (
          <button
            type="button"
            className={`fresh-pill ${freshness.is_stale ? "stale" : "fresh"}`}
            onClick={() =>
              setActiveTab(
                userRole === "admin"
                  ? "admin_overview"
                  : userRole === "fpo_officer"
                    ? "fpo_alerts"
                    : "live"
              )
            }
            title={freshness.warning || `${freshness.age_hours}h ago`}
            aria-label={freshness.is_stale ? `${t("staleLabel")} ${freshness.data_date}` : freshness.data_date}
          >
            {freshness.is_stale
              ? `⚠ ${t("staleLabel")} • ${freshness.data_date}`
              : `● ${freshness.data_date}`}
          </button>
        )}
      </header>

      <main id="main-content" className="app-content" tabIndex={-1}>
        {activeTab === "home" && (
          <>
            <section className="hero-card">
              <span className="hero-eyebrow">{t("heroEyebrow")}</span>
              <h1 className="hero-title">{t("heroTitle")}</h1>
              <p className="hero-text">{t("heroText")}</p>
              <div className="hero-cta-row">
                <button
                  type="button"
                  className="hero-btn-light"
                  onClick={() => setActiveTab("advisor")}
                >
                  {t("openAdvisor")} <ArrowRight size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="hero-btn-ghost"
                  onClick={() => setActiveTab("prices")}
                >
                  {t("cropPricesBtn")}
                </button>
                <SpeakButton text={t("homeSpeech", { title: t("heroTitle"), text: t("heroText") })} compact />
              </div>
            </section>

            <section className="stats-row">
              <div className="stat-card">
                <span className="stat-label">{t("statCrops")}</span>
                <strong className="stat-value">178</strong>
              </div>
              <div className="stat-card">
                <span className="stat-label">{t("statAccuracy")}</span>
                <strong className="stat-value" style={{ color: "#2f6b3e" }}>
                  97.6%
                </strong>
              </div>
              <div className="stat-card">
                <span className="stat-label">{t("statMarkets")}</span>
                <strong className="stat-value" style={{ color: "#2f6b3e" }}>
                  185+
                </strong>
              </div>
            </section>

            <section className="card">
              <h2 className="section-title">{t("whyTitle")}</h2>
              <div className="benefit-item">
                <div className="benefit-icon" aria-hidden="true">
                  <BarChart3 size={18} />
                </div>
                <div>
                  <h4>{t("why1Title")}</h4>
                  <p>{t("why1Desc")}</p>
                </div>
              </div>
              <div className="benefit-item">
                <div className="benefit-icon" aria-hidden="true">
                  <Calculator size={18} />
                </div>
                <div>
                  <h4>{t("why2Title")}</h4>
                  <p>{t("why2Desc")}</p>
                </div>
              </div>
              <div className="benefit-item">
                <div className="benefit-icon" aria-hidden="true">
                  <MapPin size={18} />
                </div>
                <div>
                  <h4>{t("why3Title")}</h4>
                  <p>{t("why3Desc")}</p>
                </div>
              </div>
            </section>

            <div className="section-heading">
              <h2 className="section-title">{t("topCrops")}</h2>
              <button
                type="button"
                className="text-link"
                onClick={() => setActiveTab("prices")}
              >
                {t("viewAll")}
              </button>
            </div>

            {CROP_DATA.slice(0, 4).map((crop) => {
              const trend = getTrendPercent(crop);
              return (
                <button
                  key={crop.id}
                  type="button"
                  className="crop-card"
                  style={{ textAlign: "left", width: "100%" }}
                  onClick={() => jumpToAdvisor(crop.id)}
                >
                  <div className="crop-card-top">
                    <div>
                      <div className="crop-name">{crop.shortName}</div>
                      <div className="crop-group">{crop.group}</div>
                    </div>
                    <div className="crop-price">
                      <strong>{formatRupees(crop.today)}</strong>
                      <span>{t("perQuintal")}</span>
                    </div>
                  </div>
                  <div className="crop-meta-row">
                    <span>MSP: {formatRupees(crop.msp)}</span>
                    {trend !== null && (
                      <span
                        className={`trend-pill ${
                          trend > 0 ? "up" : trend < 0 ? "down" : "flat"
                        }`}
                      >
                        {trend > 0 ? "▲ " : trend < 0 ? "▼ " : ""}
                        {Math.abs(trend).toFixed(1)}% {t("vsPrev")}
                      </span>
                    )}
                    <SpeakButton
                      text={t("cropCardSpeech", {
                        crop: crop.shortName,
                        price: Math.round(Number(crop.today || 0)),
                        msp: Math.round(Number(crop.msp || 0)),
                      })}
                      compact
                    />
                  </div>
                </button>
              );
            })}
          </>
        )}

        {activeTab === "prices" && (
          <>
            <div>
              <h1 className="auth-title" style={{ fontSize: 22 }}>
                {t("pricesTitle")}
              </h1>
              <p className="field-hint">{t("pricesSub")}</p>
            </div>

            <div className="voice-input-row">
              <div className="input-wrap">
                <span className="input-leading-icon" aria-hidden="true">
                  <Search size={17} />
                </span>
                <input
                  type="search"
                  className="text-input has-icon"
                  aria-label={t("searchCropsPh")}
                  placeholder={t("searchCropsPh")}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <VoiceInputButton mode="text" onValue={(val) => setSearch(val)} />
            </div>

            <div className="chip-scroll">
              {CROP_GROUPS.map((group) => (
                <button
                  key={group}
                  type="button"
                  className={`filter-chip ${selectedGroup === group ? "active" : ""}`}
                  onClick={() => setSelectedGroup(group)}
                  aria-pressed={selectedGroup === group}
                >
                  {group}
                </button>
              ))}
            </div>

            {filteredCrops.length === 0 ? (
              <div className="card" style={{ textAlign: "center", color: "var(--muted)" }}>
                {t("noCropMatch")} &ldquo;{search}&rdquo;.
              </div>
            ) : (
              filteredCrops.map((crop) => {
                const trend = getTrendPercent(crop);
                return (
                  <button
                    key={crop.id}
                    type="button"
                    className="crop-card"
                    style={{ textAlign: "left", width: "100%" }}
                    onClick={() => jumpToAdvisor(crop.id)}
                  >
                    <div className="crop-card-top">
                      <div>
                        <div className="crop-name">{crop.commodity}</div>
                        <div className="crop-group">{crop.group}</div>
                      </div>
                      <div className="crop-price">
                        <strong>{formatRupees(crop.today)}</strong>
                        <span>₹ / quintal</span>
                      </div>
                    </div>
                    <div className="crop-meta-row">
                      <span>MSP: {formatRupees(crop.msp)}</span>
                      <span>
                        {t("arrivalLabel")}: {crop.arrival !== null ? `${crop.arrival} t` : "N/A"}
                      </span>
                      <SpeakButton
                        text={t("cropCardSpeech", {
                          crop: crop.commodity,
                          price: Math.round(Number(crop.today || 0)),
                          msp: Math.round(Number(crop.msp || 0)),
                        })}
                        compact
                      />
                      {trend !== null ? (
                        <span
                          className={`trend-pill ${
                            trend > 0 ? "up" : trend < 0 ? "down" : "flat"
                          }`}
                        >
                          {trend > 0 ? (
                            <TrendingUp size={11} aria-hidden="true" style={{ marginRight: 3, verticalAlign: "middle" }} />
                          ) : (
                            <TrendingDown size={11} aria-hidden="true" style={{ marginRight: 3, verticalAlign: "middle" }} />
                          )}
                          {trend > 0 ? "+" : ""}
                          {trend.toFixed(1)}%
                        </span>
                      ) : (
                        <span className="trend-pill flat">{t("noPrevData")}</span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </>
        )}

        {userRole === "fpo_officer" && (activeTab === "fpo_home" || activeTab === "fpo_farmers" || activeTab === "fpo_alerts") && (
          <FpoDashboard
            mode={activeTab === "fpo_farmers" ? "farmers" : activeTab === "fpo_alerts" ? "alerts" : "home"}
            user={user}
            data={fpoDashboardData}
            loading={fpoLoading}
            onNavigate={(dest) => setActiveTab(dest === "farmers" ? "fpo_farmers" : dest === "alerts" ? "fpo_alerts" : "fpo_home")}
          />
        )}

        {userRole === "admin" && (activeTab === "admin_overview" || activeTab === "admin_users" || activeTab === "admin_updates") && (
          <AdminDashboard
            mode={activeTab === "admin_users" ? "users" : activeTab === "admin_updates" ? "updates" : "overview"}
            overview={adminOverview}
            onOverviewChange={setAdminOverview}
            loading={adminLoading}
          />
        )}

        {activeTab === "advisor" && userRole === "farmer" && (
          <MandiAdvisorPanel
            initialCropId={selectedCropId}
            sharedLocation={selectedLocation}
            onLocationChange={handleLocationChange}
          />
        )}

        {activeTab === "forecast" && userRole === "farmer" && (
          <ForecastPanel
            initialCrop={selectedForecastCrop}
            sharedLocation={selectedLocation}
            onLocationChange={handleLocationChange}
          />
        )}

        {activeTab === "live" && userRole === "farmer" && (
          <LiveAlertsPanel
            sharedLocation={selectedLocation}
            onLocationChange={handleLocationChange}
            onAlertTriggered={showProfitPopup}
          />
        )}

        {activeTab === "profile" && (
          <>
            <div className="card">
              <div className="profile-header">
                <div className="profile-avatar" aria-hidden="true">
                  {user.fullName.charAt(0).toUpperCase()}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <h2 className="section-title" style={{ fontSize: 19 }}>
                      {user.fullName}
                    </h2>
                    <span className={`role-badge role-${userRole}`}>
                      {roleDisplay}
                    </span>
                  </div>
                  <p className="field-hint">{user.email}</p>
                </div>
              </div>
            </div>

            <div className="card">
              <h3 className="section-title" style={{ fontSize: 15.5 }}>
                {t("languageLabel")}
              </h3>
              <p className="field-hint">{t("chooseLanguageHint")}</p>
              <LanguageSwitch full />
              <button
                type="button"
                className="secondary-btn"
                style={{ height: 44, fontSize: 13.5 }}
                onClick={() => setOnboardingOpen(true)}
              >
                <HelpCircle size={16} aria-hidden="true" /> {t("replayOnboarding")}
              </button>
            </div>

            <div className="card">
              <h3 className="section-title" style={{ fontSize: 15.5 }}>
                {t("accountDetails")}
              </h3>
              <div className="info-row">
                <span>{t("fullName")}</span>
                <strong>{user.fullName}</strong>
              </div>
              <div className="info-row">
                <span>{t("emailLabel")}</span>
                <strong>{user.email}</strong>
              </div>
              <div className="info-row">
                <span>{t("roleLabel")}</span>
                <strong>{roleDisplay}</strong>
              </div>
              {userRole === "farmer" && user.farmer_id && (
                <div className="info-row">
                  <span>Farmer ID</span>
                  <strong className="best-tag" style={{ fontSize: 12.5 }}>{user.farmer_id}</strong>
                </div>
              )}
              {(userRole === "farmer" || userRole === "fpo_officer") && (
                <form
                  style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8, paddingTop: 8, borderTop: "1px solid #edf2ee" }}
                  onSubmit={handleSaveProfileLocation}
                >
                  <label htmlFor="profile-area" className="field-label" style={{ fontSize: 12.5 }}>
                    {userRole === "fpo_officer" ? "FPO Area / District" : "My Village / District"}
                  </label>
                  <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: 6 }}>
                    <input
                      id="profile-area"
                      type="text"
                      className="text-input"
                      style={{ height: 40, fontSize: 13 }}
                      placeholder="e.g. Guntur, Andhra Pradesh"
                      value={profileLoc}
                      onChange={(e) => setProfileLoc(e.target.value)}
                    />
                    <button type="submit" className="detect-btn" style={{ height: 40 }}>
                      Save
                    </button>
                  </div>
                  {profileLocMsg && <span className="field-hint">{profileLocMsg}</span>}
                </form>
              )}
            </div>

            {userRole !== "farmer" && (
            <div className="card">
              <div className="revenue-top">
                <h3 className="section-title" style={{ fontSize: 15.5, display: "flex", alignItems: "center", gap: 6 }}>
                  <ShieldCheck size={17} color="#2f6b3e" aria-hidden="true" /> {t("securityTitle")}
                </h3>
                <span className="r1-badge" style={{ marginBottom: 0 }}>R4</span>
              </div>

              <div className="sec-chip-row">
                <span className="sec-chip"><Lock size={11} aria-hidden="true" /> bcrypt</span>
                <span className="sec-chip">JWT (12h)</span>
                <span className="sec-chip">RBAC 403</span>
                <span className="sec-chip">Rate Limit 429</span>
                <span className="sec-chip">Audit Log</span>
              </div>

              <p className="field-hint">
                {t("securityHint", { role: roleDisplay })}
              </p>

              <div className="sec-btn-grid">
                <button
                  type="button"
                  className="secondary-btn sec-test-btn"
                  disabled={secBusy}
                  onClick={() => runSecurityCheck(t("fpoFarmersBtn"), `${API_URL}/api/fpo/farmers`)}
                >
                  <Users size={14} aria-hidden="true" /> {t("fpoFarmersBtn")}
                </button>
                <button
                  type="button"
                  className="secondary-btn sec-test-btn"
                  disabled={secBusy}
                  onClick={() => runSecurityCheck(t("adminAuditBtn"), `${API_URL}/api/admin/audit-logs?limit=25`)}
                >
                  <FileText size={14} aria-hidden="true" /> {t("adminAuditBtn")}
                </button>
                <button
                  type="button"
                  className="secondary-btn sec-test-btn"
                  disabled={secBusy}
                  onClick={() =>
                    runSecurityCheck(t("testRateLimitBtn"), `${API_URL}/api/r4/rate-limit-test`, {
                      method: "POST",
                    })
                  }
                >
                  <Zap size={14} aria-hidden="true" /> {t("testRateLimitBtn")}
                </button>
              </div>

              {rbacResult && (
                <div className={`alert-box ${rbacResult.ok ? "success" : "error"}`} role="status">
                  <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: 1 }}>
                    <strong>
                      {rbacResult.label}: HTTP {rbacResult.status || "ERR"}
                    </strong>
                    <span>{rbacResult.message}</span>
                    <div>
                      <SpeakButton text={`${rbacResult.label}. HTTP ${rbacResult.status}. ${rbacResult.message}`} compact />
                    </div>
                  </div>
                </div>
              )}
            </div>
            )}

            {(userRole === "fpo_officer" || (userRole === "admin" && farmersList.length > 0)) && (
              <div className="card">
                <div className="revenue-top">
                  <h3 className="section-title" style={{ fontSize: 15.5, display: "flex", alignItems: "center", gap: 6 }}>
                    <Users size={16} color="#2f6b3e" aria-hidden="true" /> {t("farmerOversightTitle")}
                  </h3>
                  <span className="best-tag">{farmersList.length}</span>
                </div>
                <p className="field-hint">
                  {t("farmerOversightHint")}
                  {farmersArea ? ` • Area: ${farmersArea}` : ""}
                </p>
                {farmersList.length === 0 ? (
                  <p className="field-hint">
                    {farmersLoaded ? "No farmers registered in your area yet." : "Loading farmers data..."}
                  </p>
                ) : (
                  <div className="audit-list">
                    {farmersList.map((f) => (
                      <div key={f.id} className="audit-item">
                        <div className="log-row-top" style={{ flexWrap: "wrap", gap: 4 }}>
                          <strong>{f.full_name}</strong>
                          <span className="best-tag" style={{ fontSize: 10.5 }}>
                            {f.farmer_id || f.id}
                          </span>
                        </div>
                        <span className="field-hint">
                          {f.email} • <b>{f.location || "—"}</b>
                        </span>
                        <span className="field-hint">
                          {t("statusActive")}: {f.alerts_active} • {t("statusTriggered")}: {f.alerts_triggered} • {t("statusSold")}: {f.alerts_sold}
                        </span>
                        {Array.isArray(f.sold_crops) && f.sold_crops.length > 0 && (
                          <div style={{ display: "flex", flexDirection: "column", gap: 3, marginTop: 4, paddingTop: 4, borderTop: "1px dashed #b9d7c0" }}>
                            <strong style={{ fontSize: 11, color: "#1f6b36" }}>Sold Crops:</strong>
                            {f.sold_crops.map((s) => (
                              <div key={s.id} className="field-hint" style={{ fontSize: 11.5, display: "flex", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
                                <span>
                                  <b>{s.crop}</b> — {s.sold_price ? `${formatRupees(s.sold_price)}/q` : "—"}
                                </span>
                                <span style={{ color: "#1f6b36", fontWeight: 700 }}>{t("statusSold")}</span>
                              </div>
                            ))}
                          </div>
                        )}
                        {Array.isArray(f.recent_alerts) && f.recent_alerts.length > 0 && (
                          <div style={{ display: "flex", flexDirection: "column", gap: 3, marginTop: 4, paddingTop: 4, borderTop: "1px dashed #d5e2d8" }}>
                            {f.recent_alerts.map((al) => (
                              <div key={al.id} className="field-hint" style={{ fontSize: 11.5, display: "flex", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
                                <span>
                                  <b>{al.crop}</b> ({al.condition === "above" ? "≥" : "≤"} {formatRupees(al.target_price)}/q)
                                  {al.phone_masked ? ` • ${al.phone_masked}` : ""}
                                </span>
                                <span style={{ fontWeight: 700, color: al.status === "SOLD" || al.status === "TRIGGERED" ? "#1f6b36" : "#92400e" }}>
                                  {al.status === "SOLD" ? t("statusSold") : al.status === "TRIGGERED" ? t("statusTriggered") : t("statusActive")}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {userRole === "admin" && auditLogs.length > 0 && (
              <div className="card">
                <h3 className="section-title" style={{ fontSize: 15.5, display: "flex", alignItems: "center", gap: 6 }}>
                  <FileText size={16} color="#2f6b3e" aria-hidden="true" /> {t("auditLogTitle")} ({auditLogs.length} {t("entriesLabel")})
                </h3>
                <div className="audit-list">
                  {auditLogs.map((entry) => (
                    <div key={entry.id} className="audit-item">
                      <div className="log-row-top">
                        <strong>{entry.action}</strong>
                        <span
                          className={`log-status ${
                            entry.status === "OK" || entry.status === "SUCCESS"
                              ? "ok"
                              : entry.status === "DENIED" || entry.status === "BLOCKED"
                                ? "err"
                                : "warn"
                          }`}
                        >
                          {entry.status}
                        </span>
                      </div>
                      <div className="field-hint">
                        {entry.user} ({entry.role}) •{" "}
                        {new Date(entry.timestamp).toLocaleString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                        })}
                      </div>
                      {entry.details && <div className="log-row-msg">{entry.details}</div>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              className="secondary-btn"
              style={{ color: "#a52f2f", borderColor: "#f0caca" }}
              onClick={onLogout}
            >
              <LogOut size={17} aria-hidden="true" /> {t("logOut")}
            </button>
          </>
        )}
      </main>

      <OnboardingModal open={onboardingOpen} onClose={closeOnboarding} />

      <ProfitPopupToast
        alert={popupAlert}
        onCheckAdvisor={handlePopupCheckAdvisor}
        onMarkSold={handlePopupMarkSold}
        onDismiss={handleDismissPopup}
      />

      <nav
        className="bottom-nav"
        style={{
          gridTemplateColumns:
            userRole === "admin"
              ? "repeat(4, 1fr)"
              : userRole === "fpo_officer"
                ? "repeat(5, 1fr)"
                : "repeat(6, 1fr)",
        }}
        aria-label="App navigation"
      >
        {(userRole === "admin"
          ? [
              { id: "admin_overview", label: "Overview", icon: BarChart3 },
              { id: "admin_users", label: "Users", icon: Users },
              { id: "admin_updates", label: "Updates", icon: FileText },
              { id: "profile", label: t("navProfile"), icon: User },
            ]
          : userRole === "fpo_officer"
            ? [
                { id: "fpo_home", label: t("navHome"), icon: Home },
                { id: "fpo_farmers", label: "Farmers", icon: Users },
                { id: "fpo_alerts", label: "Alerts", icon: BellRing },
                { id: "prices", label: t("navPrices"), icon: BarChart3 },
                { id: "profile", label: t("navProfile"), icon: User },
              ]
            : [
                { id: "home", label: t("navHome"), icon: Home },
                { id: "advisor", label: t("navAdvisor"), icon: Calculator },
                { id: "forecast", label: t("navForecast"), icon: LineChart },
                { id: "live", label: t("navLive"), icon: BellRing },
                { id: "prices", label: t("navPrices"), icon: BarChart3 },
                { id: "profile", label: t("navProfile"), icon: User },
              ]
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`nav-item ${activeTab === id ? "active" : ""}`}
            onClick={() => setActiveTab(id)}
            aria-current={activeTab === id ? "page" : undefined}
          >
            <Icon size={19} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </>
  );
}
