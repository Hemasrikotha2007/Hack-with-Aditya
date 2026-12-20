import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  HelpCircle,
  Mail,
  RotateCw,
  ShieldCheck,
  Sprout,
} from "lucide-react";
import {
  clearResetOtp,
  requestPasswordResetOtp,
  resetPasswordByEmail,
  verifyPasswordResetOtp,
} from "../services/authService";
import { ResetHelpModal } from "../components/HelpGuideModal";
import { useLanguage } from "../i18n/LanguageContext";
import { LanguageSwitch } from "../components/LanguageSwitch";
import { VoiceInputButton } from "../components/VoiceInputButton";

export function ForgotPasswordScreen({ onResetComplete, onBackToLogin }) {
  const { t } = useLanguage();
  const [step, setStep] = useState("email"); // "email" | "otp" | "reset"
  const [email, setEmail] = useState("");
  const [foundUser, setFoundUser] = useState(null);
  const [otp, setOtp] = useState("");
  const [deliveryInfo, setDeliveryInfo] = useState(null); // { delivery, demoOtp, message }
  const [resendCooldown, setResendCooldown] = useState(0);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((prev) => prev - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const trimmedNew = newPassword.trim();
  const trimmedConfirm = confirmPassword.trim();
  const showMatchStatus = trimmedConfirm.length > 0;
  const passwordsMatch = trimmedNew === trimmedConfirm && trimmedNew.length > 0;

  async function handleSendOtp(e) {
    if (e) e.preventDefault();
    setError("");
    setLoading(true);

    const result = await requestPasswordResetOtp(email);
    setLoading(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setFoundUser(result.user);
    setEmail(result.email);
    setDeliveryInfo({
      delivery: result.delivery,
      demoOtp: result.demoOtp,
      message: result.message,
    });
    setOtp("");
    setResendCooldown(60);
    setStep("otp");
  }

  async function handleVerifyOtp(e) {
    e.preventDefault();
    setError("");
    setLoading(true);

    const result = await verifyPasswordResetOtp({ email, otp });
    setLoading(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setDeliveryInfo(null);
    setStep("reset");
  }

  async function handleResetPassword(e) {
    e.preventDefault();
    setError("");
    setLoading(true);

    const result = await resetPasswordByEmail({
      email,
      newPassword,
      confirmPassword,
    });
    setLoading(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    clearResetOtp();
    onResetComplete({
      email: result.user.email,
      message: "Password reset successful! Log in with your new password.",
    });
  }

  function handleChangeEmail() {
    clearResetOtp();
    setOtp("");
    setError("");
    setDeliveryInfo(null);
    setStep("email");
  }

  return (
    <div className="auth-screen">
      <div className="auth-top">
        <div className="auth-brand-row">
          <button
            type="button"
            className="back-btn"
            onClick={() => {
              clearResetOtp();
              onBackToLogin();
            }}
          >
            <ArrowLeft size={18} aria-hidden="true" /> {t("backToLogin")}
          </button>
          <LanguageSwitch />
        </div>

        <div className="brand-pill">
          <Sprout size={15} aria-hidden="true" /> {t("appName")}
        </div>

        <div className="stepper" aria-label="Password reset progress">
          <div className={`step-pill ${step === "email" ? "active" : "done"}`}>
            {t("stepEmail")}
          </div>
          <div
            className={`step-pill ${
              step === "otp" ? "active" : step === "reset" ? "done" : ""
            }`}
          >
            {t("stepOtp")}
          </div>
          <div className={`step-pill ${step === "reset" ? "active" : ""}`}>
            {t("stepReset")}
          </div>
        </div>

        <header className="auth-header">
          <h1 className="auth-title">
            {step === "email" && t("forgotTitleEmail")}
            {step === "otp" && t("forgotTitleOtp")}
            {step === "reset" && t("forgotTitleReset")}
          </h1>
          <p className="auth-subtitle">
            {step === "email" && t("forgotSubEmail")}
            {step === "otp" && t("forgotSubOtp", { email })}
            {step === "reset" && t("forgotSubReset", { email })}
          </p>
        </header>

        {step === "email" && (
          <form className="auth-form" onSubmit={handleSendOtp} noValidate>
            <div className="field-group">
              <div className="field-label-row">
                <label htmlFor="forgot-email" className="field-label">
                  {t("emailAddress")}
                </label>
                <button
                  type="button"
                  className="text-link"
                  onClick={() => setHelpOpen(true)}
                >
                  {t("dontKnowEmail")}
                </button>
              </div>
              <div className="voice-input-row">
                <input
                  id="forgot-email"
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

            {error && (
              <div className="alert-box error" role="alert">
                <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{error}</span>
              </div>
            )}

            <button type="submit" className="primary-btn" disabled={loading}>
              {loading ? t("sendingOtp") : t("sendOtp")}
            </button>

            <button
              type="button"
              className="secondary-btn"
              onClick={() => setHelpOpen(true)}
            >
              <HelpCircle size={17} aria-hidden="true" /> {t("resetGuideBtn")}
            </button>
          </form>
        )}

        {step === "otp" && (
          <form className="auth-form" onSubmit={handleVerifyOtp} noValidate>
            <div className="alert-box success" role="status">
              <Mail size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                {deliveryInfo?.message || `A 6-digit verification code was sent to ${email}.`}{" "}
                Check your Inbox or Spam folder.
              </span>
            </div>

            <div className="field-group">
              <div className="field-label-row">
                <label htmlFor="otp-code" className="field-label">
                  {t("stepOtp")}
                </label>
                <button
                  type="button"
                  className="text-link"
                  onClick={handleChangeEmail}
                >
                  {t("changeEmail")}
                </button>
              </div>
              <div className="voice-input-row">
                <input
                  id="otp-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  className="otp-input"
                  placeholder="000000"
                  value={otp}
                  onChange={(e) => {
                    const digitsOnly = e.target.value.replace(/\D/g, "").slice(0, 6);
                    setOtp(digitsOnly);
                    if (error) setError("");
                  }}
                />
                <VoiceInputButton
                  mode="otp"
                  onValue={(val) => {
                    setOtp(val);
                    if (error) setError("");
                  }}
                />
              </div>
              <span className="field-hint">
                Code expires in 5 minutes. Only the exact 6-digit code will unlock password reset.
              </span>
            </div>

            {error && (
              <div className="alert-box error" role="alert">
                <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              className="primary-btn"
              disabled={loading || otp.length !== 6}
            >
              <ShieldCheck size={18} aria-hidden="true" />
              {loading ? t("verifying") : t("verifyCode")}
            </button>

            <div className="resend-row">
              <span>{t("resendCode")}?</span>
              <button
                type="button"
                className="text-link"
                disabled={resendCooldown > 0 || loading}
                onClick={handleSendOtp}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                }}
              >
                <RotateCw size={14} aria-hidden="true" />
                {resendCooldown > 0 ? `${t("resendCode")} (${resendCooldown}s)` : t("resendCode")}
              </button>
            </div>
          </form>
        )}

        {step === "reset" && (
          <form className="auth-form" onSubmit={handleResetPassword} noValidate>
            <div className="alert-box success">
              <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>OTP verified for {email}</span>
            </div>

            <div className="field-group">
              <label htmlFor="reset-new-password" className="field-label">
                {t("password")}
              </label>
              <div className="input-wrap">
                <input
                  id="reset-new-password"
                  type={showNew ? "text" : "password"}
                  className="text-input has-toggle"
                  placeholder={t("passwordHint")}
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    if (error) setError("");
                  }}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  className="toggle-password-btn"
                  onClick={() => setShowNew((prev) => !prev)}
                  aria-label={showNew ? t("hide") : t("show")}
                >
                  {showNew ? t("hide") : t("show")}
                </button>
              </div>
              <span className="field-hint">{t("passwordHint")}</span>
            </div>

            <div className="field-group">
              <label htmlFor="reset-confirm-password" className="field-label">
                {t("confirmPassword")}
              </label>
              <div className="input-wrap">
                <input
                  id="reset-confirm-password"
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

            <button type="submit" className="primary-btn">
              {t("saveNewPassword")}
            </button>
          </form>
        )}
      </div>

      <footer className="auth-footer">
        {t("rememberedPassword")}
        <button
          type="button"
          onClick={() => {
            clearResetOtp();
            onBackToLogin();
          }}
        >
          {t("logIn")}
        </button>
      </footer>

      <ResetHelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
