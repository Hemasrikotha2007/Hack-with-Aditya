// Localize Indian market/mandi names, districts, and states into Telugu (te) and Hindi (hi).
// Keeps English ("en") untouched. Uses curated accurate names first, then clean phonetic fallback.

const PHRASE_MAP = {
  te: [
    ["Agricultural Market Committee", "వ్యవసాయ మార్కెట్ కమిటీ"],
    ["Krishi Upaj Mandi Samiti", "కృషి ఉపజ్ మండీ సమితి"],
    ["Krishi Upaj Mandi", "కృషి ఉపజ్ మండీ"],
    ["New Grain Market", "కొత్త ధాన్యపు మార్కెట్"],
    ["Grain & Vegetable Mandi", "ధాన్యపు & కూరగాయల మండీ"],
    ["Grain & Pulses Mandi", "ధాన్యపు & పప్పుల మండీ"],
    ["Grain Market", "ధాన్యపు మార్కెట్"],
    ["Wholesale Market Yard", "హోల్‌సేల్ మార్కెట్ యార్డ్"],
    ["Wholesale Market", "హోల్‌సేల్ మార్కెట్"],
    ["Regulated Market", "నియంత్రిత మార్కెట్"],
    ["Market Yard", "మార్కెట్ యార్డ్"],
    ["Fruit & Vegetable", "పండ్లు & కూరగాయలు"],
    ["New Anaj Mandi", "కొత్త అనాజ్ మండీ"],
    ["Anaj Mandi", "అనాజ్ మండీ"],
    ["Sabzi Mandi", "కూరగాయల మండీ"],
    ["Vegetable Market", "కూరగాయల మార్కెట్"],
    ["Sub Yard", "సబ్ యార్డ్"],
    ["(F&V)", "(పండ్లు & కూరగాయలు)"],
    ["APMC", "ఏపీఎంసీ"],
    ["AMC", "ఏఎంసీ"],
    ["VFPCK", "వీఎఫ్‌పీసీకే"],
    ["RM", "ఆర్‌ఎం"],
  ],
  hi: [
    ["Agricultural Market Committee", "कृषि बाजार समिति"],
    ["Krishi Upaj Mandi Samiti", "कृषि उपज मंडी समिति"],
    ["Krishi Upaj Mandi", "कृषि उपज मंडी"],
    ["New Grain Market", "नई अनाज मंडी"],
    ["Grain & Vegetable Mandi", "अनाज एवं सब्जी मंडी"],
    ["Grain & Pulses Mandi", "अनाज एवं दाल मंडी"],
    ["Grain Market", "अनाज मंडी"],
    ["Wholesale Market Yard", "थोक मंडी यार्ड"],
    ["Wholesale Market", "थोक मंडी"],
    ["Regulated Market", "विनियमित मंडी"],
    ["Market Yard", "मार्केट यार्ड"],
    ["Fruit & Vegetable", "फल एवं सब्जी"],
    ["New Anaj Mandi", "नई अनाज मंडी"],
    ["Anaj Mandi", "अनाज मंडी"],
    ["Sabzi Mandi", "सब्जी मंडी"],
    ["Vegetable Market", "सब्जी मंडी"],
    ["Sub Yard", "उप यार्ड"],
    ["(F&V)", "(फल एवं सब्जी)"],
    ["APMC", "एपीएमसी"],
    ["AMC", "एएमसी"],
    ["VFPCK", "वीएफपीसीके"],
    ["RM", "आरएम"],
  ],
};

const WORD_MAP = {
  te: {
    market: "మార్కెట్",
    mandi: "మండీ",
    yard: "యార్డ్",
    new: "కొత్త",
    old: "పాత",
    road: "రోడ్",
    city: "సిటీ",
    main: "మెయిన్",
    east: "తూర్పు",
    west: "పశ్చిమ",
    north: "ఉత్తర",
    south: "దక్షిణ",
    grain: "ధాన్యపు",
    vegetable: "కూరగాయల",
    vegetables: "కూరగాయలు",
    fruit: "పండ్ల",
    fruits: "పండ్లు",
    herb: "మూలికా",
    herbal: "మూలికా",
    hub: "హబ్",
    crossing: "క్రాసింగ్",
    committee: "కమిటీ",
    krishi: "కృషి",
    upaj: "ఉపజ్",
    samiti: "సమితి",
    anaj: "అనాజ్",
    sabzi: "సబ్జీ",
    // Major cities, towns & districts
    guntur: "గుంటూరు",
    vijayawada: "విజయవాడ",
    gollapudi: "గొల్లపూడి",
    tenali: "తెనాలి",
    mangalagiri: "మంగళగిరి",
    narasaraopet: "నరసరావుపేట",
    duggirala: "దుగ్గిరాల",
    kakinada: "కాకినాడ",
    surampalem: "సూరంపాలెం",
    samalkota: "సామర్లకోట",
    peddapuram: "పెద్దాపురం",
    pithapuram: "పిఠాపురం",
    rajahmundry: "రాజమండ్రి",
    rajamahendravaram: "రాజమహేంద్రవరం",
    visakhapatnam: "విశాఖపట్నం",
    vizag: "వైజాగ్",
    tirupati: "తిరుపతి",
    chittoor: "చిత్తూరు",
    kurnool: "కర్నూలు",
    anantapur: "అనంతపురం",
    nellore: "నెల్లూరు",
    kadapa: "కడప",
    eluru: "ఏలూరు",
    ongole: "ఒంగోలు",
    srikakulam: "శ్రీకాకుళం",
    vizianagaram: "విజయనగరం",
    hyderabad: "హైదరాబాద్",
    warangal: "వరంగల్",
    khammam: "ఖమ్మం",
    nizamabad: "నిజామాబాద్",
    karimnagar: "కరీంనగర్",
    nalgonda: "నల్గొండ",
    mahabubnagar: "మహబూబ్‌నగర్",
    chennai: "చెన్నై",
    madurai: "మదురై",
    coimbatore: "కోయంబత్తూరు",
    thuraiyur: "తురైయూర్",
    thiruchirappalli: "తిరుచిరాపల్లి",
    tiruchirappalli: "తిరుచిరాపల్లి",
    bengaluru: "బెంగళూరు",
    bangalore: "బెంగళూరు",
    mysuru: "మైసూరు",
    kozhikode: "కోజికోడ్",
    calicut: "కాలికట్",
    mukkom: "ముక్కం",
    wayanad: "వయనాడ్",
    idukki: "ఇడుక్కి",
    kochi: "కొచ్చి",
    ludhiana: "లూధియానా",
    khanna: "ఖన్నా",
    patiala: "పాటియాలా",
    moga: "మోగా",
    jalandhar: "జలంధర్",
    ambala: "అంబాలా",
    karnal: "కర్నాల్",
    kurukshetra: "కురుక్షేత్ర",
    shimla: "సిమ్లా",
    solan: "సోలన్",
    dhalli: "ధల్లీ",
    bhattakufer: "భట్టకుఫర్",
    indore: "ఇండోర్",
    sanwer: "సాన్వేర్",
    mhow: "మహూ",
    neemuch: "నీమచ్",
    mandsaur: "మంద్‌సౌర్",
    jeerapur: "జీరాపూర్",
    rajgarh: "రాజ్‌గఢ్",
    jaipur: "జైపూర్",
    nashik: "నాసిక్",
    pune: "పుణె",
    mumbai: "ముంబై",
    nagpur: "నాగ్‌పూర్",
    delhi: "ఢిల్లీ",
    puducherry: "పుదుచ్చేరి",
    pondicherry: "పాండిచ్చేరి",
    goa: "గోవా",
    // States
    andhra: "ఆంధ్ర",
    pradesh: "ప్రదేశ్",
    telangana: "తెలంగాణ",
    tamil: "తమిళ",
    nadu: "నాడు",
    kerala: "కేరళ",
    keralam: "కేరళ",
    karnataka: "కర్ణాటక",
    maharashtra: "మహారాష్ట్ర",
    madhya: "మధ్య",
    uttar: "ఉత్తర",
    punjab: "పంజాబ్",
    haryana: "హర్యానా",
    himachal: "హిమాచల్",
    rajasthan: "రాజస్థాన్",
    gujarat: "గుజరాత్",
    chattisgarh: "ఛత్తీస్‌గఢ్",
    chhattisgarh: "ఛత్తీస్‌గఢ్",
    tripura: "త్రిపుర",
    odisha: "ఒడిశా",
    bihar: "బీహార్",
    westbengal: "పశ్చిమ బెంగాల్",
    assam: "అస్సాం",
  },
  hi: {
    market: "मार्केट",
    mandi: "मंडी",
    yard: "यार्ड",
    new: "नई",
    old: "पुरानी",
    road: "रोड",
    city: "सिटी",
    main: "मुख्य",
    east: "पूर्व",
    west: "पश्चिम",
    north: "उत्तर",
    south: "दक्षिण",
    grain: "अनाज",
    vegetable: "सब्जी",
    vegetables: "सब्जियां",
    fruit: "फल",
    fruits: "फल",
    herb: "जड़ी-बूटी",
    herbal: "हर्बल",
    hub: "हब",
    crossing: "क्रॉसिंग",
    committee: "समिति",
    krishi: "कृषि",
    upaj: "उपज",
    samiti: "समिति",
    anaj: "अनाज",
    sabzi: "सब्जी",
    guntur: "गुंटूर",
    vijayawada: "विजयवाड़ा",
    gollapudi: "गोल्लापुडी",
    tenali: "तेनाली",
    mangalagiri: "मंगलगिरि",
    narasaraopet: "नरसारावपेट",
    duggirala: "दुग्गिराला",
    kakinada: "काकीनाडा",
    surampalem: "सूरमपालेम",
    samalkota: "सामरलाकोटा",
    peddapuram: "पेद्दापुरम",
    pithapuram: "पिठापुरम",
    rajahmundry: "राजमुंदरी",
    rajamahendravaram: "राजमहेंद्रवरम",
    visakhapatnam: "विशाखापत्तनम",
    vizag: "वाइजैग",
    tirupati: "तिरुपति",
    chittoor: "चित्तूर",
    kurnool: "कुरनूल",
    anantapur: "अनंतपुर",
    nellore: "नेल्लोर",
    kadapa: "कडपा",
    eluru: "एलुरु",
    ongole: "ओंगोल",
    srikakulam: "श्रीकाकुलम",
    vizianagaram: "विजयनगरम",
    hyderabad: "हैदराबाद",
    warangal: "वारंगल",
    khammam: "खम्मम",
    nizamabad: "निजामाबाद",
    karimnagar: "करीमनगर",
    nalgonda: "नलगोंडा",
    mahabubnagar: "महबूबनगर",
    chennai: "चेन्नई",
    madurai: "मदुरै",
    coimbatore: "कोयंबटूर",
    thuraiyur: "तुरैयूर",
    thiruchirappalli: "तिरुचिरापल्ली",
    tiruchirappalli: "तिरुचिरापल्ली",
    bengaluru: "बेंगलुरु",
    bangalore: "बेंगलुरु",
    mysuru: "मैसूर",
    kozhikode: "कोझिकोड",
    calicut: "कालीकट",
    mukkom: "मुक्कम",
    wayanad: "वायनाड",
    idukki: "इडुक्की",
    kochi: "कोच्चि",
    ludhiana: "लुधियाना",
    khanna: "खन्ना",
    patiala: "पटियाला",
    moga: "मोगा",
    jalandhar: "जालंधर",
    ambala: "अंबाला",
    karnal: "करनाल",
    kurukshetra: "कुरुक्षेत्र",
    shimla: "शिमला",
    solan: "सोलन",
    dhalli: "ढल्ली",
    bhattakufer: "भट्टाकुफर",
    indore: "इंदौर",
    sanwer: "सांवेर",
    mhow: "महू",
    neemuch: "नीमच",
    mandsaur: "मंदसौर",
    jeerapur: "जीरापुर",
    rajgarh: "राजगढ़",
    jaipur: "जयपुर",
    nashik: "नासिक",
    pune: "पुणे",
    mumbai: "मुंबई",
    nagpur: "नागपुर",
    delhi: "दिल्ली",
    puducherry: "पुडुचेरी",
    pondicherry: "पांडिचेरी",
    goa: "गोवा",
    andhra: "आंध्र",
    pradesh: "प्रदेश",
    telangana: "तेलंगाना",
    tamil: "तमिल",
    nadu: "नाडु",
    kerala: "केरल",
    keralam: "केरल",
    karnataka: "कर्नाटक",
    maharashtra: "महाराष्ट्र",
    madhya: "मध्य",
    uttar: "उत्तर",
    punjab: "पंजाब",
    haryana: "हरियाणा",
    himachal: "हिमाचल",
    rajasthan: "राजस्थान",
    gujarat: "गुजरात",
    chattisgarh: "छत्तीसगढ़",
    chhattisgarh: "छत्तीसगढ़",
    tripura: "त्रिपुरा",
    odisha: "ओडिशा",
    bihar: "बिहार",
    assam: "असम",
  },
};

// Simple phonetic fallback transliterator for unseen village/market names
const SCRIPTS = {
  te: {
    virama: "్",
    vowels: { a: "అ", aa: "ఆ", i: "ఇ", ee: "ఈ", u: "ఉ", oo: "ఊ", e: "ఎ", ai: "ఐ", o: "ఒ", au: "ఔ" },
    matras: { a: "", aa: "ా", i: "ి", ee: "ీ", u: "ు", oo: "ూ", e: "ె", ai: "ై", o: "ొ", au: "ౌ" },
    cons: {
      kh: "ఖ", gh: "ఘ", ch: "చ", jh: "ఝ", th: "థ", dh: "ధ", ph: "ఫ", bh: "భ", sh: "శ",
      k: "క", g: "గ", c: "క", j: "జ", t: "ట", d: "డ", n: "న", p: "ప", f: "ఫ", b: "బ",
      m: "మ", y: "య", r: "ర", l: "ల", v: "వ", w: "వ", s: "స", h: "హ", z: "జ", q: "క", x: "క్స",
    },
  },
  hi: {
    virama: "्",
    vowels: { a: "अ", aa: "आ", i: "इ", ee: "ई", u: "उ", oo: "ऊ", e: "ए", ai: "ऐ", o: "ओ", au: "औ" },
    matras: { a: "", aa: "ा", i: "ि", ee: "ी", u: "ु", oo: "ू", e: "े", ai: "ै", o: "ो", au: "ौ" },
    cons: {
      kh: "ख", gh: "घ", ch: "च", jh: "झ", th: "थ", dh: "ध", ph: "फ", bh: "भ", sh: "श",
      k: "क", g: "ग", c: "क", j: "ज", t: "ट", d: "ड", n: "न", p: "प", f: "फ", b: "ब",
      m: "म", y: "य", r: "र", l: "ल", v: "व", w: "व", s: "स", h: "ह", z: "ज", q: "क", x: "क्स",
    },
  },
};

function transliterateWord(word, lang) {
  const sc = SCRIPTS[lang];
  if (!sc) return word;
  const s = word.toLowerCase();
  if (!/^[a-z]+$/.test(s)) return word;

  let out = "";
  let i = 0;
  let afterCons = false;

  while (i < s.length) {
    const two = s.slice(i, i + 2);
    // Vowel digraphs
    if (["aa", "ee", "oo", "ai", "au"].includes(two)) {
      out += afterCons ? sc.matras[two] : sc.vowels[two];
      afterCons = false;
      i += 2;
      continue;
    }
    // Single vowels
    if (["a", "i", "u", "e", "o"].includes(s[i])) {
      out += afterCons ? sc.matras[s[i]] : sc.vowels[s[i]];
      afterCons = false;
      i += 1;
      continue;
    }
    // Consonant digraphs
    if (sc.cons[two]) {
      if (afterCons) out += sc.virama;
      out += sc.cons[two];
      afterCons = true;
      i += 2;
      continue;
    }
    // Single consonant
    if (sc.cons[s[i]]) {
      if (afterCons) out += sc.virama;
      out += sc.cons[s[i]];
      afterCons = true;
      i += 1;
      continue;
    }
    out += s[i];
    afterCons = false;
    i += 1;
  }
  return out;
}

export function localizeMarketText(text, lang = "en") {
  const raw = String(text ?? "");
  if (!raw || lang === "en" || !PHRASE_MAP[lang]) return raw;

  let out = raw;
  // 1. Replace well-known multi-word mandi phrases first
  for (const [enPhrase, localPhrase] of PHRASE_MAP[lang]) {
    const re = new RegExp(enPhrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    out = out.replace(re, localPhrase);
  }

  // 2. Replace individual English words using dictionary, else phonetic transliteration
  const dict = WORD_MAP[lang];
  out = out.replace(/[A-Za-z]+/g, (word) => {
    const key = word.toLowerCase();
    if (dict[key]) return dict[key];
    return transliterateWord(word, lang);
  });

  return out;
}
