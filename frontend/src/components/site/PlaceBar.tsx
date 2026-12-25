import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { MapPin, Plus, X } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { saveDevicePlace, usePlace } from "../../hooks/usePlace";
import { MAX_SAVED_ADDRESSES, type SavedAddress } from "../../utils/addresses";
import { apiRequest } from "../../utils/api";
import type { Place } from "../../utils/nearby";
import { canShop } from "../../utils/shopper";
import { errorText } from "../../utils/useLoad";
import { MapPicker } from "../MapPicker";
import "../../styles/dish-options.css";
import "../../styles/place.css";

// Where the order goes. The restaurants on the page are the ones that reach it
export const PlaceBar: React.FC = () => {
  const place = usePlace();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="plc" onClick={() => setOpen(true)}>
        <MapPin size={20} aria-hidden="true" />
        <span>{place ? <><i>Entregar en </i><strong>{place.address || "tu punto en el mapa"}</strong></> : "¿Dónde te entregamos?"}</span>
        <u>{place ? "Cambiar" : "Elegir"}</u>
      </button>
      {open && <PlaceDialog place={place} onClose={() => setOpen(false)} />}
    </>
  );
};

// Nobody delivers there yet
export const NoneNearby: React.FC = () => {
  const [open, setOpen] = useState(false);
  const place = usePlace();
  return (
    <div className="plc-none">
      <p>Todavía no hay restaurantes que entreguen en tu ubicación.</p>
      <button type="button" onClick={() => setOpen(true)}>Cambiar ubicación</button>
      {open && <PlaceDialog place={place} onClose={() => setOpen(false)} />}
    </div>
  );
};

interface DialogProps {
  place: Place | null;
  onClose: () => void;
  note?: string;
  action?: string;
  onPicked?: (address?: SavedAddress) => void; // With an account, one of its saved places
}
export const PlaceDialog: React.FC<DialogProps> = ({ place, onClose, note = "Verás los restaurantes que llegan ahí.", action = "Ver restaurantes", onPicked }) => {
  const { user } = useAuth();
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog ref={dialogRef} className="dop plc-box" aria-labelledby="plc-title" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dop-box">
        <div className="dop-head">
          <div>
            <h2 id="plc-title">¿Dónde te entregamos?</h2>
            <p>{note}</p>
          </div>
          <button type="button" className="dop-close" aria-label="Cerrar" onClick={onClose}><X size={20} aria-hidden="true" /></button>
        </div>
        {canShop(user?.role) ? <SavedPlaces onDone={onClose} onPicked={onPicked} /> : <PointOnMap start={place} action={action} onDone={(changed) => { if (changed) onPicked?.(); onClose(); }} />}
      </div>
    </dialog>
  );
};

const PointOnMap: React.FC<{ start: Place | null; action: string; onDone: (changed: boolean) => void }> = ({ start, action, onDone }) => {
  const [point, setPoint] = useState<Place | null>(start);
  return (
    <>
      <div className="dop-body">
        <MapPicker
          lat={point?.lat ?? null}
          lng={point?.lng ?? null}
          label="Aquí te entregamos"
          height="clamp(200px, 38dvh, 340px)"
          onSelect={(lat, lng, address = "") => setPoint({ lat, lng, address })}
        />
      </div>
      <div className="dop-foot">
        <button type="button" className="dop-add plc-ok" disabled={!point} onClick={() => { if (point) saveDevicePlace(point); onDone(!!point); }}>
          {point ? action : "Marca un punto en el mapa"}
        </button>
      </div>
    </>
  );
};

// With an account the place is one of the saved ones, the same that the order will use
const SavedPlaces: React.FC<{ onDone: () => void; onPicked?: (address: SavedAddress) => void }> = ({ onDone, onPicked }) => {
  const { updateUser } = useAuth();
  const { pathname } = useLocation();
  const [list, setList] = useState<SavedAddress[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const back = `returnTo=${encodeURIComponent(pathname)}`;

  useEffect(() => {
    apiRequest("/orders/customer/addresses")
      .then((res) => setList(res.addresses || []))
      .catch((err) => setError(errorText(err, "No pudimos cargar tus ubicaciones.")));
  }, []);

  const choose = async (address: SavedAddress) => {
    const { id } = address;
    setBusy(true);
    setError("");
    try {
      const res = await apiRequest(`/orders/customer/addresses/${id}/default`, { method: "POST" });
      updateUser(res.profile);
      onPicked?.(address);
      onDone();
    } catch (err) {
      setError(errorText(err, "No se pudo cambiar la ubicación."));
      setBusy(false);
    }
  };

  return (
    <div className="dop-body plc-list">
      {error && <p className="plc-error" role="alert">{error}</p>}
      {!list && !error && <p role="status">Cargando...</p>}
      {list && list.length > 0 && (
        <ul>
          {list.map((a) => (
            <li key={a.id}>
              {a.latitude === null || a.longitude === null ? (
                <Link to={`/customer/location-setup?edit=${a.id}&${back}`}><strong>{a.label}</strong><span>{a.address}</span><u>Marcar en el mapa</u></Link>
              ) : (
                <button type="button" disabled={busy} aria-pressed={a.isDefault} onClick={() => { if (!a.isDefault) return choose(a); onPicked?.(a); onDone(); }}>
                  <strong>{a.label}</strong><span>{a.address}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {list && list.length < MAX_SAVED_ADDRESSES && (
        <Link className="plc-new" to={`/customer/location-setup?new=1&${back}`}><Plus size={18} aria-hidden="true" /> Agregar ubicación</Link>
      )}
      {list && list.length > 1 && <p>La que elijas queda como tu ubicación principal.</p>}
    </div>
  );
};
