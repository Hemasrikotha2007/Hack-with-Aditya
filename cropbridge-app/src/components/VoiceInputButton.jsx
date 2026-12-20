import { useEffect, useRef, useState } from "react";
import { Mic, MicOff } from "lucide-react";
import { useLanguage } from "../i18n/LanguageContext";
import { stopSpeaking } from "../services/speechService";
import {
  isVoiceInputSupported,
  parseSpokenValue,
  startVoiceRecognition,
} from "../services/voiceInputService";

export function VoiceInputButton({
  mode = "text", // "text" | "number" | "phone" | "otp" | "email" | "crop"
  options = [],
  onValue,
  ariaLabel,
  title,
}) {
  const { lang, t } = useLanguage();
  const [listening, setListening] = useState(false);
  const [hint, setHint] = useState("");
  const recRef = useRef(null);
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (recRef.current) {
        try {
          recRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  function flashHint(msg, ms = 3200) {
    setHint(msg);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setHint(""), ms);
  }

  function handleClick(e) {
    e.preventDefault();
    e.stopPropagation();

    if (!isVoiceInputSupported()) {
      flashHint(t("voiceInputUnsupported"));
      return;
    }

    if (listening && recRef.current) {
      try {
        recRef.current.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }

    // Stop TTS so mic does not record the app's own voice output
    stopSpeaking();

    const rec = startVoiceRecognition({
      lang,
      onStart: () => {
        setListening(true);
        setHint(t("voiceListening"));
      },
      onInterim: (interim) => {
        setHint(interim);
      },
      onResult: (transcript) => {
        const parsed = parseSpokenValue(transcript, mode, options);
        if (parsed !== "") {
          onValue?.(parsed, transcript);
          flashHint(`✓ ${parsed}`, 1800);
        } else {
          flashHint(t("voiceNoMatch", { text: transcript }));
        }
      },
      onError: (code) => {
        setListening(false);
        if (code === "denied") flashHint(t("voiceMicDenied"));
        else if (code === "no-speech") flashHint("No speech heard — speak closer & retry");
        else if (code === "no-mic") flashHint("No microphone detected");
        else if (code === "network") flashHint("Check internet for voice input");
        else flashHint(t("voiceTryAgain"));
      },
      onEnd: () => {
        setListening(false);
        recRef.current = null;
      },
    });
    recRef.current = rec;
  }

  // Inline styles ensure crisp side-by-side button even before a hard CSS refresh
  const btnStyle = {
    width: 44,
    height: 44,
    minWidth: 44,
    borderRadius: 12,
    background: listening ? "#dc2626" : "#eaf5ed",
    border: listening ? "1.5px solid #b91c1c" : "1.5px solid #96c5a1",
    color: listening ? "#ffffff" : "#1f5c31",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    flexShrink: 0,
    padding: 0,
  };

  return (
    <span style={{ position: "relative", display: "inline-flex", alignItems: "center", flexShrink: 0 }}>
      <button
        type="button"
        className={`mic-btn ${listening ? "listening" : ""}`}
        style={btnStyle}
        onClick={handleClick}
        aria-label={ariaLabel || (listening ? t("voiceListening") : t("voiceSpeakInput"))}
        aria-pressed={listening}
        title={title || (listening ? t("voiceListening") : t("voiceSpeakInput"))}
      >
        {listening ? <MicOff size={17} aria-hidden="true" /> : <Mic size={17} aria-hidden="true" />}
      </button>
      {hint && (
        <span
          className="mic-hint"
          role="status"
          style={{
            position: "absolute",
            bottom: "calc(100% + 6px)",
            right: 0,
            zIndex: 60,
            whiteSpace: "nowrap",
            background: "#193629",
            color: "#ffffff",
            fontSize: 11,
            fontWeight: 700,
            padding: "4px 8px",
            borderRadius: 8,
            boxShadow: "0 4px 12px rgba(0, 0, 0, 0.22)",
            pointerEvents: "none",
          }}
        >
          {hint}
        </span>
      )}
    </span>
  );
}
