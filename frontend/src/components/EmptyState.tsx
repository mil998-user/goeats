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

const INK = "#000000";

// Pantalla vacia de marca: un plato listo con la boca del logo masticando, cubiertos que esperan,
// vapor que sube y destellos. Las animaciones viven en styles/scenes.css.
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
    <svg viewBox="0 0 200 150" width={Math.round(size * 2.4)} height={Math.round(size * 1.8)} aria-hidden="true" className="sc-empty">
      {/* Destellos */}
      <g fill="var(--brand-yellow)" stroke={INK} strokeWidth="2.5" strokeLinejoin="round">
        <path className="sc-twinkle" d="M30 30 l4 10 l10 4 l-10 4 l-4 10 l-4 -10 l-10 -4 l10 -4 z" />
        <path className="sc-twinkle sc-twinkle--2" d="M172 44 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 l7 -3 z" />
      </g>
      {/* Vapor */}
      <g className="sc-steam" fill="none" stroke="#d6c9ad" strokeWidth="4" strokeLinecap="round">
        <path d="M86 50 q-8 -10 0 -20 q8 -10 0 -20" />
        <path d="M100 46 q-8 -10 0 -20 q8 -10 0 -20" />
        <path d="M114 50 q-8 -10 0 -20 q8 -10 0 -20" />
      </g>
      {/* Tenedor y cuchillo que esperan */}
      <g className="sc-fork">
        <path d="M22 70 v50" stroke={INK} strokeWidth="6" strokeLinecap="round" />
        <path d="M14 66 v16 q0 8 8 8 q8 0 8 -8 v-16" fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" />
        <path d="M22 66 v14" stroke={INK} strokeWidth="3" strokeLinecap="round" />
      </g>
      <g className="sc-knife">
        <path d="M178 66 q10 14 0 34 v20" fill="#e6e6e6" stroke={INK} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
      </g>
      {/* Plato con sombra y borde */}
      <ellipse cx="100" cy="128" rx="70" ry="10" fill="#000000" opacity="0.1" />
      <ellipse cx="100" cy="106" rx="72" ry="24" fill="#ffffff" stroke={INK} strokeWidth="4" />
      <ellipse cx="100" cy="104" rx="52" ry="15" fill="var(--brand-cream)" stroke={INK} strokeWidth="3" />
      <path d="M46 96 q20 -10 44 -12" fill="none" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" />
      {/* La boca del logo, masticando */}
      <image className="sc-chomp" href="/brand/boca-roja.png" x="72" y="56" width="56" height="48" />
    </svg>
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
