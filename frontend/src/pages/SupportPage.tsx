import React from "react";
import { runsLocal } from "../utils/roles";
import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { SupportModal } from "../components/SupportModal";

export const SupportPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

  const defaultRole = user?.role === "MOTORIZADO"
    ? "MOTORIZADO"
    : (runsLocal(user?.role) || user?.role === "CAJERO" || user?.role === "MOZO" || user?.role === "PRODUCCION")
      ? "RESTAURANT"
      : "CUSTOMER";

  return (
    <div style={{ minHeight: "100vh", backgroundColor: "var(--surface)" }}>
      {/* Top bar */}
      <div
        style={{
          padding: "16px 24px",
          backgroundColor: "var(--surface)",
          borderBottom: "1px solid var(--brand-cream)",
          display: "flex",
          alignItems: "center",
          gap: "16px",
        }}
      >
        <button
          onClick={() => navigate(-1)}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "8px",
            padding: "8px 16px",
            borderRadius: "var(--r-ctl)",
            border: "1px solid var(--border-light)",
            backgroundColor: "var(--surface)",
            cursor: "pointer",
            fontWeight: 500,
            fontSize: "13px",
            color: "var(--text-secondary)",
          }}
        >
          <ArrowLeft size={16} /> Volver
        </button>
        <h1 style={{ margin: 0, fontSize: "18px", fontWeight: 600, color: "var(--text-primary)" }}>
          Centro de Ayuda & Atención GoEats
        </h1>
      </div>

      <SupportModal
        isOpen={true}
        asPage
        onClose={() => navigate(-1)}
        defaultRole={defaultRole}
        restaurantName={user?.restaurantName || undefined}
      />
    </div>
  );
};

