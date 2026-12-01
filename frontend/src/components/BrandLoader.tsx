import React from "react";
import "../styles/scenes.css";

// Pantalla de carga de marca: la boca del logo mastica mientras tres bolitas de colores saltan una tras otra.
// Con "reducir movimiento" se queda quieta (styles/scenes.css).
export const BrandLoader: React.FC<{ label?: string }> = ({ label = "Cargando..." }) => (
  <div role="status" aria-live="polite" className="sc-loader">
    <img className="sc-loader-boca" src="/brand/boca-roja.png" alt="" width={70} height={60} />
    <div className="sc-loader-dots" aria-hidden="true">
      <span />
      <span />
      <span />
    </div>
    <p className="sc-loader-label">{label}</p>
  </div>
);
