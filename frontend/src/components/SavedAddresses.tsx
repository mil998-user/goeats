import { appConfirm } from "./AppDialogs";
import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MapPin, Plus, Star, Trash2 } from "lucide-react";
import { apiRequest } from "../utils/api";
import { useAuth } from "../context/AuthContext";
import { MAX_SAVED_ADDRESSES, type SavedAddress } from "../utils/addresses";

const buttonStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: "6px",
  padding: "10px 14px",
  borderRadius: "8px",
  border: "1px solid var(--border-light)",
  background: "var(--surface)",
  color: "var(--text-primary)",
  fontSize: "15px",
  fontWeight: 500,
  cursor: "pointer",
};

// Customer's saved delivery places. The default one is used when ordering
export const SavedAddresses: React.FC = () => {
  const { updateUser } = useAuth();
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest("/orders/customer/addresses")
      .then((res) => setAddresses(res.addresses || []))
      .catch((err) => setError(err.message || "No se pudieron cargar tus ubicaciones."))
      .finally(() => setLoading(false));
  }, []);

  const run = async (id: number, path: string, method: string) => {
    setBusyId(id);
    setError(null);
    try {
      const res = await apiRequest(path, { method });
      setAddresses(res.addresses || []);
      if (res.profile) updateUser(res.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el cambio.");
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (address: SavedAddress) => {
    if (!(await appConfirm(`¿Borrar la ubicación "${address.label}"?`))) return;
    run(address.id, `/orders/customer/addresses/${address.id}`, "DELETE");
  };

  return (
    <div data-testid="saved-addresses" style={{ background: "var(--surface)", border: "1px solid var(--brand-cream)", borderRadius: "14px", padding: "20px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "14px" }}>
        <div>
          <h3 style={{ fontSize: "18px", fontWeight: 600, color: "var(--text-primary)", margin: 0 }}>Mis ubicaciones</h3>
          <p style={{ fontSize: "14px", color: "var(--text-secondary)", margin: "4px 0 0" }}>
            Guarda hasta {MAX_SAVED_ADDRESSES} y elige una al pedir. La principal sale marcada primero.
          </p>
        </div>
        {!loading && (addresses.length < MAX_SAVED_ADDRESSES ? (
          <Link to="/customer/location-setup?new=1" style={{ ...buttonStyle, textDecoration: "none", background: "var(--ink-block)", color: "var(--surface)", border: "none" }}>
            <Plus size={16} /> Agregar ubicación
          </Link>
        ) : (
          <span style={{ fontSize: "14px", color: "var(--text-secondary)" }}>Ya tienes el máximo. Borra una para agregar otra.</span>
        ))}
      </div>

      {error && (
        <p role="alert" style={{ color: "#d42518", fontSize: "14px", margin: "0 0 12px" }}>{error}</p>
      )}

      {loading ? (
        <p style={{ fontSize: "15px", color: "var(--text-secondary)" }}>Cargando ubicaciones...</p>
      ) : addresses.length === 0 ? (
        <p style={{ fontSize: "15px", color: "var(--text-secondary)" }}>Todavía no tienes ubicaciones guardadas.</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          {addresses.map((address) => (
            <div
              key={address.id}
              style={{
                border: address.isDefault ? "2px solid var(--brand-black)" : "1px solid var(--brand-cream)",
                borderRadius: "10px",
                padding: "14px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "10px",
              }}
            >
              <div style={{ display: "flex", gap: "10px", alignItems: "flex-start", minWidth: 0, flex: "1 1 220px" }}>
                <MapPin size={18} style={{ flexShrink: 0, marginTop: "2px", color: "var(--text-secondary)" }} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: "16px", fontWeight: 600, color: "var(--text-primary)" }}>
                    {address.label}
                    {address.isDefault && (
                      <span style={{ marginLeft: "8px", fontSize: "13px", fontWeight: 600, padding: "2px 8px", borderRadius: "var(--r-tag)", background: "var(--ink-block)", color: "var(--surface)" }}>
                        Principal
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: "14px", color: "var(--text-secondary)", overflowWrap: "anywhere" }}>{address.address}</div>
                  {address.references && (
                    <div style={{ fontSize: "13px", color: "var(--text-secondary)", overflowWrap: "anywhere" }}>{address.references}</div>
                  )}
                </div>
              </div>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {!address.isDefault && (
                  <button
                    type="button"
                    style={buttonStyle}
                    disabled={busyId !== null}
                    onClick={() => run(address.id, `/orders/customer/addresses/${address.id}/default`, "POST")}
                  >
                    <Star size={15} /> Usar como principal
                  </button>
                )}
                <button
                  type="button"
                  style={{ ...buttonStyle, color: "#d42518" }}
                  disabled={busyId !== null}
                  onClick={() => remove(address)}
                  aria-label={`Borrar ${address.label}`}
                >
                  <Trash2 size={15} /> Borrar
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
