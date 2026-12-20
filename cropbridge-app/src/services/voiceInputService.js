const LOCALE_MAP = {
  en: "en-IN",
  te: "te-IN",
  hi: "hi-IN",
};

const SPOKEN_WORDS_TO_NUMBER = {
  // English
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  hundred: 100, thousand: 1000,
  // Telugu common
  "వంద": 100, "వందలు": 100, "వెయ్యి": 1000, "వేలు": 1000, "ఒక": 1, "రెండు": 2, "మూడు": 3, "నాలుగు": 4, "ఐదు": 5, "పది": 10,
  // Hindi common
  "सौ": 100, "हजार": 1000, "हज़ार": 1000, "एक": 1, "दो": 2, "तीन": 3, "चार": 4, "पांच": 5, "पाँच": 5, "दस": 10,
};

const LOCAL_CROP_ALIASES = {
  // Telugu
  "వరి": "rice",
  "బియ్యం": "rice",
  "టమాటో": "tomato",
  "టమాటా": "tomato",
  "ఉల్లి": "onion",
  "ఉల్లిపాయ": "onion",
  "పత్తి": "cotton",
  "వేరుశనగ": "groundnut",
  "బంగాళాదుంప": "potato",
  "ఆలు": "potato",
  "మిర్చి": "chilli",
  "మిరప": "chilli",
  "మొక్కజొన్న": "maize",
  "అరటి": "banana",
  "మామిడి": "mango",
  "ఆపిల్": "apple",
  "వంకాయ": "brinjal",
  "కొబ్బరి": "coconut",
  "అల్లం": "ginger",
  "పసుపు": "turmeric",
  "సోయాబీన్": "soybean",
  "గోధుమ": "wheat",
  "శనగలు": "gram",
  "చెరకు": "sugarcane",
  "వాము": "ajwain",
  // Hindi
  "धान": "rice",
  "चावल": "rice",
  "टमाटर": "tomato",
  "प्याज": "onion",
  "प्याज़": "onion",
  "कपास": "cotton",
  "मूंगफली": "groundnut",
  "आलू": "potato",
  "मिर्च": "chilli",
  "मक्का": "maize",
  "केला": "banana",
  "आम": "mango",
  "सेब": "apple",
  "बैंगन": "brinjal",
  "नारियल": "coconut",
  "अदरक": "ginger",
  "हल्दी": "turmeric",
  "सोयाबीन": "soybean",
  "गेहूं": "wheat",
  "गेहूँ": "wheat",
  "चना": "gram",
  "गन्ना": "sugarcane",
  "अजवाइन": "ajwain",
};

export function isVoiceInputSupported() {
  return (
    typeof window !== "undefined" &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition)
  );
}

export function parseSpokenNumber(raw) {
  const cleaned = String(raw || "").replace(/,/g, "").trim();
  const direct = cleaned.match(/\d+(?:\.\d+)?/);
  if (direct) return direct[0];

  const tokens = cleaned.toLowerCase().split(/\s+/).filter(Boolean);
  let total = 0;
  let current = 0;
  let matched = false;
  for (const tok of tokens) {
    const val = SPOKEN_WORDS_TO_NUMBER[tok];
    if (val === undefined) continue;
    matched = true;
    if (val === 100 || val === 1000) {
      current = (current || 1) * val;
      if (val === 1000) {
        total += current;
        current = 0;
      }
    } else {
      current += val;
    }
  }
  total += current;
  return matched && total > 0 ? String(total) : "";
}

export function parseSpokenValue(raw, mode = "text", options = []) {
  const text = String(raw || "").trim();
  if (!text) return "";

  if (mode === "number") {
    return parseSpokenNumber(text);
  }
  if (mode === "phone") {
    return text.replace(/\D/g, "").slice(0, 12);
  }
  if (mode === "otp") {
    return text.replace(/\D/g, "").slice(0, 6);
  }
  if (mode === "email") {
    return text
      .toLowerCase()
      .replace(/\s+at\s+the\s+rate\s+|\s+at\s+/g, "@")
      .replace(/\s+dot\s+/g, ".")
      .replace(/\s+underscore\s+/g, "_")
      .replace(/\s+dash\s+|\s+hyphen\s+/g, "-")
      .replace(/\s+/g, "");
  }
  if (mode === "crop" && Array.isArray(options) && options.length > 0) {
    const lower = text.toLowerCase();
    let mapped = lower;
    for (const [alias, enName] of Object.entries(LOCAL_CROP_ALIASES)) {
      if (text.includes(alias) || lower.includes(alias)) {
        mapped = enName;
        break;
      }
    }
    const exact = options.find((o) => String(o).toLowerCase() === mapped);
    if (exact) return exact;
    const starts = options.find((o) => String(o).toLowerCase().startsWith(mapped));
    if (starts) return starts;
    const contains = options.find(
      (o) =>
        String(o).toLowerCase().includes(mapped) ||
        mapped.includes(String(o).toLowerCase())
    );
    if (contains) return contains;
    return "";
  }
  return text;
}

export function startVoiceRecognition({
  lang = "en",
  onResult,
  onInterim,
  onStart,
  onEnd,
  onError,
} = {}) {
  const SpeechRec =
    typeof window !== "undefined"
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;
  if (!SpeechRec) {
    onError?.("unsupported");
    return null;
  }

  const recognition = new SpeechRec();
  recognition.lang = LOCALE_MAP[lang] || "en-IN";
  // interimResults=true captures speech reliably on Chrome for te-IN / hi-IN
  recognition.interimResults = true;
  recognition.maxAlternatives = 3;
  recognition.continuous = false;

  let finalTranscript = "";
  let latestInterim = "";
  let delivered = false;

  const deliver = (text) => {
    const clean = String(text || "").trim();
    if (!clean || delivered) return;
    delivered = true;
    onResult?.(clean);
  };

  recognition.onstart = () => onStart?.();

  recognition.onresult = (event) => {
    let interim = "";
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const res = event.results[i];
      const chunk = res?.[0]?.transcript || "";
      if (res.isFinal) {
        finalTranscript += ` ${chunk}`;
      } else {
        interim += ` ${chunk}`;
      }
    }
    latestInterim = interim.trim();
    if (latestInterim) onInterim?.(latestInterim);
    if (finalTranscript.trim()) {
      deliver(finalTranscript.trim());
    }
  };

  recognition.onerror = (event) => {
    const code = event?.error || "error";
    if (code === "not-allowed" || code === "service-not-allowed") {
      onError?.("denied");
    } else if (code === "no-speech") {
      onError?.("no-speech");
    } else if (code === "audio-capture") {
      onError?.("no-mic");
    } else if (code === "network") {
      onError?.("network");
    } else if (code === "language-not-supported") {
      onError?.("lang-unsupported");
    } else {
      onError?.(code);
    }
  };

  recognition.onend = () => {
    // Crucial Chrome fix: if onend fires with only an interim transcript, still accept it!
    if (!delivered && (finalTranscript.trim() || latestInterim)) {
      deliver(finalTranscript.trim() || latestInterim);
    }
    onEnd?.(delivered);
  };

  try {
    recognition.start();
    return recognition;
  } catch {
    onError?.("failed");
    return null;
  }
}
