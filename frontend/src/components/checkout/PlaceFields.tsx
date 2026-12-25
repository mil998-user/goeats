import React, { useId } from "react";
import { MapPicker } from "../MapPicker";
import { PlaceKind } from "./PlaceKind";
import type { PlaceDraft } from "../../utils/addresses";
import "../../styles/checkout.css";

interface Props {
  value: PlaceDraft;
  onChange: (fields: Partial<PlaceDraft>) => void;
  // Draws the way from the restaurant
  restaurant?: { name: string; lat: number | null; lng: number | null };
  height?: string;
  // Without a name the place is not going to be kept
  named?: boolean;
  children?: React.ReactNode;
}

// The point on the map, the address, how to find the door and the name of the place
export const PlaceFields: React.FC<Props> = ({ value, onChange, restaurant, height = "280px", named = true, children }) => {
  const id = useId();
  return (
    <>
      <MapPicker
        lat={value.lat}
        lng={value.lng}
        label={value.lat === null ? "Mueve este punto" : "Aquí te entregamos"}
        restaurant={restaurant}
        onSelect={(lat, lng, address) => onChange(address === undefined ? { lat, lng } : { lat, lng, address })}
        height={height}
      />
      <div className="input-group">
        <label htmlFor={`${id}-address`}>Dirección</label>
        <input id={`${id}-address`} className="input-field" maxLength={300} value={value.address} onChange={(e) => onChange({ address: e.target.value })} placeholder="Ej: 24 de Mayo y Mercadillo" />
      </div>
      <div className="input-group">
        <label htmlFor={`${id}-reference`}>Referencia (opcional)</label>
        <input id={`${id}-reference`} className="input-field" maxLength={500} value={value.reference} onChange={(e) => onChange({ reference: e.target.value })} placeholder="Ej: casa blanca, portón negro, piso 2" />
      </div>
      {children}
      {named && <PlaceKind kind={value.kind} otherName={value.otherName} onChange={onChange} />}
    </>
  );
};
