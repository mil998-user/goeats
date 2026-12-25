import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { LocateFixed, Search } from "lucide-react";
import { readPosition } from "../platform/phone";
import { rideMinutes, rideMinutesStraight } from "../utils/rideTime";
import { searchStreets, streetName, type Street } from "../utils/streetSearch";
import "../styles/map-picker.css";

interface Props {
  // null while nobody has chosen the point
  lat: number | null;
  lng: number | null;
  // Text over the pin
  label: string;
  /** Called at once without address, and again when the street is known ("" if it could not be read) */
  onSelect: (lat: number, lng: number, address?: string) => void;
  // Draws the way from the restaurant and how long it takes
  restaurant?: { name: string; lat: number | null; lng: number | null };
  height?: string;
}

// Without any point the map opens on the whole country, never on one city
const START: [number, number] = [-1.45, -78.6];
const START_ZOOM = 6;
const EXACT_ZOOM = 14; // Farther than this a touch would mark a point blocks away
const COORDS_EPSILON = 0.000001;

const createPin = (label: string, className = "") => {
  const pin = document.createElement("div");
  pin.className = `mp-pin ${className}`;
  const text = document.createElement("b");
  text.textContent = label;
  pin.append(text, document.createElement("i"));
  return L.divIcon({ className: "", html: pin, iconSize: [0, 0] });
};

const loadRoute = async (from: L.LatLng, to: L.LatLng) => {
  try {
    const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`);
    const route = res.ok ? (await res.json()).routes?.[0] : null;
    if (route) {
      const km = route.distance / 1000;
      return { points: route.geometry.coordinates.map(([lng, lat]: [number, number]) => [lat, lng]) as [number, number][], km, minutes: rideMinutes(km, route.duration / 60) };
    }
  } catch (err) {
    console.warn("Route not available, using a straight line:", err);
  }
  const km = from.distanceTo(to) / 1000;
  return { points: [[from.lat, from.lng], [to.lat, to.lng]] as [number, number][], km, minutes: rideMinutesStraight(km) };
};

export const MapPicker: React.FC<Props> = ({ lat, lng, label, onSelect, restaurant, height = "320px" }) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const moveRef = useRef(0);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Street[] | null>(null);
  const [status, setStatus] = useState<{ text: string; bad?: boolean } | null>(null);
  const [locating, setLocating] = useState(false);
  const [trip, setTrip] = useState<{ km: number; minutes: number } | null>(null);

  const chosen = lat !== null && lng !== null;
  const from = restaurant?.lat != null && restaurant.lng != null ? { lat: restaurant.lat, lng: restaurant.lng, name: restaurant.name } : null;

  // The point counts at once and the street name comes a moment later. Only the last move is named
  const place = async (point: { lat: number; lng: number }, knownName?: string) => {
    const move = ++moveRef.current;
    markerRef.current?.setLatLng(point).setOpacity(1);
    setResults(null);
    onSelect(point.lat, point.lng, knownName);
    if (knownName) return setStatus({ text: `Punto en: ${knownName}` });
    setStatus({ text: "Buscando el nombre de la calle..." });
    const name = await streetName(point.lat, point.lng);
    if (move !== moveRef.current || !mapRef.current) return;
    setStatus({ text: name ? `Punto en: ${name}` : "Punto marcado. No encontramos el nombre de la calle." });
    onSelect(point.lat, point.lng, name);
  };
  // The map listeners are created once: they call the latest version of the function
  const placeRef = useRef(place);
  useEffect(() => {
    placeRef.current = place;
  });

  // Only the real GPS of the device: a point guessed from the internet connection can be km away
  const locate = async () => {
    setLocating(true);
    setStatus(null);
    try {
      const { coords } = await readPosition(true).catch(() => readPosition(false));
      const point = { lat: coords.latitude, lng: coords.longitude };
      mapRef.current?.setView(point, 17);
      void place(point);
    } catch {
      setStatus({ text: "No pudimos leer tu ubicación. Busca la calle o toca el mapa.", bad: true });
    } finally {
      setLocating(false);
    }
  };

  // Search while typing; a slower answer to an earlier text is ignored
  const [searchNow, setSearchNow] = useState(0);
  useEffect(() => {
    const text = query.trim();
    if (text.length < 3) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const center = mapRef.current?.getCenter();
      try {
        const found = await searchStreets(text, { lat: center?.lat ?? START[0], lng: center?.lng ?? START[1] });
        if (!cancelled) setResults(found);
      } catch {
        if (!cancelled) setStatus({ text: "El buscador no responde. Toca el mapa para marcar el punto.", bad: true });
      }
    }, searchNow ? 0 : 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, searchNow]);

  const startRef = useRef({ lat, lng, label, from });
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const start = startRef.current;
    const known = (start.lat !== null && start.lng !== null) || !!start.from;
    const center: [number, number] = start.lat !== null && start.lng !== null ? [start.lat, start.lng] : start.from ? [start.from.lat, start.from.lng] : START;
    const map = L.map(box, { center, zoom: known ? 16 : START_ZOOM, zoomControl: false });
    L.control.zoom({ position: "bottomright", zoomInTitle: "Acercar", zoomOutTitle: "Alejar" }).addTo(map);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);
    if (start.from) L.marker([start.from.lat, start.from.lng], { icon: createPin(start.from.name, "is-restaurant"), interactive: false }).addTo(map);

    const marker = L.marker(center, { icon: createPin(start.label), draggable: true, keyboard: false, zIndexOffset: 1000, opacity: known ? 1 : 0 }).addTo(map);
    marker.on("dragend", () => void placeRef.current(marker.getLatLng()));
    map.on("click", (event: L.LeafletMouseEvent) => {
      if (map.getZoom() >= EXACT_ZOOM) return void placeRef.current(event.latlng);
      map.setView(event.latlng, Math.min(map.getZoom() + 4, 16));
      setStatus({ text: "Acércate hasta ver tu calle y toca la puerta de entrada." });
    });
    map.on("dragstart", () => setResults(null));
    mapRef.current = map;
    markerRef.current = marker;

    // The map stays grey if its box was hidden or changes size
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(box);
    return () => {
      observer.disconnect();
      map.stop();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const text = markerRef.current?.getElement()?.querySelector("b");
    if (text) text.textContent = label;
  }, [label]);

  // A point chosen outside the map (a city, a Google Maps link, "Descartar")
  useEffect(() => {
    const marker = markerRef.current;
    if (!marker || lat === null || lng === null) return;
    const now = marker.getLatLng();
    if (Math.abs(now.lat - lat) < COORDS_EPSILON && Math.abs(now.lng - lng) < COORDS_EPSILON) return;
    moveRef.current++;
    marker.setLatLng([lat, lng]).setOpacity(1);
    mapRef.current?.setView([lat, lng], 16);
  }, [lat, lng]);

  const fromLat = from?.lat;
  const fromLng = from?.lng;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || lat === null || lng === null || fromLat === undefined || fromLng === undefined) return;
    let line: L.Polyline | null = null;
    let cancelled = false;
    loadRoute(L.latLng(fromLat, fromLng), L.latLng(lat, lng)).then((route) => {
      if (cancelled) return;
      line = L.polyline(route.points, { color: "#141210", weight: 5, opacity: 0.85 }).addTo(map);
      map.fitBounds(line.getBounds(), { padding: [44, 44], maxZoom: 17 });
      setTrip({ km: route.km, minutes: route.minutes });
    });
    return () => {
      cancelled = true;
      line?.remove();
    };
  }, [lat, lng, fromLat, fromLng]);

  return (
    <div className="mp">
      <div className="mp-search">
        <div className="mp-field">
          <Search size={18} aria-hidden="true" />
          <input
            className="input-field"
            type="search"
            placeholder="Busca tu calle y ciudad"
            aria-label="Buscar una calle, un barrio o una ciudad"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setSearchNow(0);
              setResults(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") setResults(null);
              if (event.key !== "Enter") return;
              event.preventDefault();
              setSearchNow((n) => n + 1);
            }}
          />
        </div>
        <button type="button" className="mp-gps" onClick={locate} disabled={locating}>
          <LocateFixed size={18} aria-hidden="true" /> {locating ? "Buscando..." : "Estoy aquí"}
        </button>
        {results && (
          <ul className="mp-results">
            {results.length === 0 && <li><p role="status">No encontramos esa calle. Prueba con otra o toca el mapa.</p></li>}
            {results.map((street) => (
              <li key={street.id}>
                <button
                  type="button"
                  onClick={() => {
                    mapRef.current?.setView(street, 17);
                    void place(street, street.label);
                  }}
                >
                  {street.label}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div ref={boxRef} className="mp-view" style={{ height }} />
      <p className={`mp-foot${status?.bad ? " is-bad" : ""}`} role="status">
        <span>{status?.text ?? (chosen ? "Para corregir, arrastra el punto o toca el mapa." : "Toca el mapa en la puerta de entrada.")}</span>
        {trip && chosen && <b>A {trip.km.toFixed(1)} km, unos {trip.minutes} min</b>}
      </p>
    </div>
  );
};
