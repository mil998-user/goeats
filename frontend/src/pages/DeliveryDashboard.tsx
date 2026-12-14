import { appConfirm, appPrompt } from "../components/AppDialogs";
import { EmptyState } from "../components/EmptyState";
import React, { useEffect, useRef, useState } from "react";
import { useSocket } from "../context/SocketContext";
import { PlatformBankInfo } from "../components/PlatformBankInfo";
import { apiRequest } from "../utils/api";
import { useAuth } from "../context/AuthContext";
import {
  Truck,
  Wallet,
  Clock,
  MapPin,
  AlertTriangle,
  CheckCircle,
  FileText,
  RefreshCw,
  HelpCircle,
  Ticket,
  Map,
  ShoppingCart,
  DollarSign,
  Gift,
  CreditCard,
  Building2
} from "lucide-react";
import { RouteMap } from "../components/RouteMap";
import { isDeliverySimulationRunning } from "../utils/deliverySimulator";
import { SupportModal } from "../components/SupportModal";
import { DriverOrderActions } from "../components/DriverOrderActions";
import { StarAverage } from "../components/Stars";
import { RateCustomerModal } from "../components/RateCustomerModal";

// Card payments stay off until the payment provider account exists (set VITE_CARD_PAYMENTS=true to turn them on)
const CARD_PAYMENTS_ENABLED = import.meta.env.VITE_CARD_PAYMENTS === "true";


interface Order {
  id: number;
  customerName: string;
  deliveryAddress: string;
  deliveryPhone?: string;
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  driverLat?: number | null;
  driverLng?: number | null;
  shippingCost: number;
  total: number;
  comments: string | null;
  status: string;
  deliveryObservation: string | null;
  paymentMethodString?: string;
  requiresPin?: boolean;
  pickedUpAt?: string | null;
  financialBreakdown?: {
    foodSubtotal: number;
    commissionPct: number;
    appCommissionFromProvider: number;
    providerPayAmount: number;
    prepaid?: boolean;
    driverBonus: number;
    driverEarnings: number;
    tip?: number;
    customerTotal: number;
  };
  dispatch?: {
    distanceKm: number | null;
    nearby: boolean;
    openToAll: boolean;
  };
  restaurant: {
    id: number;
    name: string;
    address: string | null;
    phone: string | null;
    mapLatitude?: number | null;
    mapLongitude?: number | null;
    deliveryCommissionPercentage?: number;
  };
  items: Array<{
    id: number;
    quantity: number;
    price: number;
    variant: {
      name: string;
      menuItem: {
        name: string;
      };
    };
  }>;
}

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
  const { socket } = useSocket();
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
  const [deliveryRate, setDeliveryRate] = useState<any>(null);

  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<number | null>(null);
  const [observationText, setObservationText] = useState<{ [key: number]: string }>({});
  const [showObsInput, setShowObsInput] = useState<{ [key: number]: boolean }>({});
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

  // Share the position every minute so nearby ready orders show up first, even without an active delivery
  useEffect(() => {
    if (!("geolocation" in navigator)) return;
    let stopped = false;
    const send = () =>
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (stopped || isDeliverySimulationRunning()) return;
          apiRequest("/delivery/location", {
            method: "POST",
            body: JSON.stringify({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
          })
            .then(() => setHasRecentLocation(true))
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
  }, []);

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
        setDeliveryRate(availRes.rate);
        setHasRecentLocation(availRes.hasRecentLocation !== false);
      }

      // 2. Load active deliveries
      const activeRes = await apiRequest("/delivery/active");
      if (activeRes.success) {
        setActiveOrders(activeRes.orders || []);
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
  useEffect(() => {
    let timer: number | undefined;
    const refresh = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => loadData(true), 400);
    };
    const onVisible = () => {
      if (!document.hidden) refresh();
    };
    const events = ["delivery-board-changed", "wallet-changed", "saas-order-changed", "connect"];
    events.forEach((name) => socket?.on(name, refresh));
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(timer);
      events.forEach((name) => socket?.off(name, refresh));
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [socket]);

  // Los pedidos disponibles se revisan solos, sin tener que pulsar actualizar
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      apiRequest("/delivery/available")
        .then((res) => {
          if (!res.success) return;
          setAvailableOrders(res.orders || []);
          setHasRecentLocation(res.hasRecentLocation !== false);
        })
        .catch(() => undefined);
    }, 15000);
    return () => window.clearInterval(timer);
  }, []);

  const handleTakeOrder = async (orderId: number, commission: number) => {
    if (!canTakeOrders) {
      alert(takeBlockedMessage || "No puedes tomar pedidos con tu saldo actual.");
      return;
    }

    if (!(await appConfirm(`¿Deseas aceptar este pedido? Se descontarán $${commission.toFixed(2)} de comisión.`))) return;

    setActionLoading(orderId);
    try {
      let res;
      try {
        res = await apiRequest(`/delivery/take/${orderId}`, { method: "POST" });
      } catch (err: any) {
        // From the 3rd order on, the driver confirms he can carry one more (engineers, 25 nov)
        if (!/¿Puedes llevar uno más/.test(err?.message || "")) throw err;
        if (!(await appConfirm(err.message, "Sí, puedo"))) return;
        res = await apiRequest(`/delivery/take/${orderId}`, { method: "POST", body: JSON.stringify({ acceptExtra: true }) });
      }
      if (res.success) {
        alert("¡Pedido tomado con éxito!");
        loadData();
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

  const handleAddObservation = async (orderId: number) => {
    const text = observationText[orderId];
    if (!text || !text.trim()) {
      alert("Por favor escribe una observación");
      return;
    }

    setActionLoading(orderId);
    try {
      const res = await apiRequest(`/delivery/observation/${orderId}`, {
        method: "POST",
        body: JSON.stringify({ observation: text }),
      });
      if (res.success) {
        alert("Observación registrada correctamente.");
        setShowObsInput(prev => ({ ...prev, [orderId]: false }));
        loadData();
      }
    } catch (err: any) {
      alert(err.message || "Error al guardar observación");
    } finally {
      setActionLoading(null);
    }
  };

  // Ultimo envio de ubicacion por pedido: el GPS avisa cada pocos segundos y no hace falta mandar todo
  const lastSentRef = useRef<Record<number, { at: number; lat: number; lng: number }>>({});

  const handleDriverLocationUpdate = async (orderId: number, lat: number, lng: number) => {
    // Optimistically update active orders in local state for instantaneous UI feedback
    setActiveOrders(prev => prev.map(o => o.id === orderId ? { ...o, driverLat: lat, driverLng: lng } : o));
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

  const commissionCost = deliveryRate?.costPerOrder || 0.50;

  return (
    <div className="delivery-page" style={{ padding: "30px", maxWidth: "1200px", margin: "0 auto", background: "var(--bg-primary)" }}>
      {/* Header */}
      <div style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: "30px",
        flexWrap: "wrap",
        gap: "15px"
      }}>
        <div>
          <h1 style={{ fontSize: "24px", color: "var(--text-primary)", fontWeight: 600 }}>Panel de Motorizado</h1>
          <p style={{ color: "var(--text-secondary)", fontSize: "14px" }}>
            Hola, <strong style={{ color: "var(--text-primary)" }}>{user?.name}</strong>. Gestiona tus entregas y billetera virtual.
          </p>
          {myRating && (
            <div data-testid="driver-rating" style={{ marginTop: "4px" }}>
              Tu calificación: <StarAverage average={myRating.average} count={myRating.count} />
            </div>
          )}
        </div>
        <div style={{ display: "flex", gap: "12px", alignItems: "center", flexWrap: "wrap" }}>
          {/* Virtual Wallet Quick Display */}
          <div style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            backgroundColor: "var(--brand-cream-soft)",
            border: "1px solid var(--border-light)",
            padding: "8px 16px",
            borderRadius: "var(--radius-md)"
          }}>
            <Wallet size={18} color="#d42518" />
            <div>
              <div style={{ fontSize: "12px", color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.06em" }}>Tu saldo</div>
              <div style={{ fontSize: "18px", fontWeight: 600, whiteSpace: "nowrap", color: canTakeOrders ? "var(--brand-black)" : "var(--brand-red)" }}>
                ${Math.max(0, walletBalance).toFixed(2)}
              </div>
            </div>
          </div>

          <button
            onClick={() => {
              setSupportOrderId(undefined);
              setIsSupportOpen(true);
            }}
            style={{
              padding: "8px 16px",
              borderRadius: "var(--radius-md)",
              backgroundColor: "var(--brand-red)",
              border: "none",
              color: "var(--brand-white)",
              fontWeight: 600,
              fontSize: "13px",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "6px"
            }}
            title="Línea de emergencia y ayuda para motorizados"
          >
            <HelpCircle size={16} />
            Necesito ayuda
          </button>

          <button
            onClick={() => loadData()}
            style={{
              padding: "10px",
              borderRadius: "var(--radius-md)",
              backgroundColor: "var(--bg-secondary)",
              border: "1px solid var(--border-light)",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center"
            }}
          >
            <RefreshCw size={16} />
          </button>
        </div>
      </div>

      {/* Tabs Selector */}
      <div className="scrollable-tabs delivery-tabs seg" style={{ marginBottom: "24px" }}>
        {[
          { id: "available", label: `Pedidos (${availableOrders.length})`, icon: Clock },
          { id: "active", label: `Mis Entregas (${activeOrders.length})`, icon: Truck },
          { id: "wallet", label: "Billetera", icon: Wallet },
          { id: "saas_plans", label: "Recargar", icon: Ticket }
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id as any)}
              className={`seg-btn${activeTab === t.id ? " is-on" : ""}`}
              aria-pressed={activeTab === t.id}
            >
              <Icon size={16} />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {loading ? (
        <div style={{ display: "flex", justifyContent: "center", padding: "50px" }}>
          <div className="skeleton" style={{ width: "100%", height: "200px", borderRadius: "var(--radius-lg)" }} />
        </div>
      ) : (
        <div>
          {/* Tab 1: Available Orders */}
          {activeTab === "available" && (
            <div>
              {!hasRecentLocation && (
                <p role="status" style={{ padding: "12px 14px", border: "1px solid var(--border-light)", borderRadius: "var(--radius-md)", fontSize: "14px", marginBottom: "16px" }}>
                  Activa la ubicación del teléfono: los pedidos cercanos se ofrecen primero a los motorizados que están cerca.
                </p>
              )}
              {availableOrders.length === 0 ? (
                <EmptyState
                  title="Todo tranquilo por ahora"
                  message="No hay pedidos disponibles. Los nuevos pedidos listos aparecerán aquí al instante."
                />
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "20px" }}>
                  {availableOrders.map((order) => (
                    <div key={order.id} className="delivery-order-card" style={{
                      backgroundColor: "var(--bg-secondary)",
                      borderRadius: "var(--radius-lg)",
                      border: "1px solid var(--border-light)",
                      padding: "24px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "20px"
                    }}>
                      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "10px", borderBottom: "1px solid var(--border-light)", paddingBottom: "15px" }}>
                        <div>
                          <span style={{ fontSize: "13px", color: "var(--text-muted)", textTransform: "uppercase" }}>Pedido</span>
                          <h3 style={{ fontSize: "18px", color: "var(--text-primary)" }}>#{order.id} - {order.restaurant.name}</h3>
                          {order.dispatch && (
                            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "4px", fontSize: "13px" }}>
                              {order.dispatch.distanceKm !== null && (
                                <span>A {order.dispatch.distanceKm.toFixed(1)} km del local</span>
                              )}
                              {order.dispatch.nearby && !order.dispatch.openToAll && (
                                <span data-testid={`nearby-${order.id}`} style={{ fontWeight: 600, color: "var(--success)" }}>Pedido cercano</span>
                              )}
                            </div>
                          )}
                        </div>
                        <div style={{ textAlign: "right" }}>
                          <span style={{ fontSize: "13px", color: "var(--text-muted)", textTransform: "uppercase" }}>Ganancia Conductor</span>
                          <div style={{ fontSize: "20px", fontWeight: 600, color: "var(--success)" }}>
                            +${(order.financialBreakdown
                              ? order.financialBreakdown.driverEarnings + (order.financialBreakdown.tip || 0)
                              : order.shippingCost
                            ).toFixed(2)}
                          </div>
                          {(order.financialBreakdown?.tip || 0) > 0 && (
                            <div style={{ fontSize: "13px", color: "var(--text-secondary)" }}>
                              Incluye propina de ${order.financialBreakdown!.tip!.toFixed(2)}
                            </div>
                          )}
                        </div>
                      </div>
                      {order.financialBreakdown?.prepaid && (
                        <p data-testid="prepaid-available" style={{ margin: "10px 0 0", padding: "10px 12px", borderRadius: "8px", background: "var(--ink-block)", color: "var(--surface)", fontSize: "14px", fontWeight: 500 }}>
                          Ya está pagado: no pagas nada en el local ni le cobras al cliente.
                        </p>
                      )}

                      {/* Map Toggle Button */}
                      <div>
                        <button
                          type="button"
                          onClick={() => setShowMapForOrder(prev => ({ ...prev, [order.id]: !prev[order.id] }))}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "8px",
                            backgroundColor: showMapForOrder[order.id] ? "rgba(30, 143, 78, 0.15)" : "var(--bg-tertiary)",
                            color: showMapForOrder[order.id] ? "#1e8f4e" : "var(--text-secondary)",
                            border: "1px solid var(--border-light)",
                            padding: "7px 16px",
                            borderRadius: "var(--r-ctl)",
                            fontSize: "13px",
                            fontWeight: 600,
                            cursor: "pointer",
                            transition: "all 0.2s ease"
                          }}
                        >
                          <span><Map size={15} aria-hidden="true" /> {showMapForOrder[order.id] ? "Ocultar Mapa" : "Ver Ruta en Mapa"}</span>
                        </button>
                      </div>

                      {/* Content Grid (Square Map if open + Details) */}
                      <div style={{
                        display: "grid",
                        gridTemplateColumns: showMapForOrder[order.id] ? "repeat(auto-fit, minmax(min(320px, 100%), 1fr))" : "repeat(auto-fit, minmax(min(280px, 100%), 1fr))",
                        gap: "24px",
                        alignItems: "start"
                      }}>
                        {showMapForOrder[order.id] && (
                          <div style={{ width: "100%", maxWidth: "460px", margin: "0 auto" }}>
                            <RouteMap
                              orderId={order.id}
                              restaurantName={order.restaurant.name}
                              restaurantAddress={order.restaurant.address}
                              restaurantLat={order.restaurant.mapLatitude || -3.9965}
                              restaurantLng={order.restaurant.mapLongitude || -79.2030}
                              deliveryAddress={order.deliveryAddress}
                              customerName={order.customerName}
                              deliveryLat={order.deliveryLat || -3.99313}
                              deliveryLng={order.deliveryLng || -79.20422}
                              driverName={user?.name}
                              status={order.status}
                              height="360px"
                            />
                          </div>
                        )}

                        <div>
                          <h4 style={{ fontSize: "13px", color: "var(--text-muted)", textTransform: "uppercase", marginBottom: "12px" }}>Puntos de Ruta</h4>
                          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                            <div style={{ display: "flex", gap: "10px", alignItems: "flex-start" }}>
                              <MapPin size={16} color="var(--accent-secondary)" style={{ marginTop: "2px", flexShrink: 0 }} />
                              <div>
                                <strong style={{ fontSize: "13px", color: "var(--text-muted)" }}>Origen (Restaurante):</strong>
                                <div style={{ fontSize: "14px" }}>{order.restaurant.address || "Dirección no registrada"}</div>
                                {order.restaurant.phone && (
                                  <div style={{ fontSize: "13px", color: "var(--text-secondary)" }}>Tlf: {order.restaurant.phone}</div>
                                )}
                              </div>
                            </div>
                            <div style={{ display: "flex", gap: "10px", alignItems: "flex-start" }}>
                              <MapPin size={16} color="var(--accent-primary)" style={{ marginTop: "2px", flexShrink: 0 }} />
                              <div>
                                <strong style={{ fontSize: "13px", color: "var(--text-muted)" }}>Destino (Cliente):</strong>
                                <div style={{ fontSize: "14px" }}>{order.deliveryAddress}</div>
                                {/* El telefono del cliente aparece cuando tomas el pedido */}
                                <div style={{ fontSize: "13px", color: "var(--text-secondary)" }}>{order.customerName}</div>
                              </div>
                            </div>
                          </div>
                        </div>

                        <div>
                          <h4 style={{ fontSize: "13px", color: "var(--text-muted)", textTransform: "uppercase", marginBottom: "12px" }}>Detalle del Cobro</h4>
                          <div style={{ display: "flex", flexDirection: "column", gap: "8px", fontSize: "13px", color: "var(--text-secondary)" }}>
                            <div style={{ display: "flex", justifyContent: "space-between" }}>
                              <span>{(order.paymentMethodString || "CASH") === "CASH" ? "Total del pedido (lo cobras al cliente):" : "Total del pedido (ya pagado en línea):"}</span>
                              <span>${order.total.toFixed(2)}</span>
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between" }}>
                              <span>Envío (incluido en el total):</span>
                              <span style={{ color: "var(--success)", fontWeight: 600 }}>${order.shippingCost.toFixed(2)}</span>
                            </div>
                            <div style={{
                              display: "flex",
                              justifyContent: "space-between",
                              fontWeight: 600,
                              borderTop: "1px dashed var(--border-light)",
                              paddingTop: "6px",
                              color: "var(--text-primary)",
                              marginTop: "4px"
                            }}>
                              <span>Comisión por tomar el pedido:</span>
                              <span style={{ color: "var(--accent-primary)" }}>-${commissionCost.toFixed(2)}</span>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        borderTop: "1px solid var(--border-light)",
                        paddingTop: "15px",
                        flexWrap: "wrap",
                        gap: "10px"
                      }}>
                        <div style={{ fontSize: "13px", color: "var(--text-secondary)" }}>
                          {order.comments && <span><strong>Obs:</strong> {order.comments}</span>}
                        </div>
                        {!canTakeOrders && (
                          <div style={{ flexBasis: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap", padding: "12px 14px", borderRadius: "var(--radius-md)", border: "1px solid var(--brand-black)", backgroundColor: "var(--surface-warm)", color: "var(--text-primary)", fontSize: "14px" }}>
                            <span>{takeBlockedMessage || "Necesitas saldo para tomar pedidos."}</span>
                            <button
                              type="button"
                              onClick={() => setActiveTab("saas_plans")}
                              style={{ padding: "10px 20px", minHeight: "44px", borderRadius: "var(--radius-md)", backgroundColor: "var(--ink-block)", color: "var(--surface)", border: "none", fontWeight: 600, cursor: "pointer" }}
                            >
                              Recargar saldo
                            </button>
                          </div>
                        )}
                        <button
                          onClick={() => handleTakeOrder(order.id, commissionCost)}
                          disabled={actionLoading === order.id || !canTakeOrders}
                          title={canTakeOrders ? undefined : takeBlockedMessage || undefined}
                          style={{
                            padding: "10px 24px",
                            borderRadius: "var(--radius-md)",
                            backgroundColor: canTakeOrders ? "var(--text-primary)" : "var(--border-light)",
                            color: canTakeOrders ? "var(--bg-primary)" : "var(--text-muted)",
                            border: "none",
                            fontWeight: 600,
                            cursor: canTakeOrders ? "pointer" : "not-allowed",
                            transition: "all var(--transition-fast)"
                          }}
                        >
                          {actionLoading === order.id ? "Aceptando..." : !canTakeOrders ? "Sin saldo para tomar pedidos" : "Aceptar y Descontar Comisión"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Active Deliveries */}
          {activeTab === "active" && (
            <div>
              {activeOrders.length === 0 ? (
                <EmptyState
                  title="Sin entregas en curso"
                  message='Toma un pedido desde la pestaña "Pedidos" para empezar.'
                />
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "20px" }}>
                  {activeOrders.map((order) => (
                    <div key={order.id} className="delivery-order-card" style={{
                      backgroundColor: "var(--bg-secondary)",
                      borderRadius: "var(--radius-lg)",
                      border: "1px solid var(--border-light)",
                      padding: "24px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "20px"
                    }}>
                      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "10px", borderBottom: "1px solid var(--border-light)", paddingBottom: "15px" }}>
                        <div>
                          <span style={{
                            fontSize: "13px",
                            backgroundColor: "var(--brand-cream-mid)",
                            color: "var(--text-primary)",
                            padding: "3px 8px",
                            borderRadius: "var(--r-tag)",
                            fontWeight: 600,
                            marginRight: "10px"
                          }}>
                            EN RUTA
                          </span>
                          <h3 style={{ fontSize: "18px", color: "var(--text-primary)", display: "inline-block" }}>
                            #{order.id} - {order.restaurant.name}
                          </h3>
                        </div>
                        <div style={{ fontSize: "18px", fontWeight: 600, color: "var(--success)" }}>
                          Envío: +${order.shippingCost.toFixed(2)}
                        </div>
                      </div>

                      {/* 2-Column Responsive Grid (Square Map + Details) */}
                      <div style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(min(320px, 100%), 1fr))",
                        gap: "24px",
                        alignItems: "start"
                      }}>
                        {/* Column 1: Square Map */}
                        <div style={{ width: "100%", maxWidth: "480px", margin: "0 auto" }}>
                          <RouteMap
                            orderId={order.id}
                            restaurantName={order.restaurant.name}
                            restaurantAddress={order.restaurant.address}
                            restaurantLat={order.restaurant.mapLatitude || -3.9965}
                            restaurantLng={order.restaurant.mapLongitude || -79.2030}
                            deliveryAddress={order.deliveryAddress}
                            customerName={order.customerName}
                            deliveryLat={order.deliveryLat || -3.99313}
                            deliveryLng={order.deliveryLng || -79.20422}
                            driverLat={order.driverLat}
                            driverLng={order.driverLng}
                            driverName={user?.name}
                            status={order.status}
                            isDriverView={true}
                            onDriverLocationUpdate={(lat, lng) => handleDriverLocationUpdate(order.id, lat, lng)}
                            height="380px"
                          />
                        </div>

                        {/* Column 2: Details & Financials */}
                        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
                          <div>
                            <h4 style={{ fontSize: "13px", color: "var(--text-muted)", textTransform: "uppercase", marginBottom: "12px" }}>Direcciones de Entrega</h4>
                            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                              <div style={{ display: "flex", gap: "8px" }}>
                                <MapPin size={16} color="var(--accent-secondary)" style={{ flexShrink: 0, marginTop: "2px" }} />
                                <div>
                                  <strong style={{ fontSize: "13px", color: "var(--text-muted)" }}>Retiro en local:</strong>
                                  <div style={{ fontSize: "14px" }}>{order.restaurant.address}</div>
                                  {order.restaurant.phone && (
                                    <a href={`tel:${order.restaurant.phone}`} style={{ fontSize: "13px", color: "var(--accent-secondary)", textDecoration: "underline", display: "inline-block", marginTop: "3px" }}>
                                      Llamar local: {order.restaurant.phone}
                                    </a>
                                  )}
                                </div>
                              </div>
                              <div style={{ display: "flex", gap: "8px" }}>
                                <MapPin size={16} color="var(--accent-primary)" style={{ flexShrink: 0, marginTop: "2px" }} />
                                <div>
                                  <strong style={{ fontSize: "13px", color: "var(--text-muted)" }}>Entrega final:</strong>
                                  <div style={{ fontSize: "14px" }}>{order.deliveryAddress}</div>
                                  <div style={{ fontSize: "14px", fontWeight: 600 }}>{order.customerName}</div>
                                  <a href={`tel:${order.deliveryPhone}`} style={{ fontSize: "13px", color: "var(--accent-primary)", textDecoration: "underline", display: "inline-block", marginTop: "3px" }}>
                                    Llamar cliente: {order.deliveryPhone}
                                  </a>
                                </div>
                              </div>
                            </div>
                          </div>

                          <div>
                            <h4 style={{ fontSize: "13px", color: "var(--text-muted)", textTransform: "uppercase", marginBottom: "12px" }}>Productos del Pedido</h4>
                            <div style={{ display: "flex", flexDirection: "column", gap: "6px", fontSize: "13px" }}>
                              {order.items.map((it) => (
                                <div key={it.id} style={{ display: "flex", justifyContent: "space-between" }}>
                                  <span><ShoppingCart size={14} aria-hidden="true" /> {it.quantity}x {it.variant.menuItem.name} ({it.variant.name})</span>
                                  <span>${(it.price * it.quantity).toFixed(2)}</span>
                                </div>
                              ))}
                            </div>
                          </div>

                            {/* Panel estilo Zaymi */}
                            {order.financialBreakdown?.prepaid && (
                              <div data-testid="prepaid-note" style={{ marginTop: "14px", padding: "14px", borderRadius: "var(--radius-md)", background: "var(--ink-block)", color: "var(--surface)", fontSize: "15px", lineHeight: 1.45 }}>
                                <strong>Ya está pagado.</strong> No pagues nada en el local y no le cobres al cliente. Al entregar, GoEats te suma ${order.financialBreakdown.driverEarnings.toFixed(2)}
                                {(order.financialBreakdown.tip || 0) > 0 ? ` más $${order.financialBreakdown.tip!.toFixed(2)} de propina` : ""} a tu saldo.
                              </div>
                            )}
                            {order.financialBreakdown && !order.financialBreakdown.prepaid && (
                              <div style={{
                                marginTop: "14px",
                                padding: "14px",
                                backgroundColor: "var(--surface-warm)",
                                border: "1px solid var(--border-light)",
                                borderRadius: "var(--radius-md)",
                                display: "flex",
                                flexDirection: "column",
                                gap: "8px",
                              }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                  <span style={{ fontSize: "15px", fontWeight: 600, color: "var(--text-primary)" }}><DollarSign size={15} aria-hidden="true" /> Pagas en el local:</span>
                                  <span style={{ fontSize: "20px", fontWeight: 600, color: "var(--text-primary)" }}>
                                    ${order.financialBreakdown.providerPayAmount.toFixed(2)}
                                  </span>
                                </div>
                                <p style={{ fontSize: "13px", color: "var(--text-secondary)", margin: 0, lineHeight: 1.4 }}>
                                  La comida cuesta ${order.financialBreakdown.foodSubtotal.toFixed(2)}. El local te cobra ${order.financialBreakdown.appCommissionFromProvider.toFixed(2)} menos ({order.financialBreakdown.commissionPct}%), que es la comisión de GoEats.
                                </p>

                                <div style={{ fontSize: "13px", color: "var(--text-primary)", marginTop: "4px" }}>
                                  <Gift size={14} aria-hidden="true" /> GoEats te paga <strong>${order.financialBreakdown.driverBonus.toFixed(2)} extra</strong> por este pedido. Cobra al cliente exactamente lo que marca abajo.
                                </div>

                                <div style={{
                                  borderTop: "1px dashed var(--border-light)",
                                  paddingTop: "6px",
                                  marginTop: "4px",
                                  display: "flex",
                                  justifyContent: "space-between",
                                  fontSize: "13px",
                                  fontWeight: 600,
                                  color: "var(--text-primary)"
                                }}>
                                  <span>Ganas por esta entrega:</span>
                                  <span style={{ color: "var(--text-primary)", fontSize: "15px" }}>${order.financialBreakdown.driverEarnings.toFixed(2)}</span>
                                </div>
                                {(order.financialBreakdown.tip || 0) > 0 && (
                                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", color: "var(--text-primary)" }}>
                                    <span>Propina del cliente (es toda tuya):</span>
                                    <span style={{ color: "var(--text-primary)" }}>+${order.financialBreakdown.tip!.toFixed(2)}</span>
                                  </div>
                                )}

                                <div style={{
                                  backgroundColor: "var(--ink-block)",
                                  padding: "12px 14px",
                                  borderRadius: "6px",
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  marginTop: "4px"
                                }}>
                                  <span style={{ fontSize: "15px", fontWeight: 600, color: "#ffffff" }}>Cobras al cliente:</span>
                                  <span style={{ fontSize: "20px", fontWeight: 600, color: "#ffffff" }}>
                                    ${(order.financialBreakdown.customerTotal + (order.paymentMethodString === "CASH" ? order.financialBreakdown.tip || 0 : 0)).toFixed(2)}
                                  </span>
                                </div>
                              </div>
                            )}

                            {order.deliveryObservation && (
                              <div style={{
                                marginTop: "12px",
                                padding: "10px",
                                backgroundColor: "rgba(241, 196, 15, 0.05)",
                                border: "1px solid rgba(241, 196, 15, 0.2)",
                                borderRadius: "var(--radius-sm)",
                                fontSize: "13px",
                                color: "var(--text-primary)"
                              }}>
                                <strong>Observación guardada:</strong> {order.deliveryObservation}
                              </div>
                            )}
                          </div>
                        </div>

                      {/* Observations form / completion */}
                      <div style={{
                        borderTop: "1px solid var(--border-light)",
                        paddingTop: "20px",
                        display: "flex",
                        flexDirection: "column",
                        gap: "15px"
                      }}>
                        {showObsInput[order.id] ? (
                          <div style={{ display: "flex", gap: "10px" }}>
                            <input
                              type="text"
                              className="input-field"
                              placeholder="Escribe la novedad o novedad del envío..."
                              value={observationText[order.id] || ""}
                              onChange={(e) => setObservationText(prev => ({ ...prev, [order.id]: e.target.value }))}
                            />
                            <button
                              onClick={() => handleAddObservation(order.id)}
                              className="glow-btn"
                              style={{ padding: "10px 20px" }}
                              disabled={actionLoading === order.id}
                            >
                              Guardar
                            </button>
                            <button
                              onClick={() => setShowObsInput(prev => ({ ...prev, [order.id]: false }))}
                              className="secondary-btn"
                              style={{ padding: "10px" }}
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                            <div style={{ display: "flex", gap: "12px", alignItems: "center", flexWrap: "wrap" }}>
                              <button
                                onClick={() => setShowObsInput(prev => ({ ...prev, [order.id]: true }))}
                                style={{
                                  background: "transparent",
                                  border: "none",
                                  color: "var(--text-secondary)",
                                  textDecoration: "underline",
                                  cursor: "pointer",
                                  fontSize: "13px",
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "4px"
                                }}
                              >
                                <FileText size={14} />
                                Añadir Observación
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setSupportOrderId(order.id);
                                  setIsSupportOpen(true);
                                }}
                                style={{
                                  background: "color-mix(in srgb, var(--brand-red) 8%, transparent)",
                                  border: "1px solid color-mix(in srgb, var(--brand-red) 25%, transparent)",
                                  borderRadius: "6px",
                                  padding: "6px 12px",
                                  color: "var(--brand-red)",
                                  cursor: "pointer",
                                  fontSize: "13px",
                                  fontWeight: 500,
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "4px"
                                }}
                                title="Reportar retraso en cocina, cliente no responde o avería"
                              >
                                <HelpCircle size={14} />
                                Incidencia en Ruta
                              </button>
                            </div>
                          </div>
                        )}
                        {!showObsInput[order.id] && (
                          <DriverOrderActions
                            orderId={order.id}
                            pickedUpAt={order.pickedUpAt}
                            requiresPin={order.requiresPin}
                            busy={actionLoading === order.id}
                            onComplete={() => handleCompleteOrder(
                              order.id,
                              order.requiresPin,
                              order.financialBreakdown && !order.financialBreakdown.prepaid && order.paymentMethodString === "CASH"
                                ? order.financialBreakdown.customerTotal + (order.financialBreakdown.tip || 0)
                                : undefined
                            )}
                            onChanged={(message) => {
                              alert(message);
                              loadData();
                            }}
                          />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Wallet */}
          {activeTab === "wallet" && (
            <div className="mobile-column-stack" style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: "30px", alignItems: "start", flexWrap: "wrap" }}>
              {/* Wallet Info Card */}
              <div style={{
                backgroundColor: "var(--bg-secondary)",
                borderRadius: "var(--radius-lg)",
                border: "1px solid var(--border-light)",
                padding: "24px",
                textAlign: "center"
              }}>
                <Wallet size={40} style={{ color: canTakeOrders ? "var(--success)" : "var(--accent-primary)", marginBottom: "15px" }} />
                <h3 style={{ fontSize: "16px", color: "var(--text-secondary)", textTransform: "uppercase" }}>
                  Tu saldo
                </h3>
                <div style={{
                  fontSize: "36px",
                  fontWeight: 600,
                  margin: "10px 0",
                  color: canTakeOrders ? "var(--success)" : "var(--brand-red)"
                }}>
                  ${Math.max(0, walletBalance).toFixed(2)}
                </div>
                {walletBalance < 0 && (
                  <p style={{ margin: "0 0 12px", fontSize: "13px", color: "var(--brand-red)", fontWeight: 500 }}>
                    Tienes ${Math.abs(walletBalance).toFixed(2)} pendientes con GoEats de antes. Recarga para cubrirlos y volver a tomar pedidos.
                  </p>
                )}
                {heldAmount > 0 && (
                  <p data-testid="held-amount" style={{ margin: "6px 0 0", fontSize: "14px" }}>
                    ${heldAmount.toFixed(2)} de entregas sin código esperan la revisión de GoEats.
                  </p>
                )}
                {reservedBalance > 0 && (
                  <p style={{ margin: "0 0 12px", fontSize: "13px", color: "var(--text-secondary)" }}>
                    ${reservedBalance.toFixed(2)} de tu saldo están apartados para la parte de GoEats del efectivo que vas a cobrar.
                  </p>
                )}

                <div style={{
                  display: "inline-block",
                  padding: "4px 12px",
                  borderRadius: "var(--r-tag)",
                  fontSize: "13px",
                  fontWeight: 600,
                  backgroundColor: !canTakeOrders ? "rgba(231, 76, 60, 0.15)" : "rgba(46, 204, 113, 0.15)",
                  color: !canTakeOrders ? "var(--brand-red)" : "#2ecc71",
                  marginBottom: "15px"
                }}>
                  {!canTakeOrders ? <><AlertTriangle size={14} aria-hidden="true" /> SIN SALDO PARA TOMAR PEDIDOS</> : <><CheckCircle size={14} aria-hidden="true" /> ESTADO ACTIVO</>}
                </div>

                <div style={{
                  padding: "15px",
                  backgroundColor: !canTakeOrders ? "color-mix(in srgb, var(--brand-red) 8%, transparent)" : "var(--brand-cream-mid)",
                  border: !canTakeOrders ? "1px solid color-mix(in srgb, var(--brand-red) 30%, transparent)" : "1px solid var(--border-light)",
                  borderRadius: "var(--radius-md)",
                  fontSize: "13px",
                  color: "var(--text-secondary)",
                  display: "flex",
                  gap: "10px",
                  textAlign: "left"
                }}>
                  <AlertTriangle size={20} color={!canTakeOrders ? "var(--brand-red)" : "#000000"} style={{ flexShrink: 0 }} />
                  <div>
                    <strong>Cómo funciona tu saldo:</strong> cada pedido que tomas descuenta <strong>${costPerOrder.toFixed(2)}</strong>. Si el cliente paga en efectivo, al entregar también se descuenta la parte de GoEats que cobraste. Tu saldo nunca queda en negativo: para tomar un pedido debe alcanzar para las dos cosas.
                    {!canTakeOrders && takeBlockedMessage && (
                      <div style={{ color: "var(--brand-red)", marginTop: "6px", fontWeight: 600 }}>
                        {takeBlockedMessage}
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ marginTop: "20px", fontSize: "13px", color: "var(--text-muted)" }}>
                  Los pedidos pagados en línea acreditan tu ganancia en el saldo al entregarlos.
                </div>
              </div>

              {/* Transactions List */}
              <div style={{
                backgroundColor: "var(--bg-secondary)",
                borderRadius: "var(--radius-lg)",
                border: "1px solid var(--border-light)",
                padding: "24px"
              }}>
                <h3 style={{ fontSize: "18px", marginBottom: "20px", color: "var(--text-primary)" }}>Historial de Transacciones</h3>
                
                {transactions.length === 0 ? (
                  <p style={{ color: "var(--text-secondary)", textAlign: "center", padding: "40px" }}>
                    No hay movimientos registrados en tu billetera.
                  </p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "12px", maxHeight: "400px", overflowY: "auto" }}>
                    {transactions.map((tx) => (
                      <div key={tx.id} style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "12px",
                        padding: "12px 16px",
                        backgroundColor: "var(--bg-primary)",
                        borderRadius: "var(--radius-sm)",
                        border: "1px solid var(--border-light)"
                      }}>
                        <div style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
                          <div style={{ fontSize: "14px", fontWeight: 600 }}>{tx.description}</div>
                          <div style={{ fontSize: "13px", color: "var(--text-muted)" }}>
                            {new Date(tx.createdAt).toLocaleString("es-EC")} - Tipo: {tx.type}
                          </div>
                        </div>
                        <div style={{
                          flexShrink: 0,
                          whiteSpace: "nowrap",
                          fontSize: "16px",
                          fontWeight: 600,
                          color: tx.amount > 0 ? "var(--success)" : "var(--accent-primary)"
                        }}>
                          {tx.amount > 0 ? `+$${tx.amount.toFixed(2)}` : `-$${Math.abs(tx.amount).toFixed(2)}`}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Historial de entregas */}
              <div style={{
                backgroundColor: "var(--bg-secondary)",
                borderRadius: "var(--radius-lg)",
                padding: "24px",
                boxShadow: "var(--shadow-md)",
                marginTop: "20px"
              }}>
                <h3 style={{ fontSize: "18px", marginBottom: "6px", color: "var(--text-primary)" }}>Mis entregas</h3>
                <p style={{ fontSize: "13px", color: "var(--text-secondary)", margin: "0 0 16px" }}>
                  {deliveryHistory.filter((o) => o.status === "DELIVERED").length} entregadas · ganaste $
                  {deliveryHistory
                    .filter((o) => o.status === "DELIVERED")
                    .reduce((sum, o) => sum + Number(o.shippingCost || 0) + Number(o.tipAmount || 0), 0)
                    .toFixed(2)}{" "}
                  en envíos y propinas (últimas 50)
                </p>
                {deliveryHistory.length === 0 ? (
                  <EmptyState size={48} title="Aún no hay entregas" message="Aquí verás cada pedido que entregues." />
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "10px", maxHeight: "400px", overflowY: "auto" }}>
                    {deliveryHistory.map((o) => (
                      <div key={o.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", padding: "12px 14px", backgroundColor: "var(--bg-primary)", borderRadius: "var(--radius-sm)" }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: "14px", fontWeight: 600 }}>#{o.id} · {o.restaurant?.name}</div>
                          <div style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                            {new Date(o.updatedAt).toLocaleString("es-EC")} · {o.paymentMethodString || "—"}
                          </div>
                        </div>
                        {o.status === "DELIVERED" ? (
                          <div style={{ textAlign: "right", flexShrink: 0 }}>
                            <div style={{ fontSize: "15px", fontWeight: 600, color: "#1e8f4e" }}>
                              +${(Number(o.shippingCost || 0) + Number(o.tipAmount || 0)).toFixed(2)}
                            </div>
                            {Number(o.tipAmount) > 0 && (
                              <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>incluye propina ${Number(o.tipAmount).toFixed(2)}</div>
                            )}
                          </div>
                        ) : (
                          <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--text-secondary)", flexShrink: 0 }}>Cancelado</span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Tab 4: Planes de Recarga */}
          {activeTab === "saas_plans" && (
            <div className="mobile-column-stack animate-fade-in" style={{ display: "grid", gridTemplateColumns: "1fr 350px", gap: "30px", alignItems: "start" }}>
              {/* Plans list */}
              <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
                <h3 style={{ fontSize: "18px", color: "var(--text-primary)", margin: 0 }}>Tarjetas de Recarga de Saldo</h3>
                <p style={{ fontSize: "14px", color: "var(--text-secondary)", margin: 0 }}>
                  Adquiere saldo virtual al instante pagando con tu tarjeta de crédito/débito o subiendo el comprobante de tu transferencia bancaria.
                </p>
                {pendingRecharge && (
                  <div role="status" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "12px", padding: "14px 16px", borderRadius: "var(--radius-md)", backgroundColor: "rgba(255, 202, 38, 0.25)", border: "1px solid #f86015" }}>
                    <div style={{ minWidth: 0, fontSize: "14px" }}>
                      <strong>Tu recarga de ${Number(pendingRecharge.amount || 0).toFixed(2)} está en revisión</strong> (enviada el{" "}
                      {new Date(pendingRecharge.createdAt).toLocaleString("es-EC", { dateStyle: "short", timeStyle: "short" })}). Cuando GoEats la apruebe podrás enviar otra.
                    </div>
                    <button type="button" className="secondary-btn" style={{ padding: "8px 14px", fontSize: "13px" }} onClick={() => cancelRecharge(pendingRecharge.id)}>
                      Cancelar solicitud
                    </button>
                  </div>
                )}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "20px" }}>
                  {plans.filter(p => p.type === "RECHARGE").map((card, idx) => (
                    <div
                      key={idx}
                      onClick={() => setSelectedCard(card)}
                      style={{
                        backgroundColor: "var(--bg-secondary)",
                        border: `2px solid ${selectedCard?.amount === card.amount ? "var(--accent-secondary)" : "var(--border-light)"}`,
                        borderRadius: "var(--radius-lg)",
                        padding: "20px",
                        cursor: "pointer",
                        display: "flex",
                        flexDirection: "column",
                        gap: "10px",
                        transition: "all 0.2s ease"
                      }}
                    >
                      <div style={{ fontWeight: 600, fontSize: "15px" }}>{card.name}</div>
                      <div style={{ fontSize: "28px", fontWeight: 700, color: "var(--success)" }}>
                        ${card.amount.toFixed(2)}
                      </div>
                      <p style={{ fontSize: "13px", color: "var(--text-secondary)", margin: 0 }}>{card.description}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Checkout Form */}
              <div className="glass-card" style={{ padding: "24px" }}>
                <h3 style={{ fontSize: "16px", marginBottom: "15px" }}>Confirmar Compra</h3>
                {selectedCard ? (
                  <form onSubmit={handleBuyRecharge}>
                    <div style={{ marginBottom: "15px", padding: "10px", backgroundColor: "var(--bg-primary)", borderRadius: "var(--radius-sm)", border: "1px solid var(--border-light)" }}>
                      <div style={{ fontSize: "13px", color: "var(--text-muted)", textTransform: "uppercase" }}>PLAN SELECCIONADO:</div>
                      <div style={{ fontWeight: 600, fontSize: "14px" }}>{selectedCard.name}</div>
                      <div style={{ fontSize: "18px", fontWeight: 600, color: "var(--success)" }}>${selectedCard.amount.toFixed(2)}</div>
                    </div>

                    <div className="input-group">
                      <label style={{ fontSize: "13px", fontWeight: 500, marginBottom: "8px", display: "block" }}>Método de Pago</label>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "15px" }}>
                        <button
                          type="button"
                          className={rechargeMethod === "CARD" ? "glow-btn" : "secondary-btn"}
                          disabled={!CARD_PAYMENTS_ENABLED}
                          title={CARD_PAYMENTS_ENABLED ? undefined : "El pago con tarjeta estará disponible pronto"}
                          onClick={() => {
                            setRechargeMethod("CARD");
                            setPaymentReceipt("");
                            setPayphoneTransactionId("");
                          }}
                          style={{ padding: "8px", fontSize: "0.85rem" }}
                        >
                          <CreditCard size={16} aria-hidden="true" /> {CARD_PAYMENTS_ENABLED ? "Tarjeta" : "Tarjeta (pronto)"}
                        </button>
                        <button
                          type="button"
                          className={rechargeMethod === "TRANSFER" ? "glow-btn" : "secondary-btn"}
                          onClick={() => {
                            setRechargeMethod("TRANSFER");
                            setPayphoneTransactionId("");
                          }}
                          style={{ padding: "8px", fontSize: "0.85rem" }}
                        >
                          <Building2 size={16} aria-hidden="true" /> Transferencia
                        </button>
                      </div>
                    </div>

                    {/* Payphone CARD flow */}
                    {rechargeMethod === "CARD" && (
                      <div style={{ marginBottom: "20px" }}>
                        {payphoneTransactionId ? (
                          <div style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "8px",
                            backgroundColor: "rgba(30, 143, 78, 0.05)",
                            border: "1px solid var(--success)",
                            padding: "10px",
                            borderRadius: "var(--radius-sm)",
                            color: "var(--success)",
                            fontSize: "0.85rem"
                          }}>
                            <CheckCircle size={16} />
                            <div>
                              <div style={{ fontWeight: 600 }}>Pago Exitoso</div>
                              <div style={{ fontSize: "13px" }}>Transacción: {payphoneTransactionId}</div>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="glow-btn"
                            onClick={() => setShowPayphoneSimulator(true)}
                            style={{ width: "100%", padding: "10px", backgroundColor: "var(--brand-orange)", borderColor: "var(--brand-orange)" }}
                          >
                            Pagar con Tarjeta (Payphone)
                          </button>
                        )}
                      </div>
                    )}

                    {/* Transfer flow */}
                    {rechargeMethod === "TRANSFER" && (
                      <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "20px" }}>
                        <PlatformBankInfo />

                        <div className="input-group" style={{ marginBottom: 0 }}>
                          <label style={{ fontSize: "13px", fontWeight: 500 }}>Subir Foto del Comprobante</label>
                          <input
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
                            style={{ padding: "4px", fontSize: "0.85rem" }}
                          />
                        </div>
                      </div>
                    )}

                    <button
                      type="submit"
                      className="glow-btn"
                      style={{ width: "100%", padding: "12px" }}
                      disabled={submittingRecharge || (rechargeMethod === "TRANSFER" && !!pendingRecharge) || (rechargeMethod === "CARD" && !payphoneTransactionId) || (rechargeMethod === "TRANSFER" && !paymentReceipt)}
                    >
                      {submittingRecharge ? "Procesando..." : rechargeMethod === "TRANSFER" && pendingRecharge ? "Ya tienes una recarga en revisión" : "Confirmar Compra"}
                    </button>
                  </form>
                ) : (
                  <p style={{ color: "var(--text-secondary)", fontSize: "13px", margin: 0, textAlign: "center", padding: "20px 0" }}>
                    Selecciona una tarjeta de recarga para iniciar.
                  </p>
                )}
              </div>

              {/* Estado de mis solicitudes de recarga */}
              <div style={{ gridColumn: "1 / -1", backgroundColor: "var(--bg-secondary)", borderRadius: "var(--radius-lg)", padding: "24px", boxShadow: "var(--shadow-md)" }}>
                <h3 style={{ fontSize: "18px", margin: "0 0 14px", color: "var(--text-primary)" }}>Mis solicitudes de recarga</h3>
                {rechargeRequests.length === 0 ? (
                  <p style={{ margin: 0, fontSize: "13px", color: "var(--text-secondary)" }}>Todavía no has pedido recargas.</p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                    {rechargeRequests.slice(0, 20).map((r) => {
                      const st =
                        r.status === "APPROVED"
                          ? { text: "Aprobada", bg: "rgba(30, 143, 78, 0.12)", color: "#1e8f4e" }
                          : r.status === "REJECTED"
                          ? { text: "Rechazada", bg: "rgba(212, 37, 24, 0.1)", color: "#d42518" }
                          : r.status === "CANCELLED"
                          ? { text: "Cancelada por ti", bg: "var(--bg-tertiary)", color: "var(--text-secondary)" }
                          : { text: "En revisión", bg: "rgba(255, 202, 38, 0.3)", color: "var(--text-primary)" };
                      return (
                        <div key={r.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", padding: "12px 14px", backgroundColor: "var(--bg-primary)", borderRadius: "var(--radius-sm)" }}>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: "14px", fontWeight: 600 }}>{r.planName || "Recarga"} · ${Number(r.amount || 0).toFixed(2)}</div>
                            <div style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                              {new Date(r.createdAt).toLocaleString("es-EC")} · {r.paymentMethod === "TRANSFER" ? "Transferencia" : "Tarjeta"}
                            </div>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
                            <span style={{ padding: "3px 10px", borderRadius: "var(--r-tag)", fontSize: "12px", fontWeight: 600, backgroundColor: st.bg, color: st.color }}>
                              {st.text}
                            </span>
                            {r.status === "PENDING" && (
                              <button type="button" onClick={() => cancelRecharge(r.id)} style={{ background: "none", border: "none", padding: "4px", color: "var(--brand-red)", fontSize: "12px", fontWeight: 600, cursor: "pointer", textDecoration: "underline" }}>
                                Cancelar
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Payphone Simulator Modal */}
      {showPayphoneSimulator && selectedCard && (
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
