import React from "react";
import { PLACE_KINDS } from "../../utils/addresses";

interface Props {
  kind: string;
  otherName: string;
  onChange: (fields: { kind?: string; otherName?: string }) => void;
}

// Name of a saved place: Casa, Trabajo or one the customer writes
export const PlaceKind: React.FC<Props> = ({ kind, otherName, onChange }) => (
  <fieldset className="ck-kinds">
    <legend>Nombre de la ubicación</legend>
    <div>
      {PLACE_KINDS.map((item) => (
        <button key={item} type="button" className="pc-pick" aria-pressed={kind === item} onClick={() => onChange({ kind: item })}>
          {item}
        </button>
      ))}
    </div>
    {kind === "Otra" && (
      <input className="input-field" aria-label="Escribe el nombre" maxLength={40} value={otherName} onChange={(e) => onChange({ otherName: e.target.value })} placeholder="Ej: Casa de mi mamá" />
    )}
  </fieldset>
);
