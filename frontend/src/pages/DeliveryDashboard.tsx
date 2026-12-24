import { IS_APP } from "../platform/app";
import { appConfirm, appPrompt } from "../components/AppDialogs";
import { EmptyState } from "../components/EmptyState";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useDriverLocation } from "../platform/useDriverLocation";
import { useLive } from "../hooks/useLive";
import { PlatformBankInfo } from "../components/PlatformBankInfo";
import { apiRequest } from "../utils/api";
import { useAuth } from "../context/AuthContext";
import { HelpCircle } from "lucide-react";
import { RouteMap } from "../components/RouteMap";
import { isDeliverySimulationRunning } from "../utils/deliverySimulator";
import { SupportModal } from "../components/SupportModal";
import { ActiveDelivery } from "../components/ActiveDelivery";
import { getDriverMoneyText } from "../utils/orderMoney";
import { hasRoutePoints, type DriverOrder } from "../utils/driverOrder";
import "../styles/driver.css";
import { StarAverage } from "../components/Stars";
import { RateCustomerModal } from "../components/RateCustomerModal";

// Card payments stay off until the payment provider account exists (set VITE_CARD_PAYMENTS=true to turn them on)
const CARD_PAYMENTS_ENABLED = !IS_APP && import.meta.env.VITE_CARD_PAYMENTS === "true";


type Order = DriverOrder;

interface WalletTransaction {
  id: number;
  amount: number;
  type: string;
  description: string;
  createdAt: string;
}

export const DeliveryDashboard: React.FC = () => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<"available" | "active" | "wallet" | "saas_plans">("available");
  
  const [availableOrders, setAvailableOrders] = useState<Order[]>([]);
  const [activeOrders, setActiveOrders] = useState<Order[]>([]);
  
  // Wallet states
  const [walletBalance, setWalletBalance] = useState<number>(0);
  // Solicitudes de recarga del motorizado y sus entregas terminadas
  const [rechargeRequests, setRechargeRequests] = useState<any[]>([]);
  const [deliveryHistory, setDeliveryHistory] = useState<any[]>([]);
  const [reservedBalance, setReservedBalance] = useState<number>(0);
  const [heldAmount, setHeldAmount] = useState<number>(0);
  // Comes from the server, which applies the balance rule set by the administrator
  const [canTakeOrders, setCanTakeOrders] = useState<boolean>(true);
  const [takeBlockedMessage, setTakeBlockedMessage] = useState<string | null>(null);
  const [costPerOrder, setCostPerOrder] = useState<number>(0);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  // Which of the active deliveries is on screen
  const [focusId, setFocusId] = useState<number | null>(null);

  const [loading, setLoading] = useState(true);
  const openedRef = useRef(false);
  const pageRef = useRef<HTMLDivElement>(null);
  const [actionLoading, setActionLoading] = useState<number | null>(null);
  const [showMapForOrder, setShowMapForOrder] = useState<{ [key: number]: boolean }>({});
  const [isSupportOpen, setIsSupportOpen] = useState(false);
  const [supportOrderId, setSupportOrderId] = useState<number | undefined>(undefined);

  // SaaS States
  const [plans, setPlans] = useState<any[]>([]);
  const [selectedCard, setSelectedCard] = useState<any | null>(null);
  const [rechargeMethod, setRechargeMethod] = useState<"CARD" | "TRANSFER">(CARD_PAYMENTS_ENABLED ? "CARD" : "TRANSFER");
  const [paymentReceipt, setPaymentReceipt] = useState<string>("");
  const [payphoneTransactionId, setPayphoneTransactionId] = useState<string>("");
  const [showPayphoneSimulator, setShowPayphoneSimulator] = useState(false);
  const [submittingRecharge, setSubmittingRecharge] = useState(false);

  // Nearest-driver dispatch and ratings
  const [hasRecentLocation, setHasRecentLocation] = useState(true);
  const [myRating, setMyRating] = useState<{ average: number | null; count: number } | null>(null);
  const [rateCustomerOrderId, setRateCustomerOrderId] = useState<number | null>(null);

  const [loadedOrders, setLoadedOrders] = useState(false);
  const gps = useDriverLocation(loadedOrders ? activeOrders.length : null);
  const canLocate = gps.permission === "granted";

  // Share the position every minute so nearby ready orders show up first, even without an active delivery
  useEffect(() => {
    if (!canLocate || !("geolocation" in navigator)) return;
    let stopped = false;
    const send = () =>
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (stopped || isDeliverySimulationRunning()) return;
          apiRequest("/delivery/location", {
            method: "POST",
            body: JSON.stringify({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
          })
            // The orders within reach depend on where the driver is
            .then(() => apiRequest("/delivery/available"))
            .then((res) => {
              if (stopped || !res.success) return;
              setAvailableOrders(res.orders || []);
              setHasRecentLocation(res.hasRecentLocation !== false);
            })
            .catch(() => {});
        },
        () => {},
        { enableHighAccuracy: false, maximumAge: 30000, timeout: 15000 }
      );
    send();
    const timer = window.setInterval(send, 60000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [canLocate]);

  useEffect(() => {
    apiRequest("/ratings/driver/me")
      .then((res) => setMyRating({ average: res.average ?? null, count: res.count ?? 0 }))
      .catch(() => setMyRating(null));
  }, []);

  const handleBuyRecharge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCard) return;

    setSubmittingRecharge(true);
    try {
      const res = await apiRequest("/saas/purchase", {
        method: "POST",
        body: JSON.stringify({
          type: "RECHARGE",
          planName: selectedCard.name,
          amount: selectedCard.amount,
          paymentMethod: rechargeMethod,
          paymentReceipt: rechargeMethod === "TRANSFER" ? paymentReceipt : undefined,
          payphoneTransactionId: rechargeMethod === "CARD" ? payphoneTransactionId : undefined
        })
      });

      if (res.success) {
        alert(res.message || "Compra registrada con éxito.");
        setSelectedCard(null);
        setPaymentReceipt("");
        setPayphoneTransactionId("");
        loadData();
      }
    } catch (err: any) {
      alert(err.message || "Error al procesar la compra");
    } finally {
      setSubmittingRecharge(false);
    }
  };

  // A request waiting for GoEats: only one at a time (the server checks it too)
  const pendingRecharge = rechargeRequests.find((r) => r.status === "PENDING" && r.type !== "PLUS_SUBSCRIPTION");

  const cancelRecharge = async (id: number) => {
    if (!(await appConfirm("¿Cancelar esta solicitud de recarga? GoEats ya no la revisará y podrás enviar otra."))) return;
    try {
      const res = await apiRequest(`/saas/my/${id}/cancel`, { method: "POST" });
      alert(res.message || "Solicitud cancelada.");
      loadData(true);
    } catch (err) {
      alert(err instanceof Error ? err.message : "No se pudo cancelar la solicitud.");
    }
  };

  const loadData = async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      // 1. Load active rate & available orders
      const availRes = await apiRequest("/delivery/available");
      if (availRes.success) {
        setAvailableOrders(availRes.orders || []);
        setHasRecentLocation(availRes.hasRecentLocation !== false);
      }

      // 2. Load active deliveries
      const activeRes = await apiRequest("/delivery/active");
      if (activeRes.success) {
        setActiveOrders(activeRes.orders || []);
        setLoadedOrders(true);
        // With a delivery in progress, the screen opens on it
        if (!openedRef.current && activeRes.orders?.length) setActiveTab("active");
        openedRef.current = true;
      }

      // 3. Load wallet balance & history
      const walletRes = await apiRequest("/delivery/wallet");
      if (walletRes.success) {
        setWalletBalance(walletRes.walletBalance || 0);
        setReservedBalance(walletRes.reservedBalance || 0);
        setHeldAmount(walletRes.heldAmount || 0);
        setCanTakeOrders(walletRes.canTakeOrders !== false);
        setTakeBlockedMessage(walletRes.blockedMessage || null);
        setCostPerOrder(Number(walletRes.costPerOrder) || 0);
        setTransactions(walletRes.transactions || []);
      }

      // 4. Solicitudes de recarga e historial de entregas
      try {
        const [mine, history] = await Promise.all([apiRequest("/saas/my"), apiRequest("/delivery/history")]);
        if (mine.success) setRechargeRequests(mine.orders || []);
        if (history.success) setDeliveryHistory(history.orders || []);
      } catch (histErr) {
        console.error("Error loading driver history:", histErr);
      }

      // 5. Load SaaS plans
      try {
        const plansRes = await apiRequest("/saas/plans");
        if (plansRes.success) {
          setPlans(plansRes.plans || []);
        }
      } catch (plansErr) {
        console.error("Error loading plans:", plansErr);
      }
    } catch (err) {
      console.error("Error loading driver data:", err);
    } finally {
      if (!quiet) setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Tiempo real: pedidos, saldo y recargas se actualizan solos cuando el servidor avisa
  useLive({ topics: ["plans", "rates"], events: ["delivery-board-changed", "wallet-changed", "saas-order-changed"] }, () => loadData(true));

  const handleTakeOrder = async (orderId: number, commission: number) => {
    if (!canTakeOrders && commission > 0) {
      alert(takeBlockedMessage || "No puedes tomar pedidos con tu saldo actual.");
      return;
    }

    if (!(await appConfirm(commission > 0 ? `¿Deseas aceptar este pedido? Se descontarán $${commission.toFixed(2)} de tu saldo.` : "¿Deseas aceptar este pedido? No se descuenta nada de tu saldo."))) return;

    setActionLoading(orderId);
    try {
      let res;
      try {
        res = await apiRequest(`/delivery/take/${orderId}`, { method: "POST", body: JSON.stringify({ shippingToDriver: true }) });
      } catch (err: any) {
        // From the 3rd order on, the driver confirms he can carry one more (engineers, 25 nov)
        if (!/¿Puedes llevar uno más/.test(err?.message || "")) throw err;
        if (!(await appConfirm(err.message, "Sí, puedo"))) return;
        res = await apiRequest(`/delivery/take/${orderId}`, { method: "POST", body: JSON.stringify({ acceptExtra: true, shippingToDriver: true }) });
      }
      if (res.success) {
        await loadData(true);
        setFocusId(orderId);
        setActiveTab("active");
        pageRef.current?.scrollIntoView({ block: "start" });
      }
    } catch (err: any) {
      alert(err.message || "Error al tomar el pedido");
    } finally {
      setActionLoading(null);
    }
  };

  const handleCompleteOrder = async (orderId: number, requiresPin?: boolean, cashToCollect?: number) => {
    let pinToSend: string | undefined = undefined;
    // Cash: the money comes first, then the code (the code closes the order)
    const collectLine = cashToCollect ? `Primero cobra $${cashToCollect.toFixed(2)} en efectivo al cliente.\n` : "";

    if (requiresPin) {
      const enteredPin = await appPrompt(`${collectLine}Escribe el código de entrega de 4 dígitos que te da el cliente.\n(El cliente lo ve en Mis pedidos)`, { numeric: true, maxLength: 4, placeholder: "0000", confirmLabel: "Entregar" });
      if (enteredPin === null) return; // cancelado
      if (!enteredPin.trim()) {
        alert("Debes ingresar el PIN de 4 dígitos proporcionado por el cliente.");
        return;
      }
      pinToSend = enteredPin.trim();
    } else {
      if (!(await appConfirm(`${collectLine}¿Confirmas que has entregado este pedido al cliente?`))) return;
    }

    setActionLoading(orderId);
    try {
      const res = await apiRequest(`/delivery/complete/${orderId}`, {
        method: "POST",
        body: JSON.stringify({ pin: pinToSend }),
      });
      if (res.success) {
        alert("¡Entrega verificada y completada con éxito!");
        setRateCustomerOrderId(orderId);
        loadData();
      }
    } catch (err: any) {
      alert(err.message || "Error al completar la entrega");
    } finally {
      setActionLoading(null);
    }
  };

  const handleAddObservation = async (orderId: number, text: string) => {
    if (!text.trim()) {
      alert("Por favor escribe una observación");
      return false;
    }

    setActionLoading(orderId);
    try {
      const res = await apiRequest(`/delivery/observation/${orderId}`, {
        method: "POST",
        body: JSON.stringify({ observation: text }),
      });
      if (!res.success) return false;
      alert("Observación guardada.");
      loadData(true);
      return true;
    } catch (err) {
      alert(err instanceof Error ? err.message : "Error al guardar observación");
      return false;
    } finally {
      setActionLoading(null);
    }
  };

  // Ultimo envio de ubicacion por pedido: el GPS avisa cada pocos segundos y no hace falta mandar todo
  const lastSentRef = useRef<Record<number, { at: number; lat: number; lng: number }>>({});

  const sharingRef = useRef(false);
  useEffect(() => {
    sharingRef.current = gps.sharing;
  }, [gps.sharing]);

  const handleDriverLocationUpdate = async (orderId: number, lat: number, lng: number) => {
    // Optimistically update active orders in local state for instantaneous UI feedback
    setActiveOrders(prev => prev.map(o => o.id === orderId ? { ...o, driverLat: lat, driverLng: lng } : o));
    // The app already sends it on its own
    if (sharingRef.current) return;
    const last = lastSentRef.current[orderId];
    const now = Date.now();
    if (last) {
      // Metros aproximados entre la ultima posicion enviada y la nueva
      const dLat = (lat - last.lat) * 111320;
      const dLng = (lng - last.lng) * 111320 * Math.cos((lat * Math.PI) / 180);
      const moved = Math.sqrt(dLat * dLat + dLng * dLng);
      if (now - last.at < 15000 && moved < 30) return;
    }
    lastSentRef.current[orderId] = { at: now, lat, lng };
    try {
      await apiRequest("/delivery/location", {
        method: "POST",
        body: JSON.stringify({ orderId, latitude: lat, longitude: lng }),
      });
    } catch (err) {
      // Ignore background GPS sync errors
    }
  };

  // Every customer with a delivery in progress sees the driver, not only the one on screen
  const activeOrdersRef = useRef<Order[]>([]);
  useEffect(() => {
    activeOrdersRef.current = activeOrders;
  }, [activeOrders]);
  const shareLocation = useCallback((lat: number, lng: number) => {
    activeOrdersRef.current.forEach((o) => handleDriverLocationUpdate(o.id, lat, lng));
  }, []);

  // Food already picked up goes first; then the oldest order
  const deliveries = [...activeOrders].sort((a, b) => Number(!!b.pickedUpAt) - Number(!!a.pickedUpAt) || a.id - b.id);
  const current = deliveries.find((o) => o.id === focusId) ?? deliveries[0];

  // The map shares the position; without map points the screen does it
  const watchWithoutMap = activeTab === "active" && !!current && !hasRoutePoints(current);
  useEffect(() => {
    if (!watchWithoutMap || !canLocate || !("geolocation" in navigator)) return;
    const id = navigator.geolocation.watchPosition(
      (pos) => shareLocation(pos.coords.latitude, pos.coords.longitude),
      () => {},
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [watchWithoutMap, canLocate, shareLocation]);

  const day = (value: string) => new Date(value).toLocaleString("es-EC", { dateStyle: "medium", timeStyle: "short" });
  const payName = (method?: string) => (method === "CASH" ? "Efectivo" : method === "TRANSFER" ? "Transferencia" : method === "CARD" ? "Tarjeta" : "Sin dato");
  const delivered = deliveryHistory.filter((o) => o.status === "DELIVERED");
  const earningsOf = (o: any) => Number(o.driverEarnings ?? o.shippingCost ?? 0);
  const openHelp = (orderId?: number) => {
    setSupportOrderId(orderId);
    setIsSupportOpen(true);
  };

  return (
    <div ref={pageRef} className="delivery-page drv-page">
      <header className="drv-head">
        <div>
          <h1>Hola, {user?.name?.split(" ")[0]}</h1>
          {myRating && (
            <div data-testid="driver-rating" className="drv-muted">
              <StarAverage average={myRating.average} count={myRating.count} />
            </div>
          )}
        </div>
        <div className="drv-head-side">
          <button type="button" className={`drv-balance${canTakeOrders ? "" : " is-low"}`} onClick={() => setActiveTab("wallet")}>
            Tu saldo
            <strong>${Math.max(0, walletBalance).toFixed(2)}</strong>
          </button>
          <button type="button" className="drv-icon" onClick={() => openHelp()} aria-label="Necesito ayuda" title="Necesito ayuda">
            <HelpCircle size={22} aria-hidden="true" />
          </button>
        </div>
      </header>

      {(gps.permission === "prompt" || gps.permission === "denied") && (
        <section className="drv-ask" aria-labelledby="gps-title">
          <h2 id="gps-title">Comparte tu ubicación</h2>
          <p>
            GoEats Socios usa tu ubicación para ofrecerte los pedidos cercanos. Con un pedido en curso, el cliente la ve en el mapa,
            también con la pantalla apagada o con otra aplicación abierta. Al entregar se deja de compartir.
          </p>
          {gps.permission === "prompt" ? (
            <button type="button" className="drv-btn is-dark" onClick={gps.ask}>Continuar</button>
          ) : (
            <p><strong>Está bloqueada.</strong> Actívala en Ajustes, Ubicación, y permítela para GoEats Socios. Puedes trabajar sin ella, pero el cliente no te verá en el mapa.</p>
          )}
        </section>
      )}
      {gps.sharing && activeOrders.length > 0 && <p role="status" className="drv-notice">Estás compartiendo tu ubicación. Se apaga al entregar.</p>}

      <div className="scrollable-tabs delivery-tabs seg" style={{ marginBottom: "20px" }}>
        {([
          ["available", `Pedidos (${availableOrders.length})`],
          ["active", `En curso (${activeOrders.length})`],
          ["wallet", "Saldo"],
          ["saas_plans", "Recargar"],
        ] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setActiveTab(id)} className={`seg-btn${activeTab === id ? " is-on" : ""}`} aria-pressed={activeTab === id}>
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="skeleton" style={{ width: "100%", height: "320px", borderRadius: "var(--r-sheet)" }} />
      ) : (
        <>
          {activeTab === "available" && (
            <div className="drv-list">
              {canLocate && !hasRecentLocation && (
                <p role="status" className="drv-notice">
                  Activa la ubicación del teléfono. Los pedidos se ofrecen primero a quien está cerca.
                </p>
              )}
              {!canTakeOrders && (
                <div className="drv-notice" role="status">
                  <p style={{ margin: "0 0 12px" }}>{takeBlockedMessage || "Necesitas saldo para tomar pedidos."}</p>
                  <button type="button" className="drv-btn is-dark" onClick={() => setActiveTab("saas_plans")}>Recargar saldo</button>
                </div>
              )}
              {availableOrders.length === 0 ? (
                <EmptyState title="Todo tranquilo por ahora" message="Cuando haya un pedido listo, aparecerá aquí al instante." />
              ) : (
                availableOrders.map((order) => {
                  const money = order.financialBreakdown;
                  const takeCost = money?.takeCost ?? costPerOrder;
                  // Un pedido que no cuesta nada se puede tomar aunque no haya saldo
                  const canTake = canTakeOrders || takeCost === 0;
                  return (
                    <article key={order.id} className="drv-card" data-testid={`offer-${order.id}`}>
                      <div className="drv-card-top">
                        <div>
                          <h2>{order.restaurant.name}</h2>
                          <p className="drv-muted">
                            Pedido #{order.id}
                            {order.dispatch && order.dispatch.distanceKm !== null && (order.dispatch.distanceKm < 0.1 ? " · estás en el local" : ` · a ${order.dispatch.distanceKm.toFixed(1)} km de ti`)}
                            {order.dispatch?.nearby && !order.dispatch.openToAll && <strong data-testid={`nearby-${order.id}`}> · Pedido cercano</strong>}
                          </p>
                        </div>
                        <div className="drv-earn">
                          <strong>${(money?.driverEarnings ?? order.shippingCost).toFixed(2)}</strong>
                          ganas
                        </div>
                      </div>

                      <dl>
                        <div>
                          <dt>Retiras en</dt>
                          <dd>{order.restaurant.address || "Dirección no registrada"}</dd>
                        </div>
                        <div>
                          <dt>Entregas en</dt>
                          <dd>{order.deliveryAddress}</dd>
                        </div>
                        {money && (
                          <div>
                            <dt>Pagas en el local</dt>
                            <dd>${money.providerPay.toFixed(2)}</dd>
                          </div>
                        )}
                        {money && (
                          <div>
                            <dt>Cobras al cliente</dt>
                            <dd>${money.collectFromCustomer.toFixed(2)}</dd>
                          </div>
                        )}
                      </dl>
                      {money && <p data-testid="money-available" className="drv-muted">{getDriverMoneyText(money)}</p>}
                      {order.comments && <p className="drv-reference" style={{ margin: 0 }}>Nota del cliente: {order.comments}</p>}

                      <button type="button" className="drv-main" onClick={() => handleTakeOrder(order.id, takeCost)} disabled={actionLoading === order.id || !canTake}>
                        {actionLoading === order.id ? "Tomando..." : canTake ? "Tomar pedido" : "Sin saldo para tomarlo"}
                      </button>
                      <p className="drv-muted" style={{ textAlign: "center" }}>
                        {takeCost > 0 ? `Se descuentan $${takeCost.toFixed(2)} de tu saldo` : "No se descuenta nada de tu saldo"}
                      </p>

                      {hasRoutePoints(order) && (
                        <button type="button" className="drv-btn" aria-expanded={!!showMapForOrder[order.id]} onClick={() => setShowMapForOrder((prev) => ({ ...prev, [order.id]: !prev[order.id] }))}>
                          {showMapForOrder[order.id] ? "Ocultar mapa" : "Ver ruta en el mapa"}
                        </button>
                      )}
                      {hasRoutePoints(order) && showMapForOrder[order.id] && (
                        <RouteMap
                          orderId={order.id}
                          restaurantName={order.restaurant.name}
                          restaurantAddress={order.restaurant.address}
                          restaurantLat={order.restaurant.mapLatitude}
                          restaurantLng={order.restaurant.mapLongitude}
                          deliveryAddress={order.deliveryAddress}
                          customerName={order.customerName}
                          deliveryLat={order.deliveryLat}
                          deliveryLng={order.deliveryLng}
                          driverName={user?.name}
                          status={order.status}
                          height="300px"
                        />
                      )}
                    </article>
                  );
                })
              )}
            </div>
          )}

          {activeTab === "active" && (
            !current ? (
              <EmptyState
                title="Sin entregas en curso"
                message="Toma un pedido y aquí te guiamos paso a paso."
                action={<button type="button" className="drv-btn is-dark" onClick={() => setActiveTab("available")}>Ver pedidos</button>}
              />
            ) : (
              <>
                {deliveries.length > 1 && (
                  <div className="drv-switch" role="group" aria-label="Tus entregas">
                    {deliveries.map((o) => (
                      <button key={o.id} type="button" className="drv-pick" aria-pressed={o.id === current.id} onClick={() => setFocusId(o.id)}>
                        #{o.id} · {o.pickedUpAt ? `entregar a ${o.customerName.split(" ")[0]}` : `retirar en ${o.restaurant.name}`}
                      </button>
                    ))}
                  </div>
                )}
                <ActiveDelivery
                  key={current.id}
                  order={current}
                  driverName={user?.name}
                  busy={actionLoading === current.id}
                  watchGps={canLocate}
                  onLocation={shareLocation}
                  onComplete={() => handleCompleteOrder(current.id, current.requiresPin, current.financialBreakdown?.collectFromCustomer)}
                  onChanged={(message) => {
                    alert(message);
                    loadData(true);
                    pageRef.current?.scrollIntoView({ block: "start" }); // the next step starts at the top
                  }}
                  onSaveNote={(text) => handleAddObservation(current.id, text)}
                  onHelp={() => openHelp(current.id)}
                />
              </>
            )
          )}

          {activeTab === "wallet" && (
            <div className="drv-panels">
              <section className="drv-panel">
                <h3>Tu saldo</h3>
                <p className={`drv-total${canTakeOrders ? "" : " is-low"}`}>${Math.max(0, walletBalance).toFixed(2)}</p>
                <p>
                  {canTakeOrders ? "Puedes tomar pedidos." : takeBlockedMessage || "Necesitas saldo para tomar pedidos."}
                </p>
                {walletBalance < 0 && (
                  <p className="drv-notice">
                    Tienes ${Math.abs(walletBalance).toFixed(2)} pendientes con GoEats de antes. Recarga para cubrirlos y volver a tomar pedidos.
                  </p>
                )}
                {heldAmount > 0 && (
                  <p data-testid="held-amount" className="drv-notice">
                    ${heldAmount.toFixed(2)} de entregas sin código esperan la revisión de GoEats.
                  </p>
                )}
                {reservedBalance > 0 && (
                  <p className="drv-notice">
                    ${reservedBalance.toFixed(2)} de tu saldo están apartados para la parte de GoEats del efectivo que vas a cobrar.
                  </p>
                )}
                <button type="button" className="drv-main" onClick={() => setActiveTab("saas_plans")}>Recargar saldo</button>
                <p style={{ marginTop: "16px" }}>
                  Cada pedido que tomas descuenta ${costPerOrder.toFixed(2)}. El envío te lo paga el cliente al recibir y es todo tuyo. Los pedidos Plus no descuentan nada: el envío te lo paga GoEats y se suma a tu saldo al entregar.
                </p>
              </section>

              <section className="drv-panel">
                <h3>Mis entregas</h3>
                {deliveryHistory.length === 0 ? (
                  <EmptyState title="Aún no hay entregas" message="Aquí verás cada pedido que entregues." />
                ) : (
                  <>
                    <p>
                      {delivered.length} {delivered.length === 1 ? "entregada" : "entregadas"}. Ganaste ${delivered.reduce((sum, o) => sum + earningsOf(o), 0).toFixed(2)} (de tus últimos 50 pedidos).
                    </p>
                    <ul className="drv-rows">
                      {deliveryHistory.map((o) => (
                        <li key={o.id}>
                          <div>
                            #{o.id} · {o.restaurant?.name}
                            <small>{day(o.updatedAt)} · {payName(o.paymentMethodString)}</small>
                          </div>
                          {o.status === "DELIVERED" ? (
                            <span className="drv-amount is-plus">+${earningsOf(o).toFixed(2)}</span>
                          ) : (
                            <span className="is-side">Cancelado</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </section>

              <section className="drv-panel">
                <h3>Movimientos del saldo</h3>
                {transactions.length === 0 ? (
                  <p>Todavía no hay movimientos.</p>
                ) : (
                  <ul className="drv-rows">
                    {transactions.map((tx) => (
                      <li key={tx.id}>
                        <div>
                          {tx.description}
                          <small>{day(tx.createdAt)}</small>
                        </div>
                        <span className={`drv-amount${tx.amount > 0 ? " is-plus" : ""}`}>
                          {tx.amount > 0 ? "+" : "-"}${Math.abs(tx.amount).toFixed(2)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}

          {activeTab === "saas_plans" && (
            <div className="drv-panels">
              <section className="drv-panel">
                <h3>Recargar saldo</h3>
                {pendingRecharge && (
                  <div role="status" className="drv-notice" style={{ marginBottom: "16px" }}>
                    <strong>Tu recarga de ${Number(pendingRecharge.amount || 0).toFixed(2)} está en revisión.</strong> La enviaste el {day(pendingRecharge.createdAt)}. Cuando GoEats la apruebe podrás enviar otra.{" "}
                    <button type="button" className="drv-link" onClick={() => cancelRecharge(pendingRecharge.id)}>Cancelar solicitud</button>
                  </div>
                )}
                <p>Elige cuánto quieres recargar.</p>
                <div className="drv-amounts">
                  {plans.filter((p) => p.type === "RECHARGE").map((card) => (
                    <button key={`${card.name}-${card.amount}`} type="button" className="drv-pick" aria-pressed={selectedCard?.name === card.name && selectedCard?.amount === card.amount} onClick={() => setSelectedCard(card)}>
                      <strong>${card.amount.toFixed(2)}</strong>
                      <span>{card.name}</span>
                    </button>
                  ))}
                </div>
              </section>

              {selectedCard && (
                <form className="drv-pay" onSubmit={handleBuyRecharge}>
                  {selectedCard.description && <p className="drv-muted">{selectedCard.description}</p>}
                  <div className="drv-go" role="group" aria-label="Forma de pago">
                    <button
                      type="button"
                      className="drv-pick"
                      style={{ flex: 1 }}
                      aria-pressed={rechargeMethod === "TRANSFER"}
                      onClick={() => {
                        setRechargeMethod("TRANSFER");
                        setPayphoneTransactionId("");
                      }}
                    >
                      Transferencia
                    </button>
                    <button
                      type="button"
                      className="drv-pick"
                      style={{ flex: 1 }}
                      aria-pressed={rechargeMethod === "CARD"}
                      disabled={!CARD_PAYMENTS_ENABLED}
                      onClick={() => {
                        setRechargeMethod("CARD");
                        setPaymentReceipt("");
                        setPayphoneTransactionId("");
                      }}
                    >
                      {CARD_PAYMENTS_ENABLED ? "Tarjeta" : "Tarjeta (pronto)"}
                    </button>
                  </div>

                  {rechargeMethod === "CARD" && (
                    payphoneTransactionId ? (
                      <p className="drv-notice">Pago recibido. Transacción: {payphoneTransactionId}</p>
                    ) : (
                      <button type="button" className="drv-btn is-dark" onClick={() => setShowPayphoneSimulator(true)}>
                        Pagar con tarjeta (Payphone)
                      </button>
                    )
                  )}

                  {rechargeMethod === "TRANSFER" && (
                    <>
                      <PlatformBankInfo />
                      <div className="input-group" style={{ marginBottom: 0 }}>
                        <label htmlFor="drv-receipt">Foto del comprobante</label>
                        <input
                          id="drv-receipt"
                          type="file"
                          accept="image/*"
                          required
                          className="input-field"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              const reader = new FileReader();
                              reader.onloadend = () => {
                                setPaymentReceipt(reader.result as string);
                              };
                              reader.readAsDataURL(file);
                            }
                          }}
                        />
                      </div>
                    </>
                  )}

                  <button
                    type="submit"
                    className="drv-main"
                    disabled={submittingRecharge || (rechargeMethod === "TRANSFER" && !!pendingRecharge) || (rechargeMethod === "CARD" && !payphoneTransactionId) || (rechargeMethod === "TRANSFER" && !paymentReceipt)}
                  >
                    {submittingRecharge ? "Enviando..." : rechargeMethod === "TRANSFER" && pendingRecharge ? "Ya tienes una en revisión" : `Recargar $${selectedCard.amount.toFixed(2)}`}
                  </button>
                </form>
              )}

              <section className="drv-panel">
                <h3>Mis solicitudes</h3>
                {rechargeRequests.length === 0 ? (
                  <p>Todavía no has pedido recargas.</p>
                ) : (
                  <ul className="drv-rows">
                    {rechargeRequests.slice(0, 20).map((r) => (
                      <li key={r.id}>
                        <div>
                          {r.planName || "Recarga"} · ${Number(r.amount || 0).toFixed(2)}
                          <small>{day(r.createdAt)} · {payName(r.paymentMethod)}</small>
                        </div>
                        <div className="is-side">
                          {r.status === "APPROVED" ? <span style={{ color: "var(--success)" }}>Aprobada</span> : r.status === "REJECTED" ? <span style={{ color: "var(--brand-red)" }}>Rechazada</span> : r.status === "CANCELLED" ? "Cancelada por ti" : "En revisión"}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}
        </>
      )}

      {/* Payphone Simulator Modal */}
      {!IS_APP && showPayphoneSimulator && selectedCard && (
        <div className="global-modal-overlay">
          <div className="global-modal-card" style={{ maxWidth: "380px", padding: "25px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "20px", borderBottom: "1px solid var(--border-light)", paddingBottom: "10px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <div style={{ width: "24px", height: "24px", borderRadius: "50%", backgroundColor: "var(--brand-orange)", color: "var(--surface)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "13px", fontWeight: 600 }}>P</div>
                <h3 style={{ fontSize: "1.1rem", fontWeight: 600, margin: 0, color: "var(--brand-orange)" }}>Payphone: demostración, sin cobro real</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPayphoneSimulator(false)}
                style={{ background: "none", border: "none", color: "var(--text-secondary)", fontSize: "1.2rem", cursor: "pointer" }}
              >
                &times;
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginBottom: "8px" }}>
                Estás realizando un pago de recarga por <strong>${selectedCard.amount.toFixed(2)}</strong> a favor de GoEats SaaS.
              </div>

              <div className="input-group">
                <label style={{ fontSize: "13px" }}>Número de Tarjeta</label>
                <input type="text" className="input-field" placeholder="4111 1111 1111 1111" defaultValue="4111 1111 1111 1111" />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                <div className="input-group">
                  <label style={{ fontSize: "13px" }}>Fecha Vencimiento</label>
                  <input type="text" className="input-field" placeholder="12/28" defaultValue="12/28" />
                </div>
                <div className="input-group">
                  <label style={{ fontSize: "13px" }}>CVV</label>
                  <input type="password" className="input-field" placeholder="123" defaultValue="123" />
                </div>
              </div>

              <button
                type="button"
                className="glow-btn"
                onClick={() => {
                  const simulatedId = `PAY-${Math.random().toString(36).substring(2, 11).toUpperCase()}`;
                  setPayphoneTransactionId(simulatedId);
                  setShowPayphoneSimulator(false);
                }}
                style={{ width: "100%", padding: "12px", backgroundColor: "var(--brand-orange)", borderColor: "var(--brand-orange)", marginTop: "10px" }}
              >
                Confirmar Pago de Recarga
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Support & Help Center Modal */}
      {rateCustomerOrderId !== null && (
        <RateCustomerModal orderId={rateCustomerOrderId} onClose={() => setRateCustomerOrderId(null)} />
      )}

      <SupportModal
        isOpen={isSupportOpen}
        onClose={() => {
          setIsSupportOpen(false);
          setSupportOrderId(undefined);
        }}
        defaultRole="MOTORIZADO"
        orderId={supportOrderId}
      />
    </div>
  );
};
