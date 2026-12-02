import React from "react";

export type TableGlyphState = "free" | "busy" | "reserved" | "ready";

// Dibujo simple de una mesa vista desde arriba con sus sillas (referencia: plano de mesas de RestroPOS).
// Las sillas se reparten arriba/abajo y a los lados segun la capacidad; el color dice el estado.
export const TableGlyph: React.FC<{ seats: number; state: TableGlyphState }> = ({ seats, state }) => {
  const n = Math.max(1, Math.min(seats || 2, 12));
  const sides = n >= 4 ? 1 : 0;
  const top = Math.max(1, Math.ceil((n - sides * 2) / 2));
  const bottom = Math.max(n - sides * 2 - top, n >= 2 ? 1 : 0);
  const row = (count: number) => (
    <span className="tg-row">
      {Array.from({ length: count }, (_, i) => <span key={i} className="tg-chair" />)}
    </span>
  );
  return (
    <span className={`tg tg--${state}`} aria-hidden="true" style={{ ["--tg-cols" as string]: Math.max(top, bottom) }}>
      {row(top)}
      <span className="tg-mid">
        {sides ? <span className="tg-chair tg-chair--side" /> : <span />}
        <span className="tg-table" />
        {sides ? <span className="tg-chair tg-chair--side" /> : <span />}
      </span>
      {row(bottom)}
    </span>
  );
};
