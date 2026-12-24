import { showQuantity } from "../utils/quantity";
import { describeChoices } from "../utils/dishOptions";
import React, { useEffect, useRef, useState } from "react";
import { BrandLoader } from "../components/BrandLoader";
import { usePrinting } from "../context/usePrinting";
import { useSocket } from "../context/SocketContext";
import { apiRequest } from "../utils/api";
import { ArrowLeft, BellRing, Check, History } from "lucide-react";
import { splitTakeAway } from "../utils/takeAway";
import { tableName, type GroupedTable } from "../utils/tableName";
import { KitchenHistory } from "../components/KitchenHistory";
import { estimateMinutes } from "../utils/kitchenTime";
import "../styles/restaurant.css";
import "../styles/admin.css";

interface OrderItem {
  id: number;
  orderId: number;
  quantity: number;
  comments: string | null;
  choices?: string | null;
  forTable?: string | null; // joined tables: which one asked for it
  status: "PENDING" | "PREPARING" | "READY" | "SERVED";
  createdAt: string;
  variant: {
    name: string;
    menuItem: {
      name: string;
    };
  };
  order: {
    id: number;
    type: "DINE_IN" | "TAKEOUT" | "DELIVERY";
    customerName: string;
    comments: string | null;
    createdAt: string;
    table: GroupedTable | null;
  };
}

// Approximate kitchen time: same rule as the customer tracking (utils/kitchenTime.ts)

const SERVICE_LABEL: Record<OrderItem["order"]["type"], string> = {
  DINE_IN: "Para servir",
  TAKEOUT: "Para llevar",
  DELIVERY: "Domicilio",
};

// A kitchen that works with printed tickets has nothing to do on this screen
export const Kitchen: React.FC = () => {
  const { info, usesTickets } = usePrinting();
  if (!info) return <BrandLoader />;
  if (!usesTickets) return <KitchenScreen />;
  return (
    <div className="adm">
      <header className="adm-head">
        <div>
          <h1>Cocina con comandas</h1>
          <p>Este local trabaja con comandas impresas. Los pedidos salen en la impresora, no en esta pantalla. El dueño puede cambiarlo en Ajustes, Cocina.</p>
        </div>
      </header>
    </div>
  );
};

const KitchenScreen: React.FC = () => {
  const { socket, isConnected } = useSocket();
  const [items, setItems] = useState<OrderItem[]>([]);
  const [staleOrders, setStaleOrders] = useState(0);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"live" | "history">("live");
  const [callingWaiterOrderId, setCallingWaiterOrderId] = useState<number | null>(null);
  const [calledSuccessMap, setCalledSuccessMap] = useState<Record<number, boolean>>({});
  // Orders and dishes being saved, so a second tap does nothing
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const busyRef = useRef(new Set<string>());
  // The last dish marked ready can go back for a few seconds
  const [undo, setUndo] = useState<{ text: string; items: OrderItem[] } | null>(null);
  const undoTimer = useRef<number | undefined>(undefined);
  // Clock for the countdowns
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  const handleCallWaiter = async (orderId: number) => {
    try {
      setCallingWaiterOrderId(orderId);
      await apiRequest(`/kitchen/orders/${orderId}/call-waiter`, { method: "POST" });
      setCalledSuccessMap(prev => ({ ...prev, [orderId]: true }));
      setTimeout(() => {
        setCalledSuccessMap(prev => ({ ...prev, [orderId]: false }));
      }, 4000);
    } catch (error: any) {
      alert(error.message || "Error al llamar al mesero");
    } finally {
      setCallingWaiterOrderId(null);
    }
  };

  // Short beep for new orders using the web audio API
  const playAlert = () => {
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const oscillator = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();
      oscillator.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(587.33, audioCtx.currentTime);
      gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime);
      oscillator.start();
      oscillator.stop(audioCtx.currentTime + 0.15);
      setTimeout(() => {
        const osc2 = audioCtx.createOscillator();
        const gain2 = audioCtx.createGain();
        osc2.connect(gain2);
        gain2.connect(audioCtx.destination);
        osc2.type = "sine";
        osc2.frequency.setValueAtTime(880, audioCtx.currentTime);
        gain2.gain.setValueAtTime(0.1, audioCtx.currentTime);
        osc2.start();
        osc2.stop(audioCtx.currentTime + 0.25);
      }, 180);
    } catch {
      console.log("Audio alert blocked or unsupported");
    }
  };

  const fetchItems = async () => {
    try {
      const data = await apiRequest("/kitchen/pending");
      setItems(data.items);
      setStaleOrders(Number(data.staleOrders) || 0);
      setNow(Date.now());
    } catch (error) {
      console.error("Error fetching kitchen items:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchItems();
  }, []);

  useEffect(() => {
    if (!socket) return;
    const handleNewOrder = () => {
      playAlert();
      fetchItems();
    };
    const handleItemStatusUpdated = () => fetchItems();

    socket.on("new-order", handleNewOrder);
    // Platos sumados a una cuenta que ya estaba en cocina (QR de la mesa, mesero o cliente)
    socket.on("kitchen-items-added", handleNewOrder);
    socket.on("kitchen-item-status-updated", handleItemStatusUpdated);
    socket.on("order-status-updated", handleItemStatusUpdated);
    // An order moved to another table, or tables joined or separated
    socket.on("order-table-changed", handleItemStatusUpdated);
    socket.on("tables-updated", handleItemStatusUpdated);
    // When the connection comes back (signal, phone unlocked) the data is asked again
    socket.on("connect", handleItemStatusUpdated);
    return () => {
      socket.off("new-order", handleNewOrder);
      socket.off("kitchen-items-added", handleNewOrder);
      socket.off("kitchen-item-status-updated", handleItemStatusUpdated);
      socket.off("order-status-updated", handleItemStatusUpdated);
      socket.off("order-table-changed", handleItemStatusUpdated);
      socket.off("tables-updated", handleItemStatusUpdated);
      socket.off("connect", handleItemStatusUpdated);
    };
  }, [socket]);

  const setMany = async (list: OrderItem[], status: "PENDING" | "READY" | "SERVED", undoText?: string) => {
    const done: number[] = [];
    try {
      // One by one: each change can move the whole order, so they don't go at the same time
      for (const item of list) {
        await apiRequest(`/kitchen/items/${item.id}/status`, { method: "PUT", body: JSON.stringify({ status }) });
        done.push(item.id);
      }
    } catch (error) {
      alert((error instanceof Error && error.message) || "No se pudo guardar. Revisa la conexión.");
    }
    setItems((prev) => prev.map((item) => (done.includes(item.id) ? { ...item, status } : item)));
    window.clearTimeout(undoTimer.current);
    setUndo(undoText && done.length ? { text: undoText, items: list.filter((i) => done.includes(i.id)) } : null);
    if (undoText) undoTimer.current = window.setTimeout(() => setUndo(null), 10000);
  };

  const change = async (key: string, list: OrderItem[], status: "PENDING" | "READY" | "SERVED", undoText?: string) => {
    if (busyRef.current.has(key)) return;
    busyRef.current.add(key);
    setBusy(new Set(busyRef.current));
    await setMany(list, status, undoText);
    busyRef.current.delete(key);
    setBusy(new Set(busyRef.current));
  };

  // One card per order
  const ordersMap = new Map<number, { order: OrderItem["order"]; items: OrderItem[] }>();
  items.filter((item) => item.status !== "SERVED").forEach((item) => {
    if (!ordersMap.has(item.orderId)) ordersMap.set(item.orderId, { order: item.order, items: [] });
    ordersMap.get(item.orderId)!.items.push(item);
  });

  const groups = Array.from(ordersMap.values()).map((group) => {
    const pending = group.items.filter((i) => i.status === "PENDING" || i.status === "PREPARING");
    // The clock starts with the oldest dish still to make: dishes added later to a table start their own time
    const startedAt = pending.length
      ? Math.min(...pending.map((i) => new Date(i.createdAt || group.order.createdAt).getTime()))
      : new Date(group.order.createdAt).getTime();
    // Dishes of that same round, finished or not: marking one ready must not make the rest look later
    const round = group.items.filter((i) => new Date(i.createdAt || group.order.createdAt).getTime() >= startedAt - 60000);
    const estimate = estimateMinutes(round.reduce((sum, i) => sum + i.quantity, 0));
    return { ...group, pending, left: Math.ceil((startedAt + estimate * 60000 - now) / 60000) };
  });
  // The most urgent first
  const toMake = groups.filter((g) => g.pending.length > 0).sort((a, b) => a.left - b.left);
  const ready = groups.filter((g) => g.pending.length === 0).sort((a, b) => b.order.id - a.order.id);
  const late = toMake.filter((g) => g.left < 0).length;

  const nameOf = (order: OrderItem["order"]) => (order.type === "DINE_IN" && order.table ? tableName(order.table) : order.customerName);
  const timeOf = (minutes: number) => (minutes >= 120 ? `${Math.floor(minutes / 60)} h` : `${minutes} min`);

  const callButton = (order: OrderItem["order"]) =>
    order.type === "DINE_IN" && (
      <button type="button" className="rst-btn" onClick={() => handleCallWaiter(order.id)} disabled={callingWaiterOrderId === order.id}>
        <BellRing size={20} aria-hidden="true" />
        {callingWaiterOrderId === order.id ? "Llamando…" : calledSuccessMap[order.id] ? "Mesero avisado" : "Llamar al mesero"}
      </button>
    );

  return (
    <div className="kit">
      <header className="kit-head">
        <div>
          <h1>{view === "history" ? "Historial de cocina" : "Cocina"}</h1>
          <p>
            {view === "live" && (
              <>
                <strong>{toMake.length} por preparar</strong>
                {late > 0 && <strong className="kit-late">{late === 1 ? "1 atrasado" : `${late} atrasados`}</strong>}
              </>
            )}
            {!isConnected && <strong className="kit-late">Sin conexión: los pedidos nuevos no están llegando</strong>}
          </p>
        </div>
        <button type="button" className="rst-btn" onClick={() => setView(view === "live" ? "history" : "live")}>
          {view === "live" ? <><History size={20} aria-hidden="true" /> Historial</> : <><ArrowLeft size={20} aria-hidden="true" /> Volver a los pedidos</>}
        </button>
      </header>

      {view === "live" && staleOrders > 0 && (
        <p role="status" className="rst-note">
          {staleOrders === 1 ? "1 pedido de hace más de 12 horas no se muestra aquí." : `${staleOrders} pedidos de hace más de 12 horas no se muestran aquí.`} La caja debe cobrarlos o cancelarlos en Pedidos.
        </p>
      )}

      {view === "history" ? (
        <KitchenHistory />
      ) : loading ? (
        <div className="kit-empty"><BrandLoader label="Cargando la cocina..." /></div>
      ) : (
        <div className={`kit-board ${ready.length ? "" : "is-single"}`}>
          <section aria-label={`Por preparar: ${toMake.length}`} className="kit-todo">
            {toMake.length === 0 && (
              <div className="kit-empty">
                <h2>Nada por preparar</h2>
                <p>Los pedidos nuevos aparecen aquí solos, con un sonido.</p>
              </div>
            )}
            {toMake.map(({ order, items: dishes, pending, left }) => (
              <article key={order.id} className={`kit-card ${left < 0 ? "is-late" : left <= 3 ? "is-soon" : ""}`} aria-label={`Pedido ${order.id}, ${SERVICE_LABEL[order.type]}, ${nameOf(order)}`}>
                <header>
                  <div>
                    <h2>{nameOf(order)}</h2>
                    <span>{SERVICE_LABEL[order.type]} · #{order.id}</span>
                  </div>
                  <p className="kit-time">
                    <strong>{timeOf(Math.max(Math.abs(left), left < 0 ? 1 : 0) || 1)}</strong>
                    {left < 0 ? "tarde" : "quedan"}
                  </p>
                </header>

                {order.comments && <p className="kit-note">{order.comments}</p>}

                <ul>
                  {dishes.map((item) => {
                    const { takeAway, note } = splitTakeAway(item.comments);
                    const isReady = item.status === "READY";
                    return (
                      <li key={item.id} className={isReady ? "is-ready" : ""}>
                        <span className="kit-qty">{showQuantity(item.quantity)}</span>
                        <div>
                          <strong>{item.variant.menuItem.name}</strong>
                          <span>{item.variant.name}</span>
                          {item.choices && <p className="kit-choices">{describeChoices(item.choices)}</p>}
                          {item.forTable && <em>Mesa {item.forTable}</em>}
                          {takeAway && order.type === "DINE_IN" && <em>Para llevar</em>}
                          {note && <p className="kit-note">{note}</p>}
                        </div>
                        {isReady && order.type === "DINE_IN" ? (
                          <button type="button" className="rst-btn" disabled={busy.has(`i${item.id}`)} onClick={() => change(`i${item.id}`, [item], "SERVED")}>Servido</button>
                        ) : isReady ? (
                          <Check size={30} aria-label="Listo" />
                        ) : (
                          <button
                            type="button"
                            className="kit-check"
                            aria-label={`Listo: ${showQuantity(item.quantity)} ${item.variant.menuItem.name}`}
                            disabled={busy.has(`i${item.id}`) || busy.has(`o${order.id}`)}
                            onClick={() => change(`i${item.id}`, [item], "READY", `${item.variant.menuItem.name} de ${nameOf(order)}: listo`)}
                          >
                            <Check size={30} aria-hidden="true" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>

                <footer>
                  <button type="button" className="rst-btn is-dark" disabled={busy.has(`o${order.id}`)} onClick={() => change(`o${order.id}`, pending, "READY", `${nameOf(order)}: todo listo`)}>
                    {busy.has(`o${order.id}`) ? "Guardando…" : "Todo listo"}
                  </button>
                  {callButton(order)}
                </footer>
              </article>
            ))}
          </section>

          {ready.length > 0 && (
            <section aria-label={`Listos: ${ready.length}`} className="kit-ready">
              <h2>Listos <span>{ready.length}</span></h2>
              <ul>
                {ready.map(({ order, items: dishes }) => (
                  <li key={order.id}>
                    <strong>{nameOf(order)}</strong>
                    <span>#{order.id} · {dishes.map((i) => `${showQuantity(i.quantity)} ${i.variant.menuItem.name}`).join(", ")}</span>
                    {order.type === "DELIVERY" ? (
                      <span>Esperando al motorizado</span>
                    ) : (
                      <div>
                        <button type="button" className="rst-btn" disabled={busy.has(`o${order.id}`)} onClick={() => change(`o${order.id}`, dishes, "SERVED")}>
                          {order.type === "TAKEOUT" ? "Entregado" : "Servido"}
                        </button>
                        {callButton(order)}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      <div role="status">
        {undo && (
          <div className="kit-undo">
            <span>{undo.text}</span>
            <button type="button" onClick={() => change("undo", undo.items, "PENDING")}>Deshacer</button>
          </div>
        )}
      </div>
    </div>
  );
};
