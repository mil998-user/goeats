import React, { useEffect, useState } from "react";
import { apiRequest } from "../utils/api";

interface Incident {
  id: number;
  type: "PASS" | "CANCEL" | "NO_SHOW" | "NO_CODE" | "ADMIN";
  reason: string;
  createdAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
  // Money of the driver waiting for this decision
  heldAmount: number;
  driver: { id: number; name: string; phone: string | null };
  order: {
    id: number;
    status: string;
    total: number;
    paymentMethodString: string | null;
    paymentStatus: string;
    customerName: string;
    restaurant: { id: number; name: string };
  };
}

const typeLabel: Record<Incident["type"], string> = {
  PASS: "Pasó el pedido",
  CANCEL: "Canceló el pedido",
  NO_SHOW: "El cliente no salió",
  NO_CODE: "Entregó sin código",
  ADMIN: "Liberado por GoEats",
};

const paymentLabel = (method: string | null) =>
  method === "CASH" || !method ? "Efectivo" : method === "TRANSFER" ? "Transferencia" : "En línea";

// Administrator: what drivers reported (pass, cancel, customer without code or not coming out)
export const DeliveryIncidentsPanel: React.FC<{ onReviewed?: () => void }> = ({ onReviewed }) => {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);

  // Bumped to reload the list after a review
  const [reloadKey, setReloadKey] = useState(0);

  // State is only set after the server answers; whoever asks for a reload sets "loading"
  useEffect(() => {
    let cancelled = false;
    apiRequest(`/delivery/incidents${showAll ? "?all=true" : ""}`)
      .then((res) => {
        if (cancelled) return;
        setIncidents(res.incidents || []);
        setError(null);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "No se pudieron cargar las incidencias.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showAll, reloadKey]);

  const review = async (id: number, decision?: "PAY" | "NO_PAY") => {
    setBusyId(id);
    setError(null);
    try {
      await apiRequest(`/delivery/incidents/${id}/review`, {
        method: "POST",
        body: JSON.stringify({ note: notes[id] || "", decision }),
      });
      setReloadKey((key) => key + 1);
      onReviewed?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo marcar como revisada.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="adm-block" data-testid="delivery-incidents">
      <div className="adm-block-head">
        <div>
          <h2>Incidencias</h2>
          <p>Pedidos que un motorizado pasó, canceló, entregó sin código o no pudo entregar.</p>
        </div>
        <label className="adm-check">
          <input type="checkbox" checked={showAll} onChange={(e) => { setLoading(true); setShowAll(e.target.checked); }} />
          Ver también las revisadas
        </label>
      </div>

      {error && (
        <div className="adm-note is-bad" role="alert">
          <span>{error}</span>
          <button type="button" className="adm-btn" onClick={() => { setLoading(true); setReloadKey((key) => key + 1); }}>Reintentar</button>
        </div>
      )}

      {loading ? (
        <p className="adm-empty">Cargando...</p>
      ) : incidents.length === 0 ? (
        !error && <p className="adm-empty">{showAll ? "Todavía no hay incidencias." : "No hay incidencias por revisar."}</p>
      ) : (
        <ul className="adm-list">
          {incidents.map((incident) => (
            <li key={incident.id} className="adm-row">
              <div className="adm-row-main">
                <div className="adm-row-name">
                  {typeLabel[incident.type] || incident.type}: pedido #{incident.order.id}
                  {incident.reviewedAt && <span className="adm-tag is-good">Revisada</span>}
                  {incident.order.paymentStatus === "REFUND_PENDING" && <span className="adm-tag is-bad">Devolución pendiente al cliente</span>}
                </div>
                <p style={{ margin: "4px 0 0", fontSize: "15px", overflowWrap: "anywhere" }}>{incident.reason}</p>
                <div className="adm-meta">
                  <span>Motorizado: {incident.driver.name}</span>
                  {incident.driver.phone && <a href={`tel:${incident.driver.phone}`}>{incident.driver.phone}</a>}
                  <span>Local: {incident.order.restaurant.name}</span>
                  <span>Cliente: {incident.order.customerName}</span>
                  <span>${incident.order.total.toFixed(2)}, {paymentLabel(incident.order.paymentMethodString).toLowerCase()}</span>
                  <span>{new Date(incident.createdAt).toLocaleString("es-EC", { dateStyle: "medium", timeStyle: "short" })}</span>
                </div>
                {incident.type === "NO_SHOW" && !incident.reviewedAt && (
                  <p className="adm-meta">El valor lo juntan y lo sortean los motorizados.</p>
                )}
                {incident.reviewedAt && incident.reviewNote && <p className="adm-meta">Nota: {incident.reviewNote}</p>}
              </div>
              {!incident.reviewedAt && (
                <div className="adm-row-end">
                  <input
                    type="text"
                    className="input-field"
                    aria-label={`Nota de revisión del pedido ${incident.order.id}`}
                    placeholder="Nota (opcional)"
                    maxLength={500}
                    value={notes[incident.id] || ""}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [incident.id]: e.target.value }))}
                    style={{ width: "200px" }}
                  />
                  {incident.heldAmount > 0 ? (
                    <>
                      <button type="button" className="adm-btn is-dark" disabled={busyId !== null} onClick={() => review(incident.id, "PAY")}>
                        Pagar ${incident.heldAmount.toFixed(2)} al motorizado
                      </button>
                      <button type="button" className="adm-btn" disabled={busyId !== null} onClick={() => review(incident.id, "NO_PAY")}>No pagar</button>
                    </>
                  ) : (
                    <button type="button" className="adm-btn" disabled={busyId !== null} onClick={() => review(incident.id)}>
                      {busyId === incident.id ? "Guardando..." : incident.type === "NO_SHOW" ? "Ya lo resolvieron" : "Marcar revisada"}
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
