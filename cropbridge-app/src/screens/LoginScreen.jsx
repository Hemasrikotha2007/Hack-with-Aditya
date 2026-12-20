import { useState } from "react";
import { AlertCircle, CheckCircle2, ShieldCheck, Sprout } from "lucide-react";
import { loginUser } from "../services/authService";
import { useLanguage } from "../i18n/LanguageContext";
import { LanguageSwitch } from "../components/LanguageSwitch";
import { VoiceInputButton } from "../components/VoiceInputButton";

const DEMO_ACCOUNTS = [
  { label: "Farmer", role: "farmer", email: "farmer@cropbridge.in", password: "Farmer@123" },
  { label: "FPO Officer", role: "fpo_officer", email: "fpo@cropbridge.in", password: "Fpo@12345" },
  { label: "Admin", role: "admin", email: "admin@cropbridge.in", password: "Admin@123" },
];

export function LoginScreen({
  initialIdentifier = "",
  bannerMessage = "",
  onLoginSuccess,
  onGoToSignUp,
  onGoToForgotPassword,
}) {
  const { t } = useLanguage();
  const [identifier, setIdentifier] = useState(initialIdentifier);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);

    const result = await loginUser({ identifier, password });
    setLoading(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }

    onLoginSuccess(result.user);
  }

  function fillDemo(acc) {
    setIdentifier(acc.email);
    setPassword(acc.password);
    setError("");
  }

  return (
    <div className="auth-screen">
      <div className="auth-top">
        <div className="auth-brand-row">
          <div className="brand-pill">
            <Sprout size={15} aria-hidden="true" /> {t("appName")}
          </div>
          <LanguageSwitch />
        </div>

        <header className="auth-header">
          <h1 className="auth-title">{t("loginTitle")}</h1>
          <p className="auth-subtitle">{t("loginSub")}</p>
        </header>

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          {bannerMessage && (
            <div className="alert-box success" role="status">
              <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{bannerMessage}</span>
            </div>
          )}

          <div className="field-group">
            <label htmlFor="login-identifier" className="field-label">
              {t("loginIdentifier")}
            </label>
            <div className="voice-input-row">
              <input
                id="login-identifier"
                type="text"
                className="text-input"
                placeholder={t("loginIdentifierPh")}
                value={identifier}
                onChange={(e) => {
                  setIdentifier(e.target.value);
                  if (error) setError("");
                }}
                autoComplete="username"
              />
              <VoiceInputButton
                mode="email"
                onValue={(val) => {
                  setIdentifier(val);
                  if (error) setError("");
                }}
              />
            </div>
          </div>

          <div className="field-group">
            <div className="field-label-row">
              <label htmlFor="login-password" className="field-label">
                {t("password")}
              </label>
              <button
                type="button"
                className="text-link"
                onClick={onGoToForgotPassword}
              >
                {t("forgotPassword")}
              </button>
            </div>
            <div className="input-wrap">
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                className="text-input has-toggle"
                placeholder={t("passwordPh")}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError("");
                }}
                autoComplete="current-password"
              />
              <button
                type="button"
                className="toggle-password-btn"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? t("hide") : t("show")}
              >
                {showPassword ? t("hide") : t("show")}
              </button>
            </div>
          </div>

          {error && (
            <div className="alert-box error" role="alert">
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{error}</span>
            </div>
          )}

          <button type="submit" className="primary-btn" disabled={loading}>
            {loading ? t("signingIn") : t("logIn")}
          </button>

          <div className="demo-role-box">
            <div className="demo-role-title">
              <ShieldCheck size={14} aria-hidden="true" /> {t("quickDemoRoles")}
            </div>
            <div className="demo-role-grid">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.role}
                  type="button"
                  className={`demo-role-chip role-${acc.role}`}
                  onClick={() => fillDemo(acc)}
                >
                  {acc.role === "farmer" ? t("roleFarmer") : acc.role === "fpo_officer" ? t("roleFpo") : t("roleAdmin")}
                </button>
              ))}
            </div>
            <span className="field-hint" style={{ fontSize: 11 }}>
              {t("quickDemoHint")}
            </span>
          </div>

          <button
            type="button"
            className="secondary-btn"
            onClick={onGoToForgotPassword}
          >
            {t("needHelpSignIn")}
          </button>
        </form>
      </div>

      <footer className="auth-footer">
        {t("noAccount")}
        <button type="button" onClick={onGoToSignUp}>
          {t("createAccount")}
        </button>
      </footer>
    </div>
  );
}
