import React from "react";
import "../styles/scenes.css";

// Pantalla de carga sobria: un anillo fino con el rojo de la marca y una linea de texto.
// Con "reducir movimiento" el anillo queda quieto.
export const BrandLoader: React.FC<{ label?: string }> = ({ label = "Cargando..." }) => (
  <div role="status" aria-live="polite" className="sc-loader">
    <span className="ge-spinner" aria-hidden="true" />
    <p className="sc-loader-label">{label}</p>
  </div>
);
