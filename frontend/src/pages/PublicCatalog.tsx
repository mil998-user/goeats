import React, { useCallback, useEffect, useRef, useState } from "react";
import { BrandLoader } from "../components/BrandLoader";
import { boxOf, choiceText, composeKitchenNote, describeChoices, getMissingGroup, getSoldOut, hasAlcohol, includedChoices, lineKey, readDishOptions, readGroups, readIncluded, sentChoices, sumChoices, type DishChoice } from "../utils/dishOptions";
import { EmptyState } from "../components/EmptyState";
import { useParams, useSearchParams, useNavigate, Link } from "react-router-dom";
import { setPageMeta, setStructuredData, SITE_URL } from "../utils/seo";
import { pictureUrl, apiRequest } from "../utils/api";
import { IS_APP } from "../platform/app";
import { buzz, shareLink } from "../platform/phone";
import { Gift, Info, ShoppingBag, ShoppingCart, MapPin, Phone, Plus, Share2, Minus, Clock, X, ArrowLeft, HelpCircle, Trash2 } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { canShop, workPlace } from "../utils/shopper";
import { appAlert, appConfirm } from "../components/AppDialogs";
import { DeliveryPinBox } from "../components/DeliveryPinBox";
import { OrderTracker } from "../components/OrderTracker";
import { useSocket } from "../context/SocketContext";
import { useLive } from "../hooks/useLive";
import { useNow } from "../hooks/useNow";
import { calculateShippingCost, getShippingDistanceKm } from "../utils/shipping";
import { BranchBar, BranchDialog, type BranchPlace } from "../components/BranchPicker";
import { PlaceButton, PlaceDialog } from "../components/site/PlaceBar";
import { usePlace } from "../hooks/usePlace";
import { fitCart } from "../utils/fitCart";
import { isOpenAt, kmTo, pickPlace } from "../utils/nearby";
import { AddressPicker } from "../components/checkout/AddressPicker";
import { PaymentPicker } from "../components/checkout/PaymentPicker";
import { StepsHeader } from "../components/checkout/StepsHeader";
import { getAddressReference, type SavedAddress } from "../utils/addresses";
import { getCheckoutSteps, PAYMENT_LABEL, resolveStep, type CheckoutStep, type PaymentMethod } from "../utils/checkoutSteps";
import { SupportModal } from "../components/SupportModal";
import { mapAppLink, readMapsLink } from "../utils/mapsLink";
import { StarAverage } from "../components/Stars";
import { ReserveTable } from "../components/ReserveTable";
import { TableActions, TableService, type TableNotice, type TableOrderStatus } from "../components/TableService";
import { BrandLogo } from "../components/BrandLogo";
import { BoxSizes } from "../components/BoxSizes";
import { DishOptionsDialog, type DishPortion } from "../components/DishOptionsDialog";
import { BirthdayBox } from "../components/checkout/BirthdayBox";
import { dayText, getGiftProblem, giftOptions, giftPrice, type GiftOffer } from "../utils/birthdayGift";
import { describeWeek, getOpenStatus, parseWeeklyHours } from "../utils/openingHours";
import { useReveal } from "../utils/useReveal";
import { flyToCart } from "../utils/motionFx";
import { readTableKey, saveTableKey } from "../utils/tableKey";
import { getPaymentSplit, getShippingToDriverText } from "../utils/orderMoney";
import "../styles/catalog.css";
import "../styles/checkout.css";

const PlaceMap = React.lazy(() => import("../components/PlaceMap"));

// Pago con tarjeta apagado hasta tener proveedor (VITE_CARD_PAYMENTS=true lo enciende)
const CARD_PAYMENTS_ENABLED = !IS_APP && import.meta.env.VITE_CARD_PAYMENTS === "true";


interface Variant {
  id: number;
  baseId?: number; // The same dish in every place of the brand
  name: string;
  price: number;
  regularPrice?: number | null; // normal price while the dish is on promotion
  promoEndsAt?: string | null;
  plusPrice?: number | null; // what it would cost with Plus
  forPlus?: boolean; // the price is already the Plus one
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
  sale?: { open: boolean; label: string | null }; // its days and hours
  variants: Variant[];
}

interface Category {
  id: number;
  name: string;
  description: string | null;
  items: MenuItem[];
}

interface Table {
  id: number;
  number: string;
  status: string;
}

interface DiningArea {
  id: number;
  name: string;
  tables: Table[];
}

interface RestaurantDetails {
  id: number;
  name: string;
  slug: string;
  logo: string | null;
  address: string | null;
  phone: string | null;
  wifiSsid: string | null;
  wifiPassword: string | null;
  qrOrderingEnabled: boolean;
  coverImage: string | null;
  description: string | null;
  mapLatitude: number | null;
  mapLongitude: number | null;
  mapIframe: string | null;
  reference: string | null;
  openingHours: string | null;
  menuNotice?: string | null;
  faqsJson: string | null;
  ratingAverage?: number | null;
  ratingCount?: number;
  waiterCallEnabled?: boolean;
  reservationsEnabled?: boolean;
  payBeforeEating?: boolean;
  bankAccountsJson?: string | null;
}

interface CartItem {
  uid: string; // the same dish can be on two lines: one plain and one with a note or other options
  variantId: number;
  baseId?: number;
  name: string;
  itemName: string;
  price: number;
  quantity: number;
  comments: string;
  // What the restaurant lets the customer remove, and what the customer removed
  removable?: string[];
  removed?: string[];
  allowNotes?: boolean;
  // Options chosen by the customer; their price is already inside `price`
  choices?: DishChoice[];
}

let lineCount = 0;
const newLineId = () => `${Date.now()}-${++lineCount}`;
const withLineIds = (items: CartItem[]) => items.map((item) => ({ ...item, uid: item.uid || newLineId() }));
const sameDish = (item: CartItem, variantId: number, choices: DishChoice[]) => lineKey(item.variantId, item.choices) === lineKey(variantId, choices);

// Pedidos en mesa hechos desde este celular, para seguirlos aunque no haya cuenta
interface TrackedTableOrder {
  id: number;
  token: string;
  tableId: string;
  savedAt: number;
}
// Whoever adds dishes from the table does not write the name again
const TABLE_NAME_KEY = "goeats_table_name";
const TABLE_ORDER_MAX_AGE_MS = 8 * 60 * 60 * 1000;
function readTrackedOrders(key: string): TrackedTableOrder[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "[]");
    if (!Array.isArray(saved)) return [];
    return saved.filter((o) => o && Number.isInteger(o.id) && typeof o.token === "string" && Date.now() - Number(o.savedAt) < TABLE_ORDER_MAX_AGE_MS);
  } catch {
    return [];
  }
}

// Un carrito guardado vale unas horas; despues se descarta para no mezclar visitas distintas
const CART_MAX_AGE_MS = 4 * 60 * 60 * 1000;

function readSavedCart(key: string): CartItem[] {
  try {
    // "Pedir de nuevo" deja el carrito en esta pestaña; se pasa al guardado normal
    const fromTab = sessionStorage.getItem(key);
    if (fromTab) {
      const items = JSON.parse(fromTab);
      return Array.isArray(items) ? withLineIds(items) : [];
    }
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    if (!saved || !Array.isArray(saved.items) || Date.now() - Number(saved.savedAt) > CART_MAX_AGE_MS) {
      localStorage.removeItem(key);
      return [];
    }
    return withLineIds(saved.items);
  } catch {
    return [];
  }
}

// The dishes chosen in another place of the same brand come along to the one that serves now
function takeCartFrom(places: BranchPlace[], slug: string): CartItem[] {
  for (const place of places) {
    if (place.slug === slug) continue;
    const key = `goeats_cart_${place.slug}`;
    const items = readSavedCart(key);
    if (items.length === 0) continue;
    dropSavedCart(key);
    return items;
  }
  return [];
}
function dropSavedCart(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing was saved
  }
}

// A box with several sizes: they are compared side by side instead of in a list
const isBoxDish = (item: MenuItem) => item.variants.length > 2 && item.variants.every((variant) => boxOf(variant.options, variant.id));
const someDishes = (names: string[]) => [...new Set(names)].join(", ");

// Another restaurant starts from zero. Another place of the same brand does not: it changes inside the page
export const PublicCatalog: React.FC = () => {
  const { slug = "" } = useParams();
  return <Catalog key={slug} home={slug} />;
};

const Catalog: React.FC<{ home: string }> = ({ home }) => {
  const { tableId: urlTableId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryTableId = searchParams.get("tableId") || searchParams.get("table") || searchParams.get("mesa");
  const activeTableId = urlTableId || queryTableId; // Support both /qr/:slug/:tableId and query param
  // The place that serves. ?local= is the one the customer chose by hand; without it, the nearest one serves
  const chosen = activeTableId ? null : searchParams.get("local");
  const [slug, setSlug] = useState(chosen || home);
  const [byHand, setByHand] = useState(() => {
    try {
      return !!chosen || sessionStorage.getItem(`goeats_reorder_${home}`) === "1";
    } catch {
      return !!chosen;
    }
  });
  const [brand, setBrand] = useState<{ name: string; places: BranchPlace[] } | null>(null);
  const [maxKm, setMaxKm] = useState(Infinity);
  const [servedAt, setServedAt] = useState<string | null>(null); // Location the current place was decided for
  const [unreachable, setUnreachable] = useState<string[]>([]); // Places whose menu did not open
  const [panel, setPanel] = useState<"branch" | "place" | null>(null);
  const [askedPlace, setAskedPlace] = useState(false);
  const here = usePlace();
  // Secret key of the scanned QR; without the right one the page is only a menu
  const [tableKey] = useState(() => (activeTableId ? searchParams.get("k") || readTableKey(activeTableId) : ""));
  const [atTable, setAtTable] = useState(false);
  const { isAuthenticated, user, logout } = useAuth();
  const navigate = useNavigate();

  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth <= 768);
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const [restaurant, setRestaurant] = useState<RestaurantDetails | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [diningAreas, setDiningAreas] = useState<DiningArea[]>([]);
  
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Checkout states
  // "Pedir de nuevo": datos del pedido anterior para no escribirlos otra vez
  const [reorderPrefs] = useState<{
    type?: "DELIVERY" | "TAKEOUT";
    address?: string;
    lat?: number | null;
    lng?: number | null;
    phone?: string;
    paymentMethod?: "CASH" | "CARD" | "TRANSFER";
  } | null>(() => {
    try {
      const key = `goeats_reorder_prefs_${slug}`;
      const raw = sessionStorage.getItem(key);
      sessionStorage.removeItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [orderType, setOrderType] = useState<"DINE_IN" | "DELIVERY" | "TAKEOUT">(() =>
    reorderPrefs?.type === "TAKEOUT" ? "TAKEOUT" : "DELIVERY"
  );
  const [selectedTable, setSelectedTable] = useState<string>("");
  const [customerName, setCustomerName] = useState(() => {
    try {
      return (activeTableId && localStorage.getItem(TABLE_NAME_KEY)) || "";
    } catch {
      return "";
    }
  });
  const [deliveryAddress, setDeliveryAddress] = useState(() => reorderPrefs?.address || user?.deliveryAddress || "");
  const [deliveryReference, setDeliveryReference] = useState(() =>
    [user?.deliveryFloorApartment, user?.deliverySecondaryStreet, user?.deliveryReferences]
      .filter(Boolean)
      .join(", ")
  );
  const [deliveryPhone, setDeliveryPhone] = useState(() => reorderPrefs?.phone || user?.phone || "");
  // Note for the whole order; kitchen and comanda show it (bosses, 17 nov)
  const [orderNote, setOrderNote] = useState("");
  const [deliveryLat, setDeliveryLat] = useState<number | null>(() =>
    reorderPrefs?.lat != null && reorderPrefs?.lng != null ? reorderPrefs.lat : user?.deliveryLatitude ?? null
  );
  const [deliveryLng, setDeliveryLng] = useState<number | null>(() =>
    reorderPrefs?.lat != null && reorderPrefs?.lng != null ? reorderPrefs.lng : user?.deliveryLongitude ?? null
  );
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [addressesReady, setAddressesReady] = useState(false);
  const [editingPlace, setEditingPlace] = useState(false);
  const [selectedAddressId, setSelectedAddressId] = useState<number | null>(null);
  // The cart of this restaurant survives leaving the page or scanning the QR again (new tab), for a few hours
  const cartKey = `goeats_cart_${slug}`;
  // After logging in, come back to this restaurant instead of the general list
  const work = workPlace(user?.role);
  const loginPath = `/login?returnTo=${encodeURIComponent(activeTableId ? `/r/${slug}/mesa/${activeTableId}` : `/r/${slug}${byHand ? `?local=${slug}` : ""}`)}`;
  const orderLoginPath = `/login?returnTo=${encodeURIComponent(`/r/${slug}?paso=entrega${byHand ? `&local=${slug}` : ""}`)}`;
  const [cart, setCart] = useState<CartItem[]>(() => readSavedCart(cartKey));
  // Dish whose options are being chosen; `editing` is the cart line that will be replaced
  const [isAdult, setIsAdult] = useState(false);
  const [adultsAsked, setAdultsAsked] = useState(false);
  const [choosing, setChoosing] = useState<{ dishName: string; portion: DishPortion; editing?: CartItem; viewOnly?: boolean } | null>(null);
  // Birthday gift of this restaurant for this customer, and what they chose in it
  const [offer, setOffer] = useState<GiftOffer | null>(null);
  const [giftChoices, setGiftChoices] = useState<DishChoice[] | null>(null);
  const [choosingGift, setChoosingGift] = useState(false);
  const loadGift = useCallback(async () => {
    try {
      return (await apiRequest(`/restaurants/public/catalog/${slug}/birthday-gift`)).gift as GiftOffer | null;
    } catch {
      return null; // without the gift the order works the same
    }
  }, [slug]);
  const canHaveGift = isAuthenticated && canShop(user?.role);
  useEffect(() => {
    let cancelled = false;
    (canHaveGift ? loadGift() : Promise.resolve(null)).then((gift) => {
      if (cancelled) return;
      setOffer(gift);
      setGiftChoices(null);
    });
    return () => {
      cancelled = true;
    };
  }, [canHaveGift, loadGift]);
  // Logging out on this page also empties the cart shown on screen
  const wasAuthenticated = React.useRef(isAuthenticated);
  useEffect(() => {
    if (wasAuthenticated.current && !isAuthenticated) setCart([]);
    wasAuthenticated.current = isAuthenticated;
  }, [isAuthenticated]);
  useEffect(() => {
    try {
      if (cart.length) localStorage.setItem(cartKey, JSON.stringify({ savedAt: Date.now(), items: cart }));
      else localStorage.removeItem(cartKey);
      sessionStorage.removeItem(cartKey);
    } catch {
      // Storage can be blocked; the cart still works in memory
    }
  }, [cart, cartKey]);
  const [orderSuccess, setOrderSuccess] = useState<boolean>(false);
  // Pedido para llevar al que se le estan agregando platos (los nuevos se suman al mismo pedido)
  const [appendToOrderId, setAppendToOrderId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [reorderNotice, setReorderNotice] = useState<string | null>(null);

  // PedidosYa Tracking & Dine-In Table Call states
  const { socket } = useSocket();
  const [activeOrder, setActiveOrder] = useState<any>(null);
  // Pedidos de esta mesa hechos desde este celular y como van
  const trackedKey = `goeats_table_orders_${slug}`;
  const [trackedOrders, setTrackedOrders] = useState<TrackedTableOrder[]>(() => readTrackedOrders(trackedKey));
  const [tableOrderStatus, setTableOrderStatus] = useState<Record<number, TableOrderStatus>>({});
  const activeOrderKey = `goeats_active_order_${home}`; // Of the page: a reload may start in another place of the brand
  const rememberActiveOrder = (orderId: number | null) => {
    try {
      if (orderId) sessionStorage.setItem(activeOrderKey, String(orderId));
      else sessionStorage.removeItem(activeOrderKey);
    } catch {
      // Storage can be blocked; the order is still in "Mis pedidos"
    }
  };
  const [tableNotice, setTableNotice] = useState<TableNotice | null>(null);
  const [callingWaiter, setCallingWaiter] = useState(false);

  // Delivery estimation states
  const [deliveryRate, setDeliveryRate] = useState<any>(null);

  // Payment states for DELIVERY/TAKEOUT
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(() => {
    const previous = reorderPrefs?.paymentMethod;
    if (previous === "TRANSFER") return "TRANSFER";
    if (previous === "CARD" && CARD_PAYMENTS_ENABLED) return "CARD";
    return "CASH";
  });
  const [paymentReceipt, setPaymentReceipt] = useState<string>("");
  const [payphoneTransactionId, setPayphoneTransactionId] = useState<string>("");
  const [showPayphoneSimulator, setShowPayphoneSimulator] = useState(false);
  const [bankAccounts, setBankAccounts] = useState<any[]>([]);
  const [selectedBankAccId, setSelectedBankAccId] = useState<string>("");
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(null);
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [reserveOpen, setReserveOpen] = useState(false);

  const isPlusUser = isAuthenticated && user?.isPlus === true;
  const shippingDistance = getShippingDistanceKm(restaurant?.mapLatitude, restaurant?.mapLongitude, deliveryLat, deliveryLng);
  // Platos sumados a un domicilio ya hecho: el envio no se cobra otra vez
  const addingToDelivery = orderType === "DELIVERY" && appendToOrderId !== null;
  // Sin el punto en el mapa no se conoce el envio: no se muestra un valor supuesto
  const needsLocation = orderType === "DELIVERY" && !addingToDelivery && (deliveryLat == null || deliveryLng == null);
  const currentShippingCost = (orderType === "DELIVERY" && !addingToDelivery && !needsLocation && !isPlusUser && deliveryRate)
    ? calculateShippingCost(deliveryRate, shippingDistance)
    : 0;

  // Who scanned the QR of a table. The owner decides if they order from here or only see the menu
  const tableNumber = atTable ? diningAreas.flatMap((a) => a.tables).find((t) => String(t.id) === String(activeTableId))?.number : undefined;
  const menuOnly = Boolean(activeTableId) && (!restaurant?.qrOrderingEnabled || !tableNumber);

  // The order is made in steps, each with its own address (?paso=), so the phone's back button works
  const steps = getCheckoutSteps(orderType === "DINE_IN", appendToOrderId !== null);
  const [reached, setReached] = useState(1);
  const [stepError, setStepError] = useState<string | null>(null);
  const wantedStep = searchParams.get("paso");
  // Without dishes there is nothing to order: the menu is shown
  const step: CheckoutStep | null = wantedStep && cart.length > 0 && !menuOnly ? resolveStep(wantedStep, steps, reached) : null;
  const inCheckout = step !== null;

  const goToStep = (next: CheckoutStep | null, replace = false) => {
    setStepError(null);
    setSearchParams(
      (params) => {
        if (next) params.set("paso", next);
        else params.delete("paso");
        return params;
      },
      { replace }
    );
  };

  // Each step starts at the top; going back to the menu returns to the dish the customer was looking at
  const menuScroll = useRef(0);
  const stepTitleRef = useRef<HTMLHeadingElement>(null);
  const openCheckout = () => {
    menuScroll.current = window.scrollY;
    goToStep("pedido");
  };
  // The message sits above the fixed bar of the phone, so it is brought into view
  const stepErrorRef = useRef<HTMLParagraphElement>(null);
  const showStepError = (message: string) => {
    setStepError(message);
    window.setTimeout(() => stepErrorRef.current?.scrollIntoView({ block: "center" }), 60);
  };
  const lastStep = useRef<CheckoutStep | null>(null);
  useEffect(() => {
    if (step === lastStep.current) return;
    window.scrollTo({ top: step ? 0 : menuScroll.current, behavior: "instant" });
    if (step) stepTitleRef.current?.focus({ preventScroll: true });
    lastStep.current = step;
  }, [step]);

  useEffect(() => {
    let parsed: any[] = [];
    try {
      parsed = JSON.parse((restaurant as any)?.bankAccountsJson || "[]") || [];
    } catch {
      parsed = [];
    }
    setBankAccounts(parsed);
    setSelectedBankAccId(parsed.length > 0 ? parsed[0].id.toString() : "");
    if (parsed.length === 0) setPaymentMethod((current) => (current === "TRANSFER" ? "CASH" : current));
  }, [restaurant]);


  // SEO de la carta: titulo, descripcion, imagen y datos del local para Google (solo la carta publica, no las mesas)
  useEffect(() => {
    if (!restaurant || !/^\/r\/[^/]+\/?$/.test(window.location.pathname)) return;
    const path = `/r/${restaurant.slug}`;
    const description = restaurant.description || `Mira la carta de ${restaurant.name} y pide a domicilio, para llevar o en la mesa con GoEats.`;
    setPageMeta({
      title: `${restaurant.name}: carta y pedidos | GoEats`,
      description,
      path,
      image: restaurant.coverImage || undefined,
    });
    setStructuredData("restaurant", {
      "@context": "https://schema.org",
      "@type": "Restaurant",
      name: restaurant.name,
      url: SITE_URL + path,
      description,
      ...(restaurant.coverImage && /^https:\/\//.test(restaurant.coverImage) ? { image: restaurant.coverImage } : {}),
      ...(restaurant.phone ? { telephone: restaurant.phone } : {}),
      address: {
        "@type": "PostalAddress",
        ...(restaurant.address ? { streetAddress: restaurant.address } : {}),
        addressCountry: "EC",
      },
      ...(restaurant.mapLatitude != null && restaurant.mapLongitude != null
        ? { geo: { "@type": "GeoCoordinates", latitude: restaurant.mapLatitude, longitude: restaurant.mapLongitude } }
        : {}),
      ...(restaurant.ratingCount && restaurant.ratingAverage
        ? { aggregateRating: { "@type": "AggregateRating", ratingValue: restaurant.ratingAverage, ratingCount: restaurant.ratingCount } }
        : {}),
      acceptsReservations: Boolean(restaurant.reservationsEnabled),
    });
    return () => setStructuredData("restaurant", null);
  }, [restaurant]);

  // Another place of the brand serves from now on. The order that is being written stays
  const serveFrom = (next: string, hand: boolean) => {
    dropSavedCart(cartKey);
    setSlug(next);
    setByHand(hand);
    setSearchParams((params) => {
      if (hand) params.set("local", next);
      else params.delete("local");
      return params;
    }, { replace: true });
  };

  // `quiet`: the restaurant changed something while the customer looks at it. Nothing jumps, and the cart says what changed
  const loadCatalog = async (quiet = false) => {
      try {
        const res = await apiRequest(`/restaurants/public/catalog/${slug}`, {
          params: activeTableId ? { tableId: activeTableId, k: tableKey } : undefined,
        });
        if (slugRef.current !== slug) return; // Meanwhile another place of the brand was chosen
        const movedFrom = !quiet && restaurant && restaurant.slug !== slug ? restaurant : null;
        setBrand(res.brand || null);
        setMaxKm(res.maxDeliveryKm || Infinity);
        const brought = !quiet && res.brand && cart.length === 0 ? takeCartFrom(res.brand.places, slug) : [];
        if (movedFrom) {
          // The order is reviewed again: the shipping and maybe some price are others
          setReached(1);
          if (movedFrom.bankAccountsJson !== res.restaurant.bankAccountsJson) setPaymentReceipt("");
        }
        setRestaurant(res.restaurant);
        setDeliveryRate(res.deliveryRate || null);
        setCategories(res.menuCategories || []);
        setDiningAreas(res.diningAreas || []);

        // A saved cart may be outdated: drop dishes no longer offered and show current prices
        const offered = ((res.menuCategories || []) as Category[]).flatMap((c) => c.items).flatMap((i) => i.variants);
        // "Pedir de nuevo": abrir el carrito y contar lo que cambio desde el pedido anterior
        const reorderKey = `goeats_reorder_${slug}`;
        let isReorder = false;
        if (!quiet) try {
          isReorder = sessionStorage.getItem(reorderKey) === "1";
          sessionStorage.removeItem(reorderKey);
        } catch {
          // Sin almacenamiento no hay aviso, el carrito igual funciona
        }
        setCart((saved) => {
          const before = saved.length > 0 ? saved : brought;
          const fit = fitCart(before, offered);
          const [removed, repriced] = [fit.removed.length, fit.repriced.length];
          if (before.length > 0 && (movedFrom || brought.length > 0)) {
            setReorderNotice([
              `Ahora te atiende ${res.restaurant.name}.`,
              removed > 0 && `Aquí no hay: ${someDishes(fit.removed)}. Lo quitamos de tu pedido.`,
              repriced > 0 && `Cambió el precio de: ${someDishes(fit.repriced)}.`,
              removed + repriced === 0 ? "Tu pedido sigue igual." : "Revisa tu total antes de confirmar.",
            ].filter(Boolean).join(" "));
          }
          if (quiet && removed + repriced > 0) {
            setReorderNotice([
              removed > 0 && (removed === 1 ? "1 plato se agotó y salió de tu pedido." : `${removed} platos se agotaron y salieron de tu pedido.`),
              repriced > 0 && (repriced === 1 ? "1 plato cambió de precio." : `${repriced} platos cambiaron de precio.`),
              "Revisa tu total antes de confirmar.",
            ].filter(Boolean).join(" "));
          }

          if (isReorder) {
            const notes: string[] = ["Cargamos tu pedido anterior. Quita o agrega lo que quieras y confirma."];
            if (removed > 0) notes.push(removed === 1 ? "1 plato ya no está disponible y se quitó." : `${removed} platos ya no están disponibles y se quitaron.`);
            if (repriced > 0) notes.push(repriced === 1 ? "1 plato cambió de precio; se usa el precio actual." : `${repriced} platos cambiaron de precio; se usa el precio actual.`);
            setReorderNotice(notes.join(" "));
          }
          return fit.lines;
        });
        if (isReorder) goToStep("pedido", true);

        if (quiet) return;
        // Auto-configure DINE_IN if table is provided via QR scan
        if (activeTableId) {
          setAtTable(res.atTable === true);
          if (res.atTable && searchParams.get("k") && saveTableKey(activeTableId, tableKey)) {
            setSearchParams((params) => {
              params.delete("k");
              return params;
            }, { replace: true });
          }
          setOrderType("DINE_IN");
          setSelectedTable(activeTableId);
        }
      } catch (err: any) {
        // Without signal, the menu that was on screen stays
        if (quiet || slugRef.current !== slug) return;
        if (restaurant && restaurant.slug !== slug) {
          // The other place did not open: the customer stays where they were
          setUnreachable((list) => [...list, slug]);
          setReorderNotice("No pudimos abrir ese local. Sigues en el mismo de antes.");
          serveFrom(restaurant.slug, false);
        } else if (!restaurant && slug !== home) serveFrom(home, false);
        else setError(err.message || "Error al cargar el menú");
      } finally {
        setLoading(false);
      }
  };
  useEffect(() => {
    loadCatalog();
  }, [slug, activeTableId]);
  useLive({ topics: ["menu", "restaurant", "rates"], watch: { name: "watch-restaurant", data: { slug } }, waitMs: 1000 }, () => loadCatalog(true));
  // Plus on or off, or someone signed in: their prices change
  const priceKey = `${user?.id ?? ""}-${user?.isPlus === true}`;
  const loadedFor = useRef(priceKey);
  useEffect(() => {
    if (loadedFor.current === priceKey) return;
    loadedFor.current = priceKey;
    loadCatalog(true);
  }, [priceKey]);
  const now = useNow(); // "Abierto" and "Cerrado" change at their hour

  // The nearest open place of the brand serves. Once decided it only changes with the location,
  // when it closes, or when the customer chooses another. A table always orders in its own place
  const point = deliveryLat != null && deliveryLng != null ? { lat: deliveryLat, lng: deliveryLng, address: deliveryAddress } : here;
  const pointKey = point && `${point.lat},${point.lng}`;
  const settled = !!activeTableId || appendToOrderId !== null || orderSuccess || submitting || orderType !== "DELIVERY";
  const isServing = restaurant?.slug === slug;
  const stays = byHand || (servedAt === pointKey && isOpenAt(restaurant?.openingHours, now));
  const best = brand && point && !settled && isServing
    ? [maxKm, Infinity].reduce<BranchPlace | null>((found, km) => found ?? pickPlace(brand.places.filter((p) => !unreachable.includes(p.slug)), point, km, now, stays ? slug : undefined), null)
    : null;
  const nextSlug = best && best.slug !== slug ? best.slug : null;
  if (best && !nextSlug && servedAt !== pointKey) setServedAt(pointKey);
  useEffect(() => {
    if (nextSlug) serveFrom(nextSlug, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when another place has to serve
  }, [nextSlug]);
  // Without a location, it is asked before showing any menu as the one that serves
  const mustAsk = !!brand && !point && !byHand && !settled && !askedPlace;
  const shownPanel = panel ?? (mustAsk ? "branch" : null);
  const closePanel = () => {
    setPanel(null);
    setAskedPlace(true);
  };
  const branchKm = restaurant && kmTo(restaurant, point);
  const branchBar = brand && restaurant && !activeTableId && (
    <BranchBar name={restaurant.name} km={branchKm} maxKm={maxKm} pickup={orderType === "TAKEOUT"} onChange={() => setPanel("branch")} />
  );

  // Prefill customer name if logged in
  useEffect(() => {
    if (isAuthenticated && user) {
      setCustomerName(user.name);
      // Same as above: the stored session arrives after the first render
      setDeliveryPhone((current) => current || user.phone || "");
      setDeliveryAddress((current) => current || user.deliveryAddress || "");
      setDeliveryLat((current) => current ?? user.deliveryLatitude ?? null);
      setDeliveryLng((current) => current ?? user.deliveryLongitude ?? null);
    }
  }, [isAuthenticated, user]);

  // Saved addresses: the customer picks one instead of typing it again
  useEffect(() => {
    if (!isAuthenticated || !canShop(user?.role)) return;
    apiRequest("/orders/customer/addresses")
      .then((res) => {
        const list: SavedAddress[] = res.addresses || [];
        setSavedAddresses(list);
        // "Pedir de nuevo" can bring another of the saved places
        const previous = reorderPrefs?.address ? list.find((a) => a.address === reorderPrefs.address) : undefined;
        if (previous) return applySavedAddress(previous);
        const main = list.find((a) => a.isDefault);
        if (!main) return;
        // The session loads after the first render, so the form may still be empty: fill it unless the customer already typed
        // Si viene de "pedir de nuevo" con otra direccion, no marcar la principal como elegida
        if (!reorderPrefs?.address) setSelectedAddressId(main.id);
        setDeliveryAddress((current) => current || main.address);
        setDeliveryLat((current) => current ?? main.latitude);
        setDeliveryLng((current) => current ?? main.longitude);
        setDeliveryReference(
          (current) => current || getAddressReference(main)
        );
      })
      .catch(() => setSavedAddresses([]))
      .finally(() => setAddressesReady(true));
  }, [isAuthenticated, user?.role]);

  const applySavedAddress = (chosen: SavedAddress) => {
    setSelectedAddressId(chosen.id);
    setDeliveryAddress(chosen.address);
    setDeliveryLat(chosen.latitude);
    setDeliveryLng(chosen.longitude);
    setDeliveryReference(getAddressReference(chosen));
    setStepError(null);
  };

  // After a reload, bring back the order the customer just placed, with its PIN
  useEffect(() => {
    if (!isAuthenticated || !canShop(user?.role)) return;
    let savedId: number | null = null;
    try {
      savedId = Number(sessionStorage.getItem(activeOrderKey)) || null;
    } catch {
      savedId = null;
    }
    if (!savedId) return;

    let cancelled = false;
    apiRequest("/orders/customer/my-orders")
      .then((res) => {
        if (cancelled) return;
        const saved = (res.orders || []).find((o: any) => o.id === savedId);
        if (saved && saved.status !== "DELIVERED" && saved.status !== "CANCELLED") {
          setActiveOrder(saved);
          setOrderSuccess(true);
        } else {
          rememberActiveOrder(null);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, user?.role, activeOrderKey]);

  // Listen for real-time order updates for the customer (PedidosYa Live Tracker)
  useEffect(() => {
    if (!socket || !activeOrder?.id) return;

    const orderId = Number(activeOrder.id);
    const joinOrder = () => socket.emit("join-order", orderId);
    joinOrder();

    // Lo que cambio mientras no habia conexion o el celular estaba bloqueado
    let stopped = false;
    const resync = async () => {
      joinOrder();
      try {
        const res = await apiRequest("/orders/customer/my-orders");
        const fresh = (res.orders || []).find((o: any) => o.id === orderId);
        if (!stopped && fresh) setActiveOrder((prev: any) => (prev?.id === orderId ? { ...prev, ...fresh } : prev));
      } catch {
        // Se intenta otra vez al volver
      }
    };
    const onVisible = () => {
      if (!document.hidden) resync();
    };
    socket.on("connect", resync);
    document.addEventListener("visibilitychange", onVisible);

    const handleStatusUpdate = (data: any) => {
      // Unos avisos traen orderId y otros el pedido completo, con id
      if (Number(data?.orderId ?? data?.id) === orderId) {
        setActiveOrder((prev: any) => ({
          ...prev,
          status: data.status ?? prev?.status,
          paymentStatus: data.paymentStatus ?? prev?.paymentStatus,
          total: data.total ?? prev?.total,
          deliveryDriverName: data.driverName || prev?.deliveryDriverName,
        }));
      }
    };

    socket.on("order-status-updated", handleStatusUpdate);
    return () => {
      stopped = true;
      socket.off("connect", resync);
      document.removeEventListener("visibilitychange", onVisible);
      socket.off("order-status-updated", handleStatusUpdate);
    };
  }, [socket, activeOrder?.id]);

  // How the order of the table is going: asked again when the restaurant changes some order
  const slugRef = useRef(slug);
  useEffect(() => {
    slugRef.current = slug;
  });
  const checkTableOrders = async () => {
      if (trackedOrders.length === 0) return;
      const results = await Promise.all(
        trackedOrders.map((o) =>
          apiRequest(`/restaurants/public/catalog/${slug}/order-status/${o.id}?token=${encodeURIComponent(o.token)}`)
            .then((res) => res.order as TableOrderStatus)
            .catch((err) => (err.status === 404 ? "gone" : null))
        )
      );
      if (slugRef.current !== slug) return; // Another restaurant was opened meanwhile
      const map: Record<number, TableOrderStatus> = {};
      // When tables are joined, the order asked for may answer with the bill it was joined to
      results.forEach((r, index) => {
        if (r && r !== "gone") map[trackedOrders[index].id] = r;
      });
      // Without an answer (weak signal) the last known state stays on screen
      setTableOrderStatus((known) => ({ ...known, ...map }));
      // Cobrado, cancelado o que ya no existe: deja de seguirse
      const isClosed = (status?: string) => status === "DELIVERED" || status === "CANCELLED";
      const still = trackedOrders.filter((o, index) => results[index] !== "gone" && !isClosed(map[o.id]?.status));
      const closed = Object.values(map).find((o) => isClosed(o.status));
      if (closed) {
        setTableNotice(closed.status === "DELIVERED"
          ? { ok: true, text: "Tu cuenta quedó cerrada. ¡Gracias por tu visita!" }
          : { ok: false, text: "El local canceló tu pedido. Pregunta al mesero." });
      }
      if (still.length !== trackedOrders.length) {
        setTrackedOrders(still);
        try {
          localStorage.setItem(trackedKey, JSON.stringify(still));
        } catch {
          // nada que guardar
        }
      }
  };
  useEffect(() => {
    checkTableOrders();
  }, [trackedOrders, slug, trackedKey]);
  const followed = trackedOrders[trackedOrders.length - 1];
  useLive(
    { topics: ["orders"], watch: followed && { name: "watch-table-order", data: { slug, orderId: followed.id, token: followed.token } }, enabled: trackedOrders.length > 0 },
    checkTableOrders,
  );

  const askFromTable = async (action: "CALL" | "BILL") => {
    setCallingWaiter(true);
    try {
      await apiRequest(`/restaurants/public/catalog/${slug}/call-waiter`, {
        method: "POST",
        body: JSON.stringify({ tableId: activeTableId, tableKey, action }),
      });
      setTableNotice({ ok: true, text: action === "BILL" ? "Pediste la cuenta. Enseguida se acercan a cobrar." : "Avisamos al mesero. Enseguida va a tu mesa." });
    } catch (err: any) {
      if (err.code === "TABLE_KEY") setAtTable(false); // the owner changed the code of this table
      // A repeated call answers with how long to wait
      setTableNotice({ ok: false, text: err.message || "No se pudo avisar. Intenta de nuevo." });
    } finally {
      setCallingWaiter(false);
    }
  };

  // The same portion with the same choices goes on the line it already has
  const addToCart = (variant: DishPortion, itemName: string, chosen: DishChoice[] = [], quantity = 1) => {
    const dish = readDishOptions(variant.options);
    const choices = [...chosen, ...includedChoices(variant.options)];
    setCart((current) => {
      const same = current.find((c) => sameDish(c, variant.id, choices));
      if (same) return current.map((c) => (c === same ? { ...c, quantity: Math.min(99, c.quantity + quantity) } : c));
      return [
        ...current,
        { uid: newLineId(), variantId: variant.id, baseId: findVariant(variant.id)?.baseId, name: variant.name, itemName, price: variant.price + sumChoices(choices), quantity, comments: "", removable: dish.removable, removed: [], allowNotes: dish.allowNotes, choices },
      ];
    });
  };

  // A dish with options opens them first; the others go straight to the cart
  const pickDish = (variant: Variant, item: MenuItem, button: HTMLElement) => {
    if (readGroups(variant.options, variant.id).length > 0) return setChoosing({ dishName: item.name, portion: variant });
    flyToCart(button);
    addToCart(variant, item.name);
  };

  const findDish = (variantId: number) => categories.flatMap((c) => c.items).find((i) => i.variants.some((v) => v.id === variantId));
  const findVariant = (variantId: number) => findDish(variantId)?.variants.find((v) => v.id === variantId);
  // Alcohol in the order: whoever asks for it says they are an adult
  const giftDish = offer && appendToOrderId === null ? findDish(offer.variantId) : undefined;
  const giftVariant = offer ? findVariant(offer.variantId) : undefined;
  const giftName = giftDish && giftVariant ? `${giftDish.name}${giftVariant.name !== "Unidad" ? ` (${giftVariant.name})` : ""}` : "";
  const giftReady = !!giftDish && !!giftVariant && !getSoldOut(giftVariant) && giftDish.sale?.open !== false;
  const gift = giftReady ? giftChoices : null;
  const needsAdult = adultsAsked || (!!gift && hasAlcohol(giftVariant?.options, gift)) || cart.some((item) => findDish(item.variantId)?.adultsOnly || hasAlcohol(findVariant(item.variantId)?.options, item.choices));

  // A dish of the cart that cannot be ordered now
  const getUnavailable = (item: CartItem) => {
    const dish = findDish(item.variantId);
    const variant = findVariant(item.variantId);
    if (dish?.sale && !dish.sale.open) return `${dish.sale.label}.`;
    const soldOut = variant && getSoldOut(variant);
    return soldOut ? `${soldOut}.` : null;
  };

  // Dish of the cart that still needs a required option (an old order repeated, or the menu changed)
  const missingChoice = (item: CartItem) => {
    const variant = findVariant(item.variantId);
    return variant ? getMissingGroup(readGroups(variant.options, variant.id), item.choices) : null;
  };

  const editChoices = (item: CartItem) => {
    const portion = findVariant(item.variantId);
    if (portion) setChoosing({ dishName: item.itemName, portion, editing: item });
  };

  const confirmChoices = (portion: DishPortion, choices: DishChoice[], quantity: number) => {
    const editing = choosing?.editing;
    setChoosing(null);
    if (!choosing) return;
    if (!editing) return addToCart(portion, choosing.dishName, choices, quantity);
    setCart((current) => current.map((c) => (c.uid === editing.uid ? { ...c, choices: [...choices, ...includedChoices(portion.options)], quantity, price: portion.price + sumChoices(choices) } : c)));
  };

  const updateQuantity = (uid: string, val: number) => {
    setCart((current) => current.map((c) => (c.uid === uid ? { ...c, quantity: c.quantity + val } : c)).filter((c) => c.quantity > 0));
  };

  const updateItemNote = (uid: string, note: string) => {
    setCart(cart.map((c) => (c.uid === uid ? { ...c, comments: note.slice(0, 120) } : c)));
  };

  const toggleRemoved = (uid: string, ingredient: string) => {
    setCart(cart.map((c) => {
      if (c.uid !== uid) return c;
      const removed = c.removed || [];
      return { ...c, removed: removed.includes(ingredient) ? removed.filter((x) => x !== ingredient) : [...removed, ingredient] };
    }));
  };

  // Quitar un producto del carrito de una sola vez
  const removeFromCart = (uid: string) => {
    setCart(cart.filter((c) => c.uid !== uid));
  };

  const dishesTotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const giftCost = offer && gift ? giftPrice(offer, gift) : 0;
  const giftProblem = offer && getGiftProblem(offer, dishesTotal, orderType);
  const getCartTotal = () => dishesTotal + giftCost;

  const chooseGift = () => {
    if (!giftVariant) return;
    if (readGroups(giftVariant.options, giftVariant.id).length > 0) return setChoosingGift(true);
    setGiftChoices(includedChoices(giftVariant.options));
  };

  // What goes to the restaurant's account and what is paid to the driver at the door
  const paymentSplit = getPaymentSplit({
    type: orderType,
    total: getCartTotal() + currentShippingCost,
    shippingCost: currentShippingCost,
    paymentMethodString: paymentMethod,
    shippingPaidToDriver: true,
  });

  const appending = orderType !== "DINE_IN" && appendToOrderId !== null;

  // What is missing in each step, or null when it is complete
  const getMissing = (which: CheckoutStep): string | null => {
    if (!isServing) return "Estamos abriendo el menú de tu local. Intenta en un momento.";
    if (which === "pedido") {
      const item = cart.find(missingChoice);
      if (item) return `En ${item.itemName} falta elegir: ${missingChoice(item)}.`;
      const closed = cart.find(getUnavailable);
      if (closed) return `${closed.itemName} no se puede pedir ahora. ${getUnavailable(closed)} Quítalo para seguir.`;
      if (gift && giftProblem) return `${giftProblem} O quítalo para seguir.`;
    }
    if (which === "entrega") {
      if (orderType === "DELIVERY") {
        if (!deliveryAddress.trim()) return "Elige o agrega la ubicación donde te entregamos.";
        if (!addingToDelivery && branchKm != null && branchKm > maxKm) return `Tu ubicación está a ${branchKm.toFixed(1)} km. ${brand ? "Los locales de esta marca entregan" : "Este local entrega"} hasta ${maxKm} km. Puedes retirar el pedido en el local.`;
        if (needsLocation) return "A esta ubicación le falta el punto en el mapa. Toca el lápiz para marcarlo.";
      }
      if (!customerName.trim()) return orderType === "TAKEOUT" ? "Escribe el nombre de quien retira el pedido." : "Escribe el nombre de quien recibe el pedido.";
      if (!/^\+?\d[\d ()-]{6,19}$/.test(deliveryPhone.trim())) return "Escribe un número de teléfono válido.";
    }
    if (which === "pago") {
      if (paymentMethod === "TRANSFER" && !paymentReceipt) return "Sube la foto del comprobante de la transferencia.";
      if (paymentMethod === "CARD" && !payphoneTransactionId) return "Haz el pago con tarjeta antes de continuar.";
    }
    if (which === "revisar") {
      if (!customerName.trim()) return "Escribe tu nombre.";
      if (orderType === "DINE_IN" && !selectedTable) return "Elige tu mesa.";
      if (needsAdult && !isAdult) return "Tu pedido lleva alcohol. Confirma que tienes 18 años o más.";
    }
    return null;
  };

  const goNext = () => {
    if (!step) return;
    const missing = getMissing(step);
    if (missing) return showStepError(missing);
    const next = steps.indexOf(step) + 1;
    setReached((r) => Math.max(r, next));
    goToStep(steps[next]);
  };

  const chooseOrderType = (type: "DELIVERY" | "TAKEOUT") => {
    if (orderType === type) return;
    setOrderType(type);
    setPaymentMethod("CASH");
    setStepError(null);
    // The next steps depend on this choice: they are reviewed again
    setReached(1);
  };

  const handleCheckout = async () => {
    if (cart.length === 0 || submitting) return;
    if (orderType !== "DINE_IN" && !isAuthenticated) return navigate(orderLoginPath);

    // Something may have changed after going back: return to the step that lacks it
    for (const which of steps) {
      const missing = getMissing(which);
      if (!missing) continue;
      if (which !== step) goToStep(which);
      showStepError(missing);
      return;
    }

    setStepError(null);
    setSubmitting(true);
    try {
      const payload = {
        type: orderType,
        tableId: orderType === "DINE_IN" ? parseInt(selectedTable, 10) : null,
        tableKey: orderType === "DINE_IN" ? tableKey : undefined,
        customerName,
        comments: orderNote.trim() || null,
        deliveryAddress: orderType === "DELIVERY" 
          ? deliveryAddress
          : null,
        deliveryReference: orderType === "DELIVERY" ? deliveryReference : null,
        deliveryObservation: orderType === "DELIVERY" ? deliveryReference : null,
        deliveryPhone: orderType === "DELIVERY" || orderType === "TAKEOUT" ? deliveryPhone.trim() : null,
        deliveryLat: orderType === "DELIVERY" ? deliveryLat : null,
        deliveryLng: orderType === "DELIVERY" ? deliveryLng : null,
        items: cart.map((i) => ({
          variantId: i.variantId,
          quantity: i.quantity,
          choices: sentChoices(i.choices),
          comments: composeKitchenNote(i.removed, i.allowNotes === false ? "" : i.comments) || null,
        })),
        birthdayGift: gift ? { choices: sentChoices(gift) } : undefined,
        isAdult: needsAdult && isAdult,
        restaurantId: restaurant?.id,
        paymentMethod: appending ? "CASH" : paymentMethod,
        paymentReceipt: !appending && paymentMethod === "TRANSFER" ? paymentReceipt : undefined,
        payphoneTransactionId: !appending && paymentMethod === "CARD" ? payphoneTransactionId : undefined,
        addToOrderId: appending ? appendToOrderId : undefined,
        // El cliente vio que el envío se paga al motorizado
        shippingToDriver: true,
      };

      // Call public endpoint
      let data;
      try {
        data = await apiRequest(`/restaurants/public/catalog/${slug}/order`, {
          method: "POST",
          body: JSON.stringify(payload),
        });
      } catch (err: any) {
        // El pedido para llevar ya no acepta platos: se pregunta antes de crear uno aparte
        if (appending && /ya no se puede modificar/i.test(err?.message || "")) {
          const createNew = await appConfirm(`${err.message}

Si sigues, estos platos irán en un pedido nuevo y aparte. Para cambiar el pedido anterior, llama al local.`, "Hacer pedido aparte");
          setAppendToOrderId(null);
          // A new order has its own address and payment: the customer goes through those steps
          if (createNew) goToStep("entrega");
          return;
        } else {
          throw err;
        }
      }

      if (!data.order?.id) {
        throw new Error("El servidor no confirmó el pedido");
      }
      setActiveOrder(data.order);
      void buzz();
      if (data.order.type === "DINE_IN" && data.statusToken) {
        // Si los platos se sumaron a la cuenta de la mesa, el pedido ya puede estar en la lista
        const next = [...readTrackedOrders(trackedKey).filter((o) => o.id !== data.order.id), { id: data.order.id, token: data.statusToken, tableId: String(activeTableId || selectedTable || data.order.tableId || ""), savedAt: Date.now() }];
        setTrackedOrders(next);
        try {
          localStorage.setItem(trackedKey, JSON.stringify(next));
          localStorage.setItem(TABLE_NAME_KEY, customerName.trim());
        } catch {
          // Sin almacenamiento solo se sigue mientras la pagina este abierta
        }
      }
      rememberActiveOrder(data.order.type === "DINE_IN" ? null : data.order.id);
      setAppendToOrderId(null);
      setReorderNotice(null);

      setCart([]);
      if (gift) {
        setOffer(null);
        setGiftChoices(null);
      }
      if (data.order.type === "DINE_IN") {
        setTableNotice({ ok: true, text: data.order.status === "PENDING" && restaurant?.payBeforeEating ? "Recibimos tu pedido. Paga en caja para que pase a cocina." : "Tu pedido ya está en cocina. Puedes pedir algo más cuando quieras." });
      } else {
        setOrderSuccess(true);
      }
      setReached(1);
      menuScroll.current = 0; // la confirmacion queda arriba
      goToStep(null, true);
    } catch (err: any) {
      if (err.code === "TABLE_KEY") {
        setAtTable(false);
        goToStep(null, true);
        return;
      }
      if (err.code === "ADULTS_ONLY") setAdultsAsked(true); // the menu changed while it was open
      if (err.code === "QR_ORDERING_OFF") {
        // The owner changed it while this menu was open
        setRestaurant((current) => current && { ...current, qrOrderingEnabled: false });
        setTableNotice({ ok: false, text: err.message });
        goToStep(null, true);
        return;
      }
      showStepError(err.message || "No se pudo enviar el pedido. Intenta de nuevo.");
    } finally {
      setSubmitting(false);
    }
  };

  // Las categorias y la informacion del local aparecen al bajar, como en la landing
  const pageRef = useRef<HTMLDivElement>(null);
  useReveal(pageRef, `${loading}-${categories.length}-${inCheckout}`);

  // Categoria que se esta viendo: se marca en la fila de atajos y la fila se desliza hasta ella
  const [activeCatId, setActiveCatId] = useState<number | null>(null);
  const catChipsRef = useRef<HTMLElement>(null);
  // The dishes on promotion go first, and stay in their own category too
  const promoDishes = categories.flatMap((cat) => cat.items).flatMap((item) => {
    const variants = item.variants.filter((v) => v.regularPrice);
    return variants.length > 0 ? [{ ...item, variants }] : [];
  });
  const sections = promoDishes.length > 0
    ? [{ id: 0, name: "Promociones", description: promoDishes.some((d) => d.variants.some((v) => v.plusPrice)) ? "Para todos. Con GoEats Plus pagas aún menos." : null, items: promoDishes }, ...categories]
    : categories;
  useEffect(() => {
    if (loading || inCheckout || categories.length < 2 || typeof IntersectionObserver === "undefined") return;
    const bands = [{ id: 0 }, ...categories]
      .map((cat) => document.getElementById(`cat-${cat.id}`))
      .filter((el): el is HTMLElement => !!el);
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((x, y) => x.boundingClientRect.top - y.boundingClientRect.top);
        if (visible[0]) setActiveCatId(Number(visible[0].target.id.replace("cat-", "")));
      },
      { rootMargin: "-140px 0px -55% 0px" }
    );
    bands.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [loading, categories, inCheckout]);
  useEffect(() => {
    if (activeCatId === null) return;
    const chip = catChipsRef.current?.querySelector<HTMLElement>(`[data-cat="${activeCatId}"]`);
    const row = catChipsRef.current;
    if (chip && row) row.scrollTo({ left: chip.offsetLeft - 16, behavior: "smooth" });
  }, [activeCatId]);

  // Another place serves: its menu is the first one shown
  if (loading || (servedAt === null && restaurant && !error && (nextSlug || !isServing))) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--bg-primary)" }}>
        <BrandLoader label="Preparando la carta..." />
      </div>
    );
  }

  if (error || !restaurant) {
    return (
      <div className="pc-missing">
        <BrandLogo size={36} onClick={() => navigate("/restaurants")} />
        <h1>No encontramos este restaurante</h1>
        <p>{!error || /not found/i.test(error) ? "Puede que haya cambiado de enlace o que ya no esté disponible." : error}</p>
        <Link to="/restaurants" className="glow-btn">Ver restaurantes</Link>
      </div>
    );
  }

  // Horario por dias: abierto o cerrado ahora (hora de Ecuador)
  const weeklyHours = parseWeeklyHours(restaurant.openingHours);
  const openStatus = weeklyHours ? getOpenStatus(weeklyHours) : null;
  const closedNow = !!openStatus && !openStatus.isOpen && orderType !== "DINE_IN";

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const quantityStepper = (item: CartItem) => (
    <div className="pc-stepper" role="group" aria-label={`Cantidad de ${item.itemName}`}>
      <button type="button" onClick={() => updateQuantity(item.uid, -1)} aria-label={item.quantity === 1 ? `Quitar ${item.itemName}` : `Uno menos de ${item.itemName}`}>
        {item.quantity === 1 ? <Trash2 size={14} /> : <Minus size={14} />}
      </button>
      <span aria-live="polite">{item.quantity}</span>
      <button type="button" onClick={() => updateQuantity(item.uid, 1)} aria-label={`Uno más de ${item.itemName}`}>
        <Plus size={14} />
      </button>
    </div>
  );

  const branchPanels = brand && restaurant && (
    <>
      {shownPanel === "branch" && (
        <BranchDialog
          brand={brand.name}
          places={brand.places}
          current={slug}
          point={point}
          maxKm={maxKm}
          now={now}
          onPlace={() => setPanel("place")}
          onClose={closePanel}
          onPick={(place, reaches) => {
            closePanel();
            // A place that does not deliver there can still have the order ready to pick up
            if (!reaches) chooseOrderType("TAKEOUT");
            setUnreachable((list) => list.filter((s) => s !== place.slug));
            serveFrom(place.slug, true);
          }}
        />
      )}
    </>
  );

  // With several places, the location also decides which one serves
  const placePanel = shownPanel === "place" && (
    <PlaceDialog
      place={point}
      note={brand ? `Te atiende el local de ${brand.name} más cercano.` : canShop(user?.role) ? "Toca la ubicación donde quieres recibir." : "Marca dónde quieres recibir tu pedido."}
      action="Usar esta ubicación"
      onClose={closePanel}
      onList={(list) => {
        setSavedAddresses(list);
        // The chosen one may have changed or be gone
        const now = list.find((a) => a.id === selectedAddressId) ?? list.find((a) => a.isDefault);
        if (now) return applySavedAddress(now);
        setSelectedAddressId(null);
        setDeliveryAddress("");
        setDeliveryLat(null);
        setDeliveryLng(null);
        setDeliveryReference("");
      }}
      onPicked={(address) => {
        if (address) applySavedAddress(address);
        if (!brand) return;
        chooseOrderType("DELIVERY");
        // For the new location the nearest one is looked for again
        setByHand(false);
        setServedAt(null);
        setSearchParams((params) => {
          params.delete("local");
          return params;
        }, { replace: true });
      }}
    />
  );

  const reorderNoticeBox = reorderNotice && (
    <div className="ck-notice" role="status">
      <span>{reorderNotice}</span>
      <button type="button" onClick={() => setReorderNotice(null)} aria-label="Cerrar aviso"><X size={18} /></button>
    </div>
  );

  // Junto a la carta solo va un resumen corto; el pedido se completa por pasos
  const sideSummary = (
    <>
      <div className="glass-card pc-cart">
        <div className="pc-cart-head" data-cart-target>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <ShoppingCart size={20} />
            <h2 className="pc-cart-title">Tu pedido</h2>
            {cartCount > 0 && <span key={cartCount} className="pc-cart-count anim-pop">{cartCount}</span>}
          </div>
        </div>
        {cart.length === 0 ? (
          <EmptyState size={56} title="¿Qué se te antoja hoy?" message="Toca un plato de la carta para agregarlo." />
        ) : (
          <>
            <ul className="pc-cart-items">
              {cart.map((item) => (
                <li key={item.uid} className="pc-cart-item">
                  <div style={{ minWidth: 0 }}>
                    <div className="pc-cart-item-name">{item.itemName}</div>
                    <div className="pc-cart-item-variant">{[item.name !== "Unidad" && item.name, ...(item.choices || []).map(choiceText)].filter(Boolean).join(", ")}</div>
                  </div>
                  {quantityStepper(item)}
                  <strong className="pc-cart-item-total">${(item.price * item.quantity).toFixed(2)}</strong>
                </li>
              ))}
            </ul>
            <div className="pc-cart-sum"><span>Productos</span><span>${getCartTotal().toFixed(2)}</span></div>
            <button type="button" className="glow-btn" onClick={openCheckout}>Continuar</button>
          </>
        )}
      </div>
    </>
  );

  const choosingDialog = choosing && (
    <DishOptionsDialog
      dishName={choosing.dishName}
      portions={[choosing.portion]}
      choices={choosing.editing?.choices}
      quantity={choosing.editing?.quantity}
      viewOnly={choosing.viewOnly}
      confirmLabel={choosing.editing ? "Guardar" : "Agregar"}
      onConfirm={confirmChoices}
      onClose={() => setChoosing(null)}
    />
  );

  const giftDialog = choosingGift && offer && giftVariant && (
    <DishOptionsDialog
      dishName={giftDish?.name ?? ""}
      portions={[{ ...giftVariant, price: 0, options: giftOptions(giftVariant.options, giftVariant.id, offer.freeExtras) }]}
      choices={gift ?? undefined}
      onlyOne
      confirmLabel={gift ? "Guardar" : "Agregar"}
      onConfirm={(portion, choices) => {
        setGiftChoices([...choices, ...includedChoices(portion.options)]);
        setChoosingGift(false);
      }}
      onClose={() => setChoosingGift(false)}
    />
  );

  if (step) {
    const isLast = step === steps[steps.length - 1];
    const needsLogin = orderType !== "DINE_IN" && !isAuthenticated;
    const showsShipping = orderType === "DELIVERY" && !addingToDelivery;
    const shippingText = isPlusUser ? "Gratis con Plus" : needsLocation ? "Según tu ubicación" : `$${currentShippingCost.toFixed(2)}`;
    const totalLabel = showsShipping && needsLocation && !isPlusUser ? "Total sin envío" : "Total";
    const total = `$${(getCartTotal() + currentShippingCost).toFixed(2)}`;
    const cashText = orderType === "TAKEOUT" ? "Pagas en el local, al retirar." : "Pagas todo al motorizado cuando recibas tu pedido.";
    const closedNote = closedNow && (
      <p className="ck-notice" role="status"><Clock size={18} aria-hidden="true" /><span>{openStatus?.label}. Puedes armar tu pedido y enviarlo cuando abra.</span></p>
    );

    const nameField = (label: string) => (
      <div className="input-group">
        <label htmlFor="pc-customer-name">{label}</label>
        <input id="pc-customer-name" type="text" className="input-field" autoComplete="name" maxLength={80} value={customerName} onChange={(e) => { setCustomerName(e.target.value); setStepError(null); }} placeholder="Ej: Juan Pérez" />
      </div>
    );
    const phoneField = (label: string) => (
      <div className="input-group">
        <label htmlFor="pc-phone">{label}</label>
        <input id="pc-phone" type="tel" inputMode="tel" autoComplete="tel" className="input-field" value={deliveryPhone} onChange={(e) => { setDeliveryPhone(e.target.value); setStepError(null); }} placeholder="Ej: 0998765432" />
      </div>
    );

    const title = {
      pedido: "Tu pedido",
      entrega: "¿Cómo lo quieres recibir?",
      pago: "¿Cómo vas a pagar?",
      revisar: "Revisa y confirma",
    }[step];

    return (
      <div className="ck-page">
        {choosingDialog}
        {giftDialog}
        {branchPanels}
      {placePanel}
        <header className="ck-top">
          <div className="ck-top-inner">
            <div className="ck-top-row">
              <button type="button" className="pc-back" onClick={() => goToStep(step === "pedido" ? null : steps[steps.indexOf(step) - 1])} aria-label={step === "pedido" ? "Volver a la carta" : "Volver al paso anterior"}>
                <ArrowLeft size={16} />
              </button>
              <p>{restaurant.name}</p>
            </div>
            <StepsHeader steps={steps} current={step} onGo={(to) => goToStep(to)} />
          </div>
        </header>

        <div className="ck-body">
          <main>
            <h1 className="ck-title" ref={stepTitleRef} tabIndex={-1}>{title}</h1>

            {reorderNoticeBox}
            {step === "pedido" && (
              <>
                {closedNote}
                <ul className="pc-cart-items">
                  {cart.map((item) => (
                    <li key={item.uid} className="pc-cart-item">
                      <div className="pc-cart-item-top">
                        <div style={{ minWidth: 0 }}>
                          <div className="pc-cart-item-name">{item.itemName}</div>
                          <div className="pc-cart-item-variant">{item.name} · ${item.price.toFixed(2)} c/u</div>
                          {!!item.choices?.length && <div className="pc-cart-item-variant">{describeChoices(item.choices)}</div>}
                          {missingChoice(item) ? (
                            <button type="button" className="pc-choose is-missing" onClick={() => editChoices(item)}>Elige: {missingChoice(item)}</button>
                          ) : item.choices?.some((choice) => !choice.fixed) && (
                            <button type="button" className="pc-choose" onClick={() => editChoices(item)} aria-label={`Cambiar lo que elegiste en ${item.itemName}`}>Cambiar</button>
                          )}
                        </div>
                        <button type="button" className="pc-cart-remove" onClick={() => removeFromCart(item.uid)} aria-label={`Quitar ${item.itemName} ${item.name} del pedido`}>
                          <Trash2 size={16} />
                        </button>
                      </div>
                      <div className="pc-cart-item-bottom">
                        {quantityStepper(item)}
                        <strong className="pc-cart-item-total">${(item.price * item.quantity).toFixed(2)}</strong>
                      </div>
                      {item.removable && item.removable.length > 0 && (
                        <div className="pc-remove-chips" role="group" aria-label={`Quitar ingredientes de ${item.itemName}`}>
                          {item.removable.map((ingredient) => (
                            <button key={ingredient} type="button" aria-pressed={(item.removed || []).includes(ingredient)} onClick={() => toggleRemoved(item.uid, ingredient)}>
                              Sin {ingredient.toLowerCase()}
                            </button>
                          ))}
                        </div>
                      )}
                      {item.allowNotes !== false && (
                        <input
                          type="text"
                          className="pc-cart-note"
                          maxLength={120}
                          value={item.comments || ""}
                          onChange={(e) => updateItemNote(item.uid, e.target.value)}
                          placeholder={item.removable && item.removable.length > 0 ? "Otra indicación: bien cocido, aparte…" : "Nota para cocina (opcional)"}
                          aria-label={`Nota para cocina de ${item.itemName}`}
                        />
                      )}
                    </li>
                  ))}
                </ul>
                {offer && giftReady && (
                  <BirthdayBox
                    key={offer.until ?? "sin-fecha"}
                    offer={offer}
                    name={giftName}
                    chosen={gift}
                    price={giftCost}
                    problem={giftProblem}
                    onChoose={chooseGift}
                    onRemove={() => { setGiftChoices(null); setStepError(null); }}
                    onDateSaved={async () => {
                      const next = await loadGift();
                      setOffer(next);
                      if (!next) setReorderNotice("Guardamos tu fecha. En los días de tu cumpleaños verás tu regalo aquí.");
                    }}
                  />
                )}
                <button type="button" className="ck-add" onClick={() => goToStep(null)}>
                  <Plus size={18} aria-hidden="true" /> Agregar más platos
                </button>
                <div className="input-group ck-block" style={{ marginBottom: 0 }}>
                  <label htmlFor="pc-order-note">Observaciones del pedido (opcional)</label>
                  <textarea
                    id="pc-order-note"
                    className="input-field pc-order-note"
                    rows={2}
                    maxLength={180}
                    value={orderNote}
                    onChange={(e) => setOrderNote(e.target.value)}
                    placeholder={orderType === "DINE_IN" ? "Ej: traer los platos juntos, una silla para bebé" : "Ej: con cubiertos, salsas aparte"}
                  />
                </div>
              </>
            )}

            {step === "entrega" && (
              <>
                {!appending && branchBar}
                <div className="ck-two">
                  <button type="button" className="pc-pick" aria-pressed={orderType === "DELIVERY"} onClick={() => chooseOrderType("DELIVERY")}>A domicilio</button>
                  <button type="button" className="pc-pick" aria-pressed={orderType === "TAKEOUT"} onClick={() => chooseOrderType("TAKEOUT")}>Retirar en el local</button>
                </div>

                {needsLogin ? (
                  <div className="pc-login ck-block">
                    <p>Entra con tu cuenta para enviar el pedido. Tus platos se conservan.</p>
                    <button type="button" className="glow-btn" onClick={() => navigate(orderLoginPath)}>Entrar o crear cuenta</button>
                  </div>
                ) : (
                  <>
                    {orderType === "DELIVERY" && (
                      <section className="ck-block">
                        <h2 className="ck-sub">¿A dónde lo llevamos?</h2>
                        {canShop(user?.role) && !addressesReady ? (
                          <p className="ck-hint" role="status">Cargando tus ubicaciones...</p>
                        ) : (
                          <AddressPicker
                            saved={savedAddresses}
                            onSavedChange={setSavedAddresses}
                            selectedId={selectedAddressId}
                            current={selectedAddressId === null && deliveryAddress ? { address: deliveryAddress, lat: deliveryLat, lng: deliveryLng, reference: deliveryReference } : null}
                            onPickSaved={applySavedAddress}
                            onUseOnce={(place) => {
                              setSelectedAddressId(null);
                              setDeliveryAddress(place.address);
                              setDeliveryLat(place.lat);
                              setDeliveryLng(place.lng);
                              setDeliveryReference(place.reference);
                              setStepError(null);
                            }}
                            canSave={canShop(user?.role)}
                            onEditing={setEditingPlace}
                            restaurant={{ name: restaurant.name, lat: restaurant.mapLatitude, lng: restaurant.mapLongitude }}
                          />
                        )}
                        {!editingPlace && !needsLocation && (
                          <p className="ck-fee">
                            <span>Envío, a {shippingDistance.toFixed(1)} km del local.{isPlusUser ? "" : " Se lo pagas al motorizado al recibir."}</span>
                            <strong>{shippingText}</strong>
                          </p>
                        )}
                      </section>
                    )}
                    {orderType === "TAKEOUT" && restaurant.address && (
                      <p className="ck-fee"><span>Lo retiras en {restaurant.address}</span></p>
                    )}
                    {!(orderType === "DELIVERY" && editingPlace) && (
                      <section className="ck-block">
                        {nameField(orderType === "TAKEOUT" ? "¿Quién lo retira?" : "¿Quién lo recibe?")}
                        {phoneField(orderType === "TAKEOUT" ? "Teléfono para avisarte" : "Teléfono de contacto")}
                      </section>
                    )}
                  </>
                )}
              </>
            )}

            {step === "pago" && (
              <PaymentPicker
                method={paymentMethod}
                onMethod={(method) => {
                  setPaymentMethod(method);
                  setPayphoneTransactionId("");
                  if (method !== "TRANSFER") setPaymentReceipt("");
                  setStepError(null);
                }}
                cashText={cashText}
                cardEnabled={CARD_PAYMENTS_ENABLED}
                cardTransactionId={payphoneTransactionId}
                onPayCard={() => setShowPayphoneSimulator(true)}
                accounts={bankAccounts}
                accountId={selectedBankAccId}
                onAccount={setSelectedBankAccId}
                transferText={<><strong>Transfiere ${paymentSplit.toRestaurant.toFixed(2)} al local.</strong> {getShippingToDriverText(paymentSplit)}</>}
                receipt={paymentReceipt}
                onReceipt={(dataUrl) => { setPaymentReceipt(dataUrl); setStepError(null); }}
              />
            )}

            {step === "revisar" && (
              <>
                {closedNote}
                {appending && (
                  <div className="pc-append-note" role="status">
                    <ShoppingBag size={18} aria-hidden="true" />
                    <span>
                      Estos platos se suman a tu pedido <strong>#{appendToOrderId}</strong>. {orderType === "DELIVERY" ? "Llegan juntos y pagas todo en efectivo al recibir; el envío no cambia." : "Pagas todo junto al retirar."}{" "}
                      <button type="button" onClick={() => setAppendToOrderId(null)}>Hacer pedido aparte</button>
                    </span>
                  </div>
                )}
                {orderType === "DINE_IN" && (
                  <>
                    {activeTableId ? (
                      <p className="ck-fee"><span>Lo llevamos a tu mesa</span><strong>Mesa {tableNumber}</strong></p>
                    ) : (
                      <div className="input-group">
                        <label htmlFor="pc-table-select">Elige tu mesa</label>
                        <select id="pc-table-select" className="input-field" value={selectedTable} onChange={(e) => { setSelectedTable(e.target.value); setStepError(null); }}>
                          <option value="">Elige una mesa</option>
                          {diningAreas.map((area) => (
                            <optgroup key={area.id} label={area.name}>
                              {area.tables.map((t) => <option key={t.id} value={t.id}>Mesa {t.number}</option>)}
                            </optgroup>
                          ))}
                        </select>
                      </div>
                    )}
                    <div className="ck-block">{nameField("Tu nombre")}</div>
                  </>
                )}
                {steps.includes("entrega") && (
                  <ul className="ck-review">
                    <li>
                      <div>
                        <h2>{orderType === "TAKEOUT" ? "Retiras en el local" : "Te lo llevamos a"}</h2>
                        <p>{orderType === "TAKEOUT" ? restaurant.address || restaurant.name : deliveryAddress}</p>
                        {orderType === "DELIVERY" && deliveryReference && <p>{deliveryReference}</p>}
                        <p>{customerName}, {deliveryPhone}</p>
                      </div>
                      <button type="button" onClick={() => goToStep("entrega")} aria-label="Cambiar la entrega">Cambiar</button>
                    </li>
                    <li>
                      <div>
                        <h2>Pago</h2>
                        <p>{PAYMENT_LABEL[paymentMethod]}</p>
                        <p>{paymentMethod === "CASH" ? cashText : `$${paymentSplit.toRestaurant.toFixed(2)} al local. ${getShippingToDriverText(paymentSplit)}`}</p>
                      </div>
                      <button type="button" onClick={() => goToStep("pago")} aria-label="Cambiar el pago">Cambiar</button>
                    </li>
                    {orderNote.trim() && (
                      <li>
                        <div><h2>Observaciones</h2><p>{orderNote.trim()}</p></div>
                        <button type="button" onClick={() => goToStep("pedido")} aria-label="Cambiar las observaciones">Cambiar</button>
                      </li>
                    )}
                  </ul>
                )}
              </>
            )}

            {isLast && needsAdult && (
              <label className="ck-check">
                <input type="checkbox" checked={isAdult} onChange={(e) => { setIsAdult(e.target.checked); setStepError(null); }} />
                Tengo 18 años o más. Sé que me pedirán la cédula al entregar.
              </label>
            )}

            {stepError && <p className="ck-error" role="alert" ref={stepErrorRef}>{stepError}</p>}

            {!(step === "entrega" && (needsLogin || (orderType === "DELIVERY" && editingPlace))) && (
              <div className="ck-foot">
                <span className="ck-foot-total">{totalLabel}<strong>{total}</strong></span>
                {isLast ? (
                  <button type="button" className="glow-btn" onClick={handleCheckout} disabled={submitting || closedNow}>
                    {submitting ? "Enviando..." : closedNow ? "Restaurante cerrado" : orderType === "DINE_IN" && !restaurant.payBeforeEating ? "Enviar a cocina" : "Confirmar pedido"}
                  </button>
                ) : (
                  <button type="button" className="glow-btn" onClick={goNext}>Continuar</button>
                )}
              </div>
            )}
          </main>

          <aside className={step === "revisar" ? "ck-sum is-review" : "ck-sum"} aria-label="Resumen del pedido">
            <h2 className="ck-sub">{cartCount === 1 ? "1 producto" : `${cartCount} productos`}</h2>
            <ul>
              {cart.map((item) => {
                const note = composeKitchenNote(item.removed, item.allowNotes === false ? "" : item.comments);
                return (
                  <li key={item.uid}>
                    <span>{item.quantity} × {item.itemName}{item.name !== "Unidad" && ` (${item.name})`}{!!item.choices?.length && <small>{describeChoices(item.choices)}</small>}{note && <small>{note}</small>}</span>
                    <span>${(item.price * item.quantity).toFixed(2)}</span>
                  </li>
                );
              })}
              {gift && (
                <li>
                  <span>1 × {giftName}<small>{["Regalo de cumpleaños", describeChoices(gift)].filter(Boolean).join(". ")}</small></span>
                  <span>{giftCost > 0 ? `$${giftCost.toFixed(2)}` : "Gratis"}</span>
                </li>
              )}
            </ul>
            {showsShipping && (
              <>
                <div className="ck-sum-row"><span>Productos</span><span>${getCartTotal().toFixed(2)}</span></div>
                <div className="ck-sum-row"><span>Envío</span><span>{shippingText}</span></div>
              </>
            )}
            <div className="ck-sum-row ck-sum-total"><span>{totalLabel}</span><span>{total}</span></div>
          </aside>
        </div>

        {!IS_APP && showPayphoneSimulator && (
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
                Estás realizando un pago simulado por un total de <strong>${paymentSplit.toRestaurant.toFixed(2)}</strong> a favor de {restaurant.name}. {getShippingToDriverText(paymentSplit)}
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

              <div className="input-group">
                <label style={{ fontSize: "13px" }}>Titular de la Tarjeta</label>
                <input type="text" className="input-field" placeholder="Juan Pérez" defaultValue={customerName || "Juan Pérez"} />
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
                Confirmar Pago Exitoso
              </button>

              <button
                type="button"
                className="secondary-btn"
                onClick={() => setShowPayphoneSimulator(false)}
                style={{ width: "100%", padding: "10px" }}
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
        )}
      </div>
    );
  }

  // Informacion del local y mapa: banda negra debajo del menu (web y celular)
  const localInfo = (
    <section className="pc-visit" aria-label="Información del local" data-reveal>
      <div className="pc-visit-inner">
              {/* Informacion del local en tarjeta negra: el mapa resalta */}
              <div className="pc-info">
                <h3 className="pc-info-title">
                  <MapPin size={18} /> Información del local
                </h3>

                {restaurant.address && (
                  <div className="pc-info-row">
                    <span className="pc-info-ico"><MapPin size={16} /></span>
                    <div className="pc-info-text">
                      <span className="pc-info-label">Dirección</span>
                      <span className="pc-info-value">{restaurant.address}</span>
                    </div>
                  </div>
                )}

                {restaurant.phone && (
                  <div className="pc-info-row">
                    <span className="pc-info-ico"><Phone size={16} /></span>
                    <div className="pc-info-text">
                      <span className="pc-info-label">Teléfono</span>
                      <a className="pc-info-value pc-info-link" href={`tel:${restaurant.phone}`}>{restaurant.phone}</a>
                    </div>
                  </div>
                )}

                {restaurant.openingHours && (
                  <div className="pc-info-row">
                    <span className="pc-info-ico"><Clock size={16} /></span>
                    <div className="pc-info-text">
                      <span className="pc-info-label">Horario de atención</span>
                      {weeklyHours ? (
                        <>
                          <span className={`pc-info-status ${openStatus?.isOpen ? "is-open" : "is-closed"}`}>
                            {openStatus?.label}
                          </span>
                          {describeWeek(weeklyHours).map((line) => (
                            <span key={line} className="pc-info-value">{line}</span>
                          ))}
                        </>
                      ) : (
                        <span className="pc-info-value">{restaurant.openingHours}</span>
                      )}
                    </div>
                  </div>
                )}

                {restaurant.reference && (
                  <div className="pc-info-ref">
                    <span className="pc-info-label">Referencia</span>
                    <p>{restaurant.reference}</p>
                  </div>
                )}


                <button type="button" className="pc-info-btn pc-info-btn--ghost" onClick={() => setSupportModalOpen(true)}>
                  <HelpCircle size={16} />
                  ¿Necesitas ayuda? Soporte GoEats
                </button>
              </div>
                {(() => {
                  // The coordinates are the ones used for the delivery: they go before an old link pasted by hand
                  const point = restaurant.mapLatitude && restaurant.mapLongitude
                    ? { lat: restaurant.mapLatitude, lng: restaurant.mapLongitude }
                    : readMapsLink(restaurant.mapIframe ?? "");
                  const directMapUrl = mapAppLink(point?.lat, point?.lng, restaurant.address);
                  if (!directMapUrl) return null;

                  return (
                    <div className="pc-map">
                      {point && (
                        <React.Suspense fallback={<div className="pc-map-view" />}>
                          <PlaceMap lat={point.lat} lng={point.lng} name={restaurant.name} />
                        </React.Suspense>
                      )}
                      <div className="pc-map-foot">
                        <div style={{ minWidth: 0 }}>
                          <span className="pc-map-label">Cómo llegar</span>
                          {restaurant.address && <p className="pc-map-address">{restaurant.address}</p>}
                        </div>
                        <a href={directMapUrl} target={directMapUrl.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer" className="pc-map-btn">
                          <MapPin size={15} />
                          Abrir mapa
                        </a>
                      </div>
                    </div>
                  );
                })()}
      </div>
    </section>
  );

  return (
    <div className="pc-page" ref={pageRef} style={{ minHeight: "100vh" }}>
      {choosingDialog}
      {branchPanels}
      {placePanel}
      {/* Barra superior: crema translucida y al ancho del contenido */}
      <nav className="pc-nav" style={{
        position: "sticky",
        top: 0,
        zIndex: 1000,
        padding: isMobile ? "10px 16px" : "12px max(20px, calc((100% - 1200px) / 2))",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: "1px"
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: isMobile ? "10px" : "20px", flex: 1 }}>
          {/* En la mesa no se sale de la carta por error */}
          {!activeTableId && (
            <button
              type="button"
              className="pc-back"
              onClick={() => navigate("/restaurants")}
              aria-label="Volver a los restaurantes"
            >
              <ArrowLeft size={16} />
              {!isMobile && <span>Volver</span>}
            </button>
          )}

          <BrandLogo size={isMobile ? 26 : 32} iconOnly={isMobile && !!work} onClick={activeTableId ? undefined : () => navigate("/restaurants")} />
        </div>

        <div style={{ display: "flex", gap: isMobile ? "6px" : "12px", alignItems: "center" }}>
          {!activeTableId && <PlaceButton onOpen={() => setPanel("place")} />}
          {!isMobile && !activeTableId && (
            <Link to="/plus" style={{
              fontSize: "13px",
              fontWeight: 600,
              color: "var(--brand-black)",
              padding: "8px 16px",
              borderRadius: "var(--r-ctl)",
              backgroundColor: "var(--brand-yellow)",
              border: "none",
              textDecoration: "none",
              display: "flex",
              alignItems: "center",
              gap: "4px",
              transition: "all 0.2s ease"
            }}>
              Hazte Plus
            </Link>
          )}
          {isAuthenticated && user ? (
            <div style={{ display: "flex", alignItems: "center", gap: isMobile ? "8px" : "15px" }}>
              {!isMobile && (
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: "13px", fontWeight: 500, color: "var(--text-primary)" }}>{user.name}</div>
                </div>
              )}

              {canShop(user.role) && (
                <Link to="/customer/dashboard" className="pc-head-btn">
                  {isMobile ? "Pedidos" : "Mis pedidos"}
                </Link>
              )}

              {work && (
                <Link to={work.to} className="pc-head-btn pc-head-btn--soft">
                  {isMobile ? work.short : work.label}
                </Link>
              )}

              {(user.role === "CAJERO" || user.role === "MOZO" || user.role === "PRODUCCION") && (
                <Link to="/pos" className="pc-head-btn">
                  {isMobile ? "POS" : "Ir al POS"}
                </Link>
              )}

              {user.role === "SUPER_ADMIN" && (
                <Link to="/admin/restaurants" className="pc-head-btn">
                  {isMobile ? "Admin" : "Panel Admin"}
                </Link>
              )}

              {/* On a phone there is no room for three, and the panel has it too */}
              {!(isMobile && work) && (
                <button type="button" onClick={logout} className="pc-head-btn pc-head-btn--soft">
                  Salir
                </button>
              )}
            </div>
          ) : (
            <>
              <Link to={loginPath} style={{
                fontSize: isMobile ? "12px" : "13px",
                fontWeight: 500,
                backgroundColor: "var(--ink-block)",
                color: "#ffffff",
                padding: isMobile ? "6px 12px" : "8px 20px",
                borderRadius: "var(--r-ctl)",
                textDecoration: "none",
                transition: "all 0.2s ease"
              }}>
                {isMobile ? "Entrar" : "Iniciar Sesión"}
              </Link>
            </>
          )}
        </div>
      </nav>

      {/* Portada del restaurante: foto redondeada y datos del local */}
      <header className={activeTableId ? "pc-hero is-table" : "pc-hero"}>
        <div
          className="pc-hero-cover"
          style={restaurant.coverImage ? { backgroundImage: `url("${restaurant.coverImage}")` } : undefined}
        />
        <div className="pc-hero-body">
          <div className="pc-hero-logo">
            {restaurant.logo ? (
              <img
                src={restaurant.logo}
                alt={restaurant.name}
                onError={(e) => {
                  e.currentTarget.src = "/logos/prueba.svg";
                }}
              />
            ) : (
              <span>{restaurant.name[0].toUpperCase()}</span>
            )}
          </div>

          <div className="pc-hero-info">
            <h1 className="pc-hero-name">{restaurant.name}</h1>
            {restaurant.description && <p className="pc-hero-desc">{restaurant.description}</p>}
            <div className="pc-hero-chips">
              <span className="pc-chip pc-chip--rating">
                <StarAverage average={restaurant.ratingAverage} count={restaurant.ratingCount} />
              </span>
              {openStatus && (
                <span className={`pc-chip ${openStatus.isOpen ? "pc-chip--open" : "pc-chip--closed"}`}>
                  <Clock size={14} /> {openStatus.isOpen ? "Abierto" : "Cerrado"}
                </span>
              )}
              {restaurant.address && (
                <span className="pc-chip pc-chip--address">
                  <MapPin size={14} /> {restaurant.address}
                </span>
              )}
              {restaurant.phone && (
                <a className="pc-chip pc-chip--phone" href={`tel:${restaurant.phone}`}>
                  <Phone size={14} /> {restaurant.phone}
                </a>
              )}
              {restaurant.reservationsEnabled && !activeTableId && (
                <button
                  type="button"
                  className="pc-chip pc-chip--action"
                  onClick={() => (isAuthenticated && canShop(user?.role) ? setReserveOpen(true) : navigate(loginPath))}
                >
                  Reservar mesa
                </button>
              )}
              {!activeTableId && (
                <button
                  type="button"
                  className="pc-chip pc-chip--action"
                  onClick={async () => {
                    if (await shareLink(restaurant.name, `/r/${slug}`)) appAlert("Copiamos el enlace. Pégalo donde quieras compartirlo.");
                  }}
                >
                  <Share2 size={14} aria-hidden="true" /> Compartir
                </button>
              )}
            </div>
          </div>
        </div>
      </header>
      {/* Main Grid */}
      <div className="mobile-column-stack pc-main" style={{ maxWidth: "1200px", margin: "28px auto 40px", padding: "0 20px", display: "grid", gridTemplateColumns: menuOnly ? "minmax(0, 1fr)" : "minmax(0, 1fr) 380px", gap: "32px" }}>
        
        {/* Menu Catalog Section */}
        <main>
          {activeTableId && (
            <TableService
              tableNumber={tableNumber}
              menuOnly={menuOnly}
              payFirst={Boolean(restaurant.payBeforeEating)}
              wifiSsid={restaurant.wifiSsid}
              wifiPassword={restaurant.wifiPassword}
              orders={trackedOrders.filter((o) => o.tableId === activeTableId).map((o) => tableOrderStatus[o.id]).filter((o, index, list) => o && list.findIndex((other) => other?.id === o.id) === index)}
              showActions={!(menuOnly && isMobile)}
              canCall={restaurant.waiterCallEnabled !== false}
              busy={callingWaiter}
              notice={tableNotice}
              onAsk={askFromTable}
            />
          )}

          {!orderSuccess && !appending && branchBar}
          {reorderNoticeBox}
          {orderSuccess ? (
            activeOrder?.type === "DELIVERY" ? (
              /* A DOMICILIO: mismo seguimiento que en Mis pedidos */
              <div className="pc-done">
                <p className="pc-takeout-kicker">A domicilio · Pedido #{activeOrder.id}</p>
                <div className="pc-takeout-track">
                  <OrderTracker
                    order={{
                      ...activeOrder,
                      items: activeOrder.items || [],
                      restaurant: activeOrder.restaurant || restaurant,
                      deliveryDriver: activeOrder.deliveryDriver || (activeOrder.deliveryDriverName ? { name: activeOrder.deliveryDriverName } : null),
                    }}
                  />
                </div>
                {activeOrder.deliveryPin && activeOrder.status !== "DELIVERED" && activeOrder.status !== "CANCELLED" && (
                  <DeliveryPinBox pin={activeOrder.deliveryPin} />
                )}

                {/* DETALLES DE ENTREGA */}
                <div className="pc-done-facts">
                  <div><strong>Destino:</strong> {activeOrder?.deliveryAddress || deliveryAddress || "Dirección indicada"}</div>
                  {(activeOrder?.deliveryObservation || deliveryReference) && (
                    <div><strong>Referencia:</strong> {activeOrder?.deliveryObservation || deliveryReference}</div>
                  )}
                  {activeOrder && activeOrder.paymentMethodString !== "CASH" ? (
                    <div>
                      <strong>Pagado al local:</strong> ${getPaymentSplit(activeOrder).toRestaurant.toFixed(2)}. {getShippingToDriverText(getPaymentSplit(activeOrder))}
                    </div>
                  ) : (
                    <div><strong>Total a pagar:</strong> ${Number(activeOrder?.total || 0).toFixed(2)} en efectivo al recibir</div>
                  )}
                  <div><strong>Motorizado:</strong> {activeOrder?.deliveryDriverName || "Lo verás aquí cuando un motorizado tome tu pedido"}</div>
                </div>

                <div className="pc-takeout-actions">
                  {/* Mientras el local no lo acepta y se paga en efectivo, se pueden sumar platos */}
                  {activeOrder?.status === "PENDING" && activeOrder?.paymentMethodString === "CASH" && activeOrder?.paymentStatus !== "APPROVED" && !activeOrder?.deliveryDriverId && (
                    <button type="button" className="glow-btn" onClick={() => { setAppendToOrderId(activeOrder.id); setOrderType("DELIVERY"); setOrderSuccess(false); }}>
                      <Plus size={18} aria-hidden="true" /> Agregar platos a este pedido
                    </button>
                  )}
                  <button type="button" className={activeOrder?.status === "PENDING" && activeOrder?.paymentMethodString === "CASH" ? "secondary-btn" : "glow-btn"} onClick={() => navigate("/customer/dashboard")}>
                    Ver en Mis pedidos
                  </button>
                  <button type="button" className="secondary-btn" onClick={() => navigate("/restaurants")}>
                    Ver más restaurantes
                  </button>
                  <button type="button" className="secondary-btn" onClick={() => { rememberActiveOrder(null); setOrderSuccess(false); }}>
                    Hacer otro pedido
                  </button>
                </div>
              </div>
            ) : activeOrder?.type === "TAKEOUT" ? (
              /* PARA LLEVAR: sin mesa, sin mesero; se paga y se retira en el local */
              (() => {
                const st = activeOrder?.status;
                const paid = activeOrder?.paymentStatus === "APPROVED" || !!activeOrder?.payphoneTransactionId;
                const canAppend = !paid && activeOrder?.paymentMethodString === "CASH" && ["PENDING", "PREPARING", "READY"].includes(st);
                const text = st === "CANCELLED" ? "El local canceló este pedido. Revisa el motivo en Mis pedidos."
                  : st === "DELIVERED" ? "Gracias por tu compra."
                  : st === "READY" ? "Da tu nombre en el local para retirarlo."
                  : st === "PREPARING" ? "Te avisamos aquí cuando esté listo."
                  : "Te avisamos aquí cuando pase a cocina y cuando esté listo.";
                return (
                  <div className="pc-done pc-takeout-done">
                    <p className="pc-takeout-kicker">Para llevar · Pedido #{activeOrder?.id}</p>
                    <div className="pc-takeout-track">
                      <OrderTracker order={{ ...activeOrder, items: activeOrder.items || [], restaurant: activeOrder.restaurant || restaurant }} />
                    </div>
                    <p style={{ color: "var(--text-secondary)", margin: "0 0 18px" }}>{text}</p>
                    <div className="pc-takeout-total">
                      <span>Total</span>
                      <strong>${Number(activeOrder?.total || 0).toFixed(2)}</strong>
                      <small>{paid ? "Ya está pagado" : activeOrder?.paymentMethodString === "CASH" ? "Pagas en efectivo al retirar" : "Pago por transferencia en revisión"}</small>
                    </div>
                    <div className="pc-takeout-actions">
                      {canAppend && (
                        <button type="button" className="glow-btn" onClick={() => { setAppendToOrderId(activeOrder.id); setOrderType("TAKEOUT"); setOrderSuccess(false); }}>
                          <Plus size={18} aria-hidden="true" /> Agregar platos a este pedido
                        </button>
                      )}
                      <button type="button" className="secondary-btn" onClick={() => navigate("/customer/dashboard")}>
                        Ver en Mis pedidos
                      </button>
                      <button type="button" className="secondary-btn" onClick={() => { rememberActiveOrder(null); setAppendToOrderId(null); setOrderSuccess(false); }}>
                        Hacer otro pedido aparte
                      </button>
                    </div>
                  </div>
                );
              })()
            ) : null
          ) : (
            <div className="pc-menu">
              {restaurant.menuNotice && <p className="pc-notice"><Info size={18} aria-hidden="true" /><span>{restaurant.menuNotice}</span></p>}
              {offer?.until && giftReady && !menuOnly && <p className="pc-notice pc-gift"><Gift size={18} aria-hidden="true" /><span>¡Feliz cumpleaños! Te regalamos {giftName} con tu pedido, hasta el {dayText(offer.until)}. Lo agregas al continuar.</span></p>}
              {/* Atajos a cada categoria de la carta */}
              {sections.length > 1 && (
                <nav className="cat-chips" aria-label="Categorías de la carta" ref={catChipsRef}>
                  {sections.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      data-cat={cat.id}
                      className={activeCatId === cat.id ? "is-active" : undefined}
                      aria-current={activeCatId === cat.id ? "true" : undefined}
                      onClick={() => document.getElementById(`cat-${cat.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}
                    >
                      {cat.name}
                    </button>
                  ))}
                </nav>
              )}
              {sections.map((cat) => (
                <section key={cat.id} id={`cat-${cat.id}`} className="cat-section pc-band" data-reveal>
                  <h2 className="pc-band-title">{cat.name}</h2>
                  {cat.description && <p className="pc-band-desc">{cat.description}</p>}

                  <div className="pc-dishes">
                    {cat.items.map((item) => (
                      <article key={item.id} className={`pc-dish${item.image ? " pc-dish--photo" : ""}${!menuOnly && isBoxDish(item) ? " pc-dish--box" : ""}`}>
                        <div className="pc-dish-text">
                          <div className="box-head">
                          <h3 className="pc-dish-name">{item.name}{item.adultsOnly && <span className="tag-adults">+18</span>}</h3>
                          {item.description && <p className="pc-dish-desc">{item.description}</p>}
                          {readIncluded(item.variants[0]?.options).length > 0 && <p className="pc-dish-desc">{describeChoices(includedChoices(item.variants[0].options))}</p>}
                          {item.sale?.label && <p className="pc-when"><Clock size={16} aria-hidden="true" />{item.sale.label}</p>}
                          </div>

                          {/* Presentaciones y precios: cada una se agrega al pedido */}
                          <div className="pc-dish-prices">
                            {menuOnly ? item.variants.map((v) => (
                              <p key={v.id} className="pc-price">
                                <span>{v.name === "Unidad" ? "Precio" : v.name}{readGroups(v.options, v.id).map((group) => <small key={group.name}>{group.units ? `${group.name}: ${group.max === 1 ? "1 a tu elección" : `hasta ${group.max} a tu elección`}` : `${group.name}: ${group.choices.filter((choice) => !choice.soldOut).map((choice) => choice.name).join(", ")}`}</small>)}</span>
                                <strong>{v.regularPrice && <s>${v.regularPrice.toFixed(2)}</s>} ${v.price.toFixed(2)}{v.plusPrice && <small>Con Plus ${v.plusPrice.toFixed(2)}</small>}</strong>
                              </p>
                            )) : isBoxDish(item) ? (
                              <BoxSizes dish={item.name} sizes={item.variants} closed={item.sale?.open === false} onPick={(v, button) => pickDish(v, item, button)} />
                            ) : item.variants.map((v) => (
                              <button key={v.id} className="price-pill" disabled={!!getSoldOut(v) || item.sale?.open === false} onClick={(e) => pickDish(v, item, e.currentTarget)} aria-label={getSoldOut(v) ? `${item.name} ${v.name}: ${getSoldOut(v)}` : `Agregar ${item.name} ${v.name} al pedido`}>
                                <Plus size={18} strokeWidth={2.5} aria-hidden="true" />
                                <span className="price-pill-name">{getSoldOut(v) ? (v.name === "Unidad" ? getSoldOut(v) : `${v.name}: ${getSoldOut(v)!.toLowerCase()}`) : v.name === "Unidad" ? "Agregar" : v.name}</span>
                                <strong>${v.price.toFixed(2)}</strong>
                                {v.regularPrice && (
                                  <span data-testid="catalog-promo" style={{ fontSize: "0.85rem" }}>
                                    <s style={{ opacity: 0.7 }}>${v.regularPrice.toFixed(2)}</s>{" "}
                                    <span className="pc-promo">{v.forPlus ? "Tu precio Plus" : "Promo"}</span>
                                  </span>
                                )}
                              </button>
                            ))}
                            {menuOnly && item.variants.some((v) => readGroups(v.options, v.id).some((group) => group.choices.some((choice) => choice.picture || choice.description))) && (
                              <button type="button" className="pc-choose" onClick={() => setChoosing({ dishName: item.name, portion: item.variants[item.variants.length - 1], viewOnly: true })}>Ver qué puedes elegir</button>
                            )}
                            {!menuOnly && item.variants.some((v) => v.plusPrice) && (
                              <p className="pc-plus" data-testid="plus-price">
                                Con Plus: {item.variants.filter((v) => v.plusPrice).map((v) => (item.variants.length > 1 ? `${v.name} ` : "") + `$${v.plusPrice!.toFixed(2)}`).join(", ")}
                              </p>
                            )}
                          </div>
                        </div>

                        {item.image && <img className="pc-dish-img" src={pictureUrl(item.image)} alt={item.name} loading="lazy" />}
                      </article>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </main>

        {/* En celular el resumen es la barra de abajo */}
        {!isMobile && !menuOnly && <aside className="mobile-cart-aside pc-aside">{sideSummary}</aside>}
      </div>

      {/* En la mesa no hace falta saber como llegar */}
      {!activeTableId && localInfo}

      {/* FAQs Section - Solo se muestra si el dueño del restaurante configuró preguntas frecuentes */}
      {(() => {
        let parsedFaqs: Array<{ question: string; answer: string }> = [];
        if (restaurant.faqsJson) {
          try {
            const parsed = JSON.parse(restaurant.faqsJson);
            if (Array.isArray(parsed) && parsed.length > 0) {
              parsedFaqs = parsed.filter((f: any) => f && f.question && f.question.trim());
            }
          } catch (e) {
            console.error("Error parsing FAQs JSON", e);
          }
        }
        if (parsedFaqs.length === 0) return null;

        return (
          <div style={{ maxWidth: "1200px", margin: "40px auto 80px auto", padding: "0 20px" }}>
            <h2 style={{ 
              fontSize: "1.8rem", 
              fontWeight: 700,
              color: "var(--text-primary)",
              marginBottom: "25px", 
              borderBottom: "1px solid var(--border-light)", 
              paddingBottom: "12px",
              display: "flex",
              alignItems: "center",
              gap: "10px"
            }}>
              Preguntas Frecuentes
            </h2>
            
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {parsedFaqs.map((faq: any, index: number) => {
                const isOpen = openFaqIndex === index;
                return (
                  <div 
                    key={index} 
                    style={{
                      border: "1px solid var(--border-light)",
                      borderRadius: "var(--radius-md)",
                      backgroundColor: "var(--surface)",
                      overflow: "hidden",
                      transition: "all var(--transition-fast)"
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaqIndex(isOpen ? null : index)}
                      style={{
                        width: "100%",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "20px 25px",
                        background: "none",
                        border: "none",
                        textAlign: "left",
                        cursor: "pointer",
                        fontSize: "1.05rem",
                        fontWeight: 600,
                        color: "var(--text-primary)"
                      }}
                    >
                      <span>{faq.question}</span>
                      <span style={{ 
                        fontSize: "1.3rem", 
                        fontWeight: "400",
                        color: "var(--accent-primary)",
                        transform: isOpen ? "rotate(45deg)" : "none",
                        transition: "transform var(--transition-fast)"
                      }}>
                        ＋
                      </span>
                    </button>
                    
                    {isOpen && (
                      <div style={{
                        padding: "0 25px 20px 25px",
                        fontSize: "0.95rem",
                        lineHeight: "1.6",
                        color: "var(--text-secondary)"
                      }}>
                        {faq.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* Solo menú: llamar al mesero queda siempre a la mano */}
      {menuOnly && isMobile && tableNumber && (
        <div className="pc-table-dock">
          <TableActions canCall={restaurant.waiterCallEnabled !== false} busy={callingWaiter} notice={tableNotice} onAsk={askFromTable} />
        </div>
      )}

      {/* Floating cart button for mobile */}
      {cart.length > 0 && !menuOnly && (
        <div
          className="mobile-show-flex animate-fade-in"
          style={{
            position: "fixed",
            bottom: "20px",
            left: "20px",
            right: "20px",
            zIndex: 90,
            justifyContent: "center",
            display: "none"
          }}
        >
          <button
            type="button"
            onClick={openCheckout}
            className="glow-btn"
            data-cart-target
            style={{
              width: "100%",
              padding: "16px 24px",
              fontSize: "16px",
              boxShadow: "0 10px 25px color-mix(in srgb, var(--brand-red) 30%, transparent)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              borderRadius: "var(--radius-xl)"
            }}
          >
            <span style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <span key={cartCount} className="cart-count anim-pop">{cartCount}</span>
              Ver mi pedido
            </span>
            <strong>${getCartTotal().toFixed(2)}</strong>
          </button>
        </div>
      )}

      {/* Support & Help Center Modal */}
      <SupportModal
        isOpen={supportModalOpen}
        onClose={() => setSupportModalOpen(false)}
        defaultRole="CUSTOMER"
        restaurantName={restaurant.name}
      />

      {reserveOpen && slug && (
        <ReserveTable
          slug={slug}
          restaurantName={restaurant.name}
          defaultName={user?.name || ""}
          defaultPhone={user?.phone || ""}
          onClose={() => setReserveOpen(false)}
        />
      )}
    </div>
  );
};
