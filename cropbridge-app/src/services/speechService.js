const API_URL = "http://127.0.0.1:5000";

const LOCALE_MAP = {
  en: "en-IN",
  te: "te-IN",
  hi: "hi-IN",
};

let activeAudio = null;
let activeAudioUrl = null;
let activeAbort = null;
let activeStopCb = null;

export function isSpeechSupported() {
  return typeof window !== "undefined";
}

function cleanupAudio() {
  if (activeAbort) {
    try {
      activeAbort.abort();
    } catch {
      // ignore
    }
    activeAbort = null;
  }
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
      activeAudio.src = "";
    } catch {
      // ignore
    }
    activeAudio = null;
  }
  if (activeAudioUrl) {
    try {
      URL.revokeObjectURL(activeAudioUrl);
    } catch {
      // ignore
    }
    activeAudioUrl = null;
  }
}

export function stopSpeaking() {
  cleanupAudio();
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
  if (activeStopCb) {
    const cb = activeStopCb;
    activeStopCb = null;
    cb();
  }
}

export function pickVoiceForLang(lang) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  if (!voices.length) return null;
  const target = (LOCALE_MAP[lang] || "en-IN").toLowerCase();
  const short = target.split("-")[0];
  return (
    voices.find((v) => String(v.lang).toLowerCase() === target) ||
    voices.find((v) => String(v.lang).toLowerCase().startsWith(short)) ||
    null
  );
}

function speakWithBrowserFallback(text, lang, { onStart, onEnd, onError } = {}) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    onError?.("unsupported");
    onEnd?.();
    return false;
  }
  try {
    const voice = pickVoiceForLang(lang);
    // Avoid reading Telugu/Hindi with an English voice (which skips Unicode script & reads only numbers)
    if ((lang === "te" || lang === "hi") && !voice) {
      onError?.("no_native_voice");
      onEnd?.();
      return false;
    }
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = LOCALE_MAP[lang] || "en-IN";
    utter.rate = lang === "en" ? 0.96 : 0.92;
    if (voice) utter.voice = voice;
    utter.onstart = () => onStart?.();
    utter.onend = () => {
      activeStopCb = null;
      onEnd?.();
    };
    utter.onerror = () => {
      activeStopCb = null;
      onEnd?.();
    };
    activeStopCb = onEnd || null;
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    onError?.("failed");
    onEnd?.();
    return false;
  }
}

/**
 * Play fluent Telugu / Hindi / English audio via Flask /api/tts (gTTS MP3) so every browser
 * reads the full Telugu/Hindi script (never skipping words and reading only numbers!).
 * Falls back cleanly to native browser SpeechSynthesis only if a matching native voice exists.
 */
export async function speakText(text, lang = "en", { onStart, onEnd, onError } = {}) {
  const clean = String(text || "").trim().slice(0, 500);
  if (!clean) return false;

  stopSpeaking();
  activeStopCb = onEnd || null;

  const controller = new AbortController();
  activeAbort = controller;

  try {
    onStart?.();
    const res = await fetch(`${API_URL}/api/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({ text: clean, lang: lang || "en" }),
    });
    if (controller.signal.aborted) return false;
    if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);

    const blob = await res.blob();
    if (controller.signal.aborted) return false;

    const url = URL.createObjectURL(blob);
    activeAudioUrl = url;
    const audio = new Audio(url);
    activeAudio = audio;

    audio.onended = () => {
      cleanupAudio();
      activeStopCb = null;
      onEnd?.();
    };
    audio.onerror = () => {
      cleanupAudio();
      activeStopCb = null;
      onEnd?.();
    };

    await audio.play();
    return true;
  } catch (err) {
    if (controller.signal.aborted || err?.name === "AbortError") {
      return false;
    }
    cleanupAudio();
    return speakWithBrowserFallback(clean, lang, { onStart, onEnd, onError });
  }
}
