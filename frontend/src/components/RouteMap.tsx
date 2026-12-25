// The way of an order: the restaurant, the door of the customer and the courier moving live
import React, { useCallback, useEffect, useRef, useState } from "react";
import L from "leaflet";
import { LocateFixed, MapPin, Play, Route } from "lucide-react";
import { createMap, createPin, drawWay, loadRoute } from "../map/goeatsMap";
import { SIMULATOR_ENABLED, SIM_STEPS, SIM_TICK_MS, resamplePath, setDeliverySimulationRunning } from "../utils/deliverySimulator";
import { rideMinutes } from "../utils/rideTime";

interface RouteMapProps {
  restaurantName: string;
  restaurantLat?: number | null;
  restaurantLng?: number | null;
  deliveryAddress: string;
  customerName?: string;
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  driverLat?: number | null;
  driverLng?: number | null;
  isDriverView?: boolean;
  watchGps?: boolean;
  onDriverLocationUpdate?: (lat: number, lng: number) => void;
  height?: string;
}

type RoutePoints = Record<"restaurantLat" | "restaurantLng" | "deliveryLat" | "deliveryLng", number>;
type Trip = { km: number; minutes: number };

// Only with the real points of both ends: a missing one is never replaced by a guess
export const RouteMap: React.FC<RouteMapProps> = (props) => {
  const { restaurantLat, restaurantLng, deliveryLat, deliveryLng } = props;
  if (restaurantLat == null || restaurantLng == null || deliveryLat == null || deliveryLng == null) return null;
  return <RouteMapView {...props} {...{ restaurantLat, restaurantLng, deliveryLat, deliveryLng }} />;
};

// The names and buttons over the map need this room around the way
const ROOM: L.FitBoundsOptions = { paddingTopLeft: [36, 78], paddingBottomRight: [36, 14], maxZoom: 17, animate: false };

const RouteMapView: React.FC<RouteMapProps & RoutePoints> = ({
  restaurantName,
  restaurantLat,
  restaurantLng,
  deliveryAddress,
  customerName,
  deliveryLat,
  deliveryLng,
  driverLat,
  driverLng,
  isDriverView = false,
  watchGps = true,
  onDriverLocationUpdate,
  height = "380px",
}) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const courierRef = useRef<L.Marker | null>(null);
  const wayRef = useRef<[number, number][]>([[restaurantLat, restaurantLng], [deliveryLat, deliveryLng]]);
  const simTimer = useRef<number | null>(null);
  const [whole, setWhole] = useState<Trip | null>(null); // From the restaurant to the door
  const [own, setOwn] = useState<L.LatLngLiteral | null>(null); // Read by this device
  const [gps, setGps] = useState<"idle" | "looking" | "on" | "error">("idle");
  const [sim, setSim] = useState<{ state: "IDLE" | "RUNNING" | "ARRIVED"; percent: number }>({ state: "IDLE", percent: 0 });

  // While this device does not know where it is, the last point saved in the order
  const lat = own?.lat ?? driverLat;
  const lng = own?.lng ?? driverLng;
  const courier = lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  const left = courier ? L.latLng(courier).distanceTo([deliveryLat, deliveryLng]) / 1000 : null;
  const trip = left === null ? whole : { km: left, minutes: rideMinutes(left) };

  const tellRef = useRef(onDriverLocationUpdate);
  useEffect(() => {
    tellRef.current = onDriverLocationUpdate;
  }, [onDriverLocationUpdate]);
  const moveTo = useCallback((point: L.LatLngLiteral) => {
    setOwn(point);
    setGps("on");
    tellRef.current?.(point.lat, point.lng);
  }, []);

  const showAll = useCallback(() => {
    const at = courierRef.current?.getLatLng();
    mapRef.current?.fitBounds(L.latLngBounds([...wayRef.current, ...(at ? [at] : [])]), ROOM);
  }, []);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const start = { lat: restaurantLat, lng: restaurantLng };
    const end = { lat: deliveryLat, lng: deliveryLng };
    wayRef.current = [[start.lat, start.lng], [end.lat, end.lng]];
    const map = createMap(box, [(start.lat + end.lat) / 2, (start.lng + end.lng) / 2], 14);
    mapRef.current = map;
    showAll();
    L.marker(start, { icon: createPin("place", restaurantName), interactive: false, keyboard: false }).addTo(map);
    L.marker(end, { icon: createPin("home", customerName || "Cliente"), interactive: false, keyboard: false }).addTo(map);
    loadRoute(start, end).then(({ points, km, minutes }) => {
      if (mapRef.current !== map) return; // The screen closed while it was loading
      wayRef.current = points;
      drawWay(map, points);
      setWhole({ km, minutes });
      showAll();
    });
    // The map stays grey if its box was hidden or changes size
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(box);
    return () => {
      observer.disconnect();
      map.stop();
      map.remove();
      mapRef.current = null;
      courierRef.current = null;
    };
  }, [restaurantLat, restaurantLng, deliveryLat, deliveryLng, restaurantName, customerName, showAll]);

  const courierLat = courier?.lat;
  const courierLng = courier?.lng;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || courierLat === undefined || courierLng === undefined) return;
    if (courierRef.current) courierRef.current.setLatLng([courierLat, courierLng]);
    else courierRef.current = L.marker([courierLat, courierLng], { icon: createPin("courier", ""), interactive: false, keyboard: false, zIndexOffset: 1000 }).addTo(map);
    // The first effect draws a new map when one of these changes
  }, [courierLat, courierLng, restaurantLat, restaurantLng, deliveryLat, deliveryLng, restaurantName, customerName]);

  useEffect(() => {
    if (!isDriverView || !watchGps || !navigator.geolocation) return;
    const watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        // While simulating, the real GPS doesn't move the driver
        if (simTimer.current === null) moveTo({ lat: coords.latitude, lng: coords.longitude });
      },
      () => setGps("error"),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [isDriverView, watchGps, moveTo]);

  // The simulator moves the driver along the street route and sends each point like the real GPS
  const stopSimulation = useCallback((arrived = false) => {
    if (simTimer.current === null) return;
    window.clearInterval(simTimer.current);
    simTimer.current = null;
    setDeliverySimulationRunning(false);
    setSim({ state: arrived ? "ARRIVED" : "IDLE", percent: 0 });
  }, []);
  useEffect(() => () => stopSimulation(), [stopSimulation]);
  const startSimulation = () => {
    const points = resamplePath(wayRef.current, SIM_STEPS);
    let index = 0;
    const tick = () => {
      const [pointLat, pointLng] = points[index];
      moveTo({ lat: pointLat, lng: pointLng });
      setSim({ state: "RUNNING", percent: Math.round((index / (points.length - 1 || 1)) * 100) });
      if (++index >= points.length) stopSimulation(true);
    };
    setDeliverySimulationRunning(true);
    simTimer.current = window.setInterval(tick, SIM_TICK_MS);
    tick();
  };

  const findMe = () => {
    if (!navigator.geolocation) return alert("Este navegador no puede leer tu ubicación.");
    stopSimulation();
    // The live signal already knows the point: a new reading only confirms it
    const known = gps === "on" && courier;
    if (known) mapRef.current?.setView(known, 16);
    else setGps("looking");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        moveTo({ lat: coords.latitude, lng: coords.longitude });
        mapRef.current?.setView([coords.latitude, coords.longitude], 16);
      },
      () => {
        if (known) return;
        setGps("error");
        alert("No pudimos leer tu ubicación. Revisa el permiso de ubicación del teléfono.");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 }
    );
  };

  const signal =
    sim.state === "RUNNING" ? `Prueba: en camino al cliente (${sim.percent}%)`
    : sim.state === "ARRIVED" ? "Prueba: llegaste donde el cliente. Pide el código para entregar."
    : gps === "on" ? "El cliente ve tu ubicación en vivo"
    : gps === "looking" ? "Buscando tu ubicación..."
    : "Activa la ubicación del teléfono para que el cliente te vea";

  return (
    <div className="rm">
      <div className="rm-view" style={{ height }}>
        <div ref={boxRef} />
        {trip && (
          <div className="rm-badge" data-testid="route-badge">
            <span>
              {trip.minutes} min · {trip.km.toFixed(1)} km
              {!isDriverView && <small className={courier ? "is-live" : ""}>{courier ? "En vivo" : "Tiempo estimado"}</small>}
            </span>
          </div>
        )}
        <div className="rm-tools">
          {isDriverView && <button type="button" onClick={findMe} aria-label="Ir a mi ubicación" title="Ir a mi ubicación"><LocateFixed size={19} aria-hidden="true" /></button>}
          <button type="button" onClick={showAll} aria-label="Ver toda la ruta" title="Ver toda la ruta"><Route size={19} aria-hidden="true" /></button>
        </div>
      </div>
      <div className="rm-foot">
        {isDriverView ? (
          <p role="status"><i className={gps === "on" ? "is-on" : gps === "error" ? "is-bad" : ""} aria-hidden="true" />{signal}</p>
        ) : (
          <p><MapPin size={17} aria-hidden="true" /> {deliveryAddress}</p>
        )}
        {isDriverView && SIMULATOR_ENABLED && (
          <button type="button" className="route-sim-btn" data-state={sim.state} onClick={() => (sim.state === "RUNNING" ? stopSimulation() : startSimulation())} title="Solo para pruebas: recorre la ruta del local al cliente">
            <Play size={14} aria-hidden="true" /> {sim.state === "RUNNING" ? "Detener simulación" : sim.state === "ARRIVED" ? "Simular otra vez" : "Simular recorrido"}
          </button>
        )}
      </div>
    </div>
  );
};
