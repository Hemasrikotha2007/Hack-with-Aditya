import { useEffect, useState } from "react";
import {
  BellRing,
  Calculator,
  Globe,
  LineChart,
  Volume2,
  X,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
} from "lucide-react";
import { useLanguage } from "../i18n/LanguageContext";
import { LanguageSwitch } from "./LanguageSwitch";
import { SpeakButton } from "./SpeakButton";
import { stopSpeaking } from "../services/speechService";

const STEPS = [
  { id: 1, icon: Globe, titleKey: "onbTitle1", descKey: "onbDesc1", color: "#2f6b3e", bg: "#e8f5eb", showLang: true },
  { id: 2, icon: LineChart, titleKey: "onbTitle2", descKey: "onbDesc2", color: "#1d6f8a", bg: "#e8f4f8" },
  { id: 3, icon: Calculator, titleKey: "onbTitle3", descKey: "onbDesc3", color: "#2f6b3e", bg: "#e8f5eb" },
  { id: 4, icon: BellRing, titleKey: "onbTitle4", descKey: "onbDesc4", color: "#b45309", bg: "#fef3c7" },
  { id: 5, icon: Volume2, titleKey: "onbTitle5", descKey: "onbDesc5", color: "#1e40af", bg: "#dbeafe" },
];

export function OnboardingModal({ open, onClose }) {
  const { t } = useLanguage();
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    if (open) {
      setIdx(0);
    } else {
      stopSpeaking();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const step = STEPS[idx];
  const Icon = step.icon;
  const isFirst = idx === 0;
  const isLast = idx === STEPS.length - 1;
  const speechText = `${t(step.titleKey)}. ${t(step.descKey)}`;

  return (
    <div
      className="onb-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onb-step-title"
    >
      <div className="onb-card">
        <div className="onb-top-row">
          <span className="onb-step-pill">
            {t("onbStepOf", { cur: idx + 1, total: STEPS.length })}
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <SpeakButton text={speechText} compact />
            <button
              type="button"
              className="onb-close-btn"
              onClick={onClose}
              aria-label={t("close")}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="onb-icon-circle" style={{ background: step.bg, color: step.color }}>
          <Icon size={32} aria-hidden="true" />
        </div>

        <h2 id="onb-step-title" className="onb-title">
          {t(step.titleKey)}
        </h2>
        <p className="onb-desc">{t(step.descKey)}</p>

        {step.showLang && (
          <div style={{ display: "flex", justifyContent: "center", marginTop: 4 }}>
            <LanguageSwitch full />
          </div>
        )}

        <div className="onb-dots" role="tablist" aria-label="Onboarding steps">
          {STEPS.map((s, i) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={i === idx}
              aria-current={i === idx ? "step" : undefined}
              aria-label={`Step ${i + 1}`}
              className={`onb-dot ${i === idx ? "active" : i < idx ? "done" : ""}`}
              onClick={() => setIdx(i)}
            />
          ))}
        </div>

        <div className="onb-actions">
          {isFirst ? (
            <button type="button" className="secondary-btn onb-btn" onClick={onClose}>
              {t("skip")}
            </button>
          ) : (
            <button
              type="button"
              className="secondary-btn onb-btn"
              onClick={() => setIdx((p) => Math.max(0, p - 1))}
            >
              <ArrowLeft size={15} /> {t("back")}
            </button>
          )}
          {isLast ? (
            <button type="button" className="primary-btn onb-btn" onClick={onClose}>
              <CheckCircle2 size={15} /> {t("finish")}
            </button>
          ) : (
            <button
              type="button"
              className="primary-btn onb-btn"
              onClick={() => setIdx((p) => Math.min(STEPS.length - 1, p + 1))}
            >
              {t("next")} <ArrowRight size={15} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
