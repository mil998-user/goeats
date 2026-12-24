import React from "react";
import { ArrowLeft } from "lucide-react";
import { BrandLogo } from "../BrandLogo";
import { Photo } from "../Photo";
import "../../styles/auth.css";

interface AuthShellProps {
  backLabel: string;
  onBack?: () => void; // Without it there is nowhere to go back to
  intro?: boolean;
  cardRef?: React.Ref<HTMLDivElement>;
  children: React.ReactNode;
}

// Frame shared by log in, sign up and password recovery
export const AuthShell: React.FC<AuthShellProps> = ({ backLabel, onBack, intro, cardRef, children }) => (
  <div className="au">
    {/* Panel de marca (solo en pantallas grandes) */}
    <aside className="au-side" aria-hidden="true">
      <BrandLogo size={34} />
      <div className="au-side-copy">
        <h2>Pide, cocina y reparte en <span className="ge-mark">un solo lugar.</span></h2>
        <p>Una sola cuenta de GoEats para clientes, restaurantes y repartidores de Loja.</p>
      </div>
      <div className="au-side-art has-photo">
        <Photo name="repartidor-moto" alt="Repartidor en moto llevando un pedido por la ciudad" priority />
      </div>
    </aside>

    <main className="au-main">
      <div className="au-top">
        {onBack && (
          <button type="button" className="au-back" onClick={onBack}>
            <ArrowLeft size={18} />
            {backLabel}
          </button>
        )}
        <span className="au-top-logo">
          <BrandLogo size={26} />
        </span>
      </div>

      {intro && <p className="au-mobile-intro">Lo mejor de Loja, más cerca de ti.</p>}

      <div className={`au-card${intro ? "" : " is-alone"}`} ref={cardRef}>
        {children}
      </div>
    </main>
  </div>
);
