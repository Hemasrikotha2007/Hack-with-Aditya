import { useEffect, useRef, useState } from "react";
import { Loader2, Volume2, Square } from "lucide-react";
import { useLanguage } from "../i18n/LanguageContext";
import { isSpeechSupported, speakText, stopSpeaking } from "../services/speechService";

export function SpeakButton({ text, ariaLabel, compact = false, className = "" }) {
  const { lang, t } = useLanguage();
  const [status, setStatus] = useState("idle"); // "idle" | "loading" | "playing"
  const activeRef = useRef(false);

  // Stop speech strictly on unmount
  useEffect(() => {
    return () => {
      if (activeRef.current) {
        activeRef.current = false;
        stopSpeaking();
      }
    };
  }, []);

  // Stop speech when user changes language or spoken text changes
  useEffect(() => {
    if (activeRef.current) {
      activeRef.current = false;
      stopSpeaking();
      setStatus("idle");
    }
  }, [lang, text]);

  if (!isSpeechSupported()) return null;

  async function handleToggle(e) {
    e.stopPropagation();
    if (activeRef.current) {
      activeRef.current = false;
      stopSpeaking();
      setStatus("idle");
      return;
    }
    activeRef.current = true;
    setStatus("loading");
    await speakText(text, lang, {
      onStart: () => {
        if (activeRef.current) setStatus("playing");
      },
      onEnd: () => {
        activeRef.current = false;
        setStatus("idle");
      },
      onError: () => {
        activeRef.current = false;
        setStatus("idle");
      },
    });
  }

  const active = status !== "idle";

  return (
    <button
      type="button"
      className={`speak-btn ${active ? "active" : ""} ${compact ? "compact" : ""} ${className}`}
      onClick={handleToggle}
      aria-label={active ? t("stopSpeaking") : ariaLabel || t("speak")}
      aria-pressed={active}
    >
      {status === "loading" ? (
        <Loader2 size={compact ? 11 : 13} className="spin-icon" aria-hidden="true" />
      ) : active ? (
        <Square size={compact ? 11 : 13} aria-hidden="true" />
      ) : (
        <Volume2 size={compact ? 12 : 14} aria-hidden="true" />
      )}
      <span>{active ? t("stopSpeaking") : t("speak")}</span>
    </button>
  );
}
