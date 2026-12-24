import React, { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../utils/api";
import { useSocket } from "../context/SocketContext";
import { useLive } from "../hooks/useLive";
import { useNow } from "../hooks/useNow";
import { appAlert, appPrompt } from "./AppDialogs";

interface Unassigned {
  id: number;
  restaurant: { id: number; name: string; phone: string | null };
  total: number;
  readyAt: string;
  waitingMinutes: number;
  alerted: boolean;
}

interface OnTheWay {
  id: number;
  total: number;
  pickedUpAt: string | null;
  minutes: number;
  locationMinutes: number | null;
  paymentMethodString: string | null;
  restaurant: { name: string };
  deliveryDriver: { id: number; name: string; phone: string | null } | null;
}

interface Driver {
  id: number;
  name: string;
  isActive: boolean;
  walletBalance: number;
}

const waitText = (minutes: number) => (minutes < 60 ? `${minutes} min` : minutes < 1440 ? `${Math.floor(minutes / 60)} h` : `${Math.floor(minutes / 1440)} d`);

const askReason = (title: string) =>
  appPrompt(`${title}\nEscribe el motivo (se guarda con el pedido).`, { placeholder: "Ej. el cliente pidió cancelar por teléfono", confirmLabel: "Confirmar" });

// Administrator: ready deliveries nobody took, and orders on the way.
// Every order can be assigned, released or cancelled, so none is left hanging
export const UnassignedDeliveries: React.FC = () => {
  const { socket } = useSocket();
  const [orders, setOrders] = useState<Unassigned[]>([]);
  const [onTheWay, setOnTheWay] = useState<OnTheWay[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [choice, setChoice] = useState<Record<number, string>>({});
  const [alertText, setAlertText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadedAt, setLoadedAt] = useState(() => Date.now());
  // The minutes move on their own
  const passed = Math.max(0, Math.floor((useNow() - loadedAt) / 60000));

  const load = useCallback(() => {
    Promise.all([apiRequest("/delivery/unassigned"), apiRequest("/delivery/in-progress"), apiRequest("/delivery/drivers")])
      .then(([unassigned, progress, list]) => {
        setOrders(unassigned.orders || []);
        setOnTheWay(progress.orders || []);
        // Those with balance first: without it they cannot take an order
        setDrivers((list.drivers || []).filter((d: Driver) => d.isActive).sort((a: Driver, b: Driver) => b.walletBalance - a.walletBalance));
        setError(null);
        setLoaded(true);
        setLoadedAt(Date.now());
      })
      .catch((err: unknown) => setError((err instanceof Error && err.message) || "No se pudo cargar."));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!socket) return;
    const onAlert = (data: { message?: string }) => {
      setAlertText(data?.message || "Hay un pedido sin motorizado.");
      load();
    };
    socket.on("dispatch-alert", onAlert);
    socket.on("delivery-delayed", onAlert);
    return () => {
      socket.off("dispatch-alert", onAlert);
      socket.off("delivery-delayed", onAlert);
    };
  }, [socket, load]);
  useLive({ topics: ["accounts"], events: ["delivery-board-changed", "wallet-changed"] }, load);

  const run = async (path: string, body: Record<string, unknown>) => {
    setBusy(true);
    try {
      const res = await apiRequest(path, { method: "POST", body: JSON.stringify(body) });
      await appAlert(res.message || "Listo.");
      load();
    } catch (err) {
      await appAlert(err instanceof Error ? err.message : "No se pudo completar.");
    } finally {
      setBusy(false);
    }
  };

  const assign = (orderId: number) => {
    const driverId = Number(choice[orderId]);
    if (!driverId) return appAlert("Elige el motorizado.");
    return run(`/delivery/orders/${orderId}/assign`, { driverId });
  };
  const cancel = async (orderId: number) => {
    const reason = await askReason(`Cancelar el pedido #${orderId}`);
    if (reason) await run(`/delivery/orders/${orderId}/cancel`, { reason });
  };
  const release = async (orderId: number) => {
    const reason = await askReason(`Quitar el motorizado del pedido #${orderId}: vuelve a la lista y el motorizado recupera lo que se le descontó`);
    if (reason) await run(`/delivery/orders/${orderId}/release`, { reason });
  };

  return (
    <>
      {error && (
        <div className="adm-note is-bad" role="alert">
          <span>{error}</span>
          <button type="button" className="adm-btn" onClick={load}>Reintentar</button>
        </div>
      )}
      {alertText && (
        <div className="adm-note is-bad" role="alert">
          <span>{alertText}</span>
          <button type="button" className="adm-btn" onClick={() => setAlertText(null)}>Entendido</button>
        </div>
      )}

      <section className="adm-block" data-testid="unassigned-deliveries">
        <div className="adm-block-head">
          <h2>Listos sin motorizado{orders.length > 0 && ` (${orders.length})`}</h2>
        </div>
        {orders.length === 0 ? (
          (loaded || !error) && <p className="adm-empty">{loaded ? "Todos los pedidos listos ya tienen motorizado." : "Cargando..."}</p>
        ) : (
          <ul className="adm-list">
            {orders.map((o) => (
              <li key={o.id} className="adm-row" data-testid={`unassigned-${o.id}`}>
                <div className="adm-row-main">
                  <div className="adm-row-name">
                    #{o.id} de {o.restaurant.name}
                    <span className={`adm-tag ${o.alerted ? "is-bad" : "is-wait"}`}>Espera {waitText(o.waitingMinutes + passed)}</span>
                  </div>
                  <div className="adm-meta">
                    <span>${o.total.toFixed(2)}</span>
                    {o.restaurant.phone && <a href={`tel:${o.restaurant.phone}`}>Local: {o.restaurant.phone}</a>}
                  </div>
                </div>
                <div className="adm-row-end">
                  <select
                    className="input-field"
                    aria-label={`Motorizado para el pedido ${o.id}`}
                    value={choice[o.id] || ""}
                    onChange={(e) => setChoice((prev) => ({ ...prev, [o.id]: e.target.value }))}
                    style={{ maxWidth: "230px" }}
                  >
                    <option value="">Elegir motorizado</option>
                    {drivers.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}, saldo ${d.walletBalance.toFixed(2)}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="adm-btn is-dark" disabled={busy || !choice[o.id]} onClick={() => assign(o.id)}>Asignar</button>
                  <button type="button" className="adm-btn is-danger" disabled={busy} onClick={() => cancel(o.id)}>Cancelar pedido</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="adm-block" data-testid="on-the-way">
        <div className="adm-block-head">
          <h2>En camino{onTheWay.length > 0 && ` (${onTheWay.length})`}</h2>
        </div>
        {onTheWay.length === 0 ? (
          (loaded || !error) && <p className="adm-empty">{loaded ? "No hay pedidos en camino." : "Cargando..."}</p>
        ) : (
          <ul className="adm-list">
            {onTheWay.map((o) => (
              <li key={o.id} className="adm-row" data-testid={`on-the-way-${o.id}`}>
                <div className="adm-row-main">
                  <div className="adm-row-name">
                    #{o.id} de {o.restaurant.name}
                    <span className={`adm-tag ${o.pickedUpAt ? "is-good" : "is-wait"}`}>{o.pickedUpAt ? "Ya retiró" : "Aún no retira"}</span>
                  </div>
                  <div className="adm-meta">
                    <span>{o.deliveryDriver?.name || "Sin motorizado"}</span>
                    {o.deliveryDriver?.phone && <a href={`tel:${o.deliveryDriver.phone}`}>{o.deliveryDriver.phone}</a>}
                    <span>Hace {waitText(o.minutes + passed)}</span>
                    <span>{o.locationMinutes !== null ? `Ubicación de hace ${waitText(o.locationMinutes)}` : "Sin ubicación"}</span>
                  </div>
                </div>
                <div className="adm-row-end">
                  {!o.pickedUpAt && (
                    <button type="button" className="adm-btn" disabled={busy} onClick={() => release(o.id)}>Quitar motorizado</button>
                  )}
                  <button type="button" className="adm-btn is-danger" disabled={busy} onClick={() => cancel(o.id)}>Cancelar pedido</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
};
