// What every map of GoEats shares: its look, the pins with the logo and the way by the streets
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "../styles/map.css";
import { rideMinutes, rideMinutesStraight } from "../utils/rideTime";
import { addBrandLayer } from "./brandLayer";

export function createMap(box: HTMLElement, center: L.LatLngExpression, zoom: number, options: L.MapOptions = {}) {
  box.classList.add("gm");
  const map = L.map(box, { center, zoom, minZoom: 3, maxZoom: 19, zoomControl: false, ...options });
  map.attributionControl.setPrefix(false);
  if (options.dragging !== false) L.control.zoom({ position: "bottomright", zoomInTitle: "Acercar", zoomOutTitle: "Alejar" }).addTo(map);
  addBrandLayer(map);
  return map;
}

// place: a restaurant. home: where it is delivered. courier: who carries it
const LOGO = { place: "amarilla", home: "crema", courier: "negra" } as const;
export type PinKind = keyof typeof LOGO;

export function createPin(kind: PinKind, label: string) {
  const pin = document.createElement("div");
  pin.className = `gm-pin is-${kind}`;
  const text = document.createElement("b");
  text.textContent = label;
  const drop = document.createElement("i");
  const logo = document.createElement("img");
  logo.src = `/brand/boca-${LOGO[kind]}.png`;
  logo.alt = "";
  drop.append(logo);
  pin.append(text, drop);
  return L.divIcon({ className: "", html: pin, iconSize: [0, 0] });
}

type Way = [number, number][];

export function drawWay(map: L.Map, points: Way) {
  const line = { lineCap: "round", lineJoin: "round", interactive: false } as const;
  return L.featureGroup([L.polyline(points, { ...line, color: "#ffffff", weight: 10 }), L.polyline(points, { ...line, color: "#141210", weight: 5 })]).addTo(map);
}

// By the streets, with OSRM (open source). Without an answer, a straight line
const ROUTES = (import.meta.env.VITE_MAP_ROUTES || "https://router.project-osrm.org").replace(/\/$/, "");

export async function loadRoute(from: { lat: number; lng: number }, to: { lat: number; lng: number }): Promise<{ points: Way; km: number; minutes: number }> {
  try {
    const res = await fetch(`${ROUTES}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`);
    const route = res.ok ? (await res.json()).routes?.[0] : null;
    if (route) {
      const km = route.distance / 1000;
      return { points: route.geometry.coordinates.map(([lng, lat]: [number, number]) => [lat, lng]), km, minutes: rideMinutes(km, route.duration / 60) };
    }
  } catch (err) {
    console.warn("Route not available, using a straight line:", err);
  }
  const km = L.latLng(from).distanceTo(to) / 1000;
  return { points: [[from.lat, from.lng], [to.lat, to.lng]], km, minutes: rideMinutesStraight(km) };
}
