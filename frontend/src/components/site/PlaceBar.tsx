import React, { useEffect, useRef, useState } from "react";
import { MapPin, X } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { saveDevicePlace, usePlace } from "../../hooks/usePlace";
import type { SavedAddress } from "../../utils/addresses";
import type { Place } from "../../utils/nearby";
import { canShop } from "../../utils/shopper";
import { MapPicker } from "../MapPicker";
import { MyPlaces } from "./MyPlaces";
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

// The pin of the top bars: from any page, where the order goes and the saved places.
// The staff of a restaurant does not order, so it is not shown to them
export const PlaceButton: React.FC<{ onOpen?: () => void }> = ({ onOpen }) => {
  const { user } = useAuth();
  const place = usePlace();
  const [open, setOpen] = useState(false);
  if (user && !canShop(user.role)) return null;
  const text = user ? "Mis ubicaciones" : "Elegir dónde te entregamos";
  return (
    <>
      <button type="button" className="plc-pin" title={place?.address ? `${text}: ${place.address}` : text} aria-label={text} onClick={onOpen ?? (() => setOpen(true))}>
        <MapPin size={22} aria-hidden="true" />
        {!place && <i aria-hidden="true" />}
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
  onList?: (list: SavedAddress[]) => void; // Its saved places after a change
}
export const PlaceDialog: React.FC<DialogProps> = ({ place, onClose, note, action = "Ver restaurantes", onPicked, onList }) => {
  const { user } = useAuth();
  const hasPlaces = canShop(user?.role);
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
            <h2 id="plc-title">{hasPlaces ? "Mis ubicaciones" : "¿Dónde te entregamos?"}</h2>
            <p>{note ?? (hasPlaces ? "Toca una y verás los restaurantes que llegan ahí." : "Verás los restaurantes que llegan ahí.")}</p>
          </div>
          <button type="button" className="dop-close" aria-label="Cerrar" onClick={onClose}><X size={20} aria-hidden="true" /></button>
        </div>
        {hasPlaces ? <MyPlaces onDone={onClose} onPicked={onPicked} onList={onList} /> : <PointOnMap start={place} action={action} onDone={(changed) => { if (changed) onPicked?.(); onClose(); }} />}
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
