// Embedded directly from public/data/cropbridge_agmarknet_prices_cleaned.csv
// so the mobile app loads instantaneously with zero fetch/network errors.
export const CROP_DATA = [
  {
    id: "bajra",
    group: "Cereals",
    commodity: "Bajra(Pearl Millet/Cumbu)",
    shortName: "Bajra",
    msp: 2900.0,
    today: 2536.36,
    yesterday: 2900.0,
    twoDaysAgo: 2900.0,
    arrival: 1.1,
    prevArrival: 0.1,
    regions: ["North Indian", "South Indian"],
  },
  {
    id: "jowar",
    group: "Cereals",
    commodity: "Jowar(Sorghum)",
    shortName: "Jowar",
    msp: 4023.0,
    today: 3456.25,
    yesterday: 3443.75,
    twoDaysAgo: 3691.67,
    arrival: 0.4,
    prevArrival: 0.3,
    regions: ["South Indian", "North Indian"],
  },
  {
    id: "maize",
    group: "Cereals",
    commodity: "Maize",
    shortName: "Maize",
    msp: 2410.0,
    today: 2495.84,
    yesterday: 2581.53,
    twoDaysAgo: 2340.0,
    arrival: 26.7,
    prevArrival: 1.75,
    regions: ["North Indian", "South Indian"],
  },
  {
    id: "paddy",
    group: "Cereals",
    commodity: "Paddy(Common)",
    shortName: "Paddy",
    msp: 2441.0,
    today: 2662.02,
    yesterday: 2529.53,
    twoDaysAgo: 2434.52,
    arrival: 12.25,
    prevArrival: 6.2,
    regions: ["South Indian", "North Indian"],
  },
  {
    id: "ragi",
    group: "Cereals",
    commodity: "Ragi(Finger Millet)",
    shortName: "Ragi",
    msp: 5205.0,
    today: 5230.0,
    yesterday: null,
    twoDaysAgo: null,
    arrival: 0.1,
    prevArrival: null,
    regions: ["South Indian"],
  },
  {
    id: "cotton",
    group: "Fibre Crops",
    commodity: "Cotton",
    shortName: "Cotton",
    msp: 8267.0,
    today: 8329.17,
    yesterday: 8201.85,
    twoDaysAgo: 8200.0,
    arrival: 2.4,
    prevArrival: 0.3,
    regions: ["South Indian", "North Indian"],
  },
  {
    id: "groundnut",
    group: "Oil Seeds",
    commodity: "Groundnut",
    shortName: "Groundnut",
    msp: 7517.0,
    today: 5328.24,
    yesterday: 6741.94,
    twoDaysAgo: 7071.43,
    arrival: 46.94,
    prevArrival: 0.14,
    regions: ["South Indian", "North Indian"],
  },
  {
    id: "sesamum",
    group: "Oil Seeds",
    commodity: "Sesamum(Sesame,Gingelly,Til)",
    shortName: "Sesamum",
    msp: 10346.0,
    today: 8550.0,
    yesterday: 8500.0,
    twoDaysAgo: null,
    arrival: 0.1,
    prevArrival: null,
    regions: ["South Indian", "North Indian"],
  },
  {
    id: "bengal-gram",
    group: "Pulses",
    commodity: "Bengal Gram(Gram)(Whole)",
    shortName: "Bengal Gram",
    msp: 5875.0,
    today: 6250.0,
    yesterday: 6266.67,
    twoDaysAgo: 5966.67,
    arrival: 0.6,
    prevArrival: 0.3,
    regions: ["North Indian"],
  },
  {
    id: "black-gram",
    group: "Pulses",
    commodity: "Black Gram(Urd Beans)(Whole)",
    shortName: "Black Gram",
    msp: 8200.0,
    today: 8335.29,
    yesterday: 8217.65,
    twoDaysAgo: 7700.0,
    arrival: 1.28,
    prevArrival: 0.08,
    regions: ["South Indian", "North Indian"],
  },
  {
    id: "green-gram",
    group: "Pulses",
    commodity: "Green Gram(Moong)(Whole)",
    shortName: "Green Gram",
    msp: 8780.0,
    today: 7275.0,
    yesterday: 7000.0,
    twoDaysAgo: null,
    arrival: 0.2,
    prevArrival: null,
    regions: ["North Indian", "South Indian"],
  },
  {
    id: "red-gram",
    group: "Pulses",
    commodity: "Red gram/Arhar/Tur(whole)",
    shortName: "Red Gram",
    msp: 8450.0,
    today: 8283.33,
    yesterday: 8550.0,
    twoDaysAgo: 8300.0,
    arrival: 1.2,
    prevArrival: 0.2,
    regions: ["South Indian", "North Indian"],
  },
  {
    id: "onion",
    group: "Vegetables",
    commodity: "Onion",
    shortName: "Onion",
    msp: null,
    today: 3418.77,
    yesterday: 4082.52,
    twoDaysAgo: 3200.0,
    arrival: 93.9,
    prevArrival: 0.1,
    regions: ["North Indian", "South Indian"],
  },
  {
    id: "potato",
    group: "Vegetables",
    commodity: "Potato",
    shortName: "Potato",
    msp: null,
    today: 1500.0,
    yesterday: null,
    twoDaysAgo: null,
    arrival: 3.2,
    prevArrival: null,
    regions: ["North Indian"],
  },
  {
    id: "tomato",
    group: "Vegetables",
    commodity: "Tomato",
    shortName: "Tomato",
    msp: null,
    today: 2449.11,
    yesterday: 2341.91,
    twoDaysAgo: 2028.85,
    arrival: 563.75,
    prevArrival: 798.23,
    regions: ["South Indian", "North Indian"],
  },
];

export const CROP_GROUPS = [
  "All",
  "Cereals",
  "Pulses",
  "Oil Seeds",
  "Fibre Crops",
  "Vegetables",
];

export function formatRupees(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "N/A";
  }
  return `₹${value.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function getTrendPercent(crop) {
  if (!crop || crop.today === null || crop.yesterday === null || crop.yesterday === 0) {
    return null;
  }
  return ((crop.today - crop.yesterday) / crop.yesterday) * 100;
}

// Local trend-based experimental estimate so the app works reliably even
// when the optional Flask ML backend isn't running.
export function estimateLocalPredictedPrice(crop) {
  if (!crop) return null;
  const { today, yesterday, twoDaysAgo, msp } = crop;

  if (today !== null && yesterday !== null && twoDaysAgo !== null) {
    const recentDelta = today - yesterday;
    const earlierDelta = yesterday - twoDaysAgo;
    const weightedDelta = recentDelta * 0.6 + earlierDelta * 0.4;
    const estimate = today + weightedDelta * 0.35;
    return Math.max(0, Math.round(estimate * 100) / 100);
  }

  if (today !== null && yesterday !== null) {
    const delta = (today - yesterday) * 0.35;
    return Math.max(0, Math.round((today + delta) * 100) / 100);
  }

  if (today !== null && msp !== null) {
    return Math.round(((today * 0.75 + msp * 0.25)) * 100) / 100;
  }

  return today ?? msp ?? null;
}
