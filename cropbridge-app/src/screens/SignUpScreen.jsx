import { useState } from "react";
import { AlertCircle, CheckCircle2, Sprout } from "lucide-react";
import { registerUser } from "../services/authService";
import { EmailHelpModal } from "../components/HelpGuideModal";
import { useLanguage } from "../i18n/LanguageContext";
import { LanguageSwitch } from "../components/LanguageSwitch";
import { VoiceInputButton } from "../components/VoiceInputButton";

export function SignUpScreen({ onSignUpSuccess, onGoToLogin }) {
  const { t } = useLanguage();
  const [role, setRole] = useState("farmer");
  const [fullName, setFullName] = useState("");
  const [userLocation, setUserLocation] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [helpOpen, setHelpOpen] = useState(false);

  const trimmedPass = password.trim();
  const trimmedConfirm = confirmPassword.trim();
  const showMatchStatus = trimmedConfirm.length > 0;
  const passwordsMatch = trimmedPass === trimmedConfirm && trimmedPass.length > 0;

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);

    const result = await registerUser({
      role,
      fullName,
      email,
      password,
      confirmPassword,
      location: userLocation,
    });
    setLoading(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    onSignUpSuccess({
      email: result.user.email,
      fullName: result.user.fullName,
      message: `Account created for ${result.user.fullName} (${result.user.role === "fpo_officer" ? "FPO Officer" : "Farmer"})! Please log in with your email and password.`,
    });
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
          <h1 className="auth-title">{t("signupTitle")}</h1>
          <p className="auth-subtitle">{t("signupSub")}</p>
        </header>

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <div className="field-group">
            <span className="field-label">{t("accountRole")}</span>
            <div className="role-segment">
              <button
                type="button"
                className={`role-seg-btn ${role === "farmer" ? "active" : ""}`}
                onClick={() => setRole("farmer")}
                aria-pressed={role === "farmer"}
              >
                {t("roleFarmer")}
              </button>
              <button
                type="button"
                className={`role-seg-btn ${role === "fpo_officer" ? "active" : ""}`}
                onClick={() => setRole("fpo_officer")}
                aria-pressed={role === "fpo_officer"}
              >
                {t("roleFpo")}
              </button>
            </div>
            <span className="field-hint">{t("adminProvisionNote")}</span>
          </div>

          <div className="field-group">
            <label htmlFor="signup-name" className="field-label">
              {t("fullName")}
            </label>
            <div className="voice-input-row">
              <input
                id="signup-name"
                type="text"
                className="text-input"
                placeholder={t("fullNamePh")}
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  if (error) setError("");
                }}
                autoComplete="name"
              />
              <VoiceInputButton
                mode="text"
                onValue={(val) => {
                  setFullName(val);
                  if (error) setError("");
                }}
              />
            </div>
          </div>

          <div className="field-group">
            <label htmlFor="signup-location" className="field-label">
              {role === "fpo_officer" ? "FPO Area / District" : "Village / District"}
            </label>
            <input
              id="signup-location"
              type="text"
              className="text-input"
              placeholder="e.g. Guntur, Andhra Pradesh"
              value={userLocation}
              onChange={(e) => setUserLocation(e.target.value)}
            />
          </div>

          <div className="field-group">
            <div className="field-label-row">
              <label htmlFor="signup-email" className="field-label">
                {t("emailAddress")}
              </label>
              <button
                type="button"
                className="text-link"
                onClick={() => setHelpOpen(true)}
              >
                {t("findEmailHelp")}
              </button>
            </div>
            <div className="voice-input-row">
              <input
                id="signup-email"
                type="email"
                className="text-input"
                placeholder="example@gmail.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError("");
                }}
                autoComplete="email"
                inputMode="email"
              />
              <VoiceInputButton
                mode="email"
                onValue={(val) => {
                  setEmail(val);
                  if (error) setError("");
                }}
              />
            </div>
          </div>

          <div className="field-group">
            <label htmlFor="signup-password" className="field-label">
              {t("password")}
            </label>
            <div className="input-wrap">
              <input
                id="signup-password"
                type={showPassword ? "text" : "password"}
                className="text-input has-toggle"
                placeholder={t("createPasswordPh")}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError("");
                }}
                autoComplete="new-password"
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
            <span className="field-hint">{t("passwordHint")}</span>
          </div>

          <div className="field-group">
            <label htmlFor="signup-confirm" className="field-label">
              {t("confirmPassword")}
            </label>
            <div className="input-wrap">
              <input
                id="signup-confirm"
                type={showConfirm ? "text" : "password"}
                className="text-input has-toggle"
                placeholder={t("confirmPasswordPh")}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (error) setError("");
                }}
                autoComplete="new-password"
              />
              <button
                type="button"
                className="toggle-password-btn"
                onClick={() => setShowConfirm((prev) => !prev)}
                aria-label={showConfirm ? t("hide") : t("show")}
              >
                {showConfirm ? t("hide") : t("show")}
              </button>
            </div>
            {showMatchStatus && (
              <span className={`match-badge ${passwordsMatch ? "ok" : "bad"}`}>
                {passwordsMatch ? (
                  <>
                    <CheckCircle2 size={14} /> {t("passwordsMatch")}
                  </>
                ) : (
                  <>
                    <AlertCircle size={14} /> {t("passwordsMismatch")}
                  </>
                )}
              </span>
            )}
          </div>

          {error && (
            <div className="alert-box error" role="alert">
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{error}</span>
            </div>
          )}

          <button type="submit" className="primary-btn" disabled={loading}>
            {loading ? t("creatingAccount") : t("createAccount")}
          </button>
        </form>
      </div>

      <footer className="auth-footer">
        {t("alreadyAccount")}
        <button type="button" onClick={onGoToLogin}>
          {t("logIn")}
        </button>
      </footer>

      <EmailHelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
