import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Compass, ExternalLink, Maximize2 } from "lucide-react";
import { formatRupees } from "../data/cropsData";
import { useLanguage } from "../i18n/LanguageContext";
import { localizeMarketText } from "../i18n/localizeNames";

function createFarmerIcon() {
  return L.divIcon({
    className: "custom-map-pin",
    html: `<div class="pin-farmer"><span></span></div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -14],
  });
}

function createMandiIcon({ rank, isBest, isSelected }) {
  const cls = isSelected
    ? "pin-mandi selected"
    : isBest
      ? "pin-mandi best"
      : "pin-mandi";
  return L.divIcon({
    className: "custom-map-pin",
    html: `<div class="${cls}">${rank}</div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -16],
  });
}

export function MandiMap({
  origin,
  mandis,
  chosenMandiId,
  onSelectMandi,
}) {
  const { lang } = useLanguage();
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);
  const markersRef = useRef({});

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [22.5937, 78.9629], // Center of India
      zoom: 5,
      zoomControl: true,
      scrollWheelZoom: false,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 18,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      markersRef.current = {};
    };
  }, []);

  // Update markers & trace lines whenever origin, mandis, or selection changes
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group || !origin || !mandis?.length) return;

    group.clearLayers();
    markersRef.current = {};

    const bounds = L.latLngBounds([[origin.lat, origin.lon]]);

    // Draw route/distance trace lines from farmer's location to each of the 5 mandis
    mandis.forEach((mandi) => {
      const isSelected = mandi.id === chosenMandiId;
      const line = L.polyline(
        [
          [origin.lat, origin.lon],
          [mandi.lat, mandi.lon],
        ],
        {
          color: isSelected ? "#2f6b3e" : mandi.is_best_net ? "#3d8b52" : "#6f8d77",
          weight: isSelected ? 4 : 2,
          opacity: isSelected ? 0.92 : 0.55,
          dashArray: isSelected ? null : "6, 6",
        }
      );
      line.addTo(group);
      bounds.extend([mandi.lat, mandi.lon]);
    });

    // Farmer location marker
    const farmerMarker = L.marker([origin.lat, origin.lon], {
      icon: createFarmerIcon(),
      zIndexOffset: 500,
    }).bindPopup(
      `<div class="map-popup">
        <strong>Your Location</strong>
        <div>${localizeMarketText(origin.label, lang)}</div>
        <small>${origin.lat.toFixed(4)}, ${origin.lon.toFixed(4)}</small>
      </div>`
    );
    farmerMarker.addTo(group);

    // Nearest 5 actual mandi markers
    mandis.forEach((mandi, index) => {
      const isSelected = mandi.id === chosenMandiId;
      const marker = L.marker([mandi.lat, mandi.lon], {
        icon: createMandiIcon({
          rank: index + 1,
          isBest: mandi.is_best_net,
          isSelected,
        }),
        zIndexOffset: isSelected ? 450 : mandi.is_best_net ? 400 : 200,
      }).bindPopup(
        `<div class="map-popup">
          <strong>${localizeMarketText(mandi.name, lang)}</strong>
          <div class="map-popup-sub">${localizeMarketText(mandi.area, lang)}, ${localizeMarketText(mandi.city, lang)}</div>
          <div class="map-popup-price">Predicted: <b>${formatRupees(mandi.predicted_price ?? mandi.latest_price)}/q</b></div>
          <div>Today: ${formatRupees(mandi.latest_price)}/q • ${mandi.distance_km} km</div>
          <div>Est. Profit: <b>${formatRupees(mandi.net_return)}</b></div>
          ${mandi.is_best_net ? `<div class="map-popup-best">★ Most Profitable Market</div>` : ""}
        </div>`
      );

      marker.on("click", () => onSelectMandi(mandi.id));
      marker.addTo(group);
      markersRef.current[mandi.id] = marker;
    });

    map.fitBounds(bounds, { padding: [36, 36], maxZoom: 12 });
  }, [origin, mandis, chosenMandiId, onSelectMandi, lang]);

  function handleFitMandis() {
    const map = mapRef.current;
    if (!map || !origin || !mandis?.length) return;
    const bounds = L.latLngBounds([[origin.lat, origin.lon]]);
    mandis.forEach((m) => bounds.extend([m.lat, m.lon]));
    map.fitBounds(bounds, { padding: [36, 36], maxZoom: 12 });
  }

  function handleIndiaView() {
    const map = mapRef.current;
    if (!map) return;
    map.setView([22.5937, 78.9629], 5);
  }

  const activeMandi = mandis?.find((m) => m.id === chosenMandiId) || mandis?.[0];
  const googleMapsUrl =
    origin && activeMandi
      ? `https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lon}&destination=${activeMandi.lat},${activeMandi.lon}&travelmode=driving`
      : null;

  return (
    <section className="card map-card">
      <div className="map-header-row">
        <div>
          <h3 className="section-title" style={{ fontSize: 15.5 }}>
            Indian Map — Live Mandi Tracing
          </h3>
          <p className="field-hint">
            Blue dot: your location • Numbered pins: nearest 5 real market yards
          </p>
        </div>
      </div>

      <div className="map-frame" ref={containerRef} aria-label="Interactive Indian mandi map" />

      <div className="map-legend">
        <span>
          <i className="dot dot-farmer" /> Your Location
        </span>
        <span>
          <i className="dot dot-best" /> Best Mandi
        </span>
        <span>
          <i className="dot dot-other" /> Nearby Yards
        </span>
      </div>

      <div className="map-actions">
        <button type="button" className="map-btn" onClick={handleFitMandis}>
          <Maximize2 size={14} /> Fit 5 Mandis
        </button>
        <button type="button" className="map-btn" onClick={handleIndiaView}>
          <Compass size={14} /> India View
        </button>
        {googleMapsUrl && (
          <a
            href={googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="map-btn primary"
          >
            <ExternalLink size={14} /> Route
          </a>
        )}
      </div>
    </section>
  );
}
