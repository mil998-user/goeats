import { appAlert, appConfirm } from "../components/AppDialogs";
import React, { useEffect, useState } from "react";
import { EmptyState } from "../components/EmptyState";
import { PlatformBankInfo } from "../components/PlatformBankInfo";
import { createPortal } from "react-dom";
import { useAuth } from "../context/AuthContext";
import { apiRequest } from "../utils/api";
import { getPaymentSplit } from "../utils/orderMoney";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { 
  ShoppingBag, 
  TrendingUp, 
  Check, 
  RefreshCw, 
  Clock, 
  Award, 
  ArrowLeft, 
  Loader2, 
  MapPin, 
  X,
  CheckCircle,
  Sparkles,
  User as UserIcon,
  HelpCircle
} from "lucide-react";
import { RouteMap } from "../components/RouteMap";
import { OrderTracker } from "../components/OrderTracker";
import { FoodPreferencesModal } from "../components/FoodPreferencesModal";
import { CustomerProfileView } from "../components/CustomerProfileView";
import { SupportModal } from "../components/SupportModal";
import { useSocket } from "../context/SocketContext";
import { systemIconForEmoji } from "../utils/systemIcons";
import { ORDER_RATED_EVENT, OrderRatingBox, type OrderRating } from "../components/OrderRatingBox";
import { MyReservations } from "../components/MyReservations";
import { CalendarDays, Utensils } from "lucide-react";
import "../styles/customer.css";

// Pago con tarjeta apagado hasta tener proveedor (VITE_CARD_PAYMENTS=true lo enciende)
const CARD_PAYMENTS_ENABLED = import.meta.env.VITE_CARD_PAYMENTS === "true";



interface OrderItem {
  id: number;
  variantId: number;
  quantity: number;
  price: number;
  comments: string | null;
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
  deliveryDriver: {
    id: number;
    name: string;
    role: string;
  } | null;
  createdAt: string;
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

// The customer gives this code to the driver; it stays visible until the order is closed
const DeliveryPinBox: React.FC<{ pin: string; large?: boolean }> = ({ pin, large }) => (
  <div
    data-testid="delivery-pin"
    style={{
      border: "2px dashed var(--text-primary)",
      borderRadius: "8px",
      padding: large ? "16px" : "12px",
      textAlign: "center",
      backgroundColor: "var(--bg-primary)",
      marginBottom: large ? "20px" : 0,
    }}
  >
    <div style={{ fontSize: "14px", fontWeight: 600, color: "var(--text-secondary)" }}>
      Código de entrega
    </div>
    <div style={{ fontSize: large ? "40px" : "32px", fontWeight: 700, letterSpacing: "12px", color: "var(--text-primary)" }}>
      {pin}
    </div>
    <div style={{ fontSize: "13px", color: "var(--text-secondary)" }}>
      Muéstraselo al motorizado cuando te entregue el pedido.
    </div>
  </div>
);

interface CustomerStats {
  totalOrders: number;
  cancelledOrders?: number;
  totalSpent: number;
  favoriteRestaurant: string;
}

interface CustomerDashboardProps {
  defaultTab?: "orders" | "profile";
}

export const CustomerDashboard: React.FC<CustomerDashboardProps> = ({ defaultTab = "orders" }) => {
  const { user, token, login } = useAuth();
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
  const [plans, setPlans] = useState<any[]>([]);
  const [saasOrders, setSaasOrders] = useState<any[]>([]);
  const [selectedPlan, setSelectedPlan] = useState<any | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<"CARD" | "TRANSFER">(CARD_PAYMENTS_ENABLED ? "CARD" : "TRANSFER");
  const [paymentReceipt, setPaymentReceipt] = useState<string>("");
  const [payphoneTransactionId, setPayphoneTransactionId] = useState<string>("");
  const [showPayphoneSimulator, setShowPayphoneSimulator] = useState(false);
  const [submittingSub, setSubmittingSub] = useState(false);

  const loadCustomerData = async () => {
    try {
      setLoading(true);
      setError(null);

      // Refresh user profile details to sync isPlus status
      try {
        const profileRes = await apiRequest("/auth/profile");
        if (profileRes.success && profileRes.user && user) {
          login(token!, {
            ...user,
            isPlus: profileRes.user.isPlus
          } as any);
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
        const saasRes = await apiRequest("/saas/my");
        if (saasRes.success) {
          setSaasOrders(saasRes.orders || []);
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
      const [ordersRes, statsRes, saasRes] = await Promise.all([
        apiRequest("/orders/customer/my-orders"),
        apiRequest("/orders/customer/stats"),
        apiRequest("/saas/my"),
      ]);
      if (ordersRes.success) setOrders(ordersRes.orders || []);
      if (statsRes.success) setStats(statsRes.stats);
      if (saasRes.success) setSaasOrders(saasRes.orders || []);
    } catch {
      // Se intenta otra vez con el siguiente aviso
    }
  };

  // Escuchar los pedidos que siguen abiertos
  const openOrderIds = orders
    .filter((o: any) => o.status !== "DELIVERED" && o.status !== "CANCELLED")
    .map((o: any) => o.id)
    .join(",");

  useEffect(() => {
    if (!socket) return;
    openOrderIds.split(",").filter(Boolean).forEach((id) => socket.emit("join-order", Number(id)));
  }, [socket, openOrderIds]);

  useEffect(() => {
    let timer: number | undefined;
    const refresh = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(refreshQuietly, 400);
    };
    const onVisible = () => {
      if (!document.hidden) refresh();
    };
    const events = ["order-status-updated", "order-cancelled", "saas-order-changed", "connect"];
    events.forEach((name) => socket?.on(name, refresh));
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(timer);
      events.forEach((name) => socket?.off(name, refresh));
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [socket]);

  // Poll active orders every 8 seconds to update status in tracking modal (fallback)
  useEffect(() => {
    const activeOrders = orders.some(o => 
      o.status !== "DELIVERED" && o.status !== "CANCELLED"
    );

    if (!activeOrders) return;

    const interval = setInterval(async () => {
      try {
        const ordersRes = await apiRequest("/orders/customer/my-orders");
        if (ordersRes.success) {
          const freshOrders: Order[] = ordersRes.orders || [];
          setOrders(freshOrders);
          
          // Update currently tracking order details if modal is open
          if (trackingOrder) {
            const updated = freshOrders.find(o => o.id === trackingOrder.id);
            if (updated) {
              setTrackingOrder(updated);
            }
          }
        }
      } catch (err) {
        console.error("Error polling order updates:", err);
      }
      // Respaldo del tiempo real: los cambios llegan al instante por el socket
    }, 30000);

    return () => clearInterval(interval);
  }, [orders, trackingOrder]);

  // Real-time WebSocket listener for live driver GPS location and order updates
  useEffect(() => {
    if (!socket || !isModalOpen || !trackingOrder?.id) return;

    // Join the order room
    socket.emit("join-order", trackingOrder.id);

    const handleLocationUpdate = (data: { orderId: number; driverLat: number; driverLng: number }) => {
      if (data.orderId === trackingOrder.id) {
        setTrackingOrder((prev) =>
          prev && prev.id === data.orderId
            ? { ...prev, driverLat: data.driverLat, driverLng: data.driverLng }
            : prev
        );
        setOrders((prev) =>
          prev.map((o) =>
            o.id === data.orderId
              ? { ...o, driverLat: data.driverLat, driverLng: data.driverLng }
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
  }, [socket, isModalOpen, trackingOrder?.id]);

  useEffect(() => {
    if (isModalOpen || showPayphoneSimulator) {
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
  }, [isModalOpen, showPayphoneSimulator]);

  const handleTogglePlus = async () => {
    try {
      setPlusLoading(true);
      const res = await apiRequest("/orders/customer/toggle-plus", {
        method: "POST",
      });

      if (res.success && user) {
        // Update global auth context
        login(token!, {
          ...user,
          isPlus: res.isPlus,
        } as any);
        
        // Reload dashboard stats/details
        loadCustomerData();
      }
    } catch (err: any) {
      alert(err.message || "Error al modificar suscripción");
    } finally {
      setPlusLoading(false);
    }
  };

  const handleBuySubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlan) return;

    if (paymentMethod === "CARD" && !payphoneTransactionId) {
      alert("Por favor realiza el pago con tarjeta a través del simulador.");
      return;
    }

    if (paymentMethod === "TRANSFER" && !paymentReceipt) {
      alert("Por favor sube la foto del comprobante de transferencia.");
      return;
    }

    try {
      setSubmittingSub(true);
      const res = await apiRequest("/saas/purchase", {
        method: "POST",
        body: JSON.stringify({
          type: "PLUS_SUBSCRIPTION",
          planName: selectedPlan.name,
          amount: selectedPlan.amount,
          paymentMethod,
          paymentReceipt: paymentMethod === "TRANSFER" ? paymentReceipt : null,
          payphoneTransactionId: paymentMethod === "CARD" ? payphoneTransactionId : null,
        }),
      });

      if (res.success) {
        if (paymentMethod === "CARD") {
          alert("¡Suscripción Plus activada con éxito! Ahora disfrutas de envíos gratis ilimitados.");
          if (user) {
            login(token!, {
              ...user,
              isPlus: true,
            } as any);
          }
        } else {
          alert("¡Tu comprobante ha sido enviado! Tu membresía Plus se activará tan pronto como el administrador apruebe tu transferencia.");
        }
        
        // Reset states
        setSelectedPlan(null);
        setPaymentReceipt("");
        setPayphoneTransactionId("");
        
        loadCustomerData();
      }
    } catch (err: any) {
      alert(err.message || "Error al adquirir membresía");
    } finally {
      setSubmittingSub(false);
    }
  };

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

  return (
    <div style={{ maxWidth: "1000px", margin: "20px auto 40px auto", padding: "0 16px" }} className="customer-dashboard-container cd-page animate-fade-in">
      {/* Header / Back */}
      <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "16px" }}>
        <Link to="/restaurants" style={{ display: "flex", alignItems: "center", gap: "6px", color: "var(--text-secondary)", fontSize: "13.5px", fontWeight: 500, textDecoration: "none" }}>
          <ArrowLeft size={16} />
          Volver a Restaurantes
        </Link>
      </div>

      <div className="customer-dashboard-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "24px", flexWrap: "wrap", gap: "14px" }}>
        <div>
          <h1 style={{ fontSize: "clamp(22px, 5vw, 28px)", fontWeight: 700, color: "var(--text-primary)", margin: 0, letterSpacing: "-0.5px" }}>
            Hola, {user?.name?.split(" ")[0]}
          </h1>
          <p style={{ color: "var(--text-secondary)", margin: "4px 0 0 0", fontSize: "14px" }}>
            Aquí ves tus pedidos, tus reservas y tu plan Plus.
          </p>
        </div>

        <button
          onClick={() => setPreferencesModalOpen(true)}
          className="customer-dashboard-pref-btn"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "8px",
            padding: "9px 18px",
            backgroundColor: "var(--surface)",
            border: "1px solid color-mix(in srgb, var(--brand-red) 30%, transparent)",
            borderRadius: "var(--r-ctl)",
            color: "var(--brand-red)",
            fontWeight: 600,
            fontSize: "13px",
            cursor: "pointer",
            boxShadow: "0 2px 6px color-mix(in srgb, var(--brand-red) 8%, transparent)",
            transition: "all 0.2s ease",
            whiteSpace: "nowrap"
          }}
        >
          <Sparkles size={15} />
          Mis Preferencias Gastronómicas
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
          {/* Subscription Card GoEats Plus - Active */}
      {user?.isPlus ? (
        <div style={{
          background: "linear-gradient(135deg, #fffaea 0%, #fff4d4 100%)",
          border: "2px solid var(--brand-yellow)",
          borderRadius: "var(--radius-md)",
          padding: "24px",
          marginBottom: "30px",
          position: "relative",
          overflow: "hidden"
        }}>
          <div style={{
            position: "absolute",
            top: "12px",
            right: "12px",
            backgroundColor: "var(--brand-yellow)",
            color: "#000000",
            fontWeight: 700,
            fontSize: "13px",
            padding: "4px 10px",
            borderRadius: "var(--r-tag)",
            letterSpacing: "0.5px"
          }}>
            MIEMBRO PLUS
          </div>
          <div style={{ display: "flex", gap: "16px", alignItems: "flex-start" }}>
            <div style={{
              backgroundColor: "var(--tint-yellow)",
              color: "var(--brand-yellow)",
              padding: "12px",
              borderRadius: "var(--r-ctl)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center"
            }}>
              <Award size={32} style={{ color: "#ffca26" }} />
            </div>
            <div style={{ flex: 1 }}>
              <h3 style={{ fontSize: "18px", fontWeight: 700, color: "var(--text-primary)", margin: "0 0 4px 0" }}>
                Club GoEats Plus
              </h3>
              <p style={{ fontSize: "14px", color: "var(--text-secondary)", margin: "0 0 16px 0", maxWidth: "600px" }}>
                ¡Felicidades! Tu membresía está activa. Tienes envíos gratuitos ilimitados en todos tus pedidos delivery. Tus pedidos son priorizados y no cobran comisión al repartidor, lo que incentiva un servicio impecable.
              </p>
              <button
                onClick={handleTogglePlus}
                disabled={plusLoading}
                style={{
                  backgroundColor: "var(--brand-red)",
                  color: "#ffffff",
                  border: "none",
                  padding: "10px 20px",
                  borderRadius: "var(--r-ctl)",
                  fontSize: "13px",
                  fontWeight: 500,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  boxShadow: "0 4px 10px rgba(0,0,0,0.1)",
                  transition: "all 0.2s ease"
                }}
              >
                {plusLoading ? (
                  <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} />
                ) : (
                  "Cancelar Membresía Plus"
                )}
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* If not plus, check for pending subscription */
        (() => {
          const pendingOrder = saasOrders.find(o => o.type === "PLUS_SUBSCRIPTION" && o.status === "PENDING");
          if (pendingOrder) {
            return (
              <div style={{
                background: "linear-gradient(135deg, #fdf8ee 0%, #f7f0de 100%)",
                border: "1px dashed #737373",
                borderRadius: "var(--radius-md)",
                padding: "24px",
                marginBottom: "30px",
                display: "flex",
                gap: "16px",
                alignItems: "center"
              }}>
                <div style={{
                  backgroundColor: "var(--brand-cream)",
                  padding: "12px",
                  borderRadius: "var(--r-ctl)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center"
                }}>
                  <Clock size={32} style={{ color: "var(--text-secondary)" }} />
                </div>
                <div style={{ flex: 1 }}>
                  <h3 style={{ fontSize: "17px", fontWeight: 700, color: "var(--text-primary)", margin: "0 0 4px 0" }}>
                    Solicitud de Suscripción Pendiente
                  </h3>
                  <p style={{ fontSize: "14px", color: "var(--text-secondary)", margin: "0", maxWidth: "700px" }}>
                    Has solicitado el <strong>{pendingOrder.planName}</strong> (${pendingOrder.amount.toFixed(2)}) utilizando pago por <strong>{pendingOrder.paymentMethod === "TRANSFER" ? "Transferencia Bancaria" : "Tarjeta"}</strong>.
                    El SuperAdministrador revisará tu comprobante a la brevedad para activar tus beneficios.
                  </p>
                </div>
              </div>
            );
          }

          // If no active or pending plus subscription, show plan checkout flow
          return (
            <div className="cd-plus" style={{
              backgroundColor: "var(--brand-yellow-soft)",
              color: "var(--brand-black)",
              border: "1px solid color-mix(in srgb, var(--brand-yellow) 45%, transparent)",
              borderRadius: "var(--radius-lg)",
              padding: "24px",
              marginBottom: "30px"
            }}>
              <div style={{ display: "flex", gap: "16px", alignItems: "flex-start", marginBottom: "20px" }}>
                <div style={{
                  backgroundColor: "var(--ink-block)",
                  color: "var(--brand-yellow)",
                  padding: "12px",
                  borderRadius: "var(--r-ctl)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center"
                }}>
                  <Award size={32} style={{ color: "#f86015" }} />
                </div>
                <div>
                  <h3 style={{ fontSize: "18px", fontWeight: 700, color: "var(--text-primary)", margin: "0 0 4px 0" }}>
                    Únete a Club GoEats Plus
                  </h3>
                  <p style={{ fontSize: "14px", color: "var(--brand-black-80)", margin: 0 }}>
                    Disfruta de envíos completamente gratis ($0.00 de envío) en todos los locales de la plataforma. Tus pedidos serán priorizados y los repartidores recibirán un bono adicional pagado por GoEats.
                  </p>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 350px", gap: "25px", alignItems: "start" }} className="mobile-column-stack">
                {/* Plans pricing grid */}
                <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  <h4 style={{ fontSize: "14px", fontWeight: 600, margin: "0" }}>Elige tu Plan:</h4>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "12px" }}>
                    {plans.filter(p => p.type === "PLUS_SUBSCRIPTION").map((plan, idx) => (
                      <div
                        key={idx}
                        onClick={() => setSelectedPlan(plan)}
                        className={`cd-plan${selectedPlan?.name === plan.name ? " is-on" : ""}`}
                        style={{
                          borderRadius: "var(--radius-sm)",
                          padding: "16px",
                          cursor: "pointer",
                          display: "flex",
                          flexDirection: "column",
                          gap: "8px",
                          transition: "all 0.2s ease"
                        }}
                      >
                        <div style={{ fontWeight: 600, fontSize: "13px" }}>{plan.name}</div>
                        <div style={{ fontSize: "22px", fontWeight: 700, color: "var(--text-primary)" }}>
                          ${plan.amount.toFixed(2)}
                        </div>
                        <p style={{ fontSize: "13px", color: "var(--text-muted)", margin: 0 }}>{plan.description}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Subscription Checkout Box */}
                <div style={{
                  backgroundColor: "var(--surface)",
                  border: "none",
                  borderRadius: "var(--radius-md)",
                  padding: "20px"
                }}>
                  <h4 style={{ fontSize: "14px", fontWeight: 600, margin: "0 0 12px 0" }}>Confirmar Suscripción</h4>
                  {selectedPlan ? (
                    <form onSubmit={handleBuySubscription}>
                      <div style={{ marginBottom: "12px", padding: "8px 12px", backgroundColor: "var(--bg-secondary)", borderRadius: "4px", border: "1px solid var(--border-light)" }}>
                        <div style={{ fontSize: "13px", color: "var(--text-muted)", fontWeight: 600 }}>PLAN:</div>
                        <div style={{ fontWeight: 600, fontSize: "13px" }}>{selectedPlan.name}</div>
                        <div style={{ fontSize: "16px", fontWeight: 600, color: "var(--text-primary)" }}>${selectedPlan.amount.toFixed(2)}</div>
                      </div>

                      {/* Payment Method Selector */}
                      <div style={{ marginBottom: "12px" }}>
                        <label style={{ fontSize: "13px", fontWeight: 500, display: "block", marginBottom: "6px" }}>Forma de Pago</label>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                          <button
                            disabled={!CARD_PAYMENTS_ENABLED}
                            title={CARD_PAYMENTS_ENABLED ? undefined : "El pago con tarjeta estará disponible pronto"}
                            type="button"
                            onClick={() => {
                              setPaymentMethod("CARD");
                              setPaymentReceipt("");
                              setPayphoneTransactionId("");
                            }}
                            style={{
                              padding: "6px",
                              fontSize: "13px",
                              cursor: "pointer",
                              borderRadius: "4px",
                              border: paymentMethod === "CARD" ? "1px solid var(--brand-yellow)" : "1px solid var(--border-light)",
                              backgroundColor: paymentMethod === "CARD" ? "color-mix(in srgb, var(--brand-yellow) 8%, transparent)" : "var(--bg-primary)",
                              fontWeight: paymentMethod === "CARD" ? "bold" : "normal"
                            }}
                          >
                            {systemIconForEmoji("💳")} {CARD_PAYMENTS_ENABLED ? "Tarjeta" : "Tarjeta (pronto)"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPaymentMethod("TRANSFER");
                              setPayphoneTransactionId("");
                            }}
                            style={{
                              padding: "6px",
                              fontSize: "13px",
                              cursor: "pointer",
                              borderRadius: "4px",
                              border: paymentMethod === "TRANSFER" ? "1px solid var(--brand-yellow)" : "1px solid var(--border-light)",
                              backgroundColor: paymentMethod === "TRANSFER" ? "color-mix(in srgb, var(--brand-yellow) 8%, transparent)" : "var(--bg-primary)",
                              fontWeight: paymentMethod === "TRANSFER" ? "bold" : "normal"
                            }}
                          >
                            {systemIconForEmoji("🏦")} Transferencia
                          </button>
                        </div>
                      </div>

                      {/* Card flow */}
                      {paymentMethod === "CARD" && (
                        <div style={{ marginBottom: "16px" }}>
                          {payphoneTransactionId ? (
                            <div style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "6px",
                              backgroundColor: "rgba(30, 143, 78, 0.05)",
                              border: "1px solid var(--success)",
                              padding: "8px",
                              borderRadius: "4px",
                              color: "var(--success)",
                              fontSize: "13px"
                            }}>
                              <CheckCircle size={14} />
                              <div>
                                <div style={{ fontWeight: 600 }}>Pago Aprobado</div>
                                <div style={{ fontSize: "13px" }}>ID: {payphoneTransactionId}</div>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setShowPayphoneSimulator(true)}
                              style={{
                                width: "100%",
                                padding: "8px",
                                backgroundColor: "var(--brand-orange)",
                                color: "#ffffff",
                                border: "none",
                                borderRadius: "4px",
                                fontSize: "13px",
                                fontWeight: 600,
                                cursor: "pointer"
                              }}
                            >
                              Pagar con Tarjeta (Payphone)
                            </button>
                          )}
                        </div>
                      )}

                      {/* Transfer flow */}
                      {paymentMethod === "TRANSFER" && (
                        <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "16px" }}>
                          <PlatformBankInfo />

                          <div>
                            <label style={{ fontSize: "13px", fontWeight: 500, display: "block", marginBottom: "4px" }}>Foto Comprobante</label>
                            <input
                              type="file"
                              accept="image/*"
                              required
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
                              style={{ width: "100%", fontSize: "13px" }}
                            />
                          </div>
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={submittingSub || (paymentMethod === "CARD" && !payphoneTransactionId) || (paymentMethod === "TRANSFER" && !paymentReceipt)}
                        style={{
                          width: "100%",
                          padding: "10px",
                          backgroundColor: "var(--ink-block)",
                          color: "#ffffff",
                          border: "none",
                          borderRadius: "4px",
                          fontSize: "13px",
                          fontWeight: 600,
                          cursor: "pointer"
                        }}
                      >
                        {submittingSub ? "Procesando..." : "Confirmar Suscripción"}
                      </button>
                    </form>
                  ) : (
                    <p style={{ color: "var(--text-secondary)", fontSize: "13px", margin: 0, textAlign: "center", padding: "15px 0" }}>
                      Selecciona un plan para iniciar tu checkout.
                    </p>
                  )}
                </div>
              </div>
            </div>
          );
        })()
      )}
          </div>

      {/* Stats Cards Row */}
      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))",
        gap: "14px",
        marginBottom: "30px"
      }}>
        {/* Metric 1 */}
        <div style={{
          backgroundColor: "var(--bg-secondary)",
          border: "1px solid var(--border-light)",
          borderRadius: "var(--radius-md)",
          padding: "20px",
          display: "flex",
          alignItems: "center",
          gap: "16px"
        }}>
          <div className="cd-stat-ico tone-red">
            <ShoppingBag size={24} />
          </div>
          <div>
            <div style={{ fontSize: "13px", color: "var(--text-muted)", fontWeight: 500 }}>PEDIDOS HECHOS</div>
            <div style={{ fontSize: "24px", fontWeight: 700, color: "var(--text-primary)" }}>{stats.totalOrders}</div>
            {(stats.cancelledOrders ?? 0) > 0 && (
              <div style={{ fontSize: "12px", color: "var(--text-muted)", marginTop: "2px" }}>
                {stats.cancelledOrders === 1 ? "1 cancelado, no se cuenta" : `${stats.cancelledOrders} cancelados, no se cuentan`}
              </div>
            )}
          </div>
        </div>

        {/* Metric 2 */}
        <div style={{
          backgroundColor: "var(--bg-secondary)",
          border: "1px solid var(--border-light)",
          borderRadius: "var(--radius-md)",
          padding: "20px",
          display: "flex",
          alignItems: "center",
          gap: "16px"
        }}>
          <div className="cd-stat-ico tone-yellow">
            <TrendingUp size={24} />
          </div>
          <div>
            <div style={{ fontSize: "13px", color: "var(--text-muted)", fontWeight: 500 }}>TOTAL GASTADO</div>
            <div style={{ fontSize: "24px", fontWeight: 700, color: "var(--text-primary)" }}>${stats.totalSpent.toFixed(2)}</div>
            <div style={{ fontSize: "12px", color: "var(--text-muted)" }}>Pedidos y envíos</div>
          </div>
        </div>

        {/* Metric 3 */}
        <div style={{
          backgroundColor: "var(--bg-secondary)",
          border: "1px solid var(--border-light)",
          borderRadius: "var(--radius-md)",
          padding: "20px",
          display: "flex",
          alignItems: "center",
          gap: "16px"
        }}>
          <div className="cd-stat-ico tone-black">
            <Check size={24} />
          </div>
          <div>
            <div style={{ fontSize: "13px", color: "var(--text-muted)", fontWeight: 500 }}>LOCAL PREFERIDO</div>
            <div style={{ fontSize: "18px", fontWeight: 700, color: "var(--text-primary)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "160px" }}>
              {stats.favoriteRestaurant}
            </div>
          </div>
        </div>
      </div>

      {/* Orders History Section */}
      <div style={{
        backgroundColor: "var(--bg-secondary)",
        border: "1px solid var(--border-light)",
        borderRadius: "var(--radius-md)",
        padding: "24px"
      }}>
        <h2 style={{ fontSize: "18px", fontWeight: 700, color: "var(--text-primary)", margin: "0 0 20px 0" }}>
          Mis Pedidos Recientes
        </h2>

        {orders.length === 0 ? (
          <EmptyState
            title="¡Tu primera comida te espera!"
            message="Aún no has hecho ningún pedido. Elige un restaurante de Loja y pide lo que se te antoje."
            action={<button type="button" className="glow-btn" onClick={() => navigate("/restaurants")}>Ver restaurantes</button>}
          />
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
            {orders.map((order) => {
              const active = order.status !== "DELIVERED" && order.status !== "CANCELLED";
              const colors = getStatusColor(order.status);

              return (
                <div 
                  key={order.id} 
                  style={{
                    border: "1px solid var(--border-light)",
                    borderRadius: "var(--radius-sm)",
                    padding: "16px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "12px",
                    backgroundColor: "var(--bg-secondary)",
                    transition: "all 0.2s ease"
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "8px" }}>
                    <div>
                      <h4 style={{ fontSize: "15px", fontWeight: 600, margin: 0 }}>
                        {order.restaurant.name}
                      </h4>
                      <div style={{ fontSize: "13px", color: "var(--text-muted)", marginTop: "2px" }}>
                        {new Date(order.createdAt).toLocaleString("es-EC", { dateStyle: "short", timeStyle: "short" })}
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

                  {active && <OrderTracker order={order} compact />}

                  {active && order.type === "DELIVERY" && order.deliveryPin && (
                    <DeliveryPinBox pin={order.deliveryPin} />
                  )}

                  {/* Items summary */}
                  <div style={{ fontSize: "13px", color: "var(--text-secondary)", borderTop: "1px solid var(--border-light)", borderBottom: "1px solid var(--border-light)", padding: "10px 0" }}>
                    {order.items.map((item, idx) => (
                      <div key={idx} style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
                        <span>
                          {item.quantity}x {item.variant.menuItem.name} {item.variant.name !== "Unidad" ? `(${item.variant.name})` : ""}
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
                    <div style={{ fontSize: "14px", fontWeight: 700 }}>
                      Total: <span style={{ color: "var(--accent-primary)" }}>${order.total.toFixed(2)}</span>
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
                          style={{
                            backgroundColor: "var(--ink-block)",
                            color: "var(--brand-white)",
                            border: "none",
                            padding: "6px 14px",
                            borderRadius: "4px",
                            fontSize: "13px",
                            fontWeight: 600,
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: "4px"
                          }}
                        >
                          <Utensils size={13} style={{ color: "var(--brand-yellow)" }} aria-hidden="true" />
                          Volver a mi mesa
                        </button>
                      )}
                      {active ? (
                        <button
                          onClick={() => openTrackingModal(order)}
                          style={{
                            backgroundColor: "var(--accent-primary)",
                            color: "#ffffff",
                            border: "none",
                            padding: "6px 14px",
                            borderRadius: "4px",
                            fontSize: "13px",
                            fontWeight: 500,
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: "4px"
                          }}
                        >
                          <MapPin size={13} />
                          Seguimiento
                        </button>
                      ) : (
                        <button
                          onClick={() => handleOrderAgain(order)}
                          style={{
                            backgroundColor: "rgba(0, 0, 0, 0.05)",
                            color: "var(--text-primary)",
                            border: "1px solid var(--border-light)",
                            padding: "6px 14px",
                            borderRadius: "4px",
                            fontSize: "13px",
                            fontWeight: 500,
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: "4px"
                          }}
                        >
                          <RefreshCw size={12} />
                          Pedir de Nuevo
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setSupportOrder(order);
                          setIsSupportOpen(true);
                        }}
                        style={{
                          backgroundColor: "var(--surface-warm)",
                          color: "var(--text-secondary)",
                          border: "1px solid var(--border-light)",
                          padding: "6px 12px",
                          borderRadius: "4px",
                          fontSize: "13px",
                          fontWeight: 500,
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: "4px"
                        }}
                        title="Reportar problema o solicitar asistencia con esta orden"
                      >
                        <HelpCircle size={13} color="#000000" />
                        Ayuda
                      </button>
                    </div>
                  </div>

                  {order.status === "DELIVERED" && (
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
            })}
          </div>
        )}
      </div>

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

      {/* Payphone Simulator Modal */}
      {showPayphoneSimulator && selectedPlan && createPortal(
        <div className="global-modal-overlay" onClick={(e) => {
          if (e.target === e.currentTarget) setShowPayphoneSimulator(false);
        }}>
          <div className="global-modal-card" style={{ maxWidth: "380px", padding: "25px" }} onClick={(e) => e.stopPropagation()}>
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
                Estás realizando un pago de suscripción por <strong>${selectedPlan.amount.toFixed(2)}</strong> a favor de GoEats SaaS.
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <label style={{ fontSize: "13px", fontWeight: 500 }}>Número de Tarjeta</label>
                <input type="text" style={{ padding: "8px", borderRadius: "4px", border: "1px solid var(--border-light)", backgroundColor: "var(--bg-primary)", color: "var(--text-primary)" }} placeholder="4111 1111 1111 1111" defaultValue="4111 1111 1111 1111" />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                  <label style={{ fontSize: "13px", fontWeight: 500 }}>Vencimiento</label>
                  <input type="text" style={{ padding: "8px", borderRadius: "4px", border: "1px solid var(--border-light)", backgroundColor: "var(--bg-primary)", color: "var(--text-primary)" }} placeholder="12/28" defaultValue="12/28" />
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                  <label style={{ fontSize: "13px", fontWeight: 500 }}>CVV</label>
                  <input type="password" style={{ padding: "8px", borderRadius: "4px", border: "1px solid var(--border-light)", backgroundColor: "var(--bg-primary)", color: "var(--text-primary)" }} placeholder="123" defaultValue="123" />
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  const simulatedId = `PAY-${Math.random().toString(36).substring(2, 11).toUpperCase()}`;
                  setPayphoneTransactionId(simulatedId);
                  setShowPayphoneSimulator(false);
                }}
                style={{
                  width: "100%",
                  padding: "12px",
                  backgroundColor: "var(--brand-orange)",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: "4px",
                  fontWeight: 600,
                  cursor: "pointer",
                  marginTop: "10px"
                }}
              >
                Confirmar Pago de Suscripción
              </button>
            </div>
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
