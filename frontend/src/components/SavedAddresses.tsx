import { appConfirm } from "./AppDialogs";
import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { apiRequest } from "../utils/api";
import { useAuth } from "../context/AuthContext";
import { getAddressReference, MAX_SAVED_ADDRESSES, type SavedAddress } from "../utils/addresses";
import { PlaceIcon } from "./checkout/PlaceIcon";
import "../styles/checkout.css";

// Customer's saved delivery places. The default one is used when ordering
export const SavedAddresses: React.FC = () => {
  const { updateUser } = useAuth();
  const navigate = useNavigate();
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
    if (!(await appConfirm(`¿Borrar la ubicación "${address.label}"?`, "Borrar"))) return;
    run(address.id, `/orders/customer/addresses/${address.id}`, "DELETE");
  };

  return (
    <section className="ck-mine" data-testid="saved-addresses">
      <div className="ck-mine-head">
        <div>
          <h3 className="ck-sub">Mis ubicaciones</h3>
          <p className="ck-hint">{addresses.length >= MAX_SAVED_ADDRESSES ? `Ya tienes ${MAX_SAVED_ADDRESSES}, el máximo. Borra una para agregar otra.` : `Guarda hasta ${MAX_SAVED_ADDRESSES} y elige una al pedir.`}</p>
        </div>
        {!loading && addresses.length < MAX_SAVED_ADDRESSES && (
          <Link to="/customer/location-setup?new=1"><Plus size={18} aria-hidden="true" /> Agregar ubicación</Link>
        )}
      </div>

      {error && <p className="ck-error" role="alert">{error}</p>}
      {loading ? (
        <p className="ck-hint">Cargando ubicaciones...</p>
      ) : addresses.length === 0 ? (
        !error && <p className="ck-hint">Todavía no tienes ubicaciones guardadas.</p>
      ) : (
        <ul className="ck-places">
          {addresses.map((address) => {
            const reference = getAddressReference(address);
            return (
              <li key={address.id} className="ck-place">
                <div className="ck-place-main">
                  <PlaceIcon label={address.label} />
                  <span>
                    <strong>{address.label}{address.isDefault && <em className="ck-tag" style={{ fontStyle: "normal" }}>Principal</em>}</strong>
                    <span>{address.address}</span>
                    {reference && <small>{reference}</small>}
                    {address.latitude == null && <small className="ck-warn">Falta marcarla en el mapa</small>}
                    {!address.isDefault && (
                      <button type="button" className="ck-add" disabled={busyId !== null} onClick={() => run(address.id, `/orders/customer/addresses/${address.id}/default`, "POST")}>Usar como principal</button>
                    )}
                  </span>
                </div>
                <button type="button" className="ck-icon-btn" disabled={busyId !== null} onClick={() => navigate(`/customer/location-setup?edit=${address.id}`)} aria-label={`Cambiar ${address.label}`}><Pencil size={17} aria-hidden="true" /></button>
                <button type="button" className="ck-icon-btn" disabled={busyId !== null} onClick={() => remove(address)} aria-label={`Borrar ${address.label}`}><Trash2 size={17} aria-hidden="true" /></button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
