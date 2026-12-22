import { appConfirm, appPrompt } from "../components/AppDialogs";
import { useNow } from "../utils/useNow";
import { getReservedSoon, getShownReservation, reservationPeople, reservationWhen, type TableReservation } from "../utils/tableReservation";
import { TableGlyph } from "../components/TableGlyph";
import React, { useEffect, useState, useRef } from "react";
import { useSocket } from "../context/SocketContext";
import { apiRequest } from "../utils/api";
import { useAuth } from "../context/AuthContext";
import { Link, useSearchParams } from "react-router-dom";
import {
  ShoppingBag,
  Utensils,
  Plus,
  Minus,
  Trash2,
  DollarSign,
  Search,
  CheckCircle2,
  Truck,
  Sliders,
  X,
  Store,
  Bell,
  Volume2,
  VolumeX,
  LayoutGrid,
  Armchair,
  AlertTriangle,
  Coffee,
  Soup,
  Wheat,
  Beef,
  Sandwich,
  CupSoda,
  CakeSlice,
  Salad,
  Clock,
  MousePointerClick,
  Printer,
  ChefHat,
  Phone,
  MonitorCheck,
  MapPin
} from "lucide-react";
import { splitTakeAway } from "../utils/takeAway";
import { printComanda } from "../utils/comanda";
import { getPaymentSplit } from "../utils/orderMoney";


export interface WaiterNotification {
  id: string;
  type: "ALMOST_READY" | "ALL_READY" | "CALL_WAITER";
  orderId: number;
  tableId?: number | null;
  tableNumber?: string;
  tableName: string;
  mozoId?: number | null;
  readyItems: number;
  totalItems: number;
  itemJustReady?: string;
  title: string;
  message: string;
  timestamp: string;
  read?: boolean;
}

interface Table {
  id: number;
  number: string;
  capacity: number;
  status: "FREE" | "OCCUPIED";
  reservations?: TableReservation[];
}

interface DiningArea {
  id: number;
  name: string;
  tables: Table[];
}

interface MenuItemVariant {
  id: number;
  name: string;
  price: number;
  regularPrice?: number | null; // normal price while the dish is on promotion
  stockLimit: number | null;
  options: string | null;
}

interface MenuItem {
  id: number;
  name: string;
  description: string | null;
  image: string | null;
  variants: MenuItemVariant[];
}

interface MenuCategory {
  id: number;
  name: string;
  items: MenuItem[];
}

interface CartItem {
  variantId: number;
  name: string;
  menuItemName: string;
  price: number;
  quantity: number;
  comments: string;
  takeAway: boolean;
  // How far the dish of a saved order is; new dishes have none
  status?: ItemStatus;
}

type ItemStatus = "PENDING" | "PREPARING" | "READY" | "SERVED";
const ITEM_STATE_LABEL: Record<ItemStatus, string> = {
  PENDING: "En cocina",
  PREPARING: "En cocina",
  READY: "Listo para servir",
  SERVED: "Servido",
};

// A dish can be twice in the cart: once to eat at the table and once to take away
const cartKey = (item: { variantId: number; takeAway?: boolean }) => `${item.variantId}:${item.takeAway ? 1 : 0}`;

// Dish note of a saved order, without the "PARA LLEVAR" tag, which goes to its own field in the cart
const cartNote = (comments?: string | null) => {
  const { takeAway, note } = splitTakeAway(comments);
  return { comments: note, takeAway };
};

// A dish of an order as the server sends it
interface SavedOrderItem {
  variantId: number;
  price: number;
  quantity: number;
  status: ItemStatus;
  comments?: string | null;
  variant: { name: string; menuItem: { name: string } };
}

// Dishes of a saved order shown in the cart, with how far each one is
const orderItemsToCart = (items: SavedOrderItem[]): CartItem[] =>
  items.map((item) => ({
    variantId: item.variantId,
    name: item.variant.name,
    menuItemName: item.variant.menuItem.name,
    price: item.price,
    quantity: item.quantity,
    status: item.status,
    ...cartNote(item.comments)
  }));

// What changes an order: dishes, amounts, notes and take away (not how far each dish is)
const cartSignature = (items: CartItem[]) =>
  JSON.stringify(items.map((i) => [i.variantId, i.quantity, i.comments, !!i.takeAway]));

// The least advanced state of the dishes that share a line in the cart
const lineStatus = (items: Pick<SavedOrderItem, "variantId" | "status" | "comments">[], line: CartItem): ItemStatus | undefined => {
  const same = items.filter((it) => cartKey({ variantId: it.variantId, takeAway: cartNote(it.comments).takeAway }) === cartKey(line));
  if (same.length === 0) return line.status;
  const order: ItemStatus[] = ["PENDING", "PREPARING", "READY", "SERVED"];
  return order.find((st) => same.some((it) => it.status === st));
};

interface Client {
  id: number;
  name: string;
  identification: string;
  typeId: string;
  address: string;
  email: string;
  phone: string;
}

export const POS: React.FC = () => {
  const { user } = useAuth();
  const { socket } = useSocket();
  const isLoadingOrderRef = useRef(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const viewParam = searchParams.get("view") || "menu";

  const now = useNow();
  const [diningAreas, setDiningAreas] = useState<DiningArea[]>([]);
  const [menuCategories, setMenuCategories] = useState<MenuCategory[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<number | null>(null);
  const [selectedTable, setSelectedTable] = useState<Table | null>(null);
  
  // Cart & Order State
  const [cart, setCart] = useState<CartItem[]>([]);
  // Cashier mode to add dishes of a table order that the customer takes away (only those go to kitchen as take-away)
  const [addTakeAway, setAddTakeAway] = useState(false);
  const [orderType, setOrderType] = useState<"DINE_IN" | "TAKEOUT" | "DELIVERY">("DINE_IN");
  // Only the cashier or owner marks take-away dishes, and only on table orders (the waiter never sees it)
  const canMarkTakeAway = orderType === "DINE_IN" && user?.role !== "MOZO";
  const addingTakeAway = canMarkTakeAway && addTakeAway;
  useEffect(() => setAddTakeAway(false), [selectedTable?.id, orderType]);
  const isWaiter = user?.role === "MOZO";
  // The cashier has no menu on the tables view: "Para llevar" opens it for the chosen table, "Para la mesa" goes back
  const chooseTakeAway = (takeAway: boolean) => {
    setAddTakeAway(takeAway);
    if (user?.role === "CAJERO") {
      setSearchParams({ view: takeAway ? "menu" : "tables" });
      setActiveMobileTab(takeAway ? "menu" : "tables");
    }
  };
  const [customerName, setCustomerName] = useState("Varios");
  const [orderComments, setOrderComments] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [deliveryReference, setDeliveryReference] = useState("");
  const [deliveryPhone, setDeliveryPhone] = useState("");
  const [activeOrderId, setActiveOrderId] = useState<number | null>(null);
  const [activeMobileTab, setActiveMobileTab] = useState<"menu" | "tables" | "cart">("menu");

  // Sync floating elements when cart pill is visible on mobile
  useEffect(() => {
    if (cart.length > 0 && activeMobileTab !== "cart") {
      document.body.classList.add("has-mobile-cart-pill");
    } else {
      document.body.classList.remove("has-mobile-cart-pill");
    }
    return () => {
      document.body.classList.remove("has-mobile-cart-pill");
    };
  }, [cart.length, activeMobileTab]);

  // Search input state
  const [searchTerm, setSearchTerm] = useState("");

  // External (Delivery/Takeout) Orders State
  const [externalOrders, setExternalOrders] = useState<any[]>([]);
  const [activeOrderObj, setActiveOrderObj] = useState<any>(null);

  // Active cashier session check
  const [hasCashSession, setHasCashSession] = useState(false);
  const [registers, setRegisters] = useState<any[]>([]);
  const [selectedRegisterId, setSelectedRegisterId] = useState("");
  const [openAmount, setOpenAmount] = useState("0");

  // Checkout Modal State
  const [showCheckout, setShowCheckout] = useState(false);
  const [documentTypes, setDocumentTypes] = useState<any[]>([]);
  const [selectedDocTypeId, setSelectedDocTypeId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "card" | "transfer" | "mixed">("cash");
  const [mixedParts, setMixedParts] = useState({ cash: "", card: "", transfer: "" });
  const [discount, setDiscount] = useState("0.00");
  // Off by default: the SRI connection is not set up yet, so the cashier turns it on only when the restaurant has it
  const [fiscalEmit, setFiscalEmit] = useState(false);
  // Blocks a second click while the order is being sent, so it is not saved twice
  const [placingOrder, setPlacingOrder] = useState(false);
  // The order as it came from the server, to know if the cart has something new to send
  const [loadedCartSig, setLoadedCartSig] = useState("");
  // Platos de la cuenta al cargarla: el servidor no guarda si mientras tanto alguien sumo platos
  const loadedItemIdsRef = useRef<number[] | null>(null);
  // Hay platos o cambios en el carrito que todavia no se enviaron
  const cartDirtyRef = useRef(false);
  const [servingOrder, setServingOrder] = useState(false);
  const placingOrderRef = useRef(false);

  // Client Search/Register State
  const [clientSearchIdent, setClientSearchIdent] = useState("");
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [showNewClientForm, setShowNewClientForm] = useState(false);
  const [newClientName, setNewClientName] = useState("");
  const [newClientTypeId, setNewClientTypeId] = useState("05"); // Cédula default
  const [newClientIdent, setNewClientIdent] = useState("");
  const [newClientAddress, setNewClientAddress] = useState("");
  const [newClientEmail, setNewClientEmail] = useState("");
  const [newClientPhone, setNewClientPhone] = useState("");
  const [orderCustomer, setOrderCustomer] = useState<{
    name: string;
    typeId: string;
    identification: string;
    email: string;
    phone: string;
    address: string;
  } | null>(null);
  const [showTransferReceiptModal, setShowTransferReceiptModal] = useState(false);

  // Kitchen Notification & Sound State for Waiters
  const [notifications, setNotifications] = useState<WaiterNotification[]>([]);
  const [unreadNotifsCount, setUnreadNotifsCount] = useState(0);
  const [showNotifDrawer, setShowNotifDrawer] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [incomingDeliveryOrder, setIncomingDeliveryOrder] = useState<any>(null);
  const [tableReadinessMap, setTableReadinessMap] = useState<Record<number, {
    status: "ALMOST_READY" | "ALL_READY" | "CALL_WAITER";
    readyItems: number;
    totalItems: number;
    timestamp: string;
  }>>({});

  const playKitchenNotificationSound = (type: "ALMOST_READY" | "ALL_READY" | "CALL_WAITER") => {
    if (!soundEnabled) return;
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const now = audioCtx.currentTime;

      if (type === "ALMOST_READY") {
        // Gentle double-ding (E5 -> G#5) for "Casi Listo"
        const osc1 = audioCtx.createOscillator();
        const gain1 = audioCtx.createGain();
        osc1.type = "sine";
        osc1.frequency.setValueAtTime(659.25, now); // E5
        gain1.gain.setValueAtTime(0.2, now);
        gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
        osc1.connect(gain1);
        gain1.connect(audioCtx.destination);
        osc1.start(now);
        osc1.stop(now + 0.3);

        const osc2 = audioCtx.createOscillator();
        const gain2 = audioCtx.createGain();
        osc2.type = "sine";
        osc2.frequency.setValueAtTime(830.61, now + 0.16); // G#5
        gain2.gain.setValueAtTime(0.25, now + 0.16);
        gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
        osc2.connect(gain2);
        gain2.connect(audioCtx.destination);
        osc2.start(now + 0.16);
        osc2.stop(now + 0.5);
      } else {
        // High-clarity restaurant service bell chime (C6 -> G5 -> E6) for ALL_READY / CALL_WAITER
        const notes = [
          { freq: 1046.50, start: 0, dur: 0.25 },   // C6
          { freq: 783.99, start: 0.18, dur: 0.25 },  // G5
          { freq: 1318.51, start: 0.36, dur: 0.6 }   // E6
        ];
        notes.forEach(note => {
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(note.freq, now + note.start);
          gain.gain.setValueAtTime(0.3, now + note.start);
          gain.gain.exponentialRampToValueAtTime(0.001, now + note.start + note.dur);
          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.start(now + note.start);
          osc.stop(now + note.start + note.dur);
        });
      }
    } catch (e) {
      console.warn("Could not play notification sound:", e);
    }
  };

  const handleSelectTableById = (tableId: number) => {
    for (const area of diningAreas) {
      const tbl = area.tables?.find(t => t.id === tableId);
      if (tbl) {
        handleSelectTable(tbl);
        return;
      }
    }
  };

  const loadExternalOrders = async () => {
    try {
      const orderRes = await apiRequest("/orders?active=1");
      const filtered = orderRes.orders.filter(
        (o: any) => (o.type === "DELIVERY" || o.type === "TAKEOUT") && o.status !== "DELIVERED" && o.status !== "CANCELLED"
      );
      setExternalOrders(filtered);
    } catch (error) {
      console.error("Error loading external orders:", error);
    }
  };

  const handleOpenCashSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRegisterId) {
      alert("Elige una caja.");
      return;
    }
    try {
      const res = await apiRequest("/cash/sessions/open", {
        method: "POST",
        body: JSON.stringify({
          cashRegisterId: parseInt(selectedRegisterId, 10),
          openAmount: parseFloat(openAmount) || 0,
        }),
      });
      if (res.success) {
        alert(res.message || "Sesión de caja abierta con éxito");
        setHasCashSession(true);
        loadInitialData();
      }
    } catch (err: any) {
      alert(err.message || "Error al abrir la sesión de caja");
    }
  };

  const loadInitialData = async () => {
    try {
      // Check active cash session
      const cashRes = await apiRequest("/cash/sessions/active");
      const activeSession = cashRes.session;
      setHasCashSession(!!activeSession);

      if (!activeSession) {
        // Cash register is closed, fetch available registers to show in open cash modal
        const registersRes = await apiRequest("/cash/registers");
        if (registersRes.success) {
          const list = registersRes.registers || [];
          setRegisters(list);
          // Find register assigned to this user, if any
          const assigned = list.find((r: any) => r.assignedUserId === user?.id && r.isActive);
          if (assigned) {
            setSelectedRegisterId(String(assigned.id));
          } else if (list.length > 0) {
            // Select first active register
            const firstActive = list.find((r: any) => r.isActive);
            if (firstActive) {
              setSelectedRegisterId(String(firstActive.id));
            }
          }
        }
      }

      // Load tables & dining areas
      const tableRes = await apiRequest("/tables/dining-areas");
      setDiningAreas(tableRes.diningAreas || []);

      // Load menus
      const menuRes = await apiRequest("/menu/categories");
      setMenuCategories(menuRes.categories || []);
      if (menuRes.categories && menuRes.categories.length > 0) {
        setSelectedCategory(menuRes.categories[0].id);
      }

      setDocumentTypes([
        { id: 1, name: "FACTURA", code: "01" },
        { id: 2, name: "NOTA DE VENTA", code: "02" },
        { id: 4, name: "TICKET", code: "09" },
      ]);
      setSelectedDocTypeId("1");

      // Load external orders
      loadExternalOrders();
    } catch (error) {
      console.error("Error loading POS data:", error);
    }
  };

  useEffect(() => {
    loadInitialData();
  }, []);

  useEffect(() => {
    // The cashier works from the tables; the menu only opens to add take-away dishes to a table
    if (user?.role === "CAJERO" && (!viewParam || (viewParam === "menu" && !addTakeAway))) {
      setSearchParams({ view: "tables" });
    }
    // The waiter picks the table first; the menu opens once he has one
    // Si llega con un pedido o una mesa en el enlace (desde Servicios de Mesa), se espera a cargarlo
    const bringsOrder = ["orderId", "order", "tableId", "table"].some((k) => searchParams.get(k));
    if (user?.role === "MOZO" && viewParam === "menu" && !selectedTable && !isLoadingOrderRef.current && !bringsOrder) {
      setSearchParams({ view: "tables" });
      setActiveMobileTab("tables");
    }
  }, [user, viewParam, addTakeAway, selectedTable, searchParams]);

  useEffect(() => {
    const tableIdParam = searchParams.get("tableId") || searchParams.get("table");
    const orderIdParam = searchParams.get("orderId") || searchParams.get("order");
    // Cada aviso en tiempo real vuelve a pasar por aqui: si el mesero tiene platos sin enviar en esa misma
    // cuenta, no se recarga encima (se perderian). Al enviar, el servidor avisa si el cliente sumo algo (18 dic)
    const sameTable = tableIdParam && selectedTable?.id === parseInt(tableIdParam, 10);
    const sameOrder = orderIdParam && activeOrderId === parseInt(orderIdParam, 10);
    if (cartDirtyRef.current && (sameTable || sameOrder)) return;

    if (diningAreas.length > 0 && tableIdParam) {
      const tid = parseInt(tableIdParam, 10);
      let foundTable = null;
      for (const area of diningAreas) {
        const tbl = area.tables?.find((t: any) => t.id === tid);
        if (tbl) {
          foundTable = tbl;
          break;
        }
      }
      if (foundTable) {
        handleSelectTable(foundTable);
      }
    } else if (orderIdParam) {
      const oid = parseInt(orderIdParam, 10);
      const fetchAndLoadOrder = async () => {
        try {
          isLoadingOrderRef.current = true;
          const res = await apiRequest(`/orders/${oid}`);
          if (res.success && res.order) {
            const order = res.order;
            setActiveOrderId(order.id);
            setCustomerName(order.customerName);
            setOrderComments(order.comments || "");
            setOrderType(order.type);
            const formattedCart = orderItemsToCart(order.items);
            setCart(formattedCart);
            setLoadedCartSig(cartSignature(formattedCart));
            loadedItemIdsRef.current = (order.items || []).map((i: any) => i.id);
            if (order.tableId && diningAreas.length > 0) {
              for (const area of diningAreas) {
                const tbl = area.tables?.find((t: any) => t.id === order.tableId);
                if (tbl) {
                  setSelectedTable(tbl);
                  break;
                }
              }
            }
            // Trigger checkout modal if parameter is passed
            if (searchParams.get("checkout") === "true") {
              openCheckoutModal(order.id);
            }
          }
          isLoadingOrderRef.current = false;
        } catch (err) {
          console.error("Error loading order from search param:", err);
          isLoadingOrderRef.current = false;
        }
      };
      fetchAndLoadOrder();
    }
  }, [diningAreas, searchParams]);

  // Update active order object details
  useEffect(() => {
    if (activeOrderId) {
      const extOrder = externalOrders.find(o => o.id === activeOrderId);
      if (extOrder) {
        setActiveOrderObj(extOrder);
      } else {
        setActiveOrderObj(null);
      }
    } else {
      setActiveOrderObj(null);
    }
  }, [activeOrderId, externalOrders]);

  // Socket updates
  useEffect(() => {
    if (!socket) return;
    
    // When order is updated or table status changes, reload dining areas and external orders
    const handleTableChange = () => {
      apiRequest("/tables/dining-areas").then(res => {
        const areas = res.diningAreas || [];
        setDiningAreas(areas);
        // Clear readiness for tables that have become FREE
        setTableReadinessMap(prev => {
          const updated = { ...prev };
          areas.forEach((a: any) => {
            a.tables?.forEach((t: any) => {
              if (t.status === "FREE" && updated[t.id]) {
                delete updated[t.id];
              }
            });
          });
          return updated;
        });
      });
      loadExternalOrders();
    };

    const handleCashSessionChange = () => {
      loadInitialData();
    };

    const handleWaiterNotification = (notif: any) => {
      console.log("[POS] Received waiter notification:", notif);
      const newNotif: WaiterNotification = {
        id: `${Date.now()}-${Math.random()}`,
        type: notif.type,
        orderId: notif.orderId,
        tableId: notif.tableId,
        tableNumber: notif.tableNumber,
        tableName: notif.tableName,
        mozoId: notif.mozoId,
        readyItems: notif.readyItems,
        totalItems: notif.totalItems,
        itemJustReady: notif.itemJustReady,
        title: notif.title,
        message: notif.message,
        timestamp: notif.timestamp || new Date().toISOString(),
        read: false,
      };

      setNotifications((prev) => [newNotif, ...prev.slice(0, 29)]);
      setUnreadNotifsCount((prev) => prev + 1);

      // Note: Sound, push notifications and top toast are handled globally by KitchenNotificationManager
      if (notif.tableId) {
        setTableReadinessMap((prev) => ({
          ...prev,
          [notif.tableId]: {
            status: notif.type,
            readyItems: notif.readyItems,
            totalItems: notif.totalItems,
            timestamp: notif.timestamp || new Date().toISOString(),
          },
        }));
      }

      playKitchenNotificationSound(notif.type);
      apiRequest("/tables/dining-areas").then((res) => setDiningAreas(res.diningAreas || []));
    };

    const handleNewOrder = (order: any) => {
      handleTableChange();
      if (order && (order.type === "DELIVERY" || order.type === "TAKEOUT")) {
        setIncomingDeliveryOrder(order);
        playKitchenNotificationSound("CALL_WAITER");
      }
    };

    socket.on("order-status-updated", handleTableChange);
    socket.on("new-order", handleNewOrder);
    socket.on("order-cancelled", handleTableChange);
    // An order moved to another table, or tables joined or separated
    socket.on("order-table-changed", handleTableChange);
    socket.on("tables-updated", handleTableChange);
    socket.on("reservation-updated", handleTableChange);
    // Al volver la conexion (senal, celular desbloqueado) se piden los datos de nuevo
    socket.on("connect", handleTableChange);
    socket.on("cash-session-changed", handleCashSessionChange);
    socket.on("waiter-order-notification", handleWaiterNotification);

    return () => {
      socket.off("order-status-updated", handleTableChange);
      socket.off("new-order", handleNewOrder);
      socket.off("order-cancelled", handleTableChange);
      socket.off("order-table-changed", handleTableChange);
      socket.off("tables-updated", handleTableChange);
      socket.off("reservation-updated", handleTableChange);
      socket.off("connect", handleTableChange);
      socket.off("cash-session-changed", handleCashSessionChange);
      socket.off("waiter-order-notification", handleWaiterNotification);
    };
  }, [socket]);

  const handleSelectExternalOrder = (order: any) => {
    setSelectedTable(null); // Deselect table
    setActiveOrderId(order.id);
    setCustomerName(order.customerName);
    setOrderType(order.type);
    setOrderComments(order.comments || "");
    setDeliveryAddress(order.deliveryAddress || "");
    setDeliveryReference(order.deliveryObservation || "");
    setDeliveryPhone(order.deliveryPhone || "");
    
    const formattedCart = orderItemsToCart(order.items);
    setCart(formattedCart);
    setLoadedCartSig(cartSignature(formattedCart));
    loadedItemIdsRef.current = (order.items || []).map((i: any) => i.id);
    
    if (user?.role === "CAJERO") {
      setSearchParams({ view: "external" });
    } else {
      setSearchParams({}); // Return to menu view
    }
  };

  // A free table reserved for the next 2 hours asks before opening it
  const handleTapTable = async (table: Table) => {
    const reserved = table.status === "FREE" ? getReservedSoon(table.reservations) : null;
    if (
      reserved &&
      !(await appConfirm(
        `La mesa ${table.number} está reservada para ${reserved.name} (${reservationWhen(reserved.reservedAt)}, ${reservationPeople(reserved.people)}). ¿Abrirla igual?`
      ))
    ) {
      return;
    }
    handleSelectTable(table);
  };

  // Load existing table order
  const handleSelectTable = async (table: Table) => {
    isLoadingOrderRef.current = true;
    setSelectedTable(table);
    setCart([]);
    setActiveOrderId(null);
    setOrderComments("");
    setCustomerName("Varios");
    setOrderType("DINE_IN");

    if (table.status === "OCCUPIED") {
      try {
        const orderRes = await apiRequest("/orders?type=DINE_IN&active=1");
        // Con varias cuentas abiertas se carga la que falta cobrar
        const openHere = orderRes.orders.filter((o: any) => o.tableId === table.id && o.status !== "DELIVERED" && o.status !== "CANCELLED");
        const tableOrder = openHere.find((o: any) => o.paymentStatus !== "APPROVED" && !o.sale) || openHere[0];
        if (tableOrder) {
          setActiveOrderId(tableOrder.id);
          setCustomerName(tableOrder.customerName);
          setOrderComments(tableOrder.comments || "");
          const formattedCart = orderItemsToCart(tableOrder.items);
          setCart(formattedCart);
          setLoadedCartSig(cartSignature(formattedCart));
          loadedItemIdsRef.current = (tableOrder.items || []).map((i: any) => i.id);
        }
      } catch (error) {
        console.error("Error loading table order:", error);
      }
    }
    isLoadingOrderRef.current = false;
    setActiveMobileTab("menu");
    
    if (user?.role === "CAJERO") {
      setSearchParams({ view: "tables" });
    } else {
      setSearchParams({}); // Return to menu view
    }
  };

  const handleAddToCart = (item: MenuItem, variant: MenuItemVariant) => {
    if (orderType === "DINE_IN" && !selectedTable) {
      alert("Por favor, selecciona una mesa antes de agregar productos.");
      return;
    }
    const takeAway = addingTakeAway;
    const key = cartKey({ variantId: variant.id, takeAway });
    setCart(prev => {
      const existing = prev.find(i => cartKey(i) === key);
      if (existing) {
        return prev.map(i => cartKey(i) === key ? { ...i, quantity: i.quantity + 1 } : i);
      }
      return [...prev, {
        variantId: variant.id,
        name: variant.name,
        menuItemName: item.name,
        price: variant.price,
        quantity: 1,
        comments: "",
        takeAway
      }];
    });
  };

  const handleUpdateQty = (key: string, diff: number) => {
    if (orderType === "DINE_IN" && !selectedTable) {
      alert("Por favor, selecciona una mesa antes de modificar cantidades.");
      return;
    }
    setCart(prev =>
      prev.map(i => {
        if (cartKey(i) === key) {
          const newQty = i.quantity + diff;
          return newQty > 0 ? { ...i, quantity: newQty } : null;
        }
        return i;
      }).filter(Boolean) as CartItem[]
    );
  };

  const handleRemoveFromCart = (key: string) => {
    if (orderType === "DINE_IN" && !selectedTable) {
      alert("Por favor, selecciona una mesa antes de quitar productos.");
      return;
    }
    setCart(prev => prev.filter(i => cartKey(i) !== key));
  };

  // Moves a cart row between "en mesa" and "para llevar"; joins it with the other row of the same dish if there is one
  const toggleRowTakeAway = (key: string) => {
    setCart(prev => {
      const row = prev.find(i => cartKey(i) === key);
      if (!row) return prev;
      const moved = { ...row, takeAway: !row.takeAway };
      const target = prev.find(i => cartKey(i) === cartKey(moved));
      const rest = prev.filter(i => cartKey(i) !== key);
      if (!target) return prev.map(i => cartKey(i) === key ? moved : i);
      return rest.map(i => cartKey(i) === cartKey(moved) ? { ...i, quantity: i.quantity + row.quantity, comments: i.comments || row.comments } : i);
    });
  };



  const calculateSubtotal = () => cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const calculateTotal = () => {
    const sub = calculateSubtotal();
    const disc = parseFloat(discount) || 0;
    return Math.max(0, sub - disc);
  };

  // Nothing new in an order already in the kitchen: no need to send it again
  const cartUnchanged = !!activeOrderId && cartSignature(cart) === loadedCartSig;
  cartDirtyRef.current = cart.length > 0 && !cartUnchanged;
  // Finished dishes of the open table that the waiter can take to the table
  const readyToServe = activeOrderId && orderType === "DINE_IN"
    ? cart.filter((i) => i.status === "READY").reduce((sum, i) => sum + i.quantity, 0)
    : 0;

  // The kitchen finishes dishes while the table is open: show it without reopening the table
  useEffect(() => {
    if (!socket || !activeOrderId) return;
    const handleItems = (data: any) => {
      const items = data?.order?.items;
      if (Number(data?.order?.id) !== Number(activeOrderId) || !Array.isArray(items)) return;
      setCart((prev) => prev.map((line) => (line.status ? { ...line, status: lineStatus(items, line) } : line)));
    };
    socket.on("kitchen-item-status-updated", handleItems);
    return () => {
      socket.off("kitchen-item-status-updated", handleItems);
    };
  }, [socket, activeOrderId]);

  // The waiter took the finished dishes to the table
  const handleMarkServed = async () => {
    if (!activeOrderId || servingOrder) return;
    setServingOrder(true);
    try {
      const res = await apiRequest(`/kitchen/orders/${activeOrderId}/served`, { method: "POST" });
      const items = res.order?.items || [];
      setCart((prev) => prev.map((line) => (line.status ? { ...line, status: lineStatus(items, line) } : line)));
      if (selectedTable) {
        const tableId = selectedTable.id;
        setTableReadinessMap((prev) => {
          const updated = { ...prev };
          delete updated[tableId];
          return updated;
        });
      }
    } catch (error: any) {
      alert(error.message || "No se pudo marcar como servido");
    } finally {
      setServingOrder(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (cart.length === 0 || placingOrderRef.current) return;
    if (orderType === "TAKEOUT" && (!customerName.trim() || customerName.trim() === "Varios")) {
      alert("Escribe el nombre de quien retira el pedido.");
      return;
    }
    if (orderType === "DELIVERY" && (!deliveryAddress.trim() || !deliveryPhone.trim())) {
      alert("Escribe la dirección y el teléfono para el domicilio.");
      return;
    }
    placingOrderRef.current = true;
    setPlacingOrder(true);
    try {
      const body = {
        type: orderType,
        customerName,
        comments: orderComments,
        deliveryAddress: orderType === "DELIVERY"
          ? deliveryAddress
          : undefined,
        deliveryReference: orderType === "DELIVERY" ? deliveryReference : undefined,
        deliveryObservation: orderType === "DELIVERY" ? deliveryReference : undefined,
        deliveryPhone: orderType === "DELIVERY" || orderType === "TAKEOUT" ? deliveryPhone : undefined,
        tableId: orderType === "DINE_IN" ? selectedTable?.id : undefined,
        items: cart.map(i => ({
          variantId: i.variantId.toString(),
          quantity: i.quantity.toString(),
          comments: i.comments,
          takeAway: i.takeAway
        }))
      };

      if (activeOrderId) {
        // Update existing order
        try {
          await apiRequest(`/orders/${activeOrderId}`, {
            method: "PUT",
            body: JSON.stringify({ ...body, expectedItemIds: loadedItemIdsRef.current ?? undefined })
          });
        } catch (err: any) {
          if (err?.code !== "ORDER_CHANGED") throw err;
          // El cliente sumo platos mientras se editaba: se agregan al carrito sin perder lo que puso el mesero
          const fresh = await apiRequest(`/orders/${activeOrderId}`);
          const before = new Set(loadedItemIdsRef.current ?? []);
          const added = (fresh.order?.items || []).filter((i: any) => !before.has(i.id));
          const freshCart = orderItemsToCart(fresh.order?.items || []);
          setCart((current) => [...current, ...orderItemsToCart(added)]);
          setLoadedCartSig(cartSignature(freshCart));
          loadedItemIdsRef.current = (fresh.order?.items || []).map((i: any) => i.id);
          alert(added.length > 0
            ? `Mientras editabas, el cliente agregó ${added.length} plato(s) a esta cuenta. Ya están en la lista: revísala y vuelve a enviar.`
            : "Esta cuenta cambió mientras la editabas. Revísala y vuelve a enviar.");
          return;
        }
        alert("Pedido actualizado y enviado a la cocina.");
      } else {
        // Create new order
        await apiRequest("/orders", {
          method: "POST",
          body: JSON.stringify(body)
        });
        alert("Pedido enviado a la cocina con éxito.");
      }

      setCart([]);
      setSelectedTable(null);
      setActiveOrderId(null);
      setDeliveryAddress("");
      setDeliveryReference("");
      setDeliveryPhone("");
      loadInitialData(); // Refresh table layout
    } catch (error: any) {
      alert(error.message || "Error al procesar el pedido");
    } finally {
      placingOrderRef.current = false;
      setPlacingOrder(false);
    }
  };

  // Comanda of the cart on screen: only date and time, service, order number and dishes (bosses, 17 nov)
  const handlePrintComanda = () => {
    if (cart.length === 0) return;
    printComanda({
      orderId: activeOrderId,
      createdAt: activeOrderObj?.createdAt ?? new Date(),
      type: orderType,
      tableNumber: selectedTable?.number ?? null,
      customerName,
      note: orderComments,
      items: cart.map((i) => ({ quantity: i.quantity, name: i.menuItemName, variant: i.name, comments: i.comments, takeAway: i.takeAway })),
    });
  };

  // Client search
  const handleSearchClient = async () => {
    const term = clientSearchIdent.trim();
    if (!term) return;
    try {
      const res = await apiRequest("/clients");
      const byName = res.clients.filter((c: any) => (c.name || "").toLowerCase().includes(term.toLowerCase()));
      const client = res.clients.find((c: any) => c.identification === term) || (byName.length === 1 ? byName[0] : null);
      const isNumber = /^\d+$/.test(term);
      if (client) {
        setSelectedClient(client);
        // El buscador muestra al cliente elegido
        setClientSearchIdent(client.identification);
        setShowNewClientForm(false);
      } else if (byName.length > 1) {
        alert(`Hay ${byName.length} clientes con ese nombre: ${byName.slice(0, 5).map((c: any) => c.name).join(", ")}. Busca por cédula para elegir uno.`);
      } else if (!isNumber) {
        alert("No hay un cliente con ese nombre. Busca por cédula o RUC para registrarlo.");
      } else if (orderCustomer && orderCustomer.identification === clientSearchIdent.trim()) {
        // The customer of this order is not yet a billing client of the restaurant: prefill their data
        setNewClientName(orderCustomer.name);
        setNewClientTypeId(orderCustomer.typeId);
        setNewClientIdent(orderCustomer.identification);
        setNewClientEmail(orderCustomer.email);
        setNewClientPhone(orderCustomer.phone);
        setNewClientAddress(orderCustomer.address);
        setShowNewClientForm(true);
        setSelectedClient(null);
      } else {
        alert("Cliente no registrado. Ingrese los datos para crearlo.");
        setNewClientIdent(clientSearchIdent);
        setShowNewClientForm(true);
        setSelectedClient(null);
      }
    } catch (error) {
      console.error(error);
    }
  };

  // Client registration
  const handleRegisterClient = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const client = await apiRequest("/clients", {
        method: "POST",
        body: JSON.stringify({
          name: newClientName,
          typeId: newClientTypeId,
          identification: newClientIdent,
          address: newClientAddress,
          email: newClientEmail,
          phone: newClientPhone
        })
      });
      setSelectedClient(client.client || client);
      setShowNewClientForm(false);
      alert("Cliente creado correctamente.");
    } catch (error: any) {
      alert(error.message || "Error al crear cliente");
    }
  };

  // orderId is passed when the order was just loaded from the URL and activeOrderId is not updated yet
  const openCheckoutModal = (orderId: number | null = activeOrderId) => {
    setSelectedClient(null);
    setShowNewClientForm(false);
    setClientSearchIdent("");
    setOrderCustomer(null);
    // If an app customer placed this order, suggest their ID so the cashier does not retype it
    if (orderId) {
      apiRequest(`/orders/${orderId}/billing-customer`)
        .then((res) => {
          if (res.customer) {
            setOrderCustomer(res.customer);
            setClientSearchIdent(res.customer.identification);
          }
        })
        .catch(() => setOrderCustomer(null));
    }
    setNewClientName("");
    setNewClientIdent("");
    setNewClientAddress("");
    setNewClientEmail("");
    setNewClientPhone("");
    setShowCheckout(true);
  };

  // Lo que se paga en cada forma. Con pago dividido, las partes que escribe el cajero
  const getPaymentParts = () => {
    if (paymentMethod === "mixed") {
      return { cash: parseFloat(mixedParts.cash) || 0, card: parseFloat(mixedParts.card) || 0, transfer: parseFloat(mixedParts.transfer) || 0 };
    }
    return { cash: 0, card: 0, transfer: 0, [paymentMethod]: Math.round(calculateTotal() * 100) / 100 };
  };
  // Centavos que faltan (o sobran, en negativo) para llegar al total
  const getMissingCents = () => {
    const { cash, card, transfer } = getPaymentParts();
    return Math.round(calculateTotal() * 100) - Math.round(cash * 100) - Math.round(card * 100) - Math.round(transfer * 100);
  };

  // Checkout / Payment Process
  const handleCheckout = async () => {
    if (!activeOrderId) {
      alert("Debe guardar/enviar el pedido a cocina antes de facturar.");
      return;
    }

    try {
      const parts = getPaymentParts();
      // A discount always says why (it stays with the order)
      let discountReason: string | null = null;
      if ((parseFloat(discount) || 0) > 0) {
        discountReason = await appPrompt("¿Por qué el descuento?", { placeholder: "Ej. cliente frecuente", confirmLabel: "Cobrar" });
        if (!discountReason) return;
      }
      const body = {
        discountReason,
        orderId: activeOrderId.toString(),
        docTypeId: selectedDocTypeId,
        paymentCash: parts.cash,
        paymentCard: parts.card,
        paymentTransfer: parts.transfer,
        discount: parseFloat(discount) || 0,
        clientId: selectedClient?.id || undefined,
        fiscalEmit
      };

      const res = await apiRequest("/sales", {
        method: "POST",
        body: JSON.stringify(body)
      });

      if (res.fiscal && !res.fiscal.success) {
        alert(`Pago registrado. La factura no se creó: ${res.fiscal.error}`);
      } else if (res.fiscal) {
        alert("Pago registrado. La factura se envía sola al SRI; mira cómo va en Ventas.");
      } else {
        alert("Pago registrado con éxito.");
      }
      
      setShowCheckout(false);
      setPaymentMethod("cash");
      setMixedParts({ cash: "", card: "", transfer: "" });
      setCart([]);
      setSelectedTable(null);
      setActiveOrderId(null);
      loadInitialData(); // Refresh tables
    } catch (error: any) {
      alert(error.message || "Error al procesar el pago");
    }
  };

  const renderNotificationBell = () => (
    <div style={{ position: "relative" }}>
      <button
        type="button"
        onClick={() => {
          setShowNotifDrawer(prev => !prev);
          if (!showNotifDrawer) {
            setUnreadNotifsCount(0);
            setNotifications(prev => prev.map(n => ({ ...n, read: true })));
          }
        }}
        className={unreadNotifsCount > 0 ? "glow-btn" : "secondary-btn"}
        style={{
          padding: "8px 14px",
          fontSize: "13px",
          display: "flex",
          alignItems: "center",
          gap: "8px",
          borderRadius: "var(--radius-sm)",
          backgroundColor: unreadNotifsCount > 0 ? "rgba(0, 0, 0, 0.2)" : undefined,
          borderColor: unreadNotifsCount > 0 ? "var(--accent-primary)" : undefined,
          cursor: "pointer"
        }}
        title="Avisos de Cocina"
      >
        <Bell size={16} />
        <span style={{ fontWeight: 500 }}>Cocina</span>
        {unreadNotifsCount > 0 && (
          <span style={{
            backgroundColor: "var(--accent-primary)",
            color: "#ffffff",
            fontSize: "13px",
            fontWeight: 600,
            padding: "2px 6px",
            borderRadius: "var(--r-tag)",
            lineHeight: 1
          }}>
            {unreadNotifsCount}
          </span>
        )}
      </button>

      {/* Dropdown Drawer */}
      {showNotifDrawer && (
        <div
          // En celular va fijo y a lo ancho de la pantalla (modern.css): anclado al boton se salia por la izquierda
          className="glass-card animate-fade-in pos-notif-drawer"
          style={{
            position: "absolute",
            right: 0,
            top: "100%",
            marginTop: "10px",
            width: "360px",
            maxHeight: "480px",
            backgroundColor: "var(--bg-secondary)",
            border: "1px solid var(--border-light)",
            borderRadius: "var(--radius-md)",
            boxShadow: "0 12px 36px rgba(0, 0, 0, 0.6)",
            zIndex: 9999,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden"
          }}
        >
          {/* Header */}
          <div style={{
            padding: "12px 16px",
            borderBottom: "1px solid var(--border-light)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            backgroundColor: "var(--bg-tertiary)"
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <Bell size={16} style={{ color: "var(--accent-primary)" }} />
              <strong style={{ fontSize: "14px" }}>Avisos de Cocina</strong>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <button
                type="button"
                onClick={() => setSoundEnabled(prev => !prev)}
                title={soundEnabled ? "Sonido activado (click para silenciar)" : "Sonido silenciado (click para activar)"}
                style={{ background: "none", border: "none", cursor: "pointer", color: soundEnabled ? "var(--success)" : "var(--text-muted)" }}
              >
                {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
              </button>
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setNotifications([]);
                    setUnreadNotifsCount(0);
                  }}
                  style={{ background: "none", border: "none", cursor: "pointer", fontSize: "13px", color: "var(--text-muted)" }}
                >
                  Limpiar
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowNotifDrawer(false)}
                style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-muted)" }}
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* List */}
          <div style={{ flex: 1, overflowY: "auto", padding: "6px 0", maxHeight: "400px" }}>
            {notifications.length === 0 ? (
              <div style={{ textAlign: "center", padding: "40px 20px", color: "var(--text-muted)", fontSize: "13px" }}>
                <Bell size={32} style={{ margin: "0 auto 10px auto", opacity: 0.3 }} />
                No hay avisos recientes de cocina.
              </div>
            ) : (
              notifications.map(notif => (
                <div
                  key={notif.id}
                  onClick={() => {
                    if (notif.tableId) handleSelectTableById(notif.tableId);
                    setShowNotifDrawer(false);
                  }}
                  style={{
                    padding: "12px 16px",
                    borderBottom: "1px solid var(--border-light)",
                    cursor: notif.tableId ? "pointer" : "default",
                    backgroundColor: notif.read ? "transparent" : "rgba(0, 0, 0, 0.08)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "4px",
                    transition: "background-color 0.2s ease"
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{
                      fontSize: "13px",
                      fontWeight: 600,
                      padding: "2px 8px",
                      borderRadius: "var(--r-tag)",
                      backgroundColor: notif.type === "ALMOST_READY" ? "rgba(248, 96, 21, 0.15)" : "rgba(30, 143, 78, 0.15)",
                      color: notif.type === "ALMOST_READY" ? "var(--warning)" : "var(--success)"
                    }}>
                      {notif.type === "ALMOST_READY" ? <><Clock size={14} aria-hidden="true" /> Casi Listo</> : <><CheckCircle2 size={14} aria-hidden="true" /> {notif.tableId ? "¡Listo para Servir!" : "Pedido listo"}</>}
                    </span>
                    <span style={{ fontSize: "13px", color: "var(--text-muted)" }}>
                      {new Date(notif.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>
                  <div style={{ fontSize: "13px", fontWeight: 600, color: "var(--text-primary)", marginTop: "2px" }}>
                    {notif.title}
                  </div>
                  <div style={{ fontSize: "13px", color: "var(--text-secondary)", lineHeight: 1.3 }}>
                    {notif.message}
                  </div>
                  {notif.tableId && (
                    <div style={{ fontSize: "13px", color: "var(--accent-primary)", fontWeight: 500, marginTop: "4px" }}>
                      <MousePointerClick size={14} aria-hidden="true" /> Abrir mesa
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div
      className="mobile-pos-container"
      style={{
        display: "flex",
        height: "100%",
        width: "100%",
        overflow: "hidden",
        backgroundColor: "var(--bg-primary)",
        position: "relative"
      }}
    >


      {(!hasCashSession && user?.role !== "MOZO" && user?.role !== "PRODUCCION") ? (
        <div style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "40px",
          textAlign: "center",
          background: "var(--bg-primary)"
        }}>
          <div className="glass-card" style={{
            maxWidth: "450px",
            width: "100%",
            padding: "40px",
            borderRadius: "var(--radius-lg)",
            boxShadow: "var(--shadow-lg)",
            border: "1px solid var(--border-light)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "20px"
          }}>
            <div style={{
              width: "60px",
              height: "60px",
              borderRadius: "50%",
              backgroundColor: "rgba(0, 0, 0, 0.1)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--accent-primary)",
              marginBottom: "10px"
            }}>
              <Store size={32} />
            </div>
            <h2 style={{ fontSize: "20px", fontWeight: 600, margin: 0, color: "var(--text-primary)" }}>
              Abre la caja para empezar
            </h2>
            <p style={{ fontSize: "14px", color: "var(--text-secondary)", margin: 0, lineHeight: 1.5 }}>
              Escribe con cuánto dinero en efectivo empiezas. Al cerrar, la caja te dirá si cuadra.
            </p>

            <form onSubmit={handleOpenCashSession} style={{ width: "100%", display: "flex", flexDirection: "column", gap: "15px", marginTop: "10px", textAlign: "left" }}>
              <div className="input-group">
                <label style={{ fontWeight: 500, fontSize: "13px", color: "var(--text-primary)" }}>Caja Registradora</label>
                <select
                  value={selectedRegisterId}
                  onChange={(e) => setSelectedRegisterId(e.target.value)}
                  className="input-field"
                  required
                  style={{ width: "100%", outline: "none", marginTop: "5px" }}
                >
                  <option value="">Selecciona una caja...</option>
                  {registers.map(r => {
                    const isBusy = r.sessions && r.sessions.length > 0;
                    return (
                      <option key={r.id} value={r.id} disabled={!r.isActive}>
                        {r.name} {!r.isActive ? " (Inactiva)" : ""} {r.assignedUserId === user?.id ? " (Asignada a ti)" : ""} {isBusy ? ` (Abierta por ${r.sessions[0].user.name} - Se vinculará automáticamente)` : ""}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="input-group">
                <label style={{ fontWeight: 500, fontSize: "13px", color: "var(--text-primary)" }}>¿Con cuánto dinero empiezas? ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={openAmount}
                  onChange={(e) => setOpenAmount(e.target.value)}
                  className="input-field"
                  required
                  placeholder="0.00"
                  style={{ width: "100%", outline: "none", marginTop: "5px" }}
                />
              </div>

              <button
                type="submit"
                className="glow-btn"
                style={{
                  width: "100%",
                  padding: "12px",
                  borderRadius: "var(--radius-md)",
                  marginTop: "10px",
                  fontWeight: 500
                }}
              >
                Abrir caja
              </button>
            </form>
          </div>
        </div>
      ) : (
        <>
      {/* Mobile Segmented Navigation Tab Bar */}
      <div className="mobile-show-flex mobile-pos-nav-tabs">
        <button
          type="button"
          onClick={() => setActiveMobileTab("menu")}
          className={`mobile-pos-nav-tab ${activeMobileTab === "menu" ? "active" : ""}`}
        >
          <Utensils size={15} />
          <span>Carta</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveMobileTab("tables")}
          className={`mobile-pos-nav-tab ${activeMobileTab === "tables" ? "active" : ""}`}
        >
          <LayoutGrid size={15} />
          <span>Mesas</span>
          {selectedTable && (
            <span className="mobile-tab-badge">
              M{selectedTable.number}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveMobileTab("cart")}
          className={`mobile-pos-nav-tab ${activeMobileTab === "cart" ? "active" : ""}`}
        >
          <ShoppingBag size={15} />
          <span>Pedido</span>
          {cart.length > 0 && (
            <span className="mobile-tab-badge-cart">
              {cart.reduce((sum, item) => sum + item.quantity, 0)}
            </span>
          )}
        </button>
      </div>

      {/* CENTER: Main POS Workspace (Grid of items / Categories / Active tables) */}
      <div
        className={`pos-main-workspace mobile-full-width ${activeMobileTab === "menu" || activeMobileTab === "tables" ? "" : "mobile-hide"}`}
        style={{
          flex: 1,
          padding: "clamp(12px, 2.5vw, 20px)",
          display: "flex",
          flexDirection: "column",
          gap: "16px",
          overflowY: "auto",
          marginTop: "0px",
          height: "100%"
        }}
      >
        {/* VIEW CONDITIONAL RENDERING */}
        {viewParam === "tables" || activeMobileTab === "tables" ? (
          /* ========================================================================= */
          /* TABLE SERVICES VIEW (Salones y Mesas plano completo)                     */
          /* ========================================================================= */
          <div className="glass-card animate-fade-in" style={{ padding: "25px", borderRadius: "var(--radius-lg)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", marginBottom: "20px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <Utensils size={20} style={{ color: "var(--accent-primary)" }} />
                <h2 style={{ fontSize: "18px", margin: 0 }}>{isWaiter ? "¿Qué mesa vas a atender?" : "Servicios de Mesa — Salones"}</h2>
              </div>
              <div>
                {renderNotificationBell()}
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "25px" }}>
              {diningAreas.map(area => (
                <div key={area.id} style={{ borderBottom: "1px solid var(--border-light)", paddingBottom: "20px" }}>
                  <h4 className="panel-eyebrow" style={{ marginBottom: "12px" }}>
                    {area.name}
                  </h4>
                  <div className="pos-table-grid">
                    {area.tables.map(table => {
                      const isSelected = selectedTable?.id === table.id;
                      const isOccupied = table.status === "OCCUPIED";
                      const nextReservation = getShownReservation(table.reservations, now);
                      const reservedSoon = !isOccupied ? getReservedSoon(table.reservations, now) : null;
                      const readiness = tableReadinessMap[table.id];
                      const isAllReady = readiness?.status === "ALL_READY" || readiness?.status === "CALL_WAITER";
                      const isAlmostReady = readiness?.status === "ALMOST_READY";

                      return (
                        <button
                          key={table.id}
                          type="button"
                          className="pos-table-btn"
                          data-state={isSelected ? "selected" : isAllReady ? "ready" : isAlmostReady ? "almost" : isOccupied ? "occupied" : "free"}
                          onClick={() => handleTapTable(table)}
                          aria-label={`Mesa ${table.number}, ${isOccupied ? "ocupada" : reservedSoon ? "reservada" : "libre"}, ${table.capacity} personas${nextReservation ? `, reserva ${reservationWhen(nextReservation.reservedAt)}` : ""}`}
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            justifyContent: "center",
                            cursor: "pointer",
                            position: "relative",
                          }}
                        >
                          {/* Readiness badge */}
                          {isAllReady && (
                            <span className="pos-table-btn-flag pos-table-btn-flag--ready">
                              <CheckCircle2 size={14} aria-hidden="true" /> ¡Listo!
                            </span>
                          )}
                          {isAlmostReady && (
                            <span className="pos-table-btn-flag pos-table-btn-flag--almost">
                              <Clock size={14} aria-hidden="true" /> {readiness.readyItems}/{readiness.totalItems}
                            </span>
                          )}

                          <TableGlyph seats={table.capacity} state={isAllReady ? "ready" : isOccupied ? "busy" : reservedSoon ? "reserved" : "free"} />
                          <span className="pos-table-btn-number">{table.number}</span>
                          <span style={{ fontSize: "13px", opacity: 0.8 }}>{table.capacity} personas</span>
                          {!isAllReady && !isAlmostReady && (
                            <span className={`pos-table-btn-state${reservedSoon ? " pos-table-btn-state--reserved" : ""}`}>
                              {isOccupied ? "Ocupada" : reservedSoon ? "Reservada" : "Libre"}
                            </span>
                          )}
                          {nextReservation && (
                            <span className="pos-table-btn-reservation">Reserva: {reservationWhen(nextReservation.reservedAt)}</span>
                          )}
                          {isAllReady && (
                            <span style={{ fontSize: "13px", color: "var(--success)", fontWeight: 600, marginTop: "2px" }}>
                              Servir <Bell size={14} aria-hidden="true" />
                            </span>
                          )}
                          {isAlmostReady && (
                            <span style={{ fontSize: "13px", color: "var(--warning)", fontWeight: 600, marginTop: "2px" }}>
                              Casi listo
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : viewParam === "external" ? (
          /* ========================================================================= */
          /* EXTERNAL ORDERS VIEW (Pedidos de llevar / domicilio)                     */
          /* ========================================================================= */
          <div className="glass-card animate-fade-in" style={{ padding: "25px", borderRadius: "var(--radius-lg)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", marginBottom: "20px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <Truck size={20} style={{ color: "var(--accent-primary)" }} />
                <h2 style={{ fontSize: "18px", margin: 0 }}>Pedidos Externos Activos</h2>
              </div>
              <div>
                {renderNotificationBell()}
              </div>
            </div>

            {externalOrders.length === 0 ? (
              <div style={{ padding: "40px", textAlign: "center", color: "var(--text-muted)" }}>
                No hay pedidos externos (Llevar / Delivery) pendientes de cobro o entrega.
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(280px, 100%), 1fr))", gap: "15px" }}>
                {externalOrders.map(order => {
                  const isSelected = activeOrderId === order.id;
                  const isPending = order.status === "PENDING";
                  return (
                    <button
                      key={order.id}
                      onClick={() => handleSelectExternalOrder(order)}
                      style={{
                        padding: "15px",
                        borderRadius: "var(--radius-md)",
                        backgroundColor: isSelected
                          ? "var(--accent-primary)"
                          : isPending
                          ? "rgba(0, 0, 0, 0.05)"
                          : "var(--bg-secondary)",
                        border: `1px solid ${
                          isSelected
                            ? "var(--accent-primary)"
                            : isPending
                            ? "var(--accent-primary)"
                            : "var(--border-light)"
                        }`,
                        color: isSelected ? "#ffffff" : "var(--text-primary)",
                        textAlign: "left",
                        cursor: "pointer",
                        display: "flex",
                        flexDirection: "column",
                        gap: "6px",
                        transition: "all var(--transition-fast)"
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", width: "100%", fontWeight: 600 }}>
                        <span>#{order.id} ({order.type})</span>
                        <span style={{ color: isSelected ? "#ffffff" : "var(--accent-primary)" }}>
                          ${order.total.toFixed(2)}
                        </span>
                      </div>
                      <div style={{ fontSize: "13px", opacity: 0.9 }}>
                        <strong>Cliente:</strong> {order.customerName}
                      </div>
                      {order.deliveryAddress && (
                        <div style={{ fontSize: "13px", opacity: 0.7, textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap", width: "100%" }}>
                          <strong>Dirección:</strong> {order.deliveryAddress}
                        </div>
                      )}
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", marginTop: "5px" }}>
                        {order.status === "PENDING" && order.paymentMethodString === "TRANSFER" && (
                          <span style={{ fontSize: "13px", color: isSelected ? "#ffffff" : "var(--accent-primary)", fontWeight: 600 }}>
                            TRANSFERENCIA POR CONFIRMAR
                          </span>
                        )}
                        <span style={{
                          fontSize: "13px",
                          fontWeight: 600,
                          backgroundColor: isSelected ? "rgba(255,255,255,0.2)" : "var(--bg-tertiary)",
                          padding: "2px 8px",
                          borderRadius: "var(--r-tag)"
                        }}>
                          {order.status}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* ========================================================================= */
          /* STANDARD POS MENU GRID VIEW                                              */
          /* ========================================================================= */
          <>
            {/* Active Table Status Banner for Mobile & Quick Context */}
            {selectedTable ? (
              <div style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                backgroundColor: "rgba(0, 0, 0, 0.08)",
                border: "1px solid rgba(0, 0, 0, 0.25)",
                borderRadius: "var(--radius-md)",
                padding: "8px 14px",
                gap: "10px"
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <Armchair size={16} aria-hidden="true" />
                  <div>
                    <strong style={{ fontSize: "13px", color: "var(--text-primary)" }}>Mesa {selectedTable.number}</strong>
                    <span style={{ fontSize: "13px", color: "var(--text-secondary)", marginLeft: "6px" }}>
                      ({selectedTable.status === "OCCUPIED" ? "En Servicio" : "Libre"})
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveMobileTab("tables")}
                  style={{
                    fontSize: "13px",
                    fontWeight: 600,
                    color: "var(--accent-primary)",
                    backgroundColor: "var(--bg-secondary)",
                    border: "1px solid var(--border-light)",
                    padding: "4px 10px",
                    borderRadius: "var(--radius-sm)",
                    cursor: "pointer"
                  }}
                >
                  Cambiar mesa
                </button>
              </div>
            ) : (
              <div style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                backgroundColor: "rgba(248, 96, 21, 0.1)",
                border: "1px solid rgba(248, 96, 21, 0.3)",
                borderRadius: "var(--radius-md)",
                padding: "8px 14px",
                gap: "10px"
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <AlertTriangle size={16} aria-hidden="true" />
                  <span style={{ fontSize: "13px", color: "var(--warning)", fontWeight: 600 }}>Ninguna mesa seleccionada</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveMobileTab("tables")}
                  style={{
                    fontSize: "13px",
                    fontWeight: 600,
                    color: "#ffffff",
                    backgroundColor: "var(--warning)",
                    border: "none",
                    padding: "5px 12px",
                    borderRadius: "var(--radius-sm)",
                    cursor: "pointer"
                  }}
                >
                  Elegir Mesa
                </button>
              </div>
            )}

            {/* Header: Search and Shortcuts */}
            <div style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "15px",
              flexWrap: "wrap"
            }}>
              {/* Search Product Box (Chili POS style) */}
              <div
                className="glass-card pos-search-box"
                style={{
                  display: "flex",
                  alignItems: "center",
                  padding: "5px 15px",
                  borderRadius: "var(--radius-xl)",
                  backgroundColor: "var(--bg-secondary)",
                  flex: 1,
                  maxWidth: "480px",
                  gap: "10px"
                }}
              >
                <Search size={18} style={{ color: "var(--text-muted)" }} />
                <input
                  type="text"
                  placeholder="Buscar plato en el menú..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  style={{
                    flex: 1,
                    fontSize: "14px",
                    padding: "8px 0",
                    border: "none",
                    background: "none",
                    outline: "none",
                    color: "var(--text-primary)"
                  }}
                />
                {searchTerm && (
                  <button onClick={() => setSearchTerm("")} style={{ cursor: "pointer", color: "var(--text-muted)" }}>
                    <X size={16} />
                  </button>
                )}
                <Sliders size={18} style={{ color: "var(--text-muted)", marginLeft: "5px" }} />
              </div>

              {/* Action Buttons */}
              <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                {renderNotificationBell()}
                {!hasCashSession && (user?.role === "RESTAURANT_OWNER" || user?.role === "CAJERO") && (
                  <Link to="/cash" className="glow-btn" style={{
                    backgroundColor: "var(--accent-primary)",
                    padding: "8px 16px",
                    fontSize: "13px"
                  }}>
                    <AlertTriangle size={14} aria-hidden="true" /> Abrir Caja Primero
                  </Link>
                )}
                {(user?.role === "RESTAURANT_OWNER" || user?.role === "PRODUCCION") && (
                  <Link to="/kitchen" className="secondary-btn" style={{ padding: "8px 16px", fontSize: "13px" }}>
                    Cocina (KDS)
                  </Link>
                )}
                {(user?.role === "RESTAURANT_OWNER" || user?.role === "CAJERO") && (
                  <Link to="/cash" className="secondary-btn" style={{ padding: "8px 16px", fontSize: "13px" }}>
                    Caja
                  </Link>
                )}
              </div>
            </div>

            {/* Categories Card Slider */}
            <div className="pos-categories-slider">
              {/* "All" Category Card */}
              <div
                onClick={() => setSelectedCategory(null)}
                className={`pos-category-card ${selectedCategory === null ? "active" : ""}`}
              >
                <span className="pos-category-card-icon"><Utensils size={22} aria-hidden="true" /></span>
                <span className="pos-category-card-title">Todos</span>
                <span className="pos-category-card-count">
                  {menuCategories.reduce((sum, cat) => sum + cat.items.length, 0)} platos
                </span>
              </div>

              {/* Dynamic Categories */}
              {menuCategories.map(cat => {
                let CategoryIcon = Utensils;
                const nameLower = cat.name.toLowerCase();
                if (nameLower.includes("desayuno") || nameLower.includes("breakfast")) CategoryIcon = Coffee;
                else if (nameLower.includes("sopa") || nameLower.includes("soup") || nameLower.includes("caldo")) CategoryIcon = Soup;
                else if (nameLower.includes("pasta") || nameLower.includes("tallarin")) CategoryIcon = Wheat;
                else if (nameLower.includes("fuerte") || nameLower.includes("fondo") || nameLower.includes("carne") || nameLower.includes("chili")) CategoryIcon = Beef;
                else if (nameLower.includes("burger") || nameLower.includes("hamburguesa")) CategoryIcon = Sandwich;
                else if (nameLower.includes("bebida") || nameLower.includes("jugo") || nameLower.includes("drink")) CategoryIcon = CupSoda;
                else if (nameLower.includes("postre") || nameLower.includes("dulce")) CategoryIcon = CakeSlice;
                else if (nameLower.includes("ensalada") || nameLower.includes("salad") || nameLower.includes("diet")) CategoryIcon = Salad;

                return (
                  <div
                    key={cat.id}
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`pos-category-card ${selectedCategory === cat.id ? "active" : ""}`}
                  >
                    <span className="pos-category-card-icon"><CategoryIcon size={22} aria-hidden="true" /></span>
                    <span className="pos-category-card-title">{cat.name}</span>
                    <span className="pos-category-card-count">{cat.items.length} platos</span>
                  </div>
                );
              })}
            </div>

            {/* Dishes Grid */}
            <div className="pos-dishes-wrapper" style={{ width: "100%", flexShrink: 0 }}>
              {/* Filter and search items */}
              {(() => {
                const activeCatId = selectedCategory;
                const activeCat = menuCategories.find(c => c.id === activeCatId);
                
                // Deduplicate items by id when showing "Todos" to avoid repeated dishes and key collisions
                const rawItems = activeCat 
                  ? activeCat.items 
                  : menuCategories.flatMap(c => c.items);
                
                const uniqueMap = new Map<number, MenuItem>();
                rawItems.forEach(item => {
                  if (!uniqueMap.has(item.id)) {
                    uniqueMap.set(item.id, item);
                  }
                });
                const itemsToRender = Array.from(uniqueMap.values());

                const searchedItems = itemsToRender.filter(item =>
                  item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                  (item.description && item.description.toLowerCase().includes(searchTerm.toLowerCase()))
                );

                if (searchedItems.length === 0) {
                  return (
                    <div style={{ textAlign: "center", padding: "50px", color: "var(--text-muted)" }}>
                      No se encontraron platos que coincidan con la búsqueda.
                    </div>
                  );
                }

                return (
                  <div
                    className="pos-dishes-grid"
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
                      gap: "16px"
                    }}
                  >
                    {searchedItems.map(item => {
                      // Find if item has quantity in cart
                      const cartItem = cart.find(c => c.menuItemName === item.name && c.takeAway === addingTakeAway);
                      const isItemInCart = !!cartItem;
                      
                      // Check if it's taxable (production area is set)
                      // The tag shows the real menu category instead of guessing "meat" or "veg" from the dish name
                      const categoryLabel = menuCategories.find(c => c.items.some(i => i.id === item.id))?.name || "";

                      return (
                        <div
                          key={item.id}
                          className={`pos-dish-card ${isItemInCart ? "active" : ""}`}
                        >
                          {/* Image */}
                          <div className="pos-dish-card-img-container">
                            {item.image ? (
                              <img src={item.image} alt={item.name} className="pos-dish-card-img" />
                            ) : (
                              <div style={{
                                width: "100%",
                                height: "100%",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                backgroundColor: "var(--bg-tertiary)",
                                color: "var(--text-muted)"
                              }}>
                                <ShoppingBag size={32} />
                              </div>
                            )}
                            {item.variants[0]?.regularPrice && (
                              <span className="pos-dish-card-tag">Promo</span>
                            )}
                          </div>

                          {/* Content */}
                          <div className="pos-dish-card-content">
                            <h3 className="pos-dish-card-title">{item.name}</h3>
                            
                            <div className="pos-dish-card-meta">
                              <span className="pos-dish-card-price">
                                ${item.variants[0]?.price.toFixed(2) || "0.00"}
                                {item.variants[0]?.regularPrice && (
                                  <s style={{ marginLeft: "6px", fontSize: "0.8em", opacity: 0.7, fontWeight: 400 }}>${item.variants[0].regularPrice.toFixed(2)}</s>
                                )}
                              </span>
                              {categoryLabel && (
                                <span className="pos-dish-card-diet" style={{ color: "var(--text-secondary)", maxWidth: "55%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={categoryLabel}>
                                  {categoryLabel}
                                </span>
                              )}
                            </div>

                            {/* Button or quantity counter */}
                            {isItemInCart && cartItem ? (
                              <div className="pos-dish-counter">
                                <button
                                  type="button"
                                  onClick={() => handleUpdateQty(cartKey(cartItem), -1)}
                                  className="pos-dish-counter-btn"
                                >
                                  <Minus size={14} />
                                </button>
                                <span className="pos-dish-counter-value">{cartItem.quantity}</span>
                                <button
                                  type="button"
                                  onClick={() => handleAddToCart(item, item.variants[0])}
                                  className="pos-dish-counter-btn"
                                >
                                  <Plus size={14} />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleAddToCart(item, item.variants[0])}
                                className="pos-dish-card-btn"
                              >
                                Agregar
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>

            {/* Bottom Active Tables Status Row */}
            <div className="mobile-hide">
              <h4 className="panel-eyebrow" style={{ marginBottom: "8px" }}>
                Mesas Ocupadas en Servicio
              </h4>
              <div className="pos-tables-row">
                {(() => {
                  const occupiedTables = diningAreas.flatMap(area =>
                    area.tables.filter(t => t.status === "OCCUPIED").map(t => ({ ...t, areaName: area.name }))
                  );

                  if (occupiedTables.length === 0) {
                    return (
                      <div style={{ fontSize: "13px", color: "var(--text-secondary)", fontStyle: "italic", padding: "10px 0" }}>
                        No hay mesas ocupadas actualmente.
                      </div>
                    );
                  }

                  return occupiedTables.map(table => {
                    const isSelected = selectedTable?.id === table.id;
                    const readiness = tableReadinessMap[table.id];
                    const isAllReady = readiness?.status === "ALL_READY" || readiness?.status === "CALL_WAITER";
                    const isAlmostReady = readiness?.status === "ALMOST_READY";

                    return (
                      <div
                        key={table.id}
                        onClick={() => handleSelectTable(table)}
                        className={`pos-table-pill ${isSelected ? "active" : ""}`}
                        style={{
                          border: isAllReady
                            ? "1px solid var(--success)"
                            : isAlmostReady
                            ? "1px solid var(--warning)"
                            : undefined,
                          boxShadow: isAllReady
                            ? "0 0 10px rgba(30, 143, 78, 0.4)"
                            : isAlmostReady
                            ? "0 0 8px rgba(248, 96, 21, 0.3)"
                            : undefined,
                          cursor: "pointer"
                        }}
                      >
                        <div
                          className="pos-table-pill-avatar"
                          style={{
                            backgroundColor: isAllReady
                              ? "var(--success)"
                              : isAlmostReady
                              ? "var(--warning)"
                              : undefined,
                            color: isAlmostReady ? "#000" : "#fff"
                          }}
                        >
                          {isAllReady ? <CheckCircle2 size={16} aria-hidden="true" /> : `T${table.number}`}
                        </div>
                        <div className="pos-table-pill-info">
                          <span className="pos-table-pill-name">Mesa {table.number}</span>
                          <span className="pos-table-pill-status">{table.areaName}</span>
                          {isAllReady ? (
                            <span style={{ color: "var(--success)", fontWeight: 600, fontSize: "13px" }}>
                              <CheckCircle2 size={14} aria-hidden="true" /> ¡Listo para servir!
                            </span>
                          ) : isAlmostReady ? (
                            <span style={{ color: "var(--warning)", fontWeight: 600, fontSize: "13px" }}>
                              <Clock size={14} aria-hidden="true" /> Casi listo ({readiness.readyItems}/{readiness.totalItems})
                            </span>
                          ) : (
                            <span className="pos-table-pill-process">Cuentas</span>
                          )}
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          </>
        )}
      </div>

      {/* RIGHT SIDEBAR: Order Details / Cart */}
      <div
        className={`pos-cart-sidebar mobile-full-width ${activeMobileTab === "cart" ? "" : "mobile-hide"}`}
        style={{
          width: "380px",
          backgroundColor: "var(--bg-secondary)",
          borderLeft: "1px solid var(--border-light)",
          display: "flex",
          flexDirection: "column",
          height: "100%",
          flexShrink: 0
        }}
      >
        {/* Header Table Info */}
        <div style={{
          padding: "20px",
          borderBottom: "1px solid var(--border-light)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center"
        }}>
          <div>
            <h2 style={{ fontSize: "20px", margin: 0 }}>
              {selectedTable ? `Mesa ${selectedTable.number}` : "Pedido Externo"}
            </h2>
            <p style={{ color: "var(--text-secondary)", fontSize: "13px", margin: 0 }}>
              {selectedTable ? "Servicio en Mesa" : `Cliente: ${customerName}`}
            </p>
            {selectedTable && tableReadinessMap[selectedTable.id] && (
              <div style={{ marginTop: "6px" }}>
                {tableReadinessMap[selectedTable.id].status === "ALL_READY" || tableReadinessMap[selectedTable.id].status === "CALL_WAITER" ? (
                  <span style={{
                    fontSize: "13px",
                    fontWeight: 600,
                    color: "var(--success)",
                    backgroundColor: "rgba(30, 143, 78, 0.15)",
                    padding: "3px 8px",
                    borderRadius: "var(--r-tag)",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "4px"
                  }}>
                    <CheckCircle2 size={14} aria-hidden="true" /> ¡Todos los platos listos para servir!
                  </span>
                ) : (
                  <span style={{
                    fontSize: "13px",
                    fontWeight: 600,
                    color: "var(--warning)",
                    backgroundColor: "rgba(248, 96, 21, 0.15)",
                    padding: "3px 8px",
                    borderRadius: "var(--r-tag)",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "4px"
                  }}>
                    <Clock size={14} aria-hidden="true" /> Casi listo ({tableReadinessMap[selectedTable.id].readyItems}/{tableReadinessMap[selectedTable.id].totalItems} platos)
                  </span>
                )}
              </div>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <button
              type="button"
              onClick={() => setActiveMobileTab("menu")}
              className="mobile-show secondary-btn"
              style={{
                display: "none",
                padding: "6px 12px",
                fontSize: "13px",
                borderRadius: "var(--radius-sm)",
                fontWeight: 500,
                cursor: "pointer"
              }}
            >
              ← Carta
            </button>
            {/* Edit icon simulation */}
            <button style={{
              padding: "8px",
              borderRadius: "50%",
              backgroundColor: "var(--bg-tertiary)",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center"
            }}>
              <Sliders size={16} />
            </button>
          </div>
        </div>

        {/* Dine In / Take Away Tabs (not for the waiter: he only serves tables) */}
        {!isWaiter && (
        <div style={{ padding: "15px 20px 5px 20px" }}>
          <div style={{ display: "flex", gap: "8px", backgroundColor: "var(--bg-tertiary)", padding: "4px", borderRadius: "var(--radius-sm)" }}>
            <button
              onClick={() => {
                setOrderType("DINE_IN");
                setCustomerName("Varios");
              }}
              className={`pos-service-tab ${orderType === "DINE_IN" ? "active" : ""}`}
              style={{ flex: 1 }}
            >
              Mesa
            </button>
            <button
              onClick={() => {
                setOrderType("TAKEOUT");
                setCustomerName("");
              }}
              className={`pos-service-tab ${orderType === "TAKEOUT" ? "active" : ""}`}
              style={{ flex: 1 }}
            >
              Llevar
            </button>
          </div>
        </div>
        )}

        {/* Input Details based on type */}
        <div style={{ padding: "5px 20px 10px 20px" }}>
          {orderType !== "DINE_IN" && (
            <div className="input-group" style={{ marginBottom: "10px", gap: "4px" }}>
              <label style={{ fontSize: "13px", color: "var(--text-muted)" }}>{orderType === "TAKEOUT" ? "¿Quién retira?" : "¿Quién recibe?"}</label>
              <input
                type="text"
                className="input-field"
                style={{ padding: "8px 12px", fontSize: "13px" }}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
              />
            </div>
          )}

          {orderType === "DELIVERY" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "10px" }}>
              <div className="input-group" style={{ marginBottom: 0, gap: "4px" }}>
                <label style={{ fontSize: "13px", color: "var(--text-muted)" }}>Dirección de Entrega</label>
                <input
                  type="text"
                  className="input-field"
                  style={{ padding: "8px 12px", fontSize: "13px" }}
                  placeholder="Calle y Nro"
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                />
              </div>
              <div className="input-group" style={{ marginBottom: 0, gap: "4px" }}>
                <label style={{ fontSize: "13px", color: "var(--text-muted)" }}>Referencia de Entrega (Opcional)</label>
                <input
                  type="text"
                  className="input-field"
                  style={{ padding: "8px 12px", fontSize: "13px" }}
                  placeholder="Ej: Frente al parque, casa blanca"
                  value={deliveryReference}
                  onChange={(e) => setDeliveryReference(e.target.value)}
                />
              </div>
              <div className="input-group" style={{ marginBottom: 0, gap: "4px" }}>
                <label style={{ fontSize: "13px", color: "var(--text-muted)" }}>Teléfono</label>
                <input
                  type="text"
                  className="input-field"
                  style={{ padding: "8px 12px", fontSize: "13px" }}
                  placeholder="099..."
                  value={deliveryPhone}
                  onChange={(e) => setDeliveryPhone(e.target.value)}
                />
              </div>
            </div>
          )}

          {orderType === "TAKEOUT" && (
            <div className="input-group" style={{ marginBottom: "10px", gap: "4px" }}>
              <label htmlFor="pos-pickup-phone" style={{ fontSize: "13px", color: "var(--text-muted)" }}>Teléfono para avisar (opcional)</label>
              <input
                id="pos-pickup-phone"
                type="tel"
                inputMode="tel"
                className="input-field"
                style={{ padding: "8px 12px", fontSize: "13px" }}
                placeholder="099..."
                value={deliveryPhone}
                onChange={(e) => setDeliveryPhone(e.target.value)}
              />
            </div>
          )}

          {(orderType !== "DINE_IN" || selectedTable) && (
            <div className="input-group" style={{ marginBottom: "10px", gap: "4px" }}>
              <label htmlFor="pos-order-note" style={{ fontSize: "13px", color: "var(--text-muted)" }}>Observaciones del pedido</label>
              <textarea
                id="pos-order-note"
                className="input-field"
                rows={2}
                maxLength={180}
                style={{ padding: "8px 12px", fontSize: "13px", resize: "vertical", fontFamily: "inherit" }}
                placeholder="Ej: traer todo junto, cliente apurado"
                value={orderComments}
                onChange={(e) => setOrderComments(e.target.value)}
              />
            </div>
          )}

          {/* Transfer receipt check banner (security feature) */}
          {activeOrderObj && activeOrderObj.status === "PENDING" && activeOrderObj.paymentMethodString === "TRANSFER" && (
            <div style={{
              backgroundColor: "rgba(0, 0, 0, 0.05)",
              border: "1px solid var(--accent-primary)",
              padding: "10px",
              borderRadius: "var(--radius-sm)",
              display: "flex",
              flexDirection: "column",
              gap: "6px"
            }}>
              <div style={{ fontSize: "13px", fontWeight: 600, color: "var(--accent-primary)", display: "flex", alignItems: "center", gap: "6px" }}>
                <span><AlertTriangle size={14} aria-hidden="true" /> Comprobante por Verificar</span>
              </div>
              {user?.role === "MOZO" ? (
                <div style={{ fontSize: "13px", color: "var(--text-secondary)", fontStyle: "italic" }}>
                  Pendiente de verificación por caja <MonitorCheck size={14} aria-hidden="true" />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowTransferReceiptModal(true)}
                  className="glow-btn"
                  style={{ padding: "6px 12px", fontSize: "13px", backgroundColor: "var(--accent-primary)" }}
                >
                  Revisar Pago
                </button>
              )}
            </div>
          )}
        </div>

        {canMarkTakeAway && selectedTable && (
          <div className="pos-takeaway-mode" role="group" aria-label="Cómo se agregan los platos">
            <button type="button" className={!addTakeAway ? "active" : ""} aria-pressed={!addTakeAway} onClick={() => chooseTakeAway(false)}>
              Para la mesa
            </button>
            <button type="button" className={addTakeAway ? "active" : ""} aria-pressed={addTakeAway} onClick={() => chooseTakeAway(true)}>
              Para llevar
            </button>
            {addTakeAway && <small>Los platos que agregues ahora salen a cocina marcados PARA LLEVAR.</small>}
          </div>
        )}

        {/* Cart items list */}
        <div style={{
          flex: 1,
          overflowY: "auto",
          padding: "10px 20px",
          display: "flex",
          flexDirection: "column",
          gap: "12px"
        }}>
          {cart.length === 0 ? (
            <div style={{
              textAlign: "center",
              color: "var(--text-muted)",
              marginTop: "50px",
              fontSize: "14px"
            }}>
              <ShoppingBag size={48} style={{ opacity: 0.15, marginBottom: "15px" }} />
              <p>Comanda vacía.</p>
              <p style={{ fontSize: "13px", opacity: 0.7 }}>Seleccione platos del menú para agregarlos.</p>
            </div>
          ) : (
            cart.map(item => (
              <div
                key={cartKey(item)}
                className="pos-cart-line"
                style={{
                  display: "flex",
                  gap: "12px",
                  paddingBottom: "12px",
                  borderBottom: "1px solid var(--border-light)",
                  alignItems: "center"
                }}
              >
                {/* Mini details */}
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: "13px", fontWeight: 600, color: "var(--text-primary)" }}>
                    {item.menuItemName}
                  </div>
                  <div style={{ fontSize: "13px", color: "var(--text-secondary)" }}>
                    {item.name} • ${item.price.toFixed(2)}
                  </div>
                  {item.status && (
                    <span key={item.status} className={`pos-item-state pos-item-state--${item.status.toLowerCase()}`}>
                      {item.status === "READY" && orderType !== "DINE_IN" ? "Listo" : ITEM_STATE_LABEL[item.status]}
                    </span>
                  )}
                  {canMarkTakeAway ? (
                    <button
                      type="button"
                      className={`pos-takeaway-chip ${item.takeAway ? "active" : ""}`}
                      onClick={() => toggleRowTakeAway(cartKey(item))}
                      aria-pressed={item.takeAway}
                      title={item.takeAway ? "Pasar a la mesa" : "Marcar para llevar"}
                    >
                      {item.takeAway ? "Para llevar" : "En mesa"}
                    </button>
                  ) : item.takeAway ? (
                    <span className="pos-takeaway-chip active">Para llevar</span>
                  ) : null}
                  
                  {/* Item comment input */}
                  <input
                    type="text"
                    placeholder="Nota de preparación..."
                    maxLength={150}
                    value={item.comments}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCart(prev => prev.map(i => cartKey(i) === cartKey(item) ? { ...i, comments: val } : i));
                    }}
                    style={{
                      fontSize: "13px",
                      color: "var(--text-muted)",
                      width: "100%",
                      marginTop: "4px",
                      borderBottom: "1px dashed var(--border-light)",
                      paddingBottom: "2px"
                    }}
                  />
                </div>

                {/* Counter controls */}
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <button
                    type="button"
                    onClick={() => handleUpdateQty(cartKey(item), -1)}
                    style={{
                      width: "24px",
                      height: "24px",
                      backgroundColor: "var(--bg-tertiary)",
                      borderRadius: "4px",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center"
                    }}
                  >
                    <Minus size={12} />
                  </button>
                  <span style={{ fontSize: "13px", fontWeight: 600 }}>{item.quantity}</span>
                  <button
                    type="button"
                    onClick={() => handleUpdateQty(cartKey(item), 1)}
                    style={{
                      width: "24px",
                      height: "24px",
                      backgroundColor: "var(--bg-tertiary)",
                      borderRadius: "4px",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center"
                    }}
                  >
                    <Plus size={12} />
                  </button>
                  
                  {/* Delete button */}
                  <button
                    type="button"
                    onClick={() => handleRemoveFromCart(cartKey(item))}
                    style={{ color: "var(--danger)", padding: "4px", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Cart Footer / Totals and Actions */}
        <div style={{
          padding: "20px",
          borderTop: "1px solid var(--border-light)",
          backgroundColor: "var(--bg-secondary)",
          display: "flex",
          flexDirection: "column",
          gap: "15px"
        }}>
          {/* Totals */}
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "14px", color: "var(--text-secondary)" }}>
              <span>Subtotal</span>
              <span>${calculateSubtotal().toFixed(2)}</span>
            </div>
            {parseFloat(discount) > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "14px", color: "var(--danger)" }}>
                <span>Descuento</span>
                <span>-${parseFloat(discount).toFixed(2)}</span>
              </div>
            )}
            <div style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: "18px",
              fontWeight: 600,
              color: "var(--text-primary)",
              paddingTop: "8px",
              borderTop: "1px dashed var(--border-light)"
            }}>
              <span>Total</span>
              <span style={{ color: "var(--accent-primary)" }}>${calculateTotal().toFixed(2)}</span>
            </div>
          </div>

          {/* Action buttons */}
          <div style={{ display: "flex", flexDirection: "column", gap: "10px", width: "100%" }}>
            {readyToServe > 0 && (
              <button type="button" className="pos-serve-btn" onClick={handleMarkServed} disabled={servingOrder}>
                <CheckCircle2 size={18} aria-hidden="true" />
                {servingOrder ? "Guardando..." : `Marcar servido (${readyToServe} ${readyToServe === 1 ? "plato" : "platos"})`}
              </button>
            )}
            <div style={{ display: "flex", gap: "10px", width: "100%" }}>
              {/* Imprimir Comanda: solo caja y dueño; el mesero envía a cocina */}
              {!isWaiter && (
              <button
                type="button"
                onClick={handlePrintComanda}
                className="secondary-btn"
                style={{ flex: 1, padding: "12px", fontSize: "14px" }}
                disabled={cart.length === 0}
              >
                <Printer size={16} aria-hidden="true" /> Imprimir Comanda
              </button>
              )}

              {/* Pedir a Cocina / Guardar Pedido */}
              <button
                type="button"
                onClick={handlePlaceOrder}
                className={user?.role === "MOZO" ? "glow-btn" : "secondary-btn"}
                style={{
                  flex: 1,
                  padding: "12px",
                  fontSize: "14px",
                  fontWeight: 600,
                  // Caja: secundario en blanco con borde negro; el principal de caja es "Cobrar"
                  backgroundColor: user?.role === "MOZO" ? undefined : "var(--brand-white)",
                  border: user?.role === "MOZO" ? undefined : "2px solid var(--brand-black)",
                  color: user?.role === "MOZO" ? "#ffffff" : "var(--brand-black)"
                }}
                disabled={cart.length === 0 || placingOrder || cartUnchanged}
                title={cartUnchanged ? "Agrega o cambia platos para enviarlos a cocina" : undefined}
              >
                <ChefHat size={16} aria-hidden="true" /> {placingOrder ? "Enviando..." : "Enviar a Cocina"}
              </button>
            </div>

            {user?.role !== "MOZO" && (
              <div style={{ display: "flex", gap: "10px", width: "100%" }}>
                {/* Checkout / Cobrar button */}
                {activeOrderId ? (
                  activeOrderObj ? (
                    activeOrderObj.status === "PENDING" && activeOrderObj.paymentMethodString === "TRANSFER" ? (
                      <div style={{
                        flex: 1,
                        backgroundColor: "rgba(0, 0, 0, 0.05)",
                        border: "1px solid var(--accent-primary)",
                        color: "var(--accent-primary)",
                        padding: "10px",
                        borderRadius: "var(--radius-sm)",
                        fontSize: "13px",
                        fontWeight: 600,
                        textAlign: "center",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center"
                      }}>
                        TRANSFERENCIA POR VERIFICAR
                      </div>
                    ) : activeOrderObj.status === "CANCELLED" ? (
                      <div style={{
                        flex: 1,
                        backgroundColor: "rgba(212, 37, 24, 0.1)",
                        border: "1px solid var(--accent-primary)",
                        color: "var(--accent-primary)",
                        padding: "10px",
                        borderRadius: "var(--radius-sm)",
                        fontSize: "13px",
                        fontWeight: 600,
                        textAlign: "center",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center"
                      }}>
                        ORDEN CANCELADA
                      </div>
                    ) : activeOrderObj.type === "DELIVERY" && activeOrderObj.paymentStatus !== "APPROVED" && !activeOrderObj.payphoneTransactionId ? (
                      <div style={{
                        flex: 1,
                        backgroundColor: "var(--bg-tertiary)",
                        border: "1px solid var(--border-color)",
                        color: "var(--text-secondary)",
                        padding: "10px",
                        borderRadius: "var(--radius-sm)",
                        fontSize: "13px",
                        fontWeight: 600,
                        textAlign: "center",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center"
                      }}>
                        SE COBRA AL ENTREGAR
                      </div>
                    ) : activeOrderObj.paymentStatus === "APPROVED" || activeOrderObj.payphoneTransactionId ? (
                      <div style={{
                        flex: 1,
                        backgroundColor: "rgba(30, 143, 78, 0.1)",
                        border: "1px solid var(--success)",
                        color: "var(--success)",
                        padding: "10px",
                        borderRadius: "var(--radius-sm)",
                        fontSize: "13px",
                        fontWeight: 600,
                        textAlign: "center",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center"
                      }}>
                        PAGADO ({activeOrderObj.status})
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openCheckoutModal()}
                        className="glow-btn"
                        style={{ flex: 1, padding: "12px", fontSize: "14px" }}
                        disabled={!hasCashSession || cart.length === 0}
                      >
                        Cobrar
                      </button>
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={() => openCheckoutModal()}
                      className="glow-btn"
                      style={{ flex: 1, padding: "12px", fontSize: "14px" }}
                      disabled={!hasCashSession || cart.length === 0}
                    >
                      Cobrar
                    </button>
                  )
                ) : (
                  <button
                    type="button"
                    className="glow-btn"
                    style={{ flex: 1, padding: "12px", fontSize: "14px", opacity: 0.5, cursor: "not-allowed" }}
                    disabled
                    title="Debe guardar el pedido antes de cobrar"
                  >
                    Cobrar
                  </button>
                )}
              </div>
            )}
          </div>
          </div>
        </div>

      {/* CHECKOUT MODAL */}
      {showCheckout && (
        <div className="global-modal-overlay">
          <div className="global-modal-card" style={{ maxWidth: "600px" }}>
            <h2 style={{ marginBottom: "20px", fontSize: "22px", display: "flex", alignItems: "center", gap: "8px" }}>
              <DollarSign size={22} style={{ color: "var(--success)" }} />
              Procesar Pago y Facturación
            </h2>

            {/* Client Lookup & Registration */}
            <div style={{
              padding: "15px",
              backgroundColor: "var(--bg-tertiary)",
              border: "1px solid var(--border-light)",
              borderRadius: "var(--radius-sm)",
              marginBottom: "20px"
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                <h3 style={{ fontSize: "14px", margin: 0 }}>Datos de Facturación / Cliente</h3>
                {!selectedClient && !showNewClientForm && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewClientForm(true);
                      setNewClientTypeId("05");
                    }}
                    style={{ fontSize: "13px", color: "var(--accent-primary)", fontWeight: 600, background: "none", border: "none", cursor: "pointer" }}
                  >
                    + Registrar Nuevo Cliente
                  </button>
                )}
              </div>

              {!showNewClientForm && (
                <div style={{ display: "flex", gap: "10px", marginBottom: "10px" }}>
                  <input
                    type="text"
                    placeholder="Cédula, RUC o nombre..."
                    className="input-field"
                    style={{ padding: "8px 12px", fontSize: "13px" }}
                    value={clientSearchIdent}
                    onChange={(e) => setClientSearchIdent(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={handleSearchClient}
                    className="secondary-btn"
                    style={{ padding: "8px 16px" }}
                  >
                    <Search size={16} />
                  </button>
                </div>
              )}
              {!showNewClientForm && !selectedClient && orderCustomer && (
                <p role="status" style={{ fontSize: "12px", color: "var(--text-secondary)", margin: "0 0 10px" }}>
                  Pedido hecho desde la app por {orderCustomer.name}. Pulsa la lupa para usar sus datos.
                </p>
              )}

              {/* Client Selection Status */}
              {selectedClient ? (
                <div style={{
                  padding: "10px",
                  backgroundColor: "rgba(30, 143, 78, 0.05)",
                  border: "1px solid var(--success)",
                  borderRadius: "var(--radius-sm)",
                  fontSize: "13px",
                  color: "var(--success)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center"
                }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <CheckCircle2 size={16} />
                    <span>Factura a: <strong>{selectedClient.name}</strong> ({selectedClient.identification})</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedClient(null);
                      setClientSearchIdent("");
                    }}
                    style={{ fontSize: "13px", color: "var(--danger)", fontWeight: 600, cursor: "pointer", background: "none", border: "none" }}
                  >
                    [ Quitar ]
                  </button>
                </div>
              ) : (
                !showNewClientForm && (
                  <div style={{
                    padding: "10px",
                    backgroundColor: "rgba(0, 0, 0, 0.03)",
                    border: "1px dashed var(--border-light)",
                    borderRadius: "var(--radius-sm)",
                    fontSize: "13px",
                    color: "var(--text-secondary)",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px"
                  }}>
                    <CheckCircle2 size={16} style={{ color: "var(--text-muted)" }} />
                    <span>Factura a: <strong>CONSUMIDOR FINAL</strong> (Predeterminado)</span>
                  </div>
                )
              )}

              {showNewClientForm && (
                <form onSubmit={handleRegisterClient} style={{ marginTop: "15px", display: "flex", flexDirection: "column", gap: "10px" }}>
                  <h4 style={{ fontSize: "13px", color: "var(--text-muted)", margin: 0 }}>Registro de Nuevo Cliente</h4>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                    <input
                      type="text"
                      placeholder="Nombre completo *"
                      className="input-field"
                      style={{ padding: "8px 12px", fontSize: "13px" }}
                      value={newClientName}
                      onChange={(e) => setNewClientName(e.target.value)}
                      required
                    />
                    <select
                      className="input-field"
                      style={{ padding: "8px 12px", fontSize: "13px", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)" }}
                      value={newClientTypeId}
                      onChange={(e) => setNewClientTypeId(e.target.value)}
                    >
                      <option value="05">Cédula</option>
                      <option value="04">RUC</option>
                      <option value="06">Pasaporte</option>
                      <option value="07">Consumidor Final</option>
                    </select>
                  </div>
                  
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                    <input
                      type="text"
                      placeholder="Cédula/RUC/ID *"
                      className="input-field"
                      style={{ padding: "8px 12px", fontSize: "13px" }}
                      value={newClientIdent}
                      onChange={(e) => setNewClientIdent(e.target.value)}
                      required
                    />
                    <input
                      type="text"
                      placeholder="Teléfono"
                      className="input-field"
                      style={{ padding: "8px 12px", fontSize: "13px" }}
                      value={newClientPhone}
                      onChange={(e) => setNewClientPhone(e.target.value)}
                    />
                  </div>

                  <input
                    type="text"
                    placeholder="Dirección"
                    className="input-field"
                    style={{ padding: "8px 12px", fontSize: "13px" }}
                    value={newClientAddress}
                    onChange={(e) => setNewClientAddress(e.target.value)}
                  />
                  <input
                    type="email"
                    placeholder="Correo para Factura Electrónica"
                    className="input-field"
                    style={{ padding: "8px 12px", fontSize: "13px" }}
                    value={newClientEmail}
                    onChange={(e) => setNewClientEmail(e.target.value)}
                  />
                  
                  <div style={{ display: "flex", gap: "10px", marginTop: "5px" }}>
                    <button
                      type="button"
                      onClick={() => {
                        setShowNewClientForm(false);
                        setNewClientName("");
                        setNewClientIdent("");
                        setNewClientAddress("");
                        setNewClientEmail("");
                        setNewClientPhone("");
                      }}
                      className="secondary-btn"
                      style={{ flex: 1, padding: "8px", fontSize: "13px" }}
                    >
                      Cancelar
                    </button>
                    <button type="submit" className="glow-btn" style={{ flex: 1, padding: "8px", fontSize: "13px" }}>
                      Guardar Cliente
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Document and Payment methods */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px", marginBottom: "20px" }}>
              <div className="input-group">
                <label>Tipo de Comprobante</label>
                <select
                  value={selectedDocTypeId}
                  onChange={(e) => setSelectedDocTypeId(e.target.value)}
                  className="input-field"
                  style={{ backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)" }}
                >
                  {documentTypes.map(doc => (
                    <option key={doc.id} value={doc.id}>{doc.name}</option>
                  ))}
                </select>
              </div>

              <div className="input-group">
                <label htmlFor="pos-payment">Forma de Pago</label>
                <select
                  id="pos-payment"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
                  className="input-field"
                  style={{ backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)" }}
                >
                  <option value="cash">Efectivo</option>
                  <option value="card">Tarjeta (Débito/Crédito)</option>
                  <option value="transfer">Transferencia</option>
                  <option value="mixed">Dividido</option>
                </select>
              </div>
            </div>

            {paymentMethod === "mixed" && (
              <div style={{ marginBottom: "20px" }}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: "12px" }}>
                  {([["cash", "Efectivo"], ["card", "Tarjeta"], ["transfer", "Transferencia"]] as const).map(([key, label]) => (
                    <div key={key} className="input-group" style={{ marginBottom: 0 }}>
                      <label htmlFor={`pos-part-${key}`}>{label} (USD)</label>
                      <input
                        id={`pos-part-${key}`}
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0"
                        placeholder="0.00"
                        className="input-field"
                        value={mixedParts[key]}
                        onChange={(e) => setMixedParts((prev) => ({ ...prev, [key]: e.target.value }))}
                      />
                    </div>
                  ))}
                </div>
                <p role="status" style={{ margin: "10px 0 0", fontSize: "14px", fontWeight: 600, color: getMissingCents() === 0 ? "var(--success)" : "var(--danger)" }}>
                  {getMissingCents() === 0
                    ? "Las partes suman el total."
                    : getMissingCents() > 0
                      ? `Faltan $${(getMissingCents() / 100).toFixed(2)} por repartir.`
                      : `Sobran $${(-getMissingCents() / 100).toFixed(2)}. Revisa las partes.`}
                </p>
              </div>
            )}

            {/* Discount */}
            <div className="input-group" style={{ marginBottom: "20px" }}>
              <label htmlFor="pos-discount">Descuento Especial (USD)</label>
              <input
                id="pos-discount"
                type="number"
                step="0.01"
                min="0"
                className="input-field"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
              />
            </div>

            {/* SRI electronic toggle */}
            <div style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              marginBottom: "25px"
            }}>
              <input
                type="checkbox"
                id="sri-invoice"
                checked={fiscalEmit}
                onChange={(e) => setFiscalEmit(e.target.checked)}
                style={{ width: "18px", height: "18px", accentColor: "var(--accent-primary)" }}
              />
              <label htmlFor="sri-invoice" style={{ fontSize: "14px", cursor: "pointer" }}>
                Emitir factura electrónica del SRI
              </label>
            </div>

            {/* Final Totals */}
            <div style={{
              padding: "20px",
              backgroundColor: "var(--bg-tertiary)",
              borderRadius: "var(--radius-sm)",
              marginBottom: "25px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center"
            }}>
              <div>
                <div style={{ fontSize: "13px", color: "var(--text-secondary)" }}>Total a Pagar</div>
                <div style={{ fontSize: "32px", fontWeight: 700, color: "var(--success)" }}>
                  ${calculateTotal().toFixed(2)}
                </div>
              </div>
              <div style={{ fontSize: "13px", color: "var(--text-muted)", textAlign: "right" }}>
                <div>Subtotal: ${calculateSubtotal().toFixed(2)}</div>
                <div>Desc: -${(parseFloat(discount) || 0).toFixed(2)}</div>
              </div>
            </div>

            <div style={{ display: "flex", gap: "10px" }}>
              <button
                onClick={() => setShowCheckout(false)}
                className="secondary-btn"
                style={{ flex: 1, padding: "12px" }}
              >
                Cancelar
              </button>
              <button
                onClick={handleCheckout}
                disabled={getMissingCents() !== 0}
                className="glow-btn"
                style={{ flex: 1, padding: "12px", opacity: getMissingCents() === 0 ? 1 : 0.5, cursor: getMissingCents() === 0 ? "pointer" : "not-allowed" }}
              >
                Confirmar Pago ($)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TRANSFER RECEIPT VERIFICATION MODAL */}
      {showTransferReceiptModal && activeOrderObj && (
        <div className="global-modal-overlay">
          <div className="global-modal-card" style={{ maxWidth: "550px" }}>
            <h2 style={{ fontSize: "20px", borderBottom: "1px solid var(--border-light)", paddingBottom: "12px", margin: 0 }}>
              Verificar Comprobante de Transferencia
            </h2>

            <div style={{ fontSize: "14px", color: "var(--text-secondary)" }}>
              Orden <strong>#{activeOrderObj.id}</strong> • Cliente: <strong>{activeOrderObj.customerName}</strong> • Debes haber recibido: <strong style={{ color: "var(--success)" }}>${getPaymentSplit(activeOrderObj).toRestaurant.toFixed(2)}</strong>
              {getPaymentSplit(activeOrderObj).toDriver > 0 && ` • El envío de $${getPaymentSplit(activeOrderObj).toDriver.toFixed(2)} lo cobra el motorizado.`}
            </div>

            {/* Receipt Image Display */}
            {activeOrderObj.paymentReceipt ? (
              <div style={{
                border: "1px solid var(--border-light)",
                borderRadius: "var(--radius-sm)",
                padding: "10px",
                backgroundColor: "var(--bg-tertiary)",
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                maxHeight: "400px",
                overflow: "auto"
              }}>
                <img
                  src={activeOrderObj.paymentReceipt}
                  alt="Comprobante de Pago"
                  style={{ maxWidth: "100%", maxHeight: "350px", objectFit: "contain" }}
                />
              </div>
            ) : (
              <div style={{
                padding: "30px",
                textAlign: "center",
                color: "var(--text-muted)",
                backgroundColor: "var(--bg-tertiary)",
                border: "1px dashed var(--border-light)",
                borderRadius: "var(--radius-sm)"
              }}>
                No se cargó ninguna imagen para este comprobante.
              </div>
            )}

            <div style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "10px",
              marginTop: "10px"
            }}>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await apiRequest(`/orders/${activeOrderObj.id}/status`, {
                      method: "PUT",
                      body: JSON.stringify({
                        status: "PREPARING",
                        paymentStatus: "APPROVED"
                      })
                    });
                    alert("Pago aprobado. El pedido ha sido enviado a la cocina.");
                    setShowTransferReceiptModal(false);
                    loadExternalOrders();
                    setCart([]);
                    setSelectedTable(null);
                    setActiveOrderId(null);
                  } catch (err: any) {
                    alert("Error al aprobar comprobante: " + err.message);
                  }
                }}
                className="glow-btn"
                style={{ padding: "12px", fontSize: "13px" }}
              >
                Aprobar y Enviar a Cocina
              </button>

              <button
                type="button"
                onClick={async () => {
                  if (await appConfirm("¿Está seguro de que desea rechazar el comprobante y cancelar la orden?")) {
                    try {
                      await apiRequest(`/orders/${activeOrderObj.id}/status`, {
                        method: "PUT",
                        body: JSON.stringify({
                          status: "CANCELLED",
                          paymentStatus: "REJECTED"
                        })
                      });
                      alert("Pago rechazado. El pedido ha sido cancelado.");
                      setShowTransferReceiptModal(false);
                      loadExternalOrders();
                      setCart([]);
                      setSelectedTable(null);
                      setActiveOrderId(null);
                    } catch (err: any) {
                      alert("Error al rechazar comprobante: " + err.message);
                    }
                  }
                }}
                className="secondary-btn"
                style={{ padding: "12px", fontSize: "13px", color: "var(--danger)", borderColor: "var(--danger)" }}
              >
                Rechazar y Cancelar Orden
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowTransferReceiptModal(false)}
              className="secondary-btn"
              style={{ padding: "10px" }}
            >
              Cerrar
            </button>
          </div>
        </div>
      )}
          {/* Floating Bottom Cart Bar for Mobile (Visible when items in cart and not in cart tab) */}
          {cart.length > 0 && activeMobileTab !== "cart" && (
            <div
              className="mobile-show-flex mobile-bottom-cart-bar"
              onClick={() => setActiveMobileTab("cart")}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div style={{
                  backgroundColor: "rgba(255, 255, 255, 0.25)",
                  width: "34px",
                  height: "34px",
                  borderRadius: "50%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: 600,
                  fontSize: "13px"
                }}>
                  {cart.reduce((sum, item) => sum + item.quantity, 0)}
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: "14px", lineHeight: 1.1 }}>
                    ${calculateTotal().toFixed(2)}
                  </div>
                  <div style={{ fontSize: "13px", opacity: 0.9 }}>
                    {selectedTable ? `Mesa ${selectedTable.number}` : "Pedido"} • {cart.length} {cart.length === 1 ? "plato" : "platos"}
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: 600, fontSize: "13px" }}>
                <span>Ver Pedido</span>
                <span>➔</span>
              </div>
            </div>
          )}
        </>
      )}

      {/* Aviso de pedido nuevo: para llevar o a domicilio */}
      {incomingDeliveryOrder && (
        <div style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: "rgba(0, 0, 0, 0.75)",
          backdropFilter: "blur(4px)",
          zIndex: 9999,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "20px"
        }}>
          <div className="glass-card" style={{
            background: "var(--surface)",
            maxWidth: "480px",
            width: "100%",
            maxHeight: "calc(100dvh - 40px)",
            overflowY: "auto",
            borderRadius: "20px",
            padding: "28px",
            boxShadow: "0 15px 50px rgba(0,0,0,0.3)",
            textAlign: "center",
            border: "2px solid #d42518"
          }}>
            <div style={{
              width: "68px",
              height: "68px",
              borderRadius: "50%",
              background: "rgba(212, 37, 24, 0.15)",
              color: "#d42518",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 16px auto",
              fontSize: "2.2rem"
            }}>
              {incomingDeliveryOrder.type === "TAKEOUT" ? <ShoppingBag size={30} aria-hidden="true" /> : <Truck size={30} aria-hidden="true" />}
            </div>

            <span style={{
              display: "inline-block",
              background: "#d42518",
              color: "#fff",
              padding: "4px 12px",
              borderRadius: "var(--r-tag)",
              fontSize: "0.85rem",
              fontWeight: 700,
              letterSpacing: "1px",
              marginBottom: "8px"
            }}>
              PEDIDO NUEVO
            </span>

            <h2 style={{ margin: "4px 0 8px 0", color: "var(--text-primary)", fontSize: "1.6rem" }}>
              {incomingDeliveryOrder.type === "TAKEOUT" ? "Pedido para llevar" : "Pedido a domicilio"}
            </h2>
            <p style={{ margin: "0 0 20px 0", color: "#747d8c", fontSize: "1rem" }}>
              Orden #{incomingDeliveryOrder.id} • Cliente: <strong>{incomingDeliveryOrder.customerName}</strong>
            </p>

            <div style={{
              background: "var(--surface-warm)",
              border: "1px solid #e9ecef",
              borderRadius: "14px",
              padding: "16px",
              textAlign: "left",
              marginBottom: "24px",
              fontSize: "0.95rem",
              display: "flex",
              flexDirection: "column",
              gap: "8px"
            }}>
              {incomingDeliveryOrder.type === "TAKEOUT" ? (
                <div><strong><ShoppingBag size={14} aria-hidden="true" /> Entrega:</strong> El cliente retira en el local</div>
              ) : (
                <div><strong><MapPin size={14} aria-hidden="true" /> Entrega:</strong> {incomingDeliveryOrder.deliveryAddress || "A domicilio"}</div>
              )}
              <div><strong><Phone size={14} aria-hidden="true" /> Teléfono:</strong> {incomingDeliveryOrder.deliveryPhone || "No especificado"}</div>
              <div><strong><DollarSign size={14} aria-hidden="true" /> Total:</strong> ${Number(incomingDeliveryOrder.total || 0).toFixed(2)}</div>
              <div><strong><Utensils size={14} aria-hidden="true" /> Platos:</strong> {incomingDeliveryOrder.items?.length || 1} producto(s)</div>
            </div>

            <div style={{ display: "flex", gap: "12px" }}>
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setIncomingDeliveryOrder(null)}
                style={{ flex: 1, padding: "12px", borderRadius: "10px", fontWeight: 500 }}
              >
                Cerrar Aviso
              </button>
              <button
                type="button"
                className="glow-btn"
                onClick={() => {
                  handleSelectExternalOrder(incomingDeliveryOrder);
                  setIncomingDeliveryOrder(null);
                }}
                style={{
                  flex: 2,
                  padding: "12px",
                  borderRadius: "10px",
                  background: "#1e8f4e",
                  color: "#fff",
                  fontWeight: 700,
                  fontSize: "1rem",
                  border: "none",
                  cursor: "pointer"
                }}
              >
                Aceptar Pedido ➔
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
