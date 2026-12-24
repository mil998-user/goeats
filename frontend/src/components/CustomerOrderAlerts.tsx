// Tells the customer, on any page, that the order went to the kitchen, is ready or is on its way,
// and shows the open order at the top of the restaurants page.
import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Bike, ChefHat, ChevronRight, PartyPopper, ShoppingBag, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useSocket } from "../context/SocketContext";
import { canShop, isShopPath, workPlace } from "../utils/shopper";
import { apiRequest } from "../utils/api";
import { OrderTracker, type TrackableOrder } from "./OrderTracker";

type CustomerOrder = TrackableOrder & { id: number; restaurant: TrackableOrder["restaurant"] & { name: string } };

const isOpen = (order: CustomerOrder) => order.status !== "DELIVERED" && order.status !== "CANCELLED";
const STRIP_MAX_AGE_MS = 24 * 60 * 60 * 1000;

// Orders of the customer, asked again with every notice, reconnection or return to the page.
// null until the first answer.
function useCustomerOrders(): CustomerOrder[] | null {
  const { user, isAuthenticated } = useAuth();
  const { socket } = useSocket();
  const customerId = isAuthenticated && user && canShop(user.role) ? user.id : null;
  // Someone at work hears about every order of the restaurant: there, only their own purchases make this ask again
  const { pathname } = useLocation();
  const shopping = !workPlace(user?.role) || isShopPath(pathname);
  const [loaded, setLoaded] = useState<{ customerId: number; orders: CustomerOrder[] } | null>(null);

  useEffect(() => {
    if (!customerId) return;
    let cancelled = false;
    let timer: number | undefined;
    let own: number[] = [];
    const load = async () => {
      try {
        const res = await apiRequest("/orders/customer/my-orders");
        if (cancelled) return;
        const orders: CustomerOrder[] = res.orders || [];
        own = orders.filter(isOpen).map((order) => order.id);
        own.forEach((id) => socket?.emit("join-order", id));
        setLoaded({ customerId: Number(customerId), orders });
      } catch {
        // Asked again with the next notice
      }
    };
    const refresh = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(load, 300);
    };
    const onStatus = (data?: { orderId?: number; id?: number }) => {
      if (shopping || own.includes(Number(data?.orderId ?? data?.id))) refresh();
    };
    const onVisible = () => {
      if (!document.hidden) refresh();
    };
    load();
    socket?.on("order-status-updated", onStatus);
    socket?.on("connect", refresh);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      socket?.off("order-status-updated", onStatus);
      socket?.off("connect", refresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [customerId, socket, shopping]);

  return customerId && loaded?.customerId === Number(customerId) ? loaded.orders : null;
}

// Collecting the food keeps the same status, but the customer has to know
const phaseOf = (order: CustomerOrder) => (order.status === "DELIVERING" && order.pickedUpAt !== null ? "ON_THE_WAY" : order.status);

interface Notice {
  orderId: number;
  title: string;
  text: string;
  Icon: React.ElementType;
  stays: boolean;
}

function noticeFor(order: CustomerOrder): Notice | null {
  const place = order.restaurant.name;
  const base = { orderId: order.id, stays: false };
  switch (order.status) {
    case "PREPARING":
      return { ...base, title: "Tu pedido está en cocina", text: `${place} lo está preparando.`, Icon: ChefHat };
    case "READY":
      if (order.type === "TAKEOUT") return { ...base, title: "¡Tu pedido está listo!", text: `Ya puedes retirarlo en ${place}.`, Icon: ShoppingBag, stays: true };
      if (order.type === "DELIVERY") return { ...base, title: "Tu pedido está listo", text: "Buscamos un motorizado para llevártelo.", Icon: ShoppingBag };
      return { ...base, title: "¡Tu pedido está listo!", text: "Ya te lo llevan a la mesa.", Icon: ShoppingBag };
    case "DELIVERING":
      if (order.pickedUpAt === null) return { ...base, title: "Ya tienes motorizado", text: `${order.deliveryDriver?.name?.split(" ")[0] || "El motorizado"} va a retirar tu pedido en ${place}.`, Icon: Bike };
      return { ...base, title: "Tu pedido va en camino", text: "Ten a mano tu código de entrega.", Icon: Bike, stays: true };
    case "DELIVERED":
      return { ...base, title: order.type === "TAKEOUT" ? "Pedido retirado" : "Pedido entregado", text: "¡Buen provecho!", Icon: PartyPopper };
    case "CANCELLED":
      return { ...base, title: "Pedido cancelado", text: `Revisa el motivo del pedido de ${place} en Mis pedidos.`, Icon: X, stays: true };
    default:
      return null;
  }
}

// Short bell; browsers allow it once the customer has touched the page
function ring() {
  try {
    navigator.vibrate?.([200, 100, 200]);
    const ctx = new AudioContext();
    [880, 1318.5].forEach((freq, i) => {
      const start = ctx.currentTime + i * 0.18;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.25, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.45);
    });
    window.setTimeout(() => void ctx.close(), 1200);
  } catch {
    // Without sound the notice is still on screen
  }
}

export const CustomerOrderAlerts: React.FC = () => {
  const orders = useCustomerOrders();
  const known = useRef<Map<number, string> | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    if (!orders) {
      known.current = null;
      setNotice(null);
      return;
    }
    const before = known.current;
    known.current = new Map(orders.map((order) => [order.id, phaseOf(order)]));
    // The first answer is only the starting point. An order placed later starts as pending
    if (!before) return;
    const changed = orders.find((order) => (before.get(order.id) ?? "PENDING") !== phaseOf(order));
    const next = changed && noticeFor(changed);
    if (next) {
      setNotice(next);
      ring();
    }
  }, [orders]);

  useEffect(() => {
    if (!notice || notice.stays) return;
    const timer = window.setTimeout(() => setNotice(null), 10000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  return (
    <div className="order-alert-live" role="status">
      {notice && (
        <div className="order-alert" key={`${notice.orderId}-${notice.title}`}>
          <span className="order-alert-ico"><notice.Icon size={24} aria-hidden="true" /></span>
          <div className="order-alert-text">
            <strong>{notice.title}</strong>
            <span>{notice.text}</span>
            <Link to="/customer/dashboard" onClick={() => setNotice(null)}>Ver pedido #{notice.orderId}</Link>
          </div>
          <button type="button" className="order-alert-close" onClick={() => setNotice(null)} aria-label="Cerrar aviso">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
};

export const OpenOrderStrip: React.FC = () => {
  const orders = useCustomerOrders();
  const open = (orders || []).filter((order) => isOpen(order) && Date.now() - new Date(order.createdAt).getTime() < STRIP_MAX_AGE_MS);
  if (open.length === 0) return null;
  const order = open[0];

  return (
    <section className="open-order" aria-label="Tu pedido en curso">
      <div className="open-order-head">
        <strong>Pedido #{order.id} · {order.restaurant.name}</strong>
        <Link to="/customer/dashboard">
          {open.length > 1 ? `Ver mis ${open.length} pedidos` : "Ver pedido"} <ChevronRight size={16} aria-hidden="true" />
        </Link>
      </div>
      <OrderTracker order={order} compact />
    </section>
  );
};
