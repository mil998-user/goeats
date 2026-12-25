// A brand with several places: which one serves the customer, and how to change it
import React, { useEffect, useRef } from "react";
import { MapPin, Store, X } from "lucide-react";
import { isOpenAt, kmTo, type Place } from "../utils/nearby";
import "../styles/dish-options.css";
import "../styles/place.css";

export interface BranchPlace {
  id: number;
  slug: string;
  name: string;
  address: string | null;
  mapLatitude: number | null;
  mapLongitude: number | null;
  openingHours: string | null;
}

export const BranchBar: React.FC<{ name: string; km: number | null; maxKm: number; pickup: boolean; onChange: () => void }> = ({ name, km, maxKm, pickup, onChange }) => (
  <button type="button" className="plc brp-bar" onClick={onChange}>
    <Store size={20} aria-hidden="true" />
    {!pickup && km != null && km > maxKm
      ? <span>Ningún local entrega en tu ubicación. El más cercano está a {km.toFixed(1)}&nbsp;km.</span>
      : <span>{pickup ? "Retiras en: " : "Te atiende: "}<strong>{name}</strong>{km != null && `, a ${km.toFixed(1)}\u00a0km`}</span>}
    <u>Cambiar</u>
  </button>
);

interface Props {
  brand: string;
  places: BranchPlace[];
  current: string;
  point: Place | null;
  maxKm: number;
  now: number;
  onPick: (place: BranchPlace, reaches: boolean) => void;
  onPlace: () => void;
  onClose: () => void;
}

export const BranchDialog: React.FC<Props> = ({ brand, places, current, point, maxKm, now, onPick, onPlace, onClose }) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  const rows = places
    .map((place) => ({ place, km: kmTo(place, point), open: isOpenAt(place.openingHours, now) }))
    .sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity) || a.place.id - b.place.id);

  return (
    <dialog ref={dialogRef} className="dop plc-box" aria-labelledby="brp-title" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dop-box">
        <div className="dop-head">
          <div>
            <h2 id="brp-title">{point ? `Locales de ${brand}` : "¿Dónde te entregamos?"}</h2>
            <p>{point ? "Te atiende el más cercano. Puedes elegir otro." : `${brand} tiene ${places.length} locales. Te atiende el más cercano.`}</p>
          </div>
          <button type="button" className="dop-close" aria-label="Cerrar" onClick={onClose}><X size={20} aria-hidden="true" /></button>
        </div>
        <div className="dop-body plc-list">
          {point ? (
            <button type="button" className="plc brp-place" onClick={onPlace}>
              <MapPin size={20} aria-hidden="true" />
              <span>{point.address || "Tu punto en el mapa"}</span>
              <u>Cambiar</u>
            </button>
          ) : (
            <>
              <button type="button" className="dop-add plc-ok" onClick={onPlace}>Elegir mi ubicación</button>
              <h3 className="brp-or">O elige tú el local</h3>
            </>
          )}
          <ul>
            {rows.map(({ place, km, open }) => {
              const reaches = !point || (km != null && km <= maxKm);
              return (
                <li key={place.id}>
                  <button type="button" aria-pressed={!!point && place.slug === current} onClick={() => onPick(place, reaches)}>
                    <strong>{place.name}</strong>
                    {place.address && <span>{place.address}</span>}
                    <span>{km != null && `A ${km.toFixed(1)} km. `}{open ? "Abierto" : "Cerrado ahora"}</span>
                    {!reaches && <span>No entrega en tu ubicación. Puedes retirar ahí.</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </dialog>
  );
};
