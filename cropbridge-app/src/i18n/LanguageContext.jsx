import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { SUPPORTED_LANGUAGES, TRANSLATIONS } from "./translations";
import { stopSpeaking } from "../services/speechService";

const LANG_KEY = "cropbridge_lang_v1";

const LanguageContext = createContext({
  lang: "en",
  setLang: () => {},
  t: (k) => k,
  ttsLocale: "en-IN",
});

function readInitialLang() {
  try {
    const saved = window.localStorage.getItem(LANG_KEY);
    if (saved && TRANSLATIONS[saved]) return saved;
  } catch {
    // ignore storage errors
  }
  return "en";
}

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(readInitialLang);

  function setLang(next) {
    const valid = TRANSLATIONS[next] ? next : "en";
    stopSpeaking();
    setLangState(valid);
    try {
      window.localStorage.setItem(LANG_KEY, valid);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const value = useMemo(() => {
    const dict = TRANSLATIONS[lang] || TRANSLATIONS.en;
    const fallback = TRANSLATIONS.en;
    const meta = SUPPORTED_LANGUAGES.find((l) => l.code === lang) || SUPPORTED_LANGUAGES[0];

    function t(key, vars = null) {
      let str = dict[key] ?? fallback[key] ?? key;
      if (vars && typeof vars === "object") {
        Object.entries(vars).forEach(([k, v]) => {
          str = str.replaceAll(`{${k}}`, String(v ?? ""));
        });
      }
      return str;
    }

    return { lang, setLang, t, ttsLocale: meta.ttsLocale };
  }, [lang]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}
