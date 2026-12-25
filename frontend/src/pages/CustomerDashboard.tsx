import { describeChoices, parseChoices } from "../utils/dishOptions";
import { appAlert, appConfirm } from "../components/AppDialogs";
import React, { useEffect, useState } from "react";
import { EmptyState } from "../components/EmptyState";
import { PlusCheckout, type PlusPlan } from "../components/PlusCheckout";
import { createPortal } from "react-dom";
import { useAuth } from "../context/AuthContext";
import { apiRequest } from "../utils/api";
import { getPaymentSplit } from "../utils/orderMoney";
import { useNavigate, useSearchParams } from "react-router-dom";
import { 
  ShoppingBag, 
  RefreshCw, 
  Loader2, 
  MapPin, 
  X,
  UtensilsCrossed,
  User as UserIcon,
  HelpCircle
} from "lucide-react";
import { RouteMap } from "../components/RouteMap";
import { DeliveryPinBox } from "../components/DeliveryPinBox";
import { OrderTracker } from "../components/OrderTracker";
import { FoodPreferencesModal } from "../components/FoodPreferencesModal";
import { PushPrompt } from "../components/PushSettings";
import { CustomerProfileView } from "../components/CustomerProfileView";
import { SupportModal } from "../components/SupportModal";
import { useSocket } from "../context/SocketContext";
import { useLive } from "../hooks/useLive";
import { ORDER_RATED_EVENT, OrderRatingBox, type OrderRating } from "../components/OrderRatingBox";
import { MyReservations } from "../components/MyReservations";
import { CalendarDays, Utensils } from "lucide-react";
import "../styles/customer.css";

interface OrderItem {
  id: number;
  variantId: number;
  quantity: number;
  price: number;
  comments: string | null;
  choices?: string | null;
  variant: {
    id: number;
    name: string;
    menuItem: {
      id: number;
      name: string;
    };
  };
}

interface RestaurantInfo {
  id: number;
  name: string;
  slug: string;
  logo: string | null;
  address: string | null;
  phone: string | null;
  mapLatitude?: number | null;
  mapLongitude?: number | null;
}

interface Order {
  id: number;
  type: "DELIVERY" | "TAKEOUT" | "DINE_IN";
  status: "PENDING" | "PREPARING" | "READY" | "DELIVERING" | "DELIVERED" | "CANCELLED";
  total: number;
  shippingCost: number;
  deliveryAddress: string | null;
  deliveryPhone: string | null;
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  driverLat?: number | null;
  driverLng?: number | null;
  driverSeenAt?: string | null;
  deliveryDriver: {
    id: number;
    name: string;
    role: string;
  } | null;
  createdAt: string;
  pickedUpAt?: string | null;
  restaurant: RestaurantInfo;
  items: OrderItem[];
  tableId?: number | null;
  table?: { id: number; number: string; } | null;
  paymentMethod?: "CASH" | "CARD" | "TRANSFER";
  deliveryPin?: string | null;
  paymentMethodString?: string | null;
  shippingPaidToDriver?: boolean;
  rating?: OrderRating | null;
}

type CustomerTab = "orders" | "reservations" | "profile";
const isCustomerTab = (value: string | null): value is CustomerTab =>
  value === "orders" || value === "reservations" || value === "profile";

interface CustomerStats {
  totalOrders: number;
  cancelledOrders?: number;
  totalSpent: number;
  favoriteRestaurant: string;
}

const longDay = (iso: string) => new Date(iso).toLocaleDateString("es-EC", { day: "numeric", month: "long", year: "numeric" });

interface CustomerDashboardProps {
  defaultTab?: "orders" | "profile";
}

export const CustomerDashboard: React.FC<CustomerDashboardProps> = ({ defaultTab = "orders" }) => {
  const { user, updateUser } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const tabFromUrl = searchParams.get("tab");
  const [activeTab, setActiveTab] = useState<CustomerTab>(isCustomerTab(tabFromUrl) ? tabFromUrl : defaultTab);

  useEffect(() => {
    if (isCustomerTab(tabFromUrl)) {
      setActiveTab(tabFromUrl);
    }
  }, [tabFromUrl]);

  const handleTabChange = (tab: CustomerTab) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  const { socket } = useSocket();
  const [orders, setOrders] = useState<Order[]>([]);
  const [stats, setStats] = useState<CustomerStats>({
    totalOrders: 0,
    totalSpent: 0,
    favoriteRestaurant: "Ninguno",
  });
  // Rated from the reminder: the list shows it without reloading
  useEffect(() => {
    const onRated = (event: Event) => {
      const { orderId, rating } = (event as CustomEvent<{ orderId: number; rating: OrderRating }>).detail;
      setOrders((list) => list.map((o) => (o.id === orderId ? { ...o, rating } : o)));
    };
    window.addEventListener(ORDER_RATED_EVENT, onRated);
    return () => window.removeEventListener(ORDER_RATED_EVENT, onRated);
  }, []);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [plusLoading, setPlusLoading] = useState(false);

  // Tracking Modal State
  const [trackingOrder, setTrackingOrder] = useState<Order | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [preferencesModalOpen, setPreferencesModalOpen] = useState(false);
  const [isSupportOpen, setIsSupportOpen] = useState(false);
  const [supportOrder, setSupportOrder] = useState<Order | null>(null);

  // SaaS Subscription States
  const [plans, setPlans] = useState<PlusPlan[]>([]);
  const [saasOrders, setSaasOrders] = useState<any[]>([]);
  const [plusEndsAt, setPlusEndsAt] = useState<string | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<PlusPlan | null>(null);
  const [renewing, setRenewing] = useState(false);

  const loadCustomerData = async () => {
    try {
      setLoading(true);
      setError(null);

      // Refresh user profile details to sync isPlus status
      try {
        const profileRes = await apiRequest("/auth/profile");
        if (profileRes.success && profileRes.user && user) {
          updateUser({ isPlus: profileRes.user.isPlus });
        }
      } catch (profileErr) {
        console.error("Error updating profile from API:", profileErr);
      }

      // Fetch stats
      const statsRes = await apiRequest("/orders/customer/stats");
      if (statsRes.success) {
        setStats(statsRes.stats);
      }

      // Fetch orders
      const ordersRes = await apiRequest("/orders/customer/my-orders");
      if (ordersRes.success) {
        setOrders(ordersRes.orders || []);
      }

      // Fetch SaaS plans
      try {
        const plansRes = await apiRequest("/saas/plans");
        if (plansRes.success) {
          setPlans(plansRes.plans || []);
        }
      } catch (plansErr) {
        console.error("Error fetching SaaS plans:", plansErr);
      }

      // Fetch SaaS orders
      try {
        const saasRes = await apiRequest("/saas/my?type=PLUS_SUBSCRIPTION");
        if (saasRes.success) {
          setSaasOrders(saasRes.orders || []);
          setPlusEndsAt(saasRes.plusEndsAt ?? null);
        }
      } catch (saasErr) {
        console.error("Error fetching SaaS orders:", saasErr);
      }
    } catch (err: any) {
      setError(err.message || "Error al cargar la información del perfil");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCustomerData();
  }, []);

  // Tiempo real: lista de pedidos y solicitudes de Plus sin recargar la pagina
  const refreshQuietly = async () => {
    try {
      const [ordersRes, statsRes, saasRes, profileRes] = await Promise.all([
        apiRequest("/orders/customer/my-orders"),
        apiRequest("/orders/customer/stats"),
        apiRequest("/saas/my?type=PLUS_SUBSCRIPTION"),
        apiRequest("/auth/profile"),
      ]);
      if (ordersRes.success) {
        const fresh: Order[] = ordersRes.orders || [];
        setOrders(fresh);
        // The open tracking window follows its order
        setTrackingOrder((open) => (open ? fresh.find((o) => o.id === open.id) ?? open : open));
      }
      if (statsRes.success) setStats(statsRes.stats);
      if (saasRes.success) {
        setSaasOrders(saasRes.orders || []);
        setPlusEndsAt(saasRes.plusEndsAt ?? null);
      }
      if (profileRes.user) updateUser({ isPlus: profileRes.user.isPlus });
    } catch {
      // Se intenta otra vez con el siguiente aviso
    }
  };

  // Escuchar los pedidos que siguen abiertos
  const openOrderIds = orders
    .filter((o: any) => o.status !== "DELIVERED" && o.status !== "CANCELLED")
    .map((o: any) => o.id)
    .join(",");

  const { isConnected } = useSocket();
  useEffect(() => {
    // Joined again after each reconnection: the server forgets the rooms
    if (!socket || !isConnected) return;
    openOrderIds.split(",").filter(Boolean).forEach((id) => socket.emit("join-order", Number(id)));
  }, [socket, isConnected, openOrderIds]);

  useLive({ events: ["order-status-updated", "order-cancelled", "saas-order-changed", "rate-order"] }, refreshQuietly);
  useLive({ topics: ["plans"] }, async () => setPlans((await apiRequest("/saas/plans")).plans || []));

  // Real-time WebSocket listener for live driver GPS location and order updates
  useEffect(() => {
    if (!socket || !isConnected || !isModalOpen || !trackingOrder?.id) return;

    // Join the order room
    socket.emit("join-order", trackingOrder.id);

    const handleLocationUpdate = (data: { orderId: number; driverLat: number; driverLng: number; timestamp: string }) => {
      if (data.orderId === trackingOrder.id) {
        setTrackingOrder((prev) =>
          prev && prev.id === data.orderId
            ? { ...prev, driverLat: data.driverLat, driverLng: data.driverLng, driverSeenAt: data.timestamp }
            : prev
        );
        setOrders((prev) =>
          prev.map((o) =>
            o.id === data.orderId
              ? { ...o, driverLat: data.driverLat, driverLng: data.driverLng, driverSeenAt: data.timestamp }
              : o
          )
        );
      }
    };

    const handleStatusUpdate = (data: any) => {
      const orderId = data?.orderId || data?.order?.id || data?.id;
      if (orderId === trackingOrder.id) {
        apiRequest("/orders/customer/my-orders").then((res) => {
          if (res.success && res.orders) {
            setOrders(res.orders);
            const fresh = res.orders.find((o: Order) => o.id === trackingOrder.id);
            if (fresh) setTrackingOrder(fresh);
          }
        });
      }
    };

    socket.on(`order-${trackingOrder.id}-location`, handleLocationUpdate);
    socket.on("driver-location-updated", handleLocationUpdate);
    socket.on("order-status-updated", handleStatusUpdate);

    return () => {
      socket.off(`order-${trackingOrder.id}-location`, handleLocationUpdate);
      socket.off("driver-location-updated", handleLocationUpdate);
      socket.off("order-status-updated", handleStatusUpdate);
    };
  }, [socket, isConnected, isModalOpen, trackingOrder?.id]);

  useEffect(() => {
    if (isModalOpen) {
      document.body.style.overflow = "hidden";
      // Lock viewport scrolling
      const viewports = document.querySelectorAll("div");
      viewports.forEach(v => {
        if (v.style.overflowY === "auto") {
          v.style.overflowY = "hidden";
        }
      });
    } else {
      document.body.style.overflow = "";
      // Unlock viewport scrolling
      const viewports = document.querySelectorAll("div");
      viewports.forEach(v => {
        if (v.style.overflowY === "hidden") {
          v.style.overflowY = "auto";
        }
      });
    }
    return () => {
      document.body.style.overflow = "";
      const viewports = document.querySelectorAll("div");
      viewports.forEach(v => {
        if (v.style.overflowY === "hidden") {
          v.style.overflowY = "auto";
        }
      });
    };
  }, [isModalOpen]);

  const cancelPlus = async () => {
    const until = plusEndsAt ? ` Ya lo pagaste hasta el ${longDay(plusEndsAt)} y ese tiempo se pierde.` : "";
    if (!(await appConfirm(`¿Cancelar tu Plus ahora?${until} No se devuelve el dinero.`, "Cancelar mi Plus"))) return;
    try {
      setPlusLoading(true);
      const res = await apiRequest("/orders/customer/toggle-plus", { method: "POST" });
      updateUser({ isPlus: res.isPlus });
    } catch (err: any) {
      alert(err.message || "No se pudo cancelar tu Plus");
    } finally {
      setPlusLoading(false);
    }
  };

  const plusPlans = plans.filter((plan) => plan.type === "PLUS_SUBSCRIPTION");
  const pendingPlus = saasOrders.find((o) => o.type === "PLUS_SUBSCRIPTION" && o.status === "PENDING");
  const buyPlus = plusPlans.length === 0 ? (
    <p>Por ahora no hay planes a la venta.</p>
  ) : (
    <>
      <div className="pk-plans" role="group" aria-label="Planes de Plus">
        {plusPlans.map((plan) => (
          <button key={plan.id} type="button" aria-pressed={selectedPlan?.id === plan.id} onClick={() => setSelectedPlan(plan)}>
            <b>{plan.name}</b>
            <strong>${plan.amount.toFixed(2)}</strong>
            {plan.description && <small>{plan.description}</small>}
          </button>
        ))}
      </div>
      {selectedPlan && <div className="pk-buy"><PlusCheckout key={selectedPlan.id} plan={selectedPlan} onChanged={refreshQuietly} /></div>}
    </>
  );

  const handleOrderAgain = (order: Order) => {
    try {
      // Map items back to catalog cart structure
      const cartItems = order.items.map(item => ({
        variantId: item.variantId,
        name: item.variant.name,
        itemName: item.variant.menuItem.name,
        price: item.price,
        quantity: item.quantity,
        comments: item.comments || "",
        choices: parseChoices(item.choices),
      }));

      // El catalogo lee el carrito de esta pestana; la marca abre el carrito para editarlo antes de pedir
      sessionStorage.setItem(`goeats_cart_${order.restaurant.slug}`, JSON.stringify(cartItems));
      sessionStorage.setItem(`goeats_reorder_${order.restaurant.slug}`, "1");
      // Tambien la forma de recibir, la direccion y el pago del pedido anterior (el cliente puede cambiarlos)
      if (order.type === "DELIVERY" || order.type === "TAKEOUT") {
        sessionStorage.setItem(
          `goeats_reorder_prefs_${order.restaurant.slug}`,
          JSON.stringify({
            type: order.type,
            address: order.deliveryAddress || "",
            lat: order.deliveryLat ?? null,
            lng: order.deliveryLng ?? null,
            phone: order.deliveryPhone || "",
            paymentMethod: order.paymentMethod || "CASH",
          })
        );
      }

      // Redirect client to that restaurant's catalog
      navigate(`/r/${order.restaurant.slug}`);
    } catch (err) {
      console.error(err);
      alert("Error al cargar los platos en tu carrito.");
    }
  };

  const openTrackingModal = (order: Order) => {
    setTrackingOrder(order);
    setIsModalOpen(true);
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case "PENDING": return "Pendiente";
      case "PREPARING": return "Preparando";
      case "READY": return "Listo";
      case "DELIVERING": return "En Camino";
      case "DELIVERED": return "Entregado";
      case "CANCELLED": return "Cancelado";
      default: return status;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "PENDING": return { bg: "#fffaea", text: "#f86015", border: "#fff4d4" };
      case "PREPARING": return { bg: "#fdf8ee", text: "#000000", border: "#fdf8ee" };
      case "READY": return { bg: "#fdf2f8", text: "#db2777", border: "#fce7f3" };
      case "DELIVERING": return { bg: "#faf5ff", text: "#000000", border: "#f3e8ff" };
      case "DELIVERED": return { bg: "#f0fdf4", text: "#1e8f4e", border: "#dcfce7" };
      case "CANCELLED": return { bg: "#fbe9e8", text: "var(--brand-red)", border: "#f8dedc" };
      default: return { bg: "#f7f0de", text: "#595959", border: "var(--border-light)" };
    }
  };

  const getPaymentMethodLabel = (method?: string) => {
    switch (method) {
      case "CASH": return "Efectivo/Contraentrega";
      case "CARD": return "Tarjeta de Crédito/Débito";
      case "TRANSFER": return "Transferencia Bancaria";
      default: return method || "Efectivo/Contraentrega";
    }
  };

  if (loading) {
    return (
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "80vh" }}>
        <Loader2 className="spinner" size={40} style={{ animation: "spin 1s linear infinite" }} />
      </div>
    );
  }

  const isActiveOrder = (order: (typeof orders)[number]) => order.status !== "DELIVERED" && order.status !== "CANCELLED";
  const activeOrders = orders.filter(isActiveOrder);
  const pastOrders = orders.filter((order) => !isActiveOrder(order));

  const renderOrder = (order: (typeof orders)[number]) => {
  const active = isActiveOrder(order);
  const colors = getStatusColor(order.status);

  return (
    <div 
      key={order.id} 
      className={`cd-order${active ? " is-active" : ""}`}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "8px" }}>
        <div>
          <h3 className="cd-order-name">{order.restaurant.name}</h3>
          <div style={{ fontSize: "14px", color: "var(--text-secondary)", marginTop: "2px" }}>
            Pedido #{order.id} · {new Date(order.createdAt).toLocaleString("es-EC", { dateStyle: "short", timeStyle: "short" })}
          </div>
        </div>
        
        {!active && (
          <span style={{
            backgroundColor: colors.bg,
            color: colors.text,
            border: `1px solid ${colors.border}`,
            fontSize: "13px",
            fontWeight: 600,
            padding: "4px 10px",
            borderRadius: "var(--r-tag)"
          }}>
            {getStatusLabel(order.status)}
          </span>
        )}
      </div>

      {active && <OrderTracker order={order} />}

      {active && order.type === "DELIVERY" && order.deliveryPin && (
        <DeliveryPinBox pin={order.deliveryPin} />
      )}

      {/* Items summary */}
      <div className="cd-order-items">
        {order.items.map((item, idx) => (
          <div key={idx} style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
            <span>
              {item.quantity}x {item.variant.menuItem.name} {item.variant.name !== "Unidad" ? `(${item.variant.name})` : ""}
              {item.choices && <small style={{ display: "block", fontSize: "13px", color: "var(--text-secondary)" }}>{describeChoices(item.choices)}</small>}
            </span>
            <span style={{ fontWeight: 500 }}>${(item.price * item.quantity).toFixed(2)}</span>
          </div>
        ))}
        {order.shippingCost > 0 ? (
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", color: "var(--text-muted)", marginTop: "6px" }}>
            <span>Costo de envío</span>
            <span>${order.shippingCost.toFixed(2)}</span>
          </div>
        ) : (
          order.type === "DELIVERY" && (
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", color: "var(--success)", fontWeight: 500, marginTop: "6px" }}>
              <span>Costo de envío</span>
              <span>Gratis</span>
            </div>
          )
        )}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
        <div className="cd-order-total">
          Total <strong>${order.total.toFixed(2)}</strong>
          {order.type === "DELIVERY" && order.status !== "CANCELLED" && (order.paymentMethodString || "CASH") !== "CASH" && (
            <div style={{ fontSize: "13px", fontWeight: 400, color: "var(--text-secondary)", marginTop: "4px" }}>
              Al local: ${getPaymentSplit(order).toRestaurant.toFixed(2)}.{getPaymentSplit(order).toDriver > 0 ? ` Envío en efectivo al motorizado: $${getPaymentSplit(order).toDriver.toFixed(2)}.` : ""}
            </div>
          )}
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          {/* Pedido en mesa abierto: volver a la carta de esa mesa para pedir más, llamar o pedir la cuenta */}
          {active && order.type === "DINE_IN" && order.tableId && order.restaurant?.slug && (
            <button
              type="button"
              onClick={() => navigate(`/r/${order.restaurant.slug}?tableId=${order.tableId}`)}
              className="secondary-btn"
            >
              <Utensils size={16} aria-hidden="true" />
              Volver a mi mesa
            </button>
          )}
          {active ? (
            <button
              onClick={() => openTrackingModal(order)}
              className="glow-btn"
            >
              <MapPin size={16} />
              Ver seguimiento
            </button>
          ) : (
            <button
              onClick={() => handleOrderAgain(order)}
              className="secondary-btn"
            >
              <RefreshCw size={16} />
              Pedir de nuevo
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setSupportOrder(order);
              setIsSupportOpen(true);
            }}
            className="cd-quiet-btn"
            title="Reportar problema o solicitar asistencia con esta orden"
          >
            <HelpCircle size={16} />
            Ayuda
          </button>
        </div>
      </div>

      {order.status === "DELIVERED" && order.restaurant.id !== user?.restaurantId && (
        <OrderRatingBox
          orderId={order.id}
          hasDriver={order.type === "DELIVERY" && !!order.deliveryDriver}
          rating={order.rating}
          onSaved={(rating) =>
            setOrders((list) => list.map((o) => (o.id === order.id ? { ...o, rating } : o)))
          }
        />
      )}
    </div>
  );
  };

  return (
    <div style={{ maxWidth: "860px", margin: "20px auto 40px auto", padding: "0 16px" }} className="customer-dashboard-container cd-page animate-fade-in">
      <div className="cd-head">
        <h1>Hola, {user?.name?.split(" ")[0]}</h1>
        <button type="button" onClick={() => setPreferencesModalOpen(true)} className="secondary-btn">
          <UtensilsCrossed size={16} />
          Mis gustos
        </button>
      </div>

      {/* Tabs Navigation */}
      <div className="customer-dashboard-tabs no-scrollbar">
        <button
          type="button"
          onClick={() => handleTabChange("orders")}
          className={`customer-tab-btn${activeTab === "orders" ? " is-on" : ""}`}
          aria-pressed={activeTab === "orders"}
        >
          <ShoppingBag size={16} />
          <span className="tab-long">Mis Pedidos ({orders.length >= 50 ? "50+" : orders.length})</span>
          <span className="tab-short">Pedidos</span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange("reservations")}
          className={`customer-tab-btn${activeTab === "reservations" ? " is-on" : ""}`}
          aria-pressed={activeTab === "reservations"}
        >
          <CalendarDays size={16} />
          <span className="tab-long">Mis Reservas</span>
          <span className="tab-short">Reservas</span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange("profile")}
          className={`customer-tab-btn${activeTab === "profile" ? " is-on" : ""}`}
          aria-pressed={activeTab === "profile"}
        >
          <UserIcon size={16} />
          <span className="tab-long">Mi Perfil</span>
          <span className="tab-short">Perfil</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setSupportOrder(null);
            setIsSupportOpen(true);
          }}
          className="customer-tab-btn is-help"
        >
          <HelpCircle size={16} />
          <span className="tab-long">Centro de Ayuda</span>
          <span className="tab-short">Ayuda</span>
        </button>
      </div>



      {activeTab === "profile" ? (
        <CustomerProfileView />
      ) : activeTab === "reservations" ? (
        <MyReservations />
      ) : (
        <div className="cd-orders-tab">
          {error && (
            <div style={{ padding: "12px 16px", backgroundColor: "var(--tint-red)", border: "1px solid #f8dedc", color: "var(--brand-red)", borderRadius: "var(--radius-sm)", marginBottom: "20px", fontSize: "14px" }}>
              {error}
            </div>
          )}

          {/* Plus va al final: primero lo que el cliente viene a ver, sus pedidos */}
          <div className="cd-plus-slot">
          {pendingPlus ? (
            <div className="pk-card" role="status">
              <h3>{pendingPlus.paymentMethod === "CARD" ? "Estamos revisando tu pago" : "Recibimos tu comprobante"}</h3>
              <p>
                {pendingPlus.planName}, ${pendingPlus.amount.toFixed(2)}.{" "}
                {pendingPlus.paymentMethod === "CARD"
                  ? "PayPhone no nos confirmó el pago. Lo revisamos nosotros; no pagues otra vez."
                  : "Lo revisamos y tu Plus se activa solo."}
              </p>
            </div>
          ) : user?.isPlus ? (
            <div className="pk-card">
              <span className="pk-tag">Tienes GoEats Plus</span>
              <h3>{plusEndsAt ? `Vale hasta el ${longDay(plusEndsAt)}` : "Tu Plus está activo"}</h3>
              <p>El envío te sale en $0.00 y pagas menos en los platos en promoción.{plusEndsAt ? " Si renuevas antes, los días que te quedan se suman." : ""}</p>
              {renewing && buyPlus}
              <div className="pk-actions">
                {plusEndsAt && !renewing && <button type="button" className="pk-btn" onClick={() => setRenewing(true)}>Renovar</button>}
                <button type="button" className="pk-link" onClick={cancelPlus} disabled={plusLoading}>{plusLoading ? "Cancelando..." : "Cancelar mi Plus"}</button>
              </div>
            </div>
          ) : (
            <div className="pk-card">
              <h3>GoEats Plus</h3>
              <p>Envíos en $0.00 en todos los locales y mejor precio en los platos en promoción. Elige tu plan:</p>
              {buyPlus}
            </div>
          )}
          </div>

      {orders.length === 0 ? (
        <EmptyState
          title="¡Tu primera comida te espera!"
          message="Aún no has hecho ningún pedido. Elige un restaurante de Loja y pide lo que se te antoje."
          action={<button type="button" className="glow-btn" onClick={() => navigate("/restaurants")}>Ver restaurantes</button>}
        />
      ) : (
        <>
          <PushPrompt />
          {activeOrders.length > 0 && (
            <section className="cd-section">
              <h2>En curso</h2>
              <div className="cd-list">{activeOrders.map(renderOrder)}</div>
            </section>
          )}
          {pastOrders.length > 0 && (
            <section className="cd-section">
              <h2>Pedidos anteriores</h2>
              <p className="cd-facts">
                <strong>{stats.totalOrders}</strong> {stats.totalOrders === 1 ? "pedido" : "pedidos"} por <strong>${stats.totalSpent.toFixed(2)}</strong>, con envíos.
                {(stats.cancelledOrders ?? 0) > 0 && ` No se cuentan los cancelados (${stats.cancelledOrders}).`}
                {stats.favoriteRestaurant && stats.favoriteRestaurant !== "Ninguno" && <> Tu preferido: <strong>{stats.favoriteRestaurant}</strong>.</>}
              </p>
              <div className="cd-list">{pastOrders.map(renderOrder)}</div>
            </section>
          )}
        </>
      )}

      {/* Tracking Modal */}
      {isModalOpen && trackingOrder && createPortal(
        <div className="global-modal-overlay" onClick={(e) => {
          if (e.target === e.currentTarget) setIsModalOpen(false);
        }}>
          <div className="global-modal-card" style={{ maxWidth: "500px", padding: "24px" }} onClick={(e) => e.stopPropagation()}>
            {/* Close */}
            <button
              onClick={() => setIsModalOpen(false)}
              style={{
                position: "absolute",
                top: "16px",
                right: "16px",
                border: "none",
                backgroundColor: "transparent",
                color: "var(--text-muted)",
                cursor: "pointer"
              }}
            >
              <X size={20} />
            </button>

            <p style={{ fontSize: "13px", fontWeight: 600, color: "var(--text-secondary)", margin: "0 32px 16px 0" }}>
              Pedido #{trackingOrder.id} · {trackingOrder.restaurant.name}
            </p>

            <OrderTracker order={trackingOrder} />

            {trackingOrder.status === "CANCELLED" && (trackingOrder as any).deliveryObservation && (
              <p role="status" style={{ margin: "12px 0 0", fontSize: "14px", fontWeight: 500 }}>
                {(trackingOrder as any).deliveryObservation}
                {(trackingOrder as any).paymentStatus === "REFUND_PENDING" ? " · El local te devolverá tu dinero." : ""}
                {(trackingOrder as any).paymentStatus === "REFUNDED" ? " · El local ya te devolvió tu dinero." : ""}
              </p>
            )}

            {trackingOrder.status === "PENDING" && trackingOrder.type !== "DINE_IN" && (trackingOrder as any).paymentStatus !== "APPROVED" && (
              <button
                type="button"
                className="secondary-btn"
                data-testid="customer-cancel"
                style={{ marginTop: "14px", width: "100%", minHeight: "48px", color: "var(--danger)" }}
                onClick={async () => {
                  if (!(await appConfirm("¿Cancelar tu pedido? Puedes hacerlo mientras el local no lo acepte.", "Sí, cancelar"))) return;
                  try {
                    const res = await apiRequest(`/orders/customer/${trackingOrder.id}/cancel`, { method: "POST", body: JSON.stringify({}) });
                    setTrackingOrder({ ...trackingOrder, status: "CANCELLED" });
                    appAlert(res.message || "Pedido cancelado.");
                  } catch (err) {
                    appAlert(err instanceof Error ? err.message : "No se pudo cancelar.");
                  }
                }}
              >
                Cancelar pedido
              </button>
            )}

            {trackingOrder.type === "DELIVERY" && trackingOrder.deliveryPin &&
              trackingOrder.status !== "DELIVERED" && trackingOrder.status !== "CANCELLED" && (
                <div style={{ marginTop: "20px" }}>
                  <DeliveryPinBox pin={trackingOrder.deliveryPin} large />
                </div>
              )}

            {/* Live map only while the driver is on the way */}
            {trackingOrder.type === "DELIVERY" && trackingOrder.status === "DELIVERING" && (
              <div style={{ marginTop: "16px", marginBottom: "12px" }}>
                <RouteMap
                  orderId={trackingOrder.id}
                  restaurantName={trackingOrder.restaurant.name}
                  restaurantAddress={trackingOrder.restaurant.address}
                  restaurantLat={trackingOrder.restaurant.mapLatitude || -3.9965}
                  restaurantLng={trackingOrder.restaurant.mapLongitude || -79.2030}
                  restaurantLogo={trackingOrder.restaurant.logo}
                  deliveryAddress={trackingOrder.deliveryAddress || "Dirección de entrega"}
                  customerName={user?.name}
                  deliveryLat={trackingOrder.deliveryLat || -3.99313}
                  deliveryLng={trackingOrder.deliveryLng || -79.20422}
                  driverLat={trackingOrder.driverLat}
                  driverLng={trackingOrder.driverLng}
                  driverName={trackingOrder.deliveryDriver?.name}
                  status={trackingOrder.status}
                  height="300px"
                />
              </div>
            )}

            {/* General Info */}
            <div style={{
              backgroundColor: "var(--bg-tertiary)",
              borderRadius: "var(--radius-sm)",
              padding: "16px",
              marginTop: "16px",
              fontSize: "13px",
              lineHeight: 1.5
            }}>
              {trackingOrder.type === "DELIVERY" && (
                <>
                  <div><strong>Dirección de entrega:</strong> {trackingOrder.deliveryAddress}</div>
                  <div><strong>Teléfono:</strong> {trackingOrder.deliveryPhone}</div>
                </>
              )}
              {trackingOrder.type === "DINE_IN" && (
                <div><strong>Consumo en Mesa:</strong> Mesa {trackingOrder.table?.number || trackingOrder.tableId}</div>
              )}
              <div style={trackingOrder.type === "TAKEOUT" ? undefined : { marginTop: "8px", borderTop: "1px solid var(--border-light)", paddingTop: "8px" }}>
                <strong>Método de Pago:</strong> {getPaymentMethodLabel(trackingOrder.paymentMethod || (trackingOrder as any).paymentMethodString)}
              </div>
            </div>

            <button
              onClick={() => setIsModalOpen(false)}
              style={{
                width: "100%",
                padding: "10px 0",
                backgroundColor: "var(--text-primary)",
                color: "var(--bg-primary)",
                border: "none",
                borderRadius: "4px",
                fontWeight: 500,
                cursor: "pointer",
                marginTop: "20px"
              }}
            >
              Cerrar
            </button>
          </div>
        </div>,
        document.body
      )}

        </div>
      )}

      {/* Culinary Preferences Modal */}
      <FoodPreferencesModal
        isOpen={preferencesModalOpen}
        onClose={() => setPreferencesModalOpen(false)}
      />

      {/* Support & Help Center Modal */}
      <SupportModal
        isOpen={isSupportOpen}
        onClose={() => {
          setIsSupportOpen(false);
          setSupportOrder(null);
        }}
        defaultRole="CUSTOMER"
        orderId={supportOrder ? supportOrder.id : undefined}
        restaurantName={supportOrder ? supportOrder.restaurant.name : undefined}
      />
    </div>
  );
};
