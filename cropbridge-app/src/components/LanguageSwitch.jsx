import { Globe } from "lucide-react";
import { SUPPORTED_LANGUAGES } from "../i18n/translations";
import { useLanguage } from "../i18n/LanguageContext";

export function LanguageSwitch({ full = false }) {
  const { lang, setLang, t } = useLanguage();

  return (
    <div className={`lang-switch ${full ? "full" : ""}`} role="group" aria-label={t("languageLabel")}>
      {full && <Globe size={15} className="lang-icon" aria-hidden="true" />}
      {SUPPORTED_LANGUAGES.map((item) => (
        <button
          key={item.code}
          type="button"
          className={`lang-btn ${lang === item.code ? "active" : ""}`}
          onClick={() => setLang(item.code)}
          aria-pressed={lang === item.code}
          lang={item.code}
        >
          {full ? item.label : item.short}
        </button>
      ))}
    </div>
  );
}
