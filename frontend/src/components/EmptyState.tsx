import React from "react";
import "../styles/scenes.css";

interface EmptyStateProps {
  /** Frase corta con caracter (fuente More Sugar del manual) */
  title: string;
  /** Explicacion o siguiente paso */
  message?: React.ReactNode;
  /** Boton u otra accion opcional */
  action?: React.ReactNode;
  /** Tamano de la boca en px */
  size?: number;
}

// Pantalla vacia de marca: solo la boca del logo, que mastica despacio, y una frase amable. Sin dibujos.
export const EmptyState: React.FC<EmptyStateProps> = ({ title, message, action, size = 72 }) => (
  <div
    role="status"
    style={{
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      textAlign: "center",
      gap: "10px",
      padding: "32px 16px",
    }}
  >
    <img className="ge-chomp" src="/brand/boca-roja.png" alt="" width={Math.round(size * 1.18)} height={size} style={{ objectFit: "contain" }} />
    <p className="brand-accent-text" style={{ margin: 0, fontSize: "20px", fontWeight: 700, color: "var(--text-primary)" }}>
      {title}
    </p>
    {message && (
      <p style={{ margin: 0, fontSize: "14px", color: "var(--text-secondary)", maxWidth: "340px", lineHeight: 1.5 }}>
        {message}
      </p>
    )}
    {action && <div style={{ marginTop: "8px" }}>{action}</div>}
  </div>
);
