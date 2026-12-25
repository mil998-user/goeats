import { IS_APP } from "../platform/app";
import { ORDER_TYPE_LABEL, orderStatusLabel } from "../utils/orderLabels";
import { DishOptionsDialog, type DishPortion } from "../components/DishOptionsDialog";
import { describeChoices, getSoldOut, hasAlcohol, includedChoices, lineKey, parseChoices, readGroups, sentChoices, sumChoices, type DishChoice } from "../utils/dishOptions";
import { appConfirm, appPrompt } from "../components/AppDialogs";
import { CheckoutDialog } from "../components/CheckoutDialog";
import { SplitBillDialog, type BillPart } from "../components/SplitBillDialog";
import { showQuantity } from "../utils/quantity";
import { isKitchenSoundOn } from "../utils/kitchenSound";
import { useNow } from "../utils/useNow";
import { getReservedSoon, getShownReservation, reservationPeople, reservationWhen, type TableReservation } from "../utils/tableReservation";
import { TableGlyph } from "../components/TableGlyph";
import React, { useEffect, useState, useRef } from "react";
import { useSocket } from "../context/SocketContext";
import { useLive } from "../hooks/useLive";
import { pictureUrl, apiRequest } from "../utils/api";
import { runsLocal } from "../utils/roles";
import { useAuth } from "../context/AuthContext";
import { usePrinting } from "../context/usePrinting";
import { Link, useSearchParams } from "react-router-dom";
import {
  ShoppingBag,
  Utensils,
  Plus,
  Minus,
  Trash2,
  Search,
  CheckCircle2,
  Truck,
  X,
  Store,
  Bell,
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
  Printer,
  Link2,
  Split,
  Award,
} from "lucide-react";
import { splitTakeAway } from "../utils/takeAway";
import { groupNumbers, mainTableOf, tableName, type GroupedTable } from "../utils/tableName";
import { JoinTablesDialog } from "../components/JoinTablesDialog";
import "../styles/join-tables.css";
import { printComanda } from "../utils/comanda";
import { getPaymentSplit } from "../utils/orderMoney";


interface Table extends GroupedTable {
  id: number;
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
  plusPrice?: number | null; // the promotion for Plus members
  stockLimit: number | null;
  leftToday?: number | null; // what is left of the daily limit
  options: string | null;
}

interface MenuItem {
  id: number;
  name: string;
  description: string | null;
  image: string | null;
  adultsOnly?: boolean;
  sale?: { open: boolean; label: string | null };
  variants: MenuItemVariant[];
}

interface MenuCategory {
  id: number;
  name: string;
  items: MenuItem[];
}

interface CartItem {
  uid: string; // an account can have the same dish on two lines (the customer ordered it twice)
  variantId: number;
  name: string;
  menuItemName: string;
  price: number;
  quantity: number;
  comments: string;
  takeAway: boolean;
  forTable?: string | null; // joined tables: which one asked for it; empty is for the whole group
  choices?: DishChoice[];
  isGift?: boolean; // birthday gift: it stays as it came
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

let lineCount = 0;
const newLineId = () => `${Date.now()}-${++lineCount}`;

// A dish can be more than once in the cart: at the table, to take away, or with other options
const cartKey = (item: { variantId: number; takeAway?: boolean; choices?: DishChoice[]; forTable?: string | null; isGift?: boolean }) =>
  `${item.isGift ? "gift:" : ""}${lineKey(item.variantId, item.choices)}:${item.takeAway ? 1 : 0}:${item.forTable || ""}`;

// Dish note of a saved order, without the "PARA LLEVAR" tag, which goes to its own field in the cart
const cartNote = (comments?: string | null) => {
  const { takeAway, note } = splitTakeAway(comments);
  return { comments: note, takeAway };
};

// A dish of an order as the server sends it
interface SavedOrderItem {
  id: number;
  variantId: number;
  price: number;
  quantity: number;
  status: ItemStatus;
  comments?: string | null;
  choices?: string | null;
  forTable?: string | null;
  giftFor?: number | null;
  variant: { name: string; menuItem: { name: string } };
}

// An open bill of a table, as the list of orders sends it
interface TableBill {
  id: number;
  tableId: number | null;
  paymentStatus: string;
  sale?: unknown;
}

// Dishes of a saved order shown in the cart, with how far each one is
const orderItemsToCart = (items: SavedOrderItem[]): CartItem[] =>
  items.map((item) => ({
    uid: newLineId(),
    variantId: item.variantId,
    name: item.variant.name,
    menuItemName: item.variant.menuItem.name,
    price: item.price,
    quantity: item.quantity,
    status: item.status,
    choices: parseChoices(item.choices),
    forTable: item.forTable,
    isGift: !!item.giftFor,
    ...cartNote(item.comments)
  }));

// What is left of a dish that someone already paid in part (separate bills)
const isShared = (item: Pick<CartItem, "quantity">) => !Number.isInteger(item.quantity);

// What changes an order: dishes, amounts, notes and take away (not how far each dish is)
const cartSignature = (items: CartItem[]) =>
  JSON.stringify(items.map((i) => [lineKey(i.variantId, i.choices), i.quantity, i.comments, !!i.takeAway, i.forTable || ""]));

// The least advanced state of the dishes that share a line in the cart
const lineStatus = (items: Pick<SavedOrderItem, "variantId" | "status" | "comments" | "choices" | "forTable" | "giftFor">[], line: CartItem): ItemStatus | undefined => {
  const same = items.filter((it) => cartKey({ variantId: it.variantId, takeAway: cartNote(it.comments).takeAway, choices: parseChoices(it.choices), forTable: it.forTable, isGift: !!it.giftFor }) === cartKey(line));
  if (same.length === 0) return line.status;
  const order: ItemStatus[] = ["PENDING", "PREPARING", "READY", "SERVED"];
  return order.find((st) => same.some((it) => it.status === st));
};

export const POS: React.FC = () => {
  const { user } = useAuth();
  const { usesTickets, copyOrder } = usePrinting();
  const { socket } = useSocket();
  const isLoadingOrderRef = useRef(false);
  // Dish whose options are being chosen
  const [choosingItem, setChoosingItem] = useState<MenuItem | null>(null);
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
  // Joined tables: which one the next dishes are for (empty: the whole group)
  const [addFor, setAddFor] = useState<string | null>(null);
  const [showJoin, setShowJoin] = useState(false);
  const [orderType, setOrderType] = useState<"DINE_IN" | "TAKEOUT" | "DELIVERY">("DINE_IN");
  // Only the cashier or owner marks take-away dishes, and only on table orders (the waiter never sees it)
  const canMarkTakeAway = orderType === "DINE_IN" && user?.role !== "MOZO";
  const addingTakeAway = canMarkTakeAway && addTakeAway;
  useEffect(() => {
    setAddTakeAway(false);
    setAddFor(null);
  }, [selectedTable?.id, orderType]);
  const allTables = diningAreas.flatMap((area) => area.tables || []);
  const group = orderType === "DINE_IN" && selectedTable?.joinedTables?.length ? groupNumbers(selectedTable) : [];
  // Tables joined or separated, here or by another waiter: the open table follows its group
  useEffect(() => {
    const all = diningAreas.flatMap((area) => area.tables || []);
    setSelectedTable((current) => {
      const fresh = current && all.find((t) => t.id === current.id);
      return fresh ? mainTableOf(fresh, all) : current;
    });
  }, [diningAreas]);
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
  // Table orders the kitchen has not finished
  const [cookingTableOrders, setCookingTableOrders] = useState<number[]>([]);

  // Active cashier session check
  const [hasCashSession, setHasCashSession] = useState(false);
  const [registers, setRegisters] = useState<any[]>([]);
  const [selectedRegisterId, setSelectedRegisterId] = useState("");
  const [openAmount, setOpenAmount] = useState("0");

  // Checkout Modal State
  const [showCheckout, setShowCheckout] = useState(false);
  // Separate bills: choosing what one person pays, and the part being charged
  const [showSplit, setShowSplit] = useState(false);
  const [part, setPart] = useState<BillPart | null>(null);
  const [splitNotice, setSplitNotice] = useState<string | null>(null);
  const [splitEqual, setSplitEqual] = useState(false);
  const [splitPeople, setSplitPeople] = useState(2);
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

  const [showTransferReceiptModal, setShowTransferReceiptModal] = useState(false);
  const [receipt, setReceipt] = useState<string | null>(null);

  const [incomingDeliveryOrder, setIncomingDeliveryOrder] = useState<any>(null);
  const [tableReadinessMap, setTableReadinessMap] = useState<Record<number, {
    status: "ALMOST_READY" | "ALL_READY" | "CALL_WAITER";
    readyItems: number;
    totalItems: number;
    timestamp: string;
  }>>({});

  // New takeout or delivery order. The bell of the top bar plays (and mutes) the kitchen ones
  const playNewOrderSound = () => {
    // In the app SociosBridge rings, on any screen
    if (IS_APP || !isKitchenSoundOn()) return;
    try {
      const audioCtx = new AudioContext();
      [[1046.5, 0, 0.25], [783.99, 0.18, 0.25], [1318.51, 0.36, 0.6]].forEach(([freq, start, dur]) => {
        const at = audioCtx.currentTime + start;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, at);
        gain.gain.setValueAtTime(0.3, at);
        gain.gain.exponentialRampToValueAtTime(0.001, at + dur);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(at);
        osc.stop(at + dur);
      });
    } catch (e) {
      console.warn("Could not play notification sound:", e);
    }
  };

  const loadExternalOrders = async () => {
    try {
      const orderRes = await apiRequest("/orders?active=1");
      const filtered = orderRes.orders.filter(
        (o: any) => (o.type === "DELIVERY" || o.type === "TAKEOUT") && o.status !== "DELIVERED" && o.status !== "CANCELLED"
      );
      setExternalOrders(filtered);
      setCookingTableOrders(orderRes.orders.filter((o: any) => o.type === "DINE_IN" && o.status === "PREPARING").map((o: any) => o.id));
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
            setSelectedRegisterId((current) => current || String(assigned.id));
          } else if (list.length > 0) {
            // Select first active register
            const firstActive = list.find((r: any) => r.isActive);
            if (firstActive) {
              setSelectedRegisterId((current) => current || String(firstActive.id));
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
        setSelectedCategory((current) => current ?? menuRes.categories[0].id);
      }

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
    // The cashier works from the tables; the menu opens for a takeout order or to add take-away dishes to a table
    if (user?.role === "CAJERO" && (!viewParam || (viewParam === "menu" && !addTakeAway && orderType !== "TAKEOUT"))) {
      setSearchParams({ view: "tables" });
    }
    // The waiter picks the table first; the menu opens once he has one
    // Si llega con un pedido o una mesa en el enlace (desde Servicios de Mesa), se espera a cargarlo
    const bringsOrder = ["orderId", "order", "tableId", "table"].some((k) => searchParams.get(k));
    if (user?.role === "MOZO" && viewParam === "menu" && !selectedTable && !isLoadingOrderRef.current && !bringsOrder) {
      setSearchParams({ view: "tables" });
      setActiveMobileTab("tables");
    }
  }, [user, viewParam, addTakeAway, orderType, selectedTable, searchParams]);

  useEffect(() => {
    const tableIdParam = searchParams.get("tableId") || searchParams.get("table");
    const orderIdParam = searchParams.get("orderId") || searchParams.get("order");
    // Cada aviso en tiempo real vuelve a pasar por aqui: si el mesero tiene platos sin enviar en esa misma
    // cuenta, no se recarga encima (se perderian). Al enviar, el servidor avisa si el cliente sumo algo (18 dic)
    const asked = allTables.find((t) => t.id === parseInt(tableIdParam || "", 10));
    const sameTable = asked && selectedTable?.id === mainTableOf(asked, allTables).id;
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
              setShowCheckout(true);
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

      apiRequest("/tables/dining-areas").then((res) => setDiningAreas(res.diningAreas || []));
    };

    // The kitchen marked a dish ready, or undid it: the charge button follows
    const handleKitchenItem = (data: any) => {
      const order = data?.order;
      if (!order || order.type !== "DINE_IN") return;
      setCookingTableOrders((prev) => {
        const others = prev.filter((id) => id !== order.id);
        return order.status === "PREPARING" ? [...others, order.id] : others;
      });
    };

    const handleNewOrder = (order: any) => {
      handleTableChange();
      // Orders taken by the staff carry who took them: the notice is only for those the customer sends from the app
      if (order && !order.mozoId && (order.type === "DELIVERY" || order.type === "TAKEOUT")) {
        setIncomingDeliveryOrder(order);
        playNewOrderSound();
      }
    };

    socket.on("order-status-updated", handleTableChange);
    socket.on("new-order", handleNewOrder);
    socket.on("kitchen-item-status-updated", handleKitchenItem);
    socket.on("order-cancelled", handleTableChange);
    // An order moved to another table, or tables joined or separated
    socket.on("order-table-changed", handleTableChange);
    socket.on("tables-updated", handleTableChange);
    socket.on("reservation-updated", handleTableChange);
    socket.on("cash-session-changed", handleCashSessionChange);
    socket.on("waiter-order-notification", handleWaiterNotification);

    return () => {
      socket.off("order-status-updated", handleTableChange);
      socket.off("new-order", handleNewOrder);
      socket.off("kitchen-item-status-updated", handleKitchenItem);
      socket.off("order-cancelled", handleTableChange);
      socket.off("order-table-changed", handleTableChange);
      socket.off("tables-updated", handleTableChange);
      socket.off("reservation-updated", handleTableChange);
      socket.off("cash-session-changed", handleCashSessionChange);
      socket.off("waiter-order-notification", handleWaiterNotification);
    };
  }, [socket]);
  // The menu, the tables or the register changed on another device. The order being taken stays as it is
  useLive({ topics: ["menu", "tables", "restaurant", "registers"] }, loadInitialData);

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
    // Changing table empties the order on screen
    if (cartDirtyRef.current && mainTableOf(table, allTables).id !== selectedTable?.id && !(await appConfirm("Hay platos sin enviar a cocina. ¿Cambiar de mesa y perderlos?", "Cambiar"))) return;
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

  // Tables joined from this screen. What the waiter was writing is kept
  const handleJoined = async (mainTableId: number) => {
    setShowJoin(false);
    const areas: DiningArea[] = (await apiRequest("/tables/dining-areas")).diningAreas || [];
    setDiningAreas(areas);
    const main = areas.flatMap((area) => area.tables).find((t) => t.id === mainTableId);
    if (!main) return;
    if (!cartDirtyRef.current) return handleSelectTable(main);
    if (selectedTable && mainTableOf(areas.flatMap((area) => area.tables).find((t) => t.id === selectedTable.id) ?? selectedTable, [main]).id !== main.id) return;
    const { orders }: { orders: TableBill[] } = await apiRequest("/orders?type=DINE_IN&active=1");
    const bills = orders.filter((o) => o.tableId === main.id && o.paymentStatus !== "APPROVED" && !o.sale);
    const bill = bills.find((o) => o.id === activeOrderId) || bills[bills.length - 1]; // the list comes newest first
    if (bill) await continueBill(bill.id);
  };

  // Goes on with a saved bill without losing the dishes not sent yet: adds to the cart those the screen did not have
  const continueBill = async (orderId: number) => {
    const { order } = await apiRequest(`/orders/${orderId}`);
    const known = new Set(activeOrderId ? loadedItemIdsRef.current ?? [] : []);
    const items: SavedOrderItem[] = order.items;
    const added = items.filter((i) => !known.has(i.id));
    if (order.id !== activeOrderId) {
      setActiveOrderId(order.id);
      setCustomerName(order.customerName);
      setOrderComments([order.comments, orderComments].filter((note, i, all) => note && all.indexOf(note) === i).join(" / ").slice(0, 180));
    }
    setCart((current) => [...orderItemsToCart(added), ...current]);
    setLoadedCartSig(cartSignature(orderItemsToCart(items)));
    loadedItemIdsRef.current = items.map((i) => i.id);
    return added.length;
  };

  // Load existing table order. Any table of a group opens the bill of the group
  const handleSelectTable = async (tapped: Table) => {
    const table = mainTableOf(tapped, allTables);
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

  // "Mesa" or "Llevar": a new order of that kind. A saved order on screen is left as it is, never turned into the other kind
  const startOrder = async (type: "DINE_IN" | "TAKEOUT") => {
    if (type === orderType) return;
    if (activeOrderId) {
      if (cartDirtyRef.current && !(await appConfirm("Este pedido tiene cambios sin enviar a cocina. ¿Salir sin enviarlos?", "Salir"))) return;
      setCart([]);
      setActiveOrderId(null);
      setOrderComments("");
      setDeliveryPhone("");
    }
    setSelectedTable(null);
    setOrderType(type);
    setCustomerName(type === "TAKEOUT" ? "" : "Varios");
    const view = type === "TAKEOUT" ? "menu" : "tables";
    setSearchParams({ view });
    setActiveMobileTab(view);
  };

  // The list comes without the picture of the receipt: it is asked for when it is opened
  const openReceipt = async () => {
    if (!activeOrderId) return;
    try {
      const { order } = await apiRequest(`/orders/${activeOrderId}`);
      setReceipt(order.paymentReceipt ?? null);
      setShowTransferReceiptModal(true);
    } catch (err) {
      alert(err instanceof Error ? err.message : "No se pudo abrir el comprobante.");
    }
  };

  // A dish with options or with several portions opens them first
  const needsChoosing = (item: MenuItem) => item.variants.length > 1 || item.variants.some((v) => readGroups(v.options, v.id).length > 0);

  const handleAddToCart = (item: MenuItem) => {
    if (orderType === "DINE_IN" && !selectedTable) {
      alert("Por favor, selecciona una mesa antes de agregar productos.");
      return;
    }
    if (needsChoosing(item)) return setChoosingItem(item);
    addDish(item, item.variants[0], [], 1);
  };

  const addDish = (item: MenuItem, variant: DishPortion, chosen: DishChoice[], quantity: number) => {
    const choices = [...chosen, ...includedChoices(variant.options)];
    setChoosingItem(null);
    const added: CartItem = {
      uid: newLineId(),
      variantId: variant.id,
      name: variant.name,
      menuItemName: item.name,
      price: variant.price + sumChoices(choices),
      quantity,
      comments: "",
      takeAway: addingTakeAway,
      forTable: group.includes(addFor ?? "") ? addFor : null,
      choices,
    };
    const key = cartKey(added);
    setCart((prev) => {
      const same = prev.find((i) => cartKey(i) === key && !isShared(i));
      return same ? prev.map((i) => (i === same ? { ...i, quantity: i.quantity + quantity } : i)) : [...prev, added];
    });
  };

  const closePaidOrder = () => {
    setCart([]);
    setSelectedTable(null);
    setActiveOrderId(null);
    // Without the order in the link, or it would load the paid order again
    setSearchParams(user?.role === "CAJERO" ? { view: "tables" } : {});
    loadInitialData();
  };

  // Separate bills: what is left on the bill after someone paid
  const reloadBill = async (orderId: number) => {
    try {
      const { order } = await apiRequest(`/orders/${orderId}`);
      const items: SavedOrderItem[] = order.items;
      const lines = orderItemsToCart(items);
      setCart(lines);
      setLoadedCartSig(cartSignature(lines));
      loadedItemIdsRef.current = items.map((i) => i.id);
    } catch {
      alert("El pago se guardó, pero no se pudo actualizar la cuenta. Vuelve a abrir la mesa.");
    }
  };

  // Dishes of this bill with a better price for Plus members
  const [plusMember, setPlusMember] = useState<{ orderId: number; name: string } | null>(null);
  const applyPlus = async () => {
    if (!activeOrderId) return;
    const cedula = await appPrompt("Cédula o pasaporte del cliente Plus", { placeholder: "Número del documento", confirmLabel: "Aplicar precios Plus" });
    if (!cedula) return;
    try {
      const res = await apiRequest(`/orders/${activeOrderId}/plus`, { method: "POST", body: JSON.stringify({ cedula: cedula.trim() }) });
      await reloadBill(activeOrderId);
      setPlusMember({ orderId: activeOrderId, name: res.name });
      alert(res.saved > 0 ? `${res.name} ahorra $${res.saved.toFixed(2)}. Confirma que sea la persona del documento.` : `${res.name} tiene Plus, pero no hay más platos en promoción para rebajar.`);
    } catch (error) {
      alert((error as Error).message || "No se pudieron aplicar los precios Plus");
    }
  };

  const handleUpdateQty = (uid: string, diff: number) => {
    if (orderType === "DINE_IN" && !selectedTable) {
      alert("Por favor, selecciona una mesa antes de modificar cantidades.");
      return;
    }
    setCart(prev =>
      prev.map(i => {
        if (i.uid === uid) {
          const newQty = i.quantity + diff;
          return newQty > 0 ? { ...i, quantity: newQty } : null;
        }
        return i;
      }).filter(Boolean) as CartItem[]
    );
  };

  // Moves a cart row between "en mesa" and "para llevar"; joins it with the other row of the same dish if there is one
  const toggleRowTakeAway = (uid: string) => {
    setCart(prev => {
      const row = prev.find(i => i.uid === uid);
      if (!row) return prev;
      const moved = { ...row, takeAway: !row.takeAway };
      const target = prev.find(i => i.uid !== uid && cartKey(i) === cartKey(moved) && !isShared(i) && !isShared(row));
      const rest = prev.filter(i => i.uid !== uid);
      if (!target) return prev.map(i => i.uid === uid ? moved : i);
      return rest.map(i => i.uid === target.uid ? { ...i, quantity: i.quantity + row.quantity, comments: i.comments || row.comments } : i);
    });
  };



  const calculateSubtotal = () => cart.reduce((sum, item) => sum + item.price * item.quantity, 0);

  // Nothing new in an order already in the kitchen: no need to send it again
  const cartUnchanged = !!activeOrderId && cartSignature(cart) === loadedCartSig;
  cartDirtyRef.current = cart.length > 0 && !cartUnchanged;
  // Finished dishes of the open table that the waiter can take to the table
  const readyToServe = activeOrderId && orderType === "DINE_IN"
    ? cart.filter((i) => i.status === "READY").reduce((sum, i) => sum + Math.ceil(i.quantity), 0)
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
          choices: sentChoices(i.choices),
          takeAway: i.takeAway,
          forTable: i.forTable || undefined,
          isGift: i.isGift || undefined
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
          // Alguien sumo platos mientras se editaba: se agregan al carrito sin perder lo que puso el mesero
          const added = await continueBill(activeOrderId);
          alert(added > 0
            ? `Mientras editabas, se agregaron ${added} plato(s) a esta cuenta. Ya están en la lista: revísala y vuelve a enviar.`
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
      if (error?.code === "TABLE_HAS_BILL") {
        // Another waiter or the QR opened the bill of this group, or joined this one to another
        await continueBill(error.data.orderId);
        alert("Este grupo ya tiene una cuenta abierta. Tus platos están sumados a esa lista: revísala y vuelve a enviar.");
        return;
      }
      alert(error.message || "Error al procesar el pedido");
    } finally {
      placingOrderRef.current = false;
      setPlacingOrder(false);
    }
  };

  // Comanda of the cart on screen: only date and time, service, order number and dishes (bosses, 17 nov)
  const handlePrintComanda = async () => {
    if (cart.length === 0) return;
    // With printed tickets the copy goes to the device that prints
    if (usesTickets && activeOrderId) {
      try {
        await copyOrder(activeOrderId);
        alert("La copia va a la impresora de cocina.");
      } catch (error) {
        alert(error instanceof Error ? error.message : "No se pudo imprimir la copia.");
      }
      return;
    }
    printComanda({
      orderId: activeOrderId,
      createdAt: activeOrderObj?.createdAt ?? new Date(),
      type: orderType,
      tableName: selectedTable ? tableName(selectedTable) : null,
      customerName,
      note: orderComments,
      items: cart.map((i) => ({ quantity: i.quantity, name: i.menuItemName, variant: i.name, comments: i.comments, choices: i.choices, takeAway: i.takeAway, forTable: i.forTable })),
    });
  };

  // A transfer the register has not checked yet
  const waitsTransfer = activeOrderObj?.status === "PENDING" && activeOrderObj?.paymentMethodString === "TRANSFER";
  // Same rule as the server: a table is charged once the kitchen finishes (with "pagar antes" it waits as PENDING instead)
  // With printed tickets nobody marks the dishes, so it can be charged at any time
  const stillCooking = !usesTickets && !!activeOrderId && cookingTableOrders.includes(activeOrderId);
  // Separate bills: whoever leaves first can pay the dishes already served while the kitchen finishes the others
  // The Plus price is only offered while some dish of the bill still has the promotion for everyone
  const hasAdults = menuCategories.flatMap((c) => c.items).some((dish) => dish.variants.some((v) => cart.some((line) => line.variantId === v.id && (dish.adultsOnly || hasAlcohol(v.options, line.choices)))));
  const plusPrices = new Map(menuCategories.flatMap((c) => c.items).flatMap((i) => i.variants).filter((v) => v.plusPrice).map((v) => [v.id, v.price]));
  const billClosed = !!activeOrderObj && (["CANCELLED", "DELIVERING", "DELIVERED"].includes(activeOrderObj.status) || activeOrderObj.paymentStatus === "APPROVED" || !!activeOrderObj.payphoneTransactionId);
  const canUsePlus =
    !isWaiter && !!activeOrderId && cartUnchanged && !billClosed &&
    cart.some((i) => !i.isGift && Math.abs(i.price - sumChoices(i.choices || []) - (plusPrices.get(i.variantId) ?? -1)) < 0.005);
  const canSplit =
    !isWaiter && !!activeOrderId && orderType === "DINE_IN" && cartUnchanged && calculateSubtotal() > 0 &&
    !(activeOrderObj && (activeOrderObj.status === "CANCELLED" || activeOrderObj.paymentStatus === "APPROVED" || activeOrderObj.payphoneTransactionId)) &&
    (!stillCooking || cart.some((i) => i.status === "READY" || i.status === "SERVED"));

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
      {choosingItem && (
        <DishOptionsDialog
          dishName={choosingItem.name}
          portions={choosingItem.variants}
          onConfirm={(portion, choices, quantity) => addDish(choosingItem, portion, choices, quantity)}
          onClose={() => setChoosingItem(null)}
        />
      )}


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
        {/* The cashier has no menu while choosing a table */}
        {(user?.role !== "CAJERO" || viewParam === "menu") && (
        <button
          type="button"
          onClick={() => setActiveMobileTab("menu")}
          className={`mobile-pos-nav-tab ${activeMobileTab === "menu" && viewParam !== "tables" ? "active" : ""}`}
        >
          <Utensils size={15} />
          <span>Carta</span>
        </button>
        )}

        <button
          type="button"
          onClick={() => setActiveMobileTab("tables")}
          className={`mobile-pos-nav-tab ${activeMobileTab === "tables" || (activeMobileTab === "menu" && viewParam === "tables") ? "active" : ""}`}
        >
          <LayoutGrid size={15} />
          <span>Mesas</span>
          {selectedTable && (
            <span className="mobile-tab-badge">
              M{groupNumbers(selectedTable).join("+")}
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
              {cart.reduce((sum, item) => sum + Math.ceil(item.quantity), 0)}
            </span>
          )}
        </button>
      </div>

      {showJoin && (
        <JoinTablesDialog areas={diningAreas} takesOrder={isWaiter} onClose={() => setShowJoin(false)} onDone={handleJoined} />
      )}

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
                <h2 style={{ fontSize: "18px", margin: 0 }}>{isWaiter ? "¿Qué mesa vas a atender?" : "Mesas"}</h2>
              </div>
              {(isWaiter || user?.role === "CAJERO") && (
                <button type="button" className="rst-btn" style={{ flex: "none", whiteSpace: "nowrap" }} onClick={() => setShowJoin(true)}><Link2 size={18} aria-hidden="true" /> Unir mesas</button>
              )}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "25px" }}>
              {diningAreas.map(area => (
                <div key={area.id} style={{ borderBottom: "1px solid var(--border-light)", paddingBottom: "20px" }}>
                  <h4 className="panel-eyebrow" style={{ marginBottom: "12px" }}>
                    {area.name}
                  </h4>
                  <div className="pos-table-grid">
                    {area.tables.map(table => {
                      const main = mainTableOf(table, allTables);
                      const isGroup = !!main.joinedTables?.length;
                      const isSelected = selectedTable?.id === main.id;
                      const isOccupied = table.status === "OCCUPIED";
                      const nextReservation = getShownReservation(table.reservations, now);
                      const reservedSoon = !isOccupied ? getReservedSoon(table.reservations, now) : null;
                      const readiness = tableReadinessMap[main.id];
                      const isAllReady = readiness?.status === "ALL_READY" || readiness?.status === "CALL_WAITER";
                      const isAlmostReady = readiness?.status === "ALMOST_READY";

                      return (
                        <button
                          key={table.id}
                          type="button"
                          className="pos-table-btn"
                          data-state={isSelected ? "selected" : isAllReady ? "ready" : isAlmostReady ? "almost" : isOccupied ? "occupied" : "free"}
                          onClick={() => handleTapTable(table)}
                          aria-label={`Mesa ${table.number}, ${isGroup ? `unida en ${tableName(main)}, ` : ""}${isOccupied ? "ocupada" : reservedSoon ? "reservada" : "libre"}, ${table.capacity} personas${nextReservation ? `, reserva ${reservationWhen(nextReservation.reservedAt)}` : ""}`}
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
                              {isGroup ? groupNumbers(main).join(" + ") : isOccupied ? "Ocupada" : reservedSoon ? "Reservada" : "Libre"}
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
                <h2 style={{ fontSize: "18px", margin: 0 }}>Para llevar y a domicilio</h2>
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
                        <span>#{order.id} · {ORDER_TYPE_LABEL[order.type] ?? order.type}</span>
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
                            Transferencia por revisar
                          </span>
                        )}
                        <span style={{
                          fontSize: "13px",
                          fontWeight: 600,
                          backgroundColor: isSelected ? "rgba(255,255,255,0.2)" : "var(--bg-tertiary)",
                          padding: "2px 8px",
                          borderRadius: "var(--r-tag)"
                        }}>
                          {orderStatusLabel(order.status, order.type)}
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
                    <strong style={{ fontSize: "13px", color: "var(--text-primary)" }}>{tableName(selectedTable)}</strong>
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
            ) : orderType !== "DINE_IN" ? null : (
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

            {group.length > 0 && (
              <div className="for-table" role="group" aria-label="Para qué mesa son los platos que agregues">
                <span>Para:</span>
                <button type="button" aria-pressed={!addFor} onClick={() => setAddFor(null)}>Todos</button>
                {group.map((number) => (
                  <button key={number} type="button" aria-label={`Mesa ${number}`} aria-pressed={addFor === number} onClick={() => setAddFor(number)}>{number}</button>
                ))}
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
              </div>

              {/* Action Buttons */}
              <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                {!hasCashSession && (runsLocal(user?.role) || user?.role === "CAJERO") && (
                  <Link to="/cash" className="glow-btn" style={{
                    backgroundColor: "var(--accent-primary)",
                    padding: "8px 16px",
                    fontSize: "13px"
                  }}>
                    <AlertTriangle size={14} aria-hidden="true" /> Abrir Caja Primero
                  </Link>
                )}
                {(runsLocal(user?.role) || user?.role === "PRODUCCION") && (
                  <Link to="/kitchen" className="secondary-btn" style={{ padding: "8px 16px", fontSize: "13px" }}>
                    Cocina
                  </Link>
                )}
                {(runsLocal(user?.role) || user?.role === "CAJERO") && (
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
                      const cartItem = cart.find(c => !isShared(c) && c.menuItemName === item.name && c.takeAway === addingTakeAway && (c.forTable || "") === (addFor || ""));
                      const isItemInCart = !!cartItem;
                      const soldOut = item.variants.length > 0 && item.variants.every((v) => getSoldOut(v));
                      const closed = item.sale?.open === false;
                      const left = item.variants.length === 1 ? item.variants[0].leftToday : null;
                      
                      return (
                        <div
                          key={item.id}
                          className={`pos-dish-card ${isItemInCart ? "active" : ""}`}
                        >
                          {/* Image */}
                          <div className="pos-dish-card-img-container">
                            {item.image ? (
                              <img src={pictureUrl(item.image)} alt={item.name} className="pos-dish-card-img" />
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
                            <h3 className="pos-dish-card-title">{item.name}{item.adultsOnly && <span className="tag-adults">+18</span>}</h3>
                            {closed && <p className="pos-dish-when">{item.sale?.label}</p>}
                            
                            <div className="pos-dish-card-meta">
                              <span className="pos-dish-card-price">
                                ${item.variants[0]?.price.toFixed(2) || "0.00"}
                                {item.variants[0]?.regularPrice && (
                                  <s style={{ marginLeft: "6px", fontSize: "0.8em", opacity: 0.7, fontWeight: 400 }}>${item.variants[0].regularPrice.toFixed(2)}</s>
                                )}
                              </span>
                              {!!left && <span className="pos-dish-left">{left === 1 ? "Queda 1" : `Quedan ${left}`}</span>}
                            </div>

                            {/* Button or quantity counter */}
                            {isItemInCart && cartItem && !needsChoosing(item) ? (
                              <div className="pos-dish-counter">
                                <button
                                  type="button"
                                  onClick={() => handleUpdateQty(cartItem.uid, -1)}
                                  className="pos-dish-counter-btn"
                                >
                                  <Minus size={14} />
                                </button>
                                <span className="pos-dish-counter-value">{cartItem.quantity}</span>
                                <button
                                  type="button"
                                  onClick={() => handleAddToCart(item)}
                                  className="pos-dish-counter-btn"
                                >
                                  <Plus size={14} />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleAddToCart(item)}
                                className="pos-dish-card-btn"
                                disabled={soldOut || closed}
                              >
                                {closed ? "Fuera de horario" : soldOut ? (item.variants.length === 1 ? getSoldOut(item.variants[0]) : "Agotado por hoy") : isItemInCart ? `Agregar otro (${showQuantity(cart.filter((c) => c.menuItemName === item.name).reduce((sum, c) => sum + c.quantity, 0))})` : "Agregar"}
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
                    area.tables.filter(t => t.status === "OCCUPIED" && !t.joinedToId).map(t => ({ ...t, areaName: area.name }))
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
                          <span className="pos-table-pill-name">{tableName(table)}</span>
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

      {/* RIGHT SIDEBAR: the order. Dishes scroll; the total and the main button never leave the screen */}
      <aside className={`pos-cart-sidebar tk mobile-full-width ${activeMobileTab === "cart" ? "" : "mobile-hide"}`}>
        <header className="tk-head">
          <div>
            <h2>{selectedTable ? tableName(selectedTable) : orderType === "TAKEOUT" ? "Para llevar" : orderType === "DELIVERY" ? "A domicilio" : "Elige una mesa"}</h2>
            {activeOrderId && <p>Pedido #{activeOrderId}</p>}
            {selectedTable && tableReadinessMap[selectedTable.id] && (
              tableReadinessMap[selectedTable.id].status === "ALMOST_READY"
                ? <p className="is-soon">Casi listo: {tableReadinessMap[selectedTable.id].readyItems} de {tableReadinessMap[selectedTable.id].totalItems} platos</p>
                : <p className="is-ready">Listo para servir</p>
            )}
          </div>
          {/* The waiter only serves tables */}
          {!isWaiter && (
            <div className="tk-service" role="group" aria-label="Tipo de pedido">
              <button type="button" aria-pressed={orderType === "DINE_IN"} onClick={() => startOrder("DINE_IN")}>Mesa</button>
              <button type="button" aria-pressed={orderType === "TAKEOUT"} onClick={() => startOrder("TAKEOUT")}>Llevar</button>
            </div>
          )}
        </header>

        <div className="tk-body">
          {orderType !== "DINE_IN" && (
            <div className="tk-fields">
              <label className="pay-field">
                {orderType === "TAKEOUT" ? "¿Quién retira?" : "¿Quién recibe?"}
                <input type="text" className="input-field" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
              </label>
              {orderType === "DELIVERY" && (
                <>
                  <label className="pay-field">
                    Dirección de entrega
                    <input type="text" className="input-field" placeholder="Calle y número" value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} />
                  </label>
                  <label className="pay-field">
                    Referencia (opcional)
                    <input type="text" className="input-field" placeholder="Ej: frente al parque, casa blanca" value={deliveryReference} onChange={(e) => setDeliveryReference(e.target.value)} />
                  </label>
                </>
              )}
              <label className="pay-field">
                {orderType === "TAKEOUT" ? "Teléfono para avisar (opcional)" : "Teléfono"}
                <input type="tel" inputMode="tel" className="input-field" placeholder="099..." value={deliveryPhone} onChange={(e) => setDeliveryPhone(e.target.value)} />
              </label>
            </div>
          )}

          {waitsTransfer && (
            <div className="rst-note">
              <strong>Transferencia por revisar</strong>
              {isWaiter ? " La revisa la caja." : (
                <button type="button" className="rst-btn is-dark" onClick={openReceipt}>Revisar el pago</button>
              )}
            </div>
          )}

          {canMarkTakeAway && selectedTable && (
            <div className="tk-mode">
              <div className="tk-service" role="group" aria-label="Cómo se agregan los platos">
                <button type="button" aria-pressed={!addTakeAway} onClick={() => chooseTakeAway(false)}>Para la mesa</button>
                <button type="button" aria-pressed={addTakeAway} onClick={() => chooseTakeAway(true)}>Agregar para llevar</button>
              </div>
              {addTakeAway && <small>Los platos que agregues ahora salen a cocina marcados PARA LLEVAR.</small>}
            </div>
          )}

          {cart.length === 0 ? (
            <p className="tk-empty">{orderType === "DINE_IN" && !selectedTable ? "Toca una mesa para ver su pedido." : "Aún no hay platos en este pedido."}</p>
          ) : (
            <ul className="tk-lines">
              {cart.map((item) => {
                const key = item.uid;
                return (
                  <li key={key} className="pos-cart-line">
                    <div className="tk-line-top">
                      <strong>{item.menuItemName}</strong>
                      <strong>${(item.price * item.quantity).toFixed(2)}</strong>
                    </div>
                    <div className="tk-line-info">
                      <span>{item.name}{item.quantity > 1 ? ` · $${item.price.toFixed(2)} c/u` : ""}</span>
                      {item.status && (
                        <span key={item.status} className={`pos-item-state pos-item-state--${item.status.toLowerCase()}`}>
                          {item.status === "READY" && orderType !== "DINE_IN" ? "Listo" : ITEM_STATE_LABEL[item.status]}
                        </span>
                      )}
                      {canMarkTakeAway && !item.isGift ? (
                        <button
                          type="button"
                          className={`pos-takeaway-chip ${item.takeAway ? "active" : ""}`}
                          onClick={() => toggleRowTakeAway(key)}
                          aria-pressed={item.takeAway}
                          title={item.takeAway ? "Pasar a la mesa" : "Marcar para llevar"}
                        >
                          {item.takeAway ? "Para llevar" : "En mesa"}
                        </button>
                      ) : item.takeAway ? (
                        <span className="pos-takeaway-chip active">Para llevar</span>
                      ) : null}
                      {!item.isGift && (group.length > 0 || item.forTable) && (
                        <span className="tk-for">
                          <select
                            aria-label={`Mesa de ${item.menuItemName}`}
                            value={item.forTable || ""}
                            onChange={(e) => {
                              const forTable = e.target.value || null;
                              setCart((prev) => prev.map((i) => (i.uid === key ? { ...i, forTable } : i)));
                            }}
                          >
                            <option value="">Para todos</option>
                            {[...new Set([...group, ...(item.forTable ? [item.forTable] : [])])].map((number) => (
                              <option key={number} value={number}>Mesa {number}</option>
                            ))}
                          </select>
                        </span>
                      )}
                    </div>
                    {!!item.choices?.length && <p className="tk-line-choices">{describeChoices(item.choices)}</p>}
                    {!item.isGift && <div className="tk-line-edit">
                      {isShared(item) ? (
                        <span className="tk-shared">Ya pagaron una parte</span>
                      ) : (
                      <div className="tk-qty">
                        <button type="button" onClick={() => handleUpdateQty(key, -1)} aria-label={item.quantity > 1 ? `Quitar un ${item.menuItemName}` : `Quitar ${item.menuItemName} del pedido`}>
                          {item.quantity > 1 ? <Minus size={18} aria-hidden="true" /> : <Trash2 size={18} aria-hidden="true" />}
                        </button>
                        <span>{item.quantity}</span>
                        <button type="button" onClick={() => handleUpdateQty(key, 1)} aria-label={`Agregar un ${item.menuItemName}`}>
                          <Plus size={18} aria-hidden="true" />
                        </button>
                      </div>
                      )}
                      <input
                        type="text"
                        className="input-field"
                        aria-label={`Nota para cocina de ${item.menuItemName}`}
                        placeholder="Nota para cocina"
                        maxLength={150}
                        value={item.comments}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCart((prev) => prev.map((i) => (i.uid === key ? { ...i, comments: val } : i)));
                        }}
                      />
                    </div>}
                  </li>
                );
              })}
            </ul>
          )}

          {(orderType !== "DINE_IN" || selectedTable) && (
            <label className="pay-field">
              Nota de todo el pedido
              <input
                id="pos-order-note"
                type="text"
                className="input-field"
                maxLength={180}
                placeholder="Ej: traer todo junto"
                value={orderComments}
                onChange={(e) => setOrderComments(e.target.value)}
              />
            </label>
          )}
        </div>

        <footer className="tk-foot">
          {hasAdults && <p className="tk-state">Lleva alcohol. Pide la cédula: solo mayores de 18.</p>}
          <div className="tk-total">
            <span>Total</span>
            <strong>${calculateSubtotal().toFixed(2)}</strong>
          </div>

          {readyToServe > 0 && (
            <button type="button" className="rst-btn is-dark" onClick={handleMarkServed} disabled={servingOrder}>
              <CheckCircle2 size={20} aria-hidden="true" />
              {servingOrder ? "Guardando..." : `Marcar servido (${readyToServe} ${readyToServe === 1 ? "plato" : "platos"})`}
            </button>
          )}

          {/* One main button: first the kitchen, and once everything was sent, the payment */}
          {!cartUnchanged || isWaiter ? (
            <button type="button" className="rst-main" onClick={handlePlaceOrder} disabled={cart.length === 0 || placingOrder || cartUnchanged}>
              {placingOrder ? "Enviando..." : cartUnchanged ? (usesTickets ? "Comanda enviada" : "Ya está en cocina") : activeOrderId ? "Enviar cambios a cocina" : "Enviar a cocina"}
            </button>
          ) : waitsTransfer ? (
            <p className="tk-state">Revisa la transferencia</p>
          ) : activeOrderObj?.status === "CANCELLED" ? (
            <p className="tk-state is-bad">Pedido cancelado</p>
          ) : activeOrderObj && (activeOrderObj.paymentStatus === "APPROVED" || activeOrderObj.payphoneTransactionId) ? (
            <p className="tk-state is-good">Pagado</p>
          ) : activeOrderObj?.type === "DELIVERY" ? (
            <p className="tk-state">Se cobra al entregar</p>
          ) : stillCooking ? (
            <p className="tk-state">En cocina. Se cobra cuando todo esté listo</p>
          ) : (
            <button type="button" className="rst-main" onClick={() => setShowCheckout(true)} disabled={!hasCashSession || cart.length === 0}>
              Cobrar ${calculateSubtotal().toFixed(2)}
            </button>
          )}
          {canUsePlus && (
            <button type="button" className="rst-btn" onClick={applyPlus}>
              <Award size={20} aria-hidden="true" /> Cliente Plus
            </button>
          )}
          {plusMember && plusMember.orderId === activeOrderId && <p className="tk-state is-good">Precios Plus de {plusMember.name}</p>}
          {canSplit && (
            <button type="button" className="rst-btn" onClick={() => { setSplitNotice(null); setSplitEqual(false); setSplitPeople(2); setShowSplit(true); }} disabled={!hasCashSession}>
              <Split size={20} aria-hidden="true" /> Cuentas separadas
            </button>
          )}

          {/* A ticket is only printed for what was really sent */}
          {!isWaiter && (!usesTickets || (activeOrderId && cartUnchanged)) && (
            <button type="button" className="rst-btn" onClick={handlePrintComanda} disabled={cart.length === 0}>
              <Printer size={20} aria-hidden="true" /> {usesTickets ? "Imprimir copia" : "Imprimir comanda"}
            </button>
          )}
        </footer>
      </aside>

      {showSplit && activeOrderId && (
        <SplitBillDialog
          orderId={activeOrderId}
          title={selectedTable ? tableName(selectedTable) : `Pedido #${activeOrderId}`}
          notice={splitNotice}
          equal={splitEqual}
          people={splitPeople}
          onEqualChange={setSplitEqual}
          onPeopleChange={setSplitPeople}
          onClose={() => setShowSplit(false)}
          onPick={(chosen) => {
            setShowSplit(false);
            setPart(chosen);
          }}
        />
      )}
      {part && activeOrderId && (
        <CheckoutDialog
          orderId={activeOrderId}
          title={part.left > 0 ? "su parte" : "lo que falta"}
          subtotal={part.total}
          split={part.split}
          onClose={() => {
            setPart(null);
            setSplitNotice(null);
            setShowSplit(true);
          }}
          onPaid={(paid) => {
            setPart(null);
            if (!paid) return closePaidOrder();
            // The next person of the table
            setSplitPeople((people) => Math.max(1, people - 1));
            setSplitNotice(paid.message);
            void reloadBill(paid.orderId);
            setShowSplit(true);
          }}
        />
      )}

      {showCheckout && activeOrderId && (
        <CheckoutDialog
          orderId={activeOrderId}
          title={selectedTable ? tableName(selectedTable) : `pedido #${activeOrderId}`}
          subtotal={calculateSubtotal()}
          onClose={() => {
            setShowCheckout(false);
            // The link that opened it would open it again with the next update
            if (searchParams.has("checkout")) {
              const params = new URLSearchParams(searchParams);
              params.delete("checkout");
              setSearchParams(params);
            }
          }}
          onPaid={() => {
            setShowCheckout(false);
            closePaidOrder();
          }}
        />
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
            {receipt ? (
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
                  src={receipt}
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
                  {cart.reduce((sum, item) => sum + Math.ceil(item.quantity), 0)}
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: "14px", lineHeight: 1.1 }}>
                    ${calculateSubtotal().toFixed(2)}
                  </div>
                  <div style={{ fontSize: "13px", opacity: 0.9 }}>
                    {selectedTable ? tableName(selectedTable) : "Pedido"} • {cart.length} {cart.length === 1 ? "plato" : "platos"}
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
        <div className="global-modal-overlay">
          <div className="global-modal-card pay" role="alertdialog" aria-modal="true" aria-labelledby="new-order-title">
            <header className="pay-head">
              <h2 id="new-order-title">{incomingDeliveryOrder.type === "TAKEOUT" ? "Pedido nuevo para llevar" : "Pedido nuevo a domicilio"}</h2>
            </header>
            <div className="pay-body">
              <div className="pay-total">
                <span>Total</span>
                <strong>${Number(incomingDeliveryOrder.total || 0).toFixed(2)}</strong>
              </div>
              <ul className="csh-rows">
                <li><span>Pedido</span><strong>#{incomingDeliveryOrder.id}</strong></li>
                <li><span>Cliente</span><strong>{incomingDeliveryOrder.customerName}</strong></li>
                <li><span>Teléfono</span><strong>{incomingDeliveryOrder.deliveryPhone || "No lo dejó"}</strong></li>
                <li><span>Entrega</span><strong>{incomingDeliveryOrder.type === "TAKEOUT" ? "Retira en el local" : incomingDeliveryOrder.deliveryAddress || "A domicilio"}</strong></li>
              </ul>
            </div>
            <footer className="pay-foot">
              <button
                type="button"
                className="rst-main"
                onClick={() => {
                  handleSelectExternalOrder(incomingDeliveryOrder);
                  setIncomingDeliveryOrder(null);
                }}
              >
                Ver el pedido
              </button>
              <button type="button" className="rst-btn" onClick={() => setIncomingDeliveryOrder(null)}>Después</button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
};
