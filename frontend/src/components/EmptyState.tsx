import React from "react";
import { Inbox } from "lucide-react";

interface EmptyStateProps {
  /** Frase corta y clara */
  title: string;
  /** Explicacion o siguiente paso */
  message?: React.ReactNode;
  /** Boton u otra accion opcional */
  action?: React.ReactNode;
  /** Icono propio (de lucide); por defecto una bandeja vacia */
  icon?: React.ReactNode;
  /** Se conserva por compatibilidad; ya no hay dibujo que escalar */
  size?: number;
}

// Pantalla vacia sobria: icono neutro en un cuadro suave, titulo y una linea de ayuda. Sin dibujos.
export const EmptyState: React.FC<EmptyStateProps> = ({ title, message, action, icon }) => (
  <div
    role="status"
    style={{
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      textAlign: "center",
      gap: "8px",
      padding: "36px 16px",
    }}
  >
    <span className="ge-empty-ico" aria-hidden="true">
      {icon ?? <Inbox size={24} strokeWidth={1.8} />}
    </span>
    <p className="ge-empty-title">{title}</p>
    {message && (
      <p style={{ margin: 0, fontSize: "14px", color: "var(--po-muted, #6b6b6b)", maxWidth: "340px", lineHeight: 1.5 }}>
        {message}
      </p>
    )}
    {action && <div style={{ marginTop: "8px" }}>{action}</div>}
  </div>
);
