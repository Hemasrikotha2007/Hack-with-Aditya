import { CheckCircle2, MessageCircle, ShoppingBag, TrendingUp, X } from "lucide-react";
import { formatRupees } from "../data/cropsData";
import { useLanguage } from "../i18n/LanguageContext";
import { SpeakButton } from "./SpeakButton";

export function ProfitPopupToast({ alert, onCheckAdvisor, onMarkSold, onDismiss }) {
  const { t } = useLanguage();
  if (!alert) return null;

  const speechText = t("alertSpeech", {
    crop: alert.crop,
    cur: Math.round(Number(alert.current_price || 0)),
    target: Math.round(Number(alert.target_price || 0)),
    status: t("targetProfitReached"),
  });

  return (
    <div className="amazon-popup-backdrop" role="alertdialog" aria-live="assertive" aria-label={t("targetProfitReached")}>
      <div className="amazon-popup-card">
        <button
          type="button"
          className="amazon-popup-close"
          onClick={onDismiss}
          aria-label={t("close")}
        >
          <X size={16} />
        </button>

        <div className="amazon-popup-eyebrow">
          <TrendingUp size={13} aria-hidden="true" /> {t("targetProfitReached")}
        </div>

        <h3 className="amazon-popup-title">
          {alert.crop} — {formatRupees(alert.current_price)}/q
        </h3>

        <p className="amazon-popup-body">
          {t("popupBody", { target: formatRupees(alert.target_price) })}
        </p>

        <div className="amazon-popup-actions">
          <SpeakButton text={speechText} compact />
          <button
            type="button"
            className="amazon-btn-primary"
            onClick={() => onCheckAdvisor(alert)}
          >
            <ShoppingBag size={14} aria-hidden="true" /> {t("checkBestMandi")}
          </button>
          <button
            type="button"
            className="amazon-btn-sold"
            onClick={() => onMarkSold(alert)}
          >
            <CheckCircle2 size={14} aria-hidden="true" /> {t("markSold")}
          </button>
          {alert.notification?.whatsapp_url && (
            <a
              href={alert.notification.whatsapp_url}
              target="_blank"
              rel="noopener noreferrer"
              className="amazon-btn-wa"
            >
              <MessageCircle size={14} aria-hidden="true" /> {t("whatsApp")}
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
