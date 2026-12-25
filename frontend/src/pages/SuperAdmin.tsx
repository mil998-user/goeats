import { RestaurantPlansPanel } from "../components/admin/RestaurantPlansPanel";
import { PromotionsPanel } from "../components/admin/PromotionsPanel";
import { PushPanel } from "../components/admin/PushPanel";
import { appAlert, appConfirm, appPrompt } from "../components/AppDialogs";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { DeliveryIncidentsPanel } from "../components/DeliveryIncidentsPanel";
import { UnassignedDeliveries } from "../components/UnassignedDeliveries";
import { StarAverage } from "../components/Stars";
import { AdminHome, type TodoItem } from "../components/admin/AdminHome";
import { AdminModal } from "../components/admin/AdminModal";
import { IdentityModal, type IdentityPerson } from "../components/admin/IdentityModal";
import { placesText } from "../utils/restaurantPlan";
import { identityText } from "../utils/identity";
import { EmailNotificationsTab } from "../components/admin/EmailNotificationsTab";
import { apiRequest } from "../utils/api";
import { useAuth } from "../context/AuthContext";
import { useLive } from "../hooks/useLive";
import { useNow } from "../hooks/useNow";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AlertTriangle, Bell, ChevronDown, ExternalLink, Eye, EyeOff, Plus, Search, Trash2, X } from "lucide-react";
import "../styles/admin.css";

interface Restaurant {
  id: number;
  name: string;
  slug: string;
  logo: string | null;
  address: string | null;
  phone: string | null;
  isActive: boolean;
  qrOrderingEnabled?: boolean;
  status?: "PENDING" | "UNDER_REVIEW" | "APPROVED" | "ACTIVE" | "REJECTED" | "SUSPENDED";
  createdAt: string;
  users: Array<{
    id: number;
    username: string;
    name: string;
    email?: string;
    phone?: string;
    role: string;
    isActive?: boolean;
  }>;
  // A customer who asked to open it: becomes the owner when it is approved
  applicant?: { id: number; username: string; name: string; email?: string; phone?: string } | null;
  // It is a branch: its central, with the owner of both
  parent?: { id: number; name: string; users: Restaurant["users"] } | null;
}

type AdminTab =
  | "home" | "deliveries" | "restaurants" | "approvals" | "wallet" | "saas_orders" | "saas_customers"
  | "delivery" | "saas_plans" | "saas_categories" | "promotions" | "restaurant_plans" | "emails" | "push";

// Title and one line of help for each section
const SECTIONS: Record<AdminTab, [string, string]> = {
  home: ["Inicio", "Lo que necesita tu atención, lo más urgente primero."],
  deliveries: ["Entregas", "Pedidos a domicilio que esperan motorizado, van en camino o tuvieron un problema."],
  restaurants: ["Restaurantes", "Aprueba solicitudes y administra los locales."],
  approvals: ["Restaurantes", "Aprueba solicitudes y administra los locales."],
  wallet: ["Motorizados", "Sus cuentas y su saldo."],
  saas_orders: ["Pagos", "Recargas de motorizados, membresías Plus y suscripciones de locales."],
  saas_customers: ["Clientes", "Busca una cuenta o cambia su membresía Plus."],
  delivery: ["Tarifas de envío", "Cuánto paga el cliente por el envío y qué se descuenta al motorizado."],
  saas_plans: ["Planes y recargas", "Lo que pueden comprar los clientes y los motorizados."],
  restaurant_plans: ["Suscripciones", "Cuánto pagan los restaurantes, la etapa gratis y quién está al día."],
  promotions: ["Promociones", "Cada local ofrece platos en promoción para todos, con mejor precio para clientes Plus."],
  saas_categories: ["Categorías", "Los tipos de comida con los que se buscan los restaurantes."],
  emails: ["Correos", "Los correos que envía GoEats y cómo está la conexión."],
  push: ["Avisos", "Si los avisos al teléfono están saliendo y cuántos aparatos los reciben."],
};

const PAYMENT_TAG: Record<string, [string, string]> = {
  PENDING: ["Por revisar", "is-wait"],
  APPROVED: ["Aprobado", "is-good"],
  CANCELLED: ["Cancelado por el usuario", ""],
  REJECTED: ["Rechazado", "is-bad"],
};

const PAYMENT_TYPE: Record<string, string> = { RECHARGE: "Recarga", RESTAURANT_PLAN: "Suscripción" };
const paymentType = (type: string) => PAYMENT_TYPE[type] ?? "Plus";
const payerOf = (user: { role: string; restaurant?: { name: string } | null }) =>
  user.role === "MOTORIZADO" ? "Motorizado" : user.role === "RESTAURANT_OWNER" ? "Restaurante" : "Cliente";
// An owner pays the subscription for the restaurant, but Plus for themself
const payerName = ({ type, user }: { type: string; user: { name: string; restaurant?: { name: string } | null } }) => (type === "PLUS_SUBSCRIPTION" ? user.name : user.restaurant?.name ?? user.name);

const money = (value: number) => `${value < 0 ? "-" : ""}$${Math.abs(value).toFixed(2)}`;
const shortDate = (value: string) => new Date(value).toLocaleString("es-EC", { dateStyle: "medium", timeStyle: "short" });
const waitText = (minutes: number) =>
  minutes < 60 ? `${minutes} min` : minutes < 1440 ? `${Math.floor(minutes / 60)} h` : `${Math.floor(minutes / 1440)} ${minutes < 2880 ? "día" : "días"}`;

const isWaiting = (r: Restaurant) => r.status === "PENDING" || r.status === "UNDER_REVIEW";
const isRejected = (r: Restaurant) => r.status === "REJECTED" || r.status === "SUSPENDED";
const isApproved = (r: Restaurant) => !isWaiting(r) && !isRejected(r);
const ownerOf = (r: Restaurant): { username: string; name: string; email?: string; phone?: string; isActive?: boolean } | undefined => r.users.find((u) => u.role === "RESTAURANT_OWNER") ?? r.applicant ?? r.parent?.users[0];
const restaurantTag = (r: Restaurant): [string, string] =>
  r.status === "PENDING" ? ["Por aprobar", "is-wait"]
    : r.status === "UNDER_REVIEW" ? ["En revisión", "is-wait"]
    : isRejected(r) ? ["Rechazado", "is-bad"]
    : r.isActive ? ["Activo", "is-good"] : ["Desactivado", ""];

// The server does not say if an inactive driver is new or paused: without money or ratings it is treated as new
const isNewDriver = (d: any) => d.applying || (!d.isActive && !d.ratingCount && !d.walletBalance);

export const SuperAdmin: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Modal State for New Restaurant
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Form fields
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [restaurantName, setRestaurantName] = useState("");
  const [slug, setSlug] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // New tab state
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab") as AdminTab | null;
  const activeTab: AdminTab = tabParam && tabParam in SECTIONS ? tabParam : "home";

  // Restaurant Approval states
  const [restaurantFilter, setRestaurantFilter] = useState<"ALL" | "PENDING" | "APPROVED" | "REJECTED">("ALL");
  const [selectedApproveRestaurant, setSelectedApproveRestaurant] = useState<Restaurant | null>(null);
  const [approvingRestaurant, setApprovingRestaurant] = useState(false);
  const [selectedRejectRestaurant, setSelectedRejectRestaurant] = useState<Restaurant | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectingRestaurant, setRejectingRestaurant] = useState(false);

  const [drivers, setDrivers] = useState<any[]>([]);
  const [identityCases, setIdentityCases] = useState<IdentityPerson[]>([]);
  const [identityOf, setIdentityOf] = useState<IdentityPerson | null>(null);
  const [rates, setRates] = useState<any[]>([]);

  // What is waiting for a decision (Inicio and the bell)
  const [unassigned, setUnassigned] = useState<{ id: number; waitingMinutes: number; restaurant: { name: string } }[]>([]);
  const [onTheWay, setOnTheWay] = useState(0);
  const [showIncidents, setShowIncidents] = useState(false);
  const [incidents, setIncidents] = useState<{ id: number; heldAmount: number }[]>([]);
  const [attentionLoading, setAttentionLoading] = useState(true);
  const [attentionFailed, setAttentionFailed] = useState(false);

  // Recharge modal states
  const [showRechargeModal, setShowRechargeModal] = useState(false);
  const [selectedDriver, setSelectedDriver] = useState<any | null>(null);
  const [rechargeAmount, setRechargeAmount] = useState("");
  const [rechargeDescription, setRechargeDescription] = useState("");
  const [recharging, setRecharging] = useState(false);

  // Rate config form states
  const [rateOpen, setRateOpen] = useState(false);
  const [selectedRate, setSelectedRate] = useState<any | null>(null);
  const [rateName, setRateName] = useState("");
  const [rateBasePrice, setRateBasePrice] = useState("1.00");
  const [ratePricePerKm, setRatePricePerKm] = useState("0.50");
  const [rateCostPerOrder, setRateCostPerOrder] = useState("0.50");
  const [rateIsActive, setRateIsActive] = useState(true);
  const [savingRate, setSavingRate] = useState(false);
  const [ratePlusDriverBonus, setRatePlusDriverBonus] = useState("0.50");
  const [rateRadiusKm, setRateRadiusKm] = useState("5");

  // SaaS States
  const [saasCustomers, setSaasCustomers] = useState<any[]>([]);
  const [customerSearch, setCustomerSearch] = useState("");
  const [customersState, setCustomersState] = useState<"loading" | "ready" | "error">("loading");
  const [customersLimited, setCustomersLimited] = useState(false);
  const [saasOrders, setSaasOrders] = useState<any[]>([]);
  const [selectedReceiptOrder, setSelectedReceiptOrder] = useState<any | null>(null);

  // SaaS Categories States
  const [categories, setCategories] = useState<any[]>([]);
  const [loadingCategories, setLoadingCategories] = useState(false);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<any | null>(null);
  const [categoryName, setCategoryName] = useState("");
  const [categoryDesc, setCategoryDesc] = useState("");

  const [newSubcategoryNames, setNewSubcategoryNames] = useState<{ [catId: number]: string }>({});
  const [editingSubcategory, setEditingSubcategory] = useState<any | null>(null);
  const [editingSubcategoryName, setEditingSubcategoryName] = useState("");

  // SaaS Plans States
  const [plans, setPlans] = useState<any[]>([]);
  const [loadingPlans, setLoadingPlans] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<any | null>(null);
  const [planName, setPlanName] = useState("");
  const [planType, setPlanType] = useState("PLUS_SUBSCRIPTION");
  const [planAmount, setPlanAmount] = useState("");
  const [planPeriod, setPlanPeriod] = useState("");
  const [planDiscount, setPlanDiscount] = useState("");
  const [planDescription, setPlanDescription] = useState("");
  const [savingPlan, setSavingPlan] = useState(false);

  const loadCategories = async () => {
    setLoadingCategories(true);
    try {
      const res = await apiRequest("/saas-categories");
      if (res.success) {
        setCategories(res.categories || []);
      }
    } catch (err) {
      console.error("Error loading categories", err);
    } finally {
      setLoadingCategories(false);
    }
  };

  const openCategory = (category: any | null) => {
    setEditingCategory(category);
    setCategoryName(category?.name ?? "");
    setCategoryDesc(category?.description ?? "");
    setCategoryOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!categoryName.trim()) return;
    try {
      await apiRequest(editingCategory ? `/saas-categories/${editingCategory.id}` : "/saas-categories", {
        method: editingCategory ? "PUT" : "POST",
        body: JSON.stringify({ name: categoryName, description: categoryDesc })
      });
      setCategoryOpen(false);
      loadCategories();
    } catch (err: any) {
      alert(err.message || "No se pudo guardar la categoría");
    }
  };

  const handleDeleteCategory = async (id: number) => {
    if (!(await appConfirm("¿Eliminar esta categoría? También se eliminan sus subcategorías."))) return;
    try {
      const res = await apiRequest(`/saas-categories/${id}`, { method: "DELETE" });
      if (res.success) {
        loadCategories();
      }
    } catch (err: any) {
      alert(err.message || "Error al eliminar categoría");
    }
  };

  const handleCreateSubcategory = async (catId: number) => {
    const subName = newSubcategoryNames[catId];
    if (!subName || !subName.trim()) return;
    try {
      const res = await apiRequest(`/saas-categories/${catId}/subcategories`, {
        method: "POST",
        body: JSON.stringify({ name: subName })
      });
      if (res.success) {
        setNewSubcategoryNames(prev => ({ ...prev, [catId]: "" }));
        loadCategories();
      }
    } catch (err: any) {
      alert(err.message || "Error al crear subcategoría");
    }
  };

  const handleUpdateSubcategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSubcategory || !editingSubcategoryName.trim()) return;
    try {
      const res = await apiRequest(`/saas-categories/subcategories/${editingSubcategory.id}`, {
        method: "PUT",
        body: JSON.stringify({ name: editingSubcategoryName })
      });
      if (res.success) {
        setEditingSubcategory(null);
        setEditingSubcategoryName("");
        loadCategories();
      }
    } catch (err: any) {
      alert(err.message || "Error al actualizar subcategoría");
    }
  };

  const handleDeleteSubcategory = async (subId: number) => {
    if (!(await appConfirm("¿Eliminar esta subcategoría?"))) return;
    try {
      const res = await apiRequest(`/saas-categories/subcategories/${subId}`, { method: "DELETE" });
      if (res.success) {
        loadCategories();
      }
    } catch (err: any) {
      alert(err.message || "Error al eliminar subcategoría");
    }
  };

  const loadPlans = async () => {
    setLoadingPlans(true);
    try {
      const res = await apiRequest("/saas/plans");
      if (res.success) {
        setPlans(res.plans || []);
      }
    } catch (err) {
      console.error("Error loading SaaS plans:", err);
    } finally {
      setLoadingPlans(false);
    }
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planName || !planType || !planAmount || !planDescription) {
      alert("Por favor completa los campos requeridos");
      return;
    }
    setSavingPlan(true);
    try {
      const url = selectedPlan ? `/saas/plans/${selectedPlan.id}` : "/saas/plans";
      const method = selectedPlan ? "PUT" : "POST";
      const res = await apiRequest(url, {
        method,
        body: JSON.stringify({
          name: planName,
          type: planType,
          amount: parseFloat(planAmount),
          period: planType === "PLUS_SUBSCRIPTION" ? planPeriod : null,
          discount: planType === "PLUS_SUBSCRIPTION" ? planDiscount : null,
          description: planDescription
        })
      });
      if (res.success) {
        alert("Plan guardado con éxito.");
        setPlanOpen(false);
        loadPlans();
      }
    } catch (err: any) {
      alert(err.message || "Error al guardar plan");
    } finally {
      setSavingPlan(false);
    }
  };

  const openPlan = (plan: any | null) => {
    setSelectedPlan(plan);
    setPlanName(plan?.name ?? "");
    setPlanType(plan?.type ?? "PLUS_SUBSCRIPTION");
    setPlanAmount(plan ? String(plan.amount) : "");
    setPlanPeriod(plan?.period ?? "");
    setPlanDiscount(plan?.discount ?? "");
    setPlanDescription(plan?.description ?? "");
    setPlanOpen(true);
  };

  const handleDeletePlan = async (id: number) => {
    if (!(await appConfirm("¿Eliminar este plan?"))) return;
    try {
      const res = await apiRequest(`/saas/plans/${id}`, { method: "DELETE" });
      if (res.success) {
        alert("Plan eliminado con éxito.");
        loadPlans();
      }
    } catch (err: any) {
      alert(err.message || "Error al eliminar plan");
    }
  };

  const loadSaasCustomers = async (search = customerSearch) => {
    try {
      const q = search.trim();
      const res = await apiRequest(q ? `/saas/customers?q=${encodeURIComponent(q)}` : "/saas/customers");
      if (res.success) {
        setSaasCustomers(res.customers || []);
        setCustomersLimited(!!res.limited);
        setCustomersState("ready");
      }
    } catch (err) {
      console.error("Error loading customer users:", err);
      setCustomersState("error");
    }
  };

  const [attentionAt, setAttentionAt] = useState(() => Date.now());
  // Everything waiting for a decision. One failure does not hide the rest, and Inicio says it is incomplete.
  const loadAttention = useCallback(async () => {
    const [waiting, progress, reports, driverList, orders, repeated] = await Promise.allSettled([
      apiRequest("/delivery/unassigned"),
      apiRequest("/delivery/in-progress"),
      apiRequest("/delivery/incidents"),
      apiRequest("/delivery/drivers"),
      apiRequest("/saas/orders"),
      apiRequest("/saas/customers?identity=1"),
    ]);
    if (waiting.status === "fulfilled") setUnassigned(waiting.value.orders || []);
    if (progress.status === "fulfilled") setOnTheWay((progress.value.orders || []).length);
    if (reports.status === "fulfilled") setIncidents(reports.value.incidents || []);
    if (driverList.status === "fulfilled") setDrivers(driverList.value.drivers || []);
    if (orders.status === "fulfilled") setSaasOrders(orders.value.orders || []);
    if (repeated.status === "fulfilled") setIdentityCases(repeated.value.customers || []);
    setAttentionFailed([waiting, progress, reports, driverList, orders, repeated].some((r) => r.status === "rejected"));
    setAttentionLoading(false);
    setAttentionAt(Date.now());
  }, []);

  const handleToggleCustomerPlus = async (customerId: number) => {
    try {
      const res = await apiRequest(`/saas/customers/${customerId}/toggle-plus`, {
        method: "POST"
      });
      if (res.success) {
        alert("Estado GoEats Plus actualizado.");
        loadSaasCustomers();
      }
    } catch (err: any) {
      alert(err.message || "Error al actualizar membresía Plus");
    }
  };

  const [deletingCustomerId, setDeletingCustomerId] = useState<number | null>(null);

  const handleDeleteCustomer = async (customerId: number, customerName: string, customerUsername: string) => {
    const confirmMessage = `¿Estás seguro de que deseas eliminar permanentemente al cliente "${customerName}" (@${customerUsername})?\n\nEsta acción borrará la cuenta del cliente de forma irreversible.`;
    if (!(await appConfirm(confirmMessage))) {
      return;
    }

    try {
      setDeletingCustomerId(customerId);
      const res = await apiRequest(`/saas/customers/${customerId}`, {
        method: "DELETE",
      });
      if (res.success) {
        alert(res.message || "Cliente eliminado exitosamente.");
        loadSaasCustomers();
      }
    } catch (err: any) {
      alert("Error al eliminar cliente: " + (err.message || "Ocurrió un error inesperado"));
    } finally {
      setDeletingCustomerId(null);
    }
  };

  const handleApproveSaaSOrder = async (orderId: number) => {
    // Possible double payment or very old request: the admin confirms on purpose
    const warning = saasOrders.find((o) => o.id === orderId)?.warning;
    if (warning && !(await appConfirm(warning, "Aprobar igual"))) return;
    try {
      const res = await apiRequest(`/saas/orders/${orderId}/approve`, {
        method: "POST",
        body: JSON.stringify({ confirmWarning: !!warning }),
      });
      if (res.success) {
        alert("Solicitud aprobada con éxito.");
        setSelectedReceiptOrder(null);
        loadAttention();
      }
    } catch (err: any) {
      alert(err.message || "Error al aprobar pedido");
    }
  };

  const handleRejectSaaSOrder = async (orderId: number) => {
    if (!(await appConfirm("¿Rechazar este pago? No se acredita nada al usuario.", "Rechazar"))) return;
    try {
      const res = await apiRequest(`/saas/orders/${orderId}/reject`, {
        method: "POST"
      });
      if (res.success) {
        alert("Solicitud rechazada con éxito.");
        setSelectedReceiptOrder(null);
        loadAttention();
      }
    } catch (err: any) {
      alert(err.message || "Error al rechazar pedido");
    }
  };

  const loadRates = async () => {
    try {
      const res = await apiRequest("/delivery/rates");
      if (res.success) {
        setRates(res.rates || []);
      }
    } catch (err) {
      console.error("Error loading delivery rates:", err);
    }
  };

  const closeRecharge = () => {
    setShowRechargeModal(false);
    setRechargeAmount("");
    setRechargeDescription("");
  };

  const handleRechargeWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDriver || !rechargeAmount || parseFloat(rechargeAmount) <= 0) {
      alert("Por favor ingresa un monto válido");
      return;
    }
    setRecharging(true);
    try {
      const res = await apiRequest("/delivery/recharge", {
        method: "POST",
        body: JSON.stringify({
          driverId: selectedDriver.id,
          amount: parseFloat(rechargeAmount),
          description: rechargeDescription || undefined
        })
      });
      if (res.success) {
        alert(`Recarga de $${parseFloat(rechargeAmount).toFixed(2)} procesada con éxito.`);
        closeRecharge();
        loadAttention();
      }
    } catch (err: any) {
      alert(err.message || "Error al recargar wallet");
    } finally {
      setRecharging(false);
    }
  };

  const handleSettleBalance = async (driver: any) => {
    if (!driver || driver.walletBalance <= 0) {
      alert("El repartidor no tiene saldo a favor pendiente de liquidar.");
      return;
    }

    const confirmPay = await appConfirm(
      `¿Confirmas que ya realizaste la transferencia bancaria de $${driver.walletBalance.toFixed(2)} a ${driver.name}?\n\nAl confirmar, su saldo a favor se liquidará y quedará en $0.00.`
    );
    if (!confirmPay) return;

    try {
      const res = await apiRequest("/delivery/settle", {
        method: "POST",
        body: JSON.stringify({
          driverId: driver.id,
          note: `Liquidación de corte (Transferido: $${driver.walletBalance.toFixed(2)})`,
        }),
      });

      if (res.success) {
        alert(res.message || "Liquidación procesada correctamente.");
        loadAttention();
      }
    } catch (err: any) {
      alert(err.message || "Error al procesar la liquidación");
    }
  };

  const handleToggleDriverStatus = async (driver: any) => {
    const isApproving = !driver.isActive;
    await setDriverStatus(driver, isApproving);
  };

  // A customer who asked to deliver goes on as a customer, and sees the reason
  const handleRejectDriver = async (driver: any) => {
    const reason = await appPrompt(`¿Por qué no se aprueba a ${driver.name}? Se le envía el motivo.`, { placeholder: "Falta la matrícula", confirmLabel: "Rechazar" });
    if (reason) await setDriverStatus(driver, false, reason.trim());
  };

  const setDriverStatus = async (driver: any, isApproving: boolean, reason?: string) => {
    const confirmAction = !!reason || await appConfirm(
      isApproving
        ? `¿Confirmas que deseas APROBAR y activar al motorizado ${driver.name}?\n\nAl aprobarlo, podrá iniciar sesión y aceptar pedidos de entrega. Se le enviará un correo de confirmación.`
        : `¿Deseas suspender o desactivar al motorizado ${driver.name}?`
    );
    if (!confirmAction) return;

    try {
      const res = await apiRequest(`/delivery/drivers/${driver.id}/toggle-active`, {
        method: "POST",
        body: JSON.stringify({ isActive: isApproving, reason })
      });
      if (res.success) {
        alert(res.message || (isApproving ? "Motorizado aprobado con éxito." : "Estado actualizado."));
        loadAttention();
      }
    } catch (err: any) {
      alert(err.message || "Error al actualizar estado del motorizado");
    }
  };

  const handleSaveRate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rateName) {
      alert("Por favor ingresa un nombre para la tarifa");
      return;
    }
    setSavingRate(true);
    try {
      const res = await apiRequest("/delivery/rates", {
        method: "POST",
        body: JSON.stringify({
          id: selectedRate?.id || undefined,
          name: rateName,
          basePrice: parseFloat(rateBasePrice),
          pricePerKm: parseFloat(ratePricePerKm),
          costPerOrder: parseFloat(rateCostPerOrder),
          plusDriverBonus: parseFloat(ratePlusDriverBonus),
          dispatchRadiusKm: parseFloat(rateRadiusKm),
          isActive: rateIsActive
        })
      });
      if (res.success) {
        alert("Tarifa guardada con éxito.");
        setRateOpen(false);
        loadRates();
      }
    } catch (err: any) {
      alert(err.message || "Error al guardar tarifa");
    } finally {
      setSavingRate(false);
    }
  };

  const openRate = (rate: any | null) => {
    setSelectedRate(rate);
    setRateName(rate?.name ?? "");
    setRateBasePrice(String(rate?.basePrice ?? "1.00"));
    setRatePricePerKm(String(rate?.pricePerKm ?? "0.50"));
    setRateCostPerOrder(String(rate?.costPerOrder ?? "0.50"));
    setRatePlusDriverBonus(String(rate?.plusDriverBonus ?? "0.50"));
    setRateRadiusKm(String(rate?.dispatchRadiusKm ?? 5));
    setRateIsActive(rate?.isActive ?? true);
    setRateOpen(true);
  };

  const loadRestaurants = async () => {
    try {
      const res = await apiRequest("/restaurants");
      setError(null);
      setRestaurants(res.restaurants || []);
    } catch (err: any) {
      setError(err.message || "Error al cargar restaurantes");
    } finally {
      setLoading(false);
    }
  };

  // Live: orders without a driver, balances and payments. The minutes waiting also move on their own.
  useLive({ topics: ["accounts", "orders"], events: ["wallet-changed", "saas-order-changed", "dispatch-alert", "delivery-delayed", "delivery-board-changed"] }, loadAttention);
  useLive({ topics: ["restaurants-list", "accounts"] }, loadRestaurants);
  useLive({ topics: ["accounts"], events: ["saas-order-changed"], enabled: activeTab === "saas_customers" }, () => loadSaasCustomers());
  useLive({ topics: ["categories"], enabled: activeTab === "saas_categories" }, loadCategories);
  useLive({ topics: ["plans"], enabled: activeTab === "saas_plans" }, loadPlans);
  useLive({ topics: ["rates"], enabled: activeTab === "delivery" }, loadRates);
  const now = useNow();

  useEffect(() => {
    if (user?.role !== "SUPER_ADMIN") navigate("/login");
  }, [user, navigate]);

  const isFirstTab = useRef(true);
  useEffect(() => {
    // The pending list is needed on every tab (bell); the rest, only on its own
    if (isFirstTab.current || ["home", "wallet", "saas_orders"].includes(activeTab)) loadAttention();
    if (isFirstTab.current || ["home", "restaurants", "approvals"].includes(activeTab)) loadRestaurants();
    isFirstTab.current = false;
    if (activeTab === "approvals") setRestaurantFilter("PENDING");
    else if (activeTab === "restaurants") setRestaurantFilter("ALL");
    else if (activeTab === "delivery") loadRates();
    else if (activeTab === "saas_customers") loadSaasCustomers();
    else if (activeTab === "saas_categories") loadCategories();
    else if (activeTab === "saas_plans") loadPlans();
  }, [activeTab]);

  const handleSlugChange = (val: string) => {
    const cleaned = val.toLowerCase().replace(/[^a-z0-9-]/g, "");
    setSlug(cleaned);
  };

  // Commission and "order without a waiter" of each restaurant (engineers, 25 nov)
  const saveRestaurantOption = async (restaurant: Restaurant, data: Record<string, unknown>) => {
    try {
      await apiRequest(`/restaurants/${restaurant.id}`, { method: "PUT", body: JSON.stringify(data) });
      setRestaurants((prev) => prev.map((r) => (r.id === restaurant.id ? ({ ...r, ...data } as Restaurant) : r)));
    } catch (err: any) {
      alert(err.message || "No se pudo guardar.");
    }
  };
  const handleToggleActive = async (restaurant: Restaurant) => {
    if (restaurant.isActive && !(await appConfirm(`¿Desactivar ${restaurant.name}? Dejará de aparecer para los clientes hasta que lo actives.`, "Desactivar"))) return;
    try {
      const updatedStatus = !restaurant.isActive;
      await apiRequest(`/restaurants/${restaurant.id}`, {
        method: "PUT",
        body: JSON.stringify({
          name: restaurant.name,
          isActive: updatedStatus
        })
      });

      // Update locally
      setRestaurants(prev =>
        prev.map(r => r.id === restaurant.id ? { ...r, isActive: updatedStatus } : r)
      );
    } catch (err: any) {
      alert(err.message || "Error al actualizar estado del restaurante");
    }
  };

  const handleApproveRestaurant = async (restaurant: Restaurant) => {
    setApprovingRestaurant(true);
    try {
      const res = await apiRequest(`/restaurants/${restaurant.id}/approve`, {
        method: "POST"
      });
      if (res.success) {
        setRestaurants(prev =>
          prev.map(r => r.id === restaurant.id ? {
            ...r,
            status: "APPROVED",
            isActive: true,
            users: r.users.map(u => ({ ...u, isActive: true }))
          } : r)
        );
        setSelectedApproveRestaurant(null);
        alert(res.message || `¡Restaurante "${restaurant.name}" aprobado exitosamente!`);
      }
    } catch (err: any) {
      alert(err.message || "Error al aprobar el restaurante");
    } finally {
      setApprovingRestaurant(false);
    }
  };

  const handleRejectRestaurant = async (restaurant: Restaurant) => {
    setRejectingRestaurant(true);
    try {
      const res = await apiRequest(`/restaurants/${restaurant.id}/reject`, {
        method: "POST",
        body: JSON.stringify({ reason: rejectReason })
      });
      if (res.success) {
        setRestaurants(prev =>
          prev.map(r => r.id === restaurant.id ? {
            ...r,
            status: "REJECTED",
            isActive: false,
            users: r.users.map(u => ({ ...u, isActive: false }))
          } : r)
        );
        setSelectedRejectRestaurant(null);
        setRejectReason("");
        alert(res.message || `Restaurante "${restaurant.name}" rechazado.`);
      }
    } catch (err: any) {
      alert(err.message || "Error al rechazar el restaurante");
    } finally {
      setRejectingRestaurant(false);
    }
  };

  const handleReviewRestaurant = async (restaurant: Restaurant) => {
    try {
      const res = await apiRequest(`/restaurants/${restaurant.id}/review`, {
        method: "POST"
      });
      if (res.success) {
        setRestaurants(prev =>
          prev.map(r => r.id === restaurant.id ? { ...r, status: "UNDER_REVIEW" } : r)
        );
        setSelectedApproveRestaurant(null);
        alert(res.message || `Restaurante "${restaurant.name}" puesto en revisión.`);
      }
    } catch (err: any) {
      alert(err.message || "Error al poner en revisión el restaurante");
    }
  };

  const handleRegisterRestaurant = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setSubmitting(true);

    try {
      await apiRequest("/auth/register-owner", {
        method: "POST",
        body: JSON.stringify({
          username,
          password,
          name,
          email,
          restaurantName,
          slug
        })
      });

      // Reset form
      setName("");
      setEmail("");
      setRestaurantName("");
      setSlug("");
      setUsername("");
      setPassword("");
      setShowModal(false);

      // Reload list
      loadRestaurants();
      alert("¡Restaurante y dueño registrados exitosamente!");
    } catch (err: any) {
      setModalError(err.message || "Error al registrar");
    } finally {
      setSubmitting(false);
    }
  };

  // ---------- What is waiting for a decision ----------
  const pendingPayments = saasOrders.filter((o) => o.status === "PENDING");
  const pendingRecharges = pendingPayments.filter((o) => o.type === "RECHARGE");
  const pendingByUser = new Map<number, number>();
  pendingRecharges.forEach((o) => pendingByUser.set(o.user.id, (pendingByUser.get(o.user.id) || 0) + o.amount));
  const newDrivers = drivers.filter(isNewDriver);
  const waitingRestaurants = restaurants.filter(isWaiting);

  const goTo = (tab: string) => setSearchParams({ tab });
  const openWaiting = () => { setShowIncidents(false); goTo("deliveries"); };
  const oldest = unassigned[0];
  const todo: TodoItem[] = [
    {
      key: "unassigned",
      count: unassigned.length,
      title: unassigned.length === 1 ? "Pedido listo sin motorizado" : "Pedidos listos sin motorizado",
      detail: oldest ? `El que más espera: #${oldest.id} de ${oldest.restaurant.name}, hace ${waitText(oldest.waitingMinutes + Math.max(0, Math.floor((now - attentionAt) / 60000)))}` : "",
      urgent: true,
      onOpen: openWaiting,
    },
    {
      key: "payments",
      count: pendingPayments.length,
      title: pendingPayments.length === 1 ? "Pago por revisar" : "Pagos por revisar",
      detail: `${money(pendingPayments.reduce((sum, o) => sum + o.amount, 0))} en recargas, Plus y suscripciones`,
      onOpen: () => goTo("saas_orders"),
    },
    {
      key: "restaurants",
      count: waitingRestaurants.length,
      title: waitingRestaurants.length === 1 ? "Restaurante por aprobar" : "Restaurantes por aprobar",
      detail: waitingRestaurants.slice(0, 3).map((r) => r.name).join(", ") + (waitingRestaurants.length > 3 ? "…" : ""),
      onOpen: () => goTo("approvals"),
    },
    {
      key: "drivers",
      count: newDrivers.length,
      title: newDrivers.length === 1 ? "Motorizado por aprobar" : "Motorizados por aprobar",
      detail: newDrivers.slice(0, 3).map((d) => d.name).join(", ") + (newDrivers.length > 3 ? "…" : ""),
      onOpen: () => goTo("wallet"),
    },
    {
      key: "identity",
      count: identityCases.length,
      title: identityCases.length === 1 ? "Identificación repetida" : "Identificaciones repetidas",
      detail: identityCases.slice(0, 3).map((p) => p.name).join(", ") + (identityCases.length > 3 ? "…" : ""),
      onOpen: () => goTo("saas_customers"),
    },
    {
      key: "incidents",
      count: incidents.length,
      title: incidents.length === 1 ? "Incidencia de reparto" : "Incidencias de reparto",
      detail: incidents.some((i) => i.heldAmount > 0)
        ? `${incidents.filter((i) => i.heldAmount > 0).length} con el pago del motorizado en espera`
        : "Pedidos que un motorizado pasó, canceló o no pudo entregar",
      onOpen: () => { setShowIncidents(true); goTo("deliveries"); },
    },
  ].filter((item) => item.count > 0);
  const todoTotal = todo.reduce((sum, item) => sum + item.count, 0);

  const filterCounts = {
    ALL: restaurants.length,
    PENDING: waitingRestaurants.length,
    APPROVED: restaurants.filter(isApproved).length,
    REJECTED: restaurants.filter(isRejected).length,
  };
  const filteredRestaurants = restaurants.filter((r) => {
    const s = searchTerm.trim().toLowerCase();
    const matchesSearch = [r.name, r.slug, r.address, ...r.users.flatMap((u) => [u.name, u.email, u.username]), r.applicant?.name, r.applicant?.email, r.applicant?.username, r.parent?.name, ownerOf(r)?.name]
      .some((text) => text?.toLowerCase().includes(s));
    if (!matchesSearch) return false;
    if (restaurantFilter === "PENDING") return isWaiting(r);
    if (restaurantFilter === "APPROVED") return isApproved(r);
    if (restaurantFilter === "REJECTED") return isRejected(r);
    return true;
  });

  const handleReset = async () => {
    const confirmation = await appPrompt(
      "Esto borra todos los pedidos, ventas, facturas, movimientos y turnos de caja. Se conservan los restaurantes, las mesas y los usuarios.\nPara continuar escribe VACIAR.",
      { placeholder: "VACIAR", confirmLabel: "Vaciar" }
    );
    if (confirmation !== "VACIAR") return;
    try {
      const res = await apiRequest("/auth/reset-database", { method: "POST", body: JSON.stringify({ confirm: confirmation }) });
      await appAlert(res.message || "Sistema vaciado.");
      window.location.reload();
    } catch (err: any) {
      alert("No se pudo vaciar: " + err.message);
    }
  };

  const [title, subtitle] = SECTIONS[activeTab] ?? SECTIONS.home;
  const headAction =
    activeTab === "restaurants" || activeTab === "approvals"
      ? { label: "Nuevo restaurante", run: () => setShowModal(true) }
      : activeTab === "delivery"
      ? { label: "Nueva tarifa", run: () => openRate(null) }
      : activeTab === "saas_plans"
      ? { label: "Nuevo plan", run: () => openPlan(null) }
      : activeTab === "saas_categories"
      ? { label: "Nueva categoría", run: () => openCategory(null) }
      : null;

  const sortedOrders = [...pendingPayments, ...saasOrders.filter((o) => o.status !== "PENDING")];

  const planList = (type: string, heading: string, empty: string) => {
    const list = plans.filter((p) => p.type === type);
    return (
      <section className="adm-block">
        <div className="adm-block-head"><h2>{heading}</h2></div>
        {list.length === 0 ? (
          <p className="adm-empty">{loadingPlans ? "Cargando..." : empty}</p>
        ) : (
          <ul className="adm-list">
            {list.map((p) => (
              <li key={p.id} className="adm-row">
                <div className="adm-row-main">
                  <div className="adm-row-name">
                    {p.name}
                    {p.discount && <span className="adm-tag is-wait">{p.discount}</span>}
                  </div>
                  <p className="adm-meta">{p.description}</p>
                </div>
                <div className="adm-money">
                  {money(p.amount)}
                  {type === "PLUS_SUBSCRIPTION" && <small>cada {p.period || "mes"}</small>}
                </div>
                <div className="adm-row-end">
                  <button type="button" className="adm-btn" onClick={() => openPlan(p)}>Editar</button>
                  <button type="button" className="adm-btn is-icon" aria-label={`Eliminar ${p.name}`} title="Eliminar" onClick={() => handleDeletePlan(p.id)}>
                    <Trash2 size={17} aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  };

  return (
    <div className="adm">
      <header className="adm-head">
        <div>
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
        <div className="adm-head-end">
          {headAction && (
            <button type="button" className="adm-btn is-main" onClick={headAction.run}>
              <Plus size={18} aria-hidden="true" /> {headAction.label}
            </button>
          )}
          {activeTab !== "home" && (
            <button
              type="button"
              className="adm-btn is-icon adm-bell"
              onClick={() => goTo("home")}
              aria-label={todoTotal ? `${todoTotal} por atender` : "Nada por atender"}
              title={todoTotal ? `${todoTotal} por atender` : "Nada por atender"}
            >
              <Bell size={18} aria-hidden="true" />
              {todoTotal > 0 && <span className="adm-count">{todoTotal > 99 ? "99+" : todoTotal}</span>}
            </button>
          )}
        </div>
      </header>

      {unassigned.length > 0 && activeTab !== "home" && activeTab !== "deliveries" && (
        <div className="adm-note is-bad" role="alert">
          <span>
            {unassigned.length === 1 ? "Hay 1 pedido listo sin motorizado." : `Hay ${unassigned.length} pedidos listos sin motorizado.`}
          </span>
          <button type="button" className="adm-btn" onClick={openWaiting}>Ver entregas</button>
        </div>
      )}

      {activeTab === "home" && (
        <AdminHome
          todo={todo}
          loading={loading || attentionLoading}
          failed={attentionFailed || !!error}
          onRetry={() => { loadRestaurants(); loadAttention(); }}
          now={[
            { label: "Pedidos en camino", value: String(onTheWay) },
            { label: "Restaurantes activos", value: String(restaurants.filter((r) => r.isActive).length) },
            { label: "Motorizados activos", value: String(drivers.filter((d) => d.isActive).length) },
            { label: "Saldo de motorizados", value: money(drivers.reduce((sum, d) => sum + Math.max(0, d.walletBalance), 0)) },
          ]}
          onReset={import.meta.env.DEV ? handleReset : undefined}
        />
      )}

      {activeTab === "deliveries" && (
        <>
          <div className="adm-chips adm-tools" role="group" aria-label="Qué ver">
            <button type="button" aria-pressed={!showIncidents} onClick={() => setShowIncidents(false)}>Pedidos <b>{unassigned.length + onTheWay}</b></button>
            <button type="button" aria-pressed={showIncidents} onClick={() => setShowIncidents(true)}>Incidencias <b>{incidents.length}</b></button>
          </div>
          {showIncidents ? <DeliveryIncidentsPanel onReviewed={loadAttention} /> : <UnassignedDeliveries />}
        </>
      )}

      {/* ---------- Restaurantes ---------- */}
      {(activeTab === "restaurants" || activeTab === "approvals") && (
        <>
          <div className="adm-tools">
            <label className="adm-search">
              <Search size={18} aria-hidden="true" />
              <input
                type="search"
                className="input-field"
                aria-label="Buscar restaurante"
                placeholder="Nombre, enlace, dueño o correo"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </label>
            <div className="adm-chips" role="group" aria-label="Estado">
              {([["ALL", "Todos"], ["PENDING", "Por aprobar"], ["APPROVED", "Aprobados"], ["REJECTED", "Rechazados"]] as const).map(([key, label]) => (
                <button key={key} type="button" aria-pressed={restaurantFilter === key} onClick={() => setRestaurantFilter(key)}>
                  {label} <b>{filterCounts[key]}</b>
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="adm-note is-bad" role="alert">
              <span>{error}</span>
              <button type="button" className="adm-btn" onClick={loadRestaurants}>Reintentar</button>
            </div>
          )}

          {filteredRestaurants.length === 0 ? (
            !error && (
              <p className="adm-empty">
                {loading
                  ? "Cargando..."
                  : searchTerm
                  ? "Ningún restaurante coincide con la búsqueda."
                  : restaurantFilter === "PENDING"
                  ? "No hay solicitudes por aprobar."
                  : restaurantFilter === "REJECTED"
                  ? "No hay restaurantes rechazados ni suspendidos."
                  : "Todavía no hay restaurantes."}
              </p>
            )
          ) : (
            <ul className="adm-list">
              {filteredRestaurants.map((restaurant) => {
                const owner = ownerOf(restaurant);
                const phone = owner?.phone || restaurant.phone;
                const [tag, tone] = restaurantTag(restaurant);
                return (
                  <li key={restaurant.id} className="adm-row" data-testid={`restaurant-${restaurant.id}`}>
                    {restaurant.logo ? <img className="adm-logo" src={restaurant.logo} alt="" /> : <span className="adm-logo" aria-hidden="true">{restaurant.name[0]?.toUpperCase()}</span>}
                    <div className="adm-row-main">
                      <div className="adm-row-name">
                        {restaurant.name}
                        <span className={`adm-tag ${tone}`}>{tag}</span>
                        {restaurant.parent && <span className="adm-tag">Sucursal de {restaurant.parent.name}</span>}
                        {isApproved(restaurant) && owner?.isActive === false && <span className="adm-tag is-bad">Cuenta del dueño inactiva</span>}
                      </div>
                      <div className="adm-meta">
                        {owner ? <span>{owner.name} (@{owner.username})</span> : <span>Sin dueño asignado</span>}
                        {owner?.email && <a href={`mailto:${owner.email}`}>{owner.email}</a>}
                        {phone && <a href={`tel:${phone}`}>{phone}</a>}
                      </div>
                      <div className="adm-meta">
                        {restaurant.address && <span>{restaurant.address}</span>}
                        <span>Registrado el {new Date(restaurant.createdAt).toLocaleDateString("es-EC", { year: "numeric", month: "short", day: "numeric" })}</span>
                      </div>
                    </div>
                    <div className="adm-row-end">
                      {isWaiting(restaurant) ? (
                        <button type="button" className="adm-btn is-dark" onClick={() => setSelectedApproveRestaurant(restaurant)}>Revisar solicitud</button>
                      ) : isRejected(restaurant) ? (
                        <button type="button" className="adm-btn" onClick={() => setSelectedApproveRestaurant(restaurant)}>Volver a aprobar</button>
                      ) : (
                        <a className="adm-btn" href={`/r/${restaurant.slug}`} target="_blank" rel="noreferrer">
                          Ver carta <ExternalLink size={15} aria-hidden="true" />
                        </a>
                      )}
                    </div>
                    {isApproved(restaurant) && (
                      <details className="adm-more">
                        <summary>Opciones <ChevronDown size={16} aria-hidden="true" /></summary>
                        <div className="adm-more-body">
                          <label className="adm-check" title="Si está apagado, en la mesa el cliente solo ve la carta y pide al mesero">
                            <input
                              type="checkbox"
                              checked={restaurant.qrOrderingEnabled ?? true}
                              onChange={(e) => saveRestaurantOption(restaurant, { qrOrderingEnabled: e.target.checked })}
                            />
                            El cliente pide desde la mesa sin mesero
                          </label>
                          <button type="button" className="adm-btn" onClick={() => handleToggleActive(restaurant)}>
                            {restaurant.isActive ? "Desactivar" : "Activar"}
                          </button>
                          <button type="button" className="adm-btn is-danger" onClick={() => { setSelectedRejectRestaurant(restaurant); setRejectReason(""); }}>
                            Suspender
                          </button>
                        </div>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {/* ---------- Motorizados ---------- */}
      {activeTab === "wallet" && (
        <>
          {pendingRecharges.length > 0 && (
            <div className="adm-note" role="alert">
              <span>
                {pendingRecharges.length === 1 ? "Hay 1 recarga esperando que revises el comprobante." : `Hay ${pendingRecharges.length} recargas esperando que revises el comprobante.`}
              </span>
              <button type="button" className="adm-btn is-dark" onClick={() => goTo("saas_orders")}>Revisar pagos</button>
            </div>
          )}
          {drivers.length === 0 ? (
            <p className="adm-empty">{attentionLoading ? "Cargando..." : attentionFailed ? "No se pudieron cargar los motorizados." : "Todavía no hay motorizados."}</p>
          ) : (
            <ul className="adm-list">
              {[...newDrivers, ...drivers.filter((d) => !isNewDriver(d))].map((driver) => {
                const balance = driver.walletBalance;
                return (
                  <li key={driver.id} className="adm-row" data-testid={`driver-${driver.id}`}>
                    <div className="adm-row-main">
                      <div className="adm-row-name">
                        {driver.name}
                        <span className={`adm-tag ${driver.isActive ? "is-good" : "is-wait"}`}>
                          {driver.isActive ? "Activo" : isNewDriver(driver) ? "Por aprobar" : "En pausa"}
                        </span>
                        {driver.applying && <span className="adm-tag">Ya es cliente</span>}
                        <StarAverage average={driver.ratingAverage ?? null} count={driver.ratingCount ?? 0} />
                      </div>
                      <div className="adm-meta">
                        <span>@{driver.username}</span>
                        <span>{identityText(driver)}</span>
                        {driver.phone ? <a href={`tel:${driver.phone}`}>{driver.phone}</a> : <span>Sin teléfono</span>}
                        {driver.email && <a href={`mailto:${driver.email}`}>{driver.email}</a>}
                      </div>
                      <div className="adm-meta">
                        <span>
                          {driver.vehicleType === "BICI" ? "Bicicleta" : driver.vehicleType === "AUTO" ? "Automóvil" : "Moto"}
                          {driver.vehiclePlate ? `, placa ${driver.vehiclePlate}` : ""}
                        </span>
                        {pendingByUser.has(driver.id) && (
                          <strong>Recarga por revisar: {money(pendingByUser.get(driver.id) || 0)}</strong>
                        )}
                      </div>
                    </div>
                    <div className={`adm-money${balance < 0 ? " is-bad" : ""}`}>
                      {money(balance)}
                      <small>{balance < 0 ? "Debe" : balance > 0 ? "A su favor" : "Sin saldo"}</small>
                      {balance <= -50 && <small className="is-bad">Pausado por deuda</small>}
                      {!!driver.walletDifference && (
                        <small className="is-bad" data-testid="wallet-difference">No coincide con sus movimientos: {money(driver.walletDifference)}</small>
                      )}
                    </div>
                    <div className="adm-row-end">
                      {!driver.isActive && (
                        <button type="button" className="adm-btn is-dark" onClick={() => handleToggleDriverStatus(driver)}>
                          {isNewDriver(driver) ? "Aprobar" : "Activar"}
                        </button>
                      )}
                      {driver.applying && <button type="button" className="adm-btn is-danger" onClick={() => handleRejectDriver(driver)}>Rechazar</button>}
                      {!driver.applying && <button type="button" className="adm-btn" onClick={() => { setSelectedDriver(driver); setShowRechargeModal(true); }}>
                        {balance < 0 ? "Abonar deuda" : "Recargar"}
                      </button>}
                      {balance > 0 && (
                        <button type="button" className="adm-btn" onClick={() => handleSettleBalance(driver)} title="Registrar que ya le transferiste su saldo">
                          Liquidar
                        </button>
                      )}
                      {driver.isActive && (
                        <button type="button" className="adm-btn is-danger" onClick={() => handleToggleDriverStatus(driver)}>Pausar</button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {/* ---------- Pagos ---------- */}
      {activeTab === "saas_orders" && (
        sortedOrders.length === 0 ? (
          <p className="adm-empty">{attentionLoading ? "Cargando..." : attentionFailed ? "No se pudieron cargar los pagos." : "Todavía no hay pagos."}</p>
        ) : (
          <ul className="adm-list">
            {sortedOrders.map((order) => {
              const [tag, tone] = PAYMENT_TAG[order.status] ?? PAYMENT_TAG.REJECTED;
              return (
                <li key={order.id} className="adm-row" data-testid={`payment-${order.id}`}>
                  <div className="adm-row-main">
                    <div className="adm-row-name">
                      {paymentType(order.type)} de {payerName(order)}
                      <span className={`adm-tag ${tone}`}>{tag}</span>
                      {order.warning && order.status === "PENDING" && <span className="adm-tag is-bad"><AlertTriangle size={14} aria-hidden="true" /> Revisa antes de aprobar</span>}
                    </div>
                    <div className="adm-meta">
                      <span>@{order.user.username}</span>
                      <span>{payerOf(order.user)}</span>
                      <span>{order.planName}{order.branches ? `, ${placesText(order.branches).toLowerCase()}` : ""}</span>
                      <span>{order.paymentMethod === "CARD" ? "Tarjeta" : "Transferencia"}</span>
                      <span>{shortDate(order.createdAt)}</span>
                    </div>
                  </div>
                  <div className="adm-money">{money(order.amount)}</div>
                  {order.status === "PENDING" && (
                    <div className="adm-row-end">
                      <button type="button" className="adm-btn is-dark" onClick={() => setSelectedReceiptOrder(order)}>Revisar pago</button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )
      )}

      {/* ---------- Clientes ---------- */}
      {activeTab === "saas_customers" && (
        <>
          {/* Busca en el servidor: la lista muestra como maximo 200 clientes */}
          <form className="adm-tools" onSubmit={(e) => { e.preventDefault(); loadSaasCustomers(customerSearch); }}>
            <label className="adm-search">
              <Search size={18} aria-hidden="true" />
              <input
                type="search"
                className="input-field"
                aria-label="Buscar cliente"
                placeholder="Nombre, usuario, correo, cédula o pasaporte"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                maxLength={60}
              />
            </label>
            <button type="submit" className="adm-btn is-dark">Buscar</button>
          </form>
          {identityCases.map((person) => (
            <div key={person.id} className="adm-note" role="alert">
              <span><strong>{person.name}</strong> (@{person.username}) escribió una identificación que ya está en otra cuenta{person.identityHolder && `, @${person.identityHolder.username}`}.</span>
              <button type="button" className="adm-btn is-dark" onClick={() => setIdentityOf(person)}>Revisar</button>
            </div>
          ))}
          {customersLimited && <p className="adm-note">Se muestran los primeros 200 clientes. Usa el buscador para encontrar a los demás.</p>}
          {saasCustomers.length === 0 ? (
            <p className="adm-empty">{customersState === "loading" ? "Cargando..." : customersState === "error" ? "No se pudieron cargar los clientes." : customerSearch ? "Ningún cliente coincide con la búsqueda." : "Todavía no hay clientes."}</p>
          ) : (
            <ul className="adm-list">
              {saasCustomers.map((customer) => (
                <li key={customer.id} className="adm-row">
                  <div className="adm-row-main">
                    <div className="adm-row-name">
                      {customer.name}
                      {customer.isPlus && <span className="adm-tag is-wait">Plus</span>}
                      {customer.role !== "CUSTOMER" && <span className="adm-tag">{customer.role === "MOTORIZADO" ? "Motorizado" : "Dueño de local"}</span>}
                    </div>
                    <div className="adm-meta">
                      <span>@{customer.username}</span>
                      <span>{identityText(customer)}</span>
                      <span>{customer.email || "Sin correo"}</span>
                    </div>
                  </div>
                  <div className="adm-row-end">
                    <button type="button" className="adm-btn" onClick={() => setIdentityOf(customer)}>Identificación</button>
                    <button type="button" className="adm-btn" onClick={() => handleToggleCustomerPlus(customer.id)}>
                      {customer.isPlus ? "Quitar Plus" : "Dar Plus"}
                    </button>
                    {customer.role === "CUSTOMER" && <button
                      type="button"
                      className="adm-btn is-icon"
                      disabled={deletingCustomerId === customer.id}
                      onClick={() => handleDeleteCustomer(customer.id, customer.name, customer.username)}
                      aria-label={`Eliminar a ${customer.name}`}
                      title="Eliminar cliente"
                    >
                      <Trash2 size={17} aria-hidden="true" />
                    </button>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {/* ---------- Tarifas de envio ---------- */}
      {activeTab === "delivery" && (
        rates.length === 0 ? (
          <p className="adm-empty">Todavía no hay tarifas. Crea la primera para cobrar el envío.</p>
        ) : (
          <ul className="adm-list">
            {rates.map((r) => (
              <li key={r.id} className="adm-row">
                <div className="adm-row-main">
                  <div className="adm-row-name">
                    {r.name}
                    {r.isActive && <span className="adm-tag is-good">En uso</span>}
                  </div>
                  <div className="adm-meta">
                    <span>Envío desde {money(r.basePrice)}</span>
                    <span>{money(r.pricePerKm)} por km</span>
                    <span>Cargo al motorizado: {money(r.costPerOrder)}</span>
                    <span>Pago por pedido Plus: {money(r.plusDriverBonus ?? 0)}</span>
                    <span>Radio: {r.dispatchRadiusKm ?? 5} km</span>
                  </div>
                </div>
                <div className="adm-row-end">
                  <button type="button" className="adm-btn" onClick={() => openRate(r)}>Editar</button>
                </div>
              </li>
            ))}
          </ul>
        )
      )}

      {/* ---------- Planes ---------- */}
      {activeTab === "saas_plans" && (
        <>
          {planList("PLUS_SUBSCRIPTION", "GoEats Plus, para clientes", "Todavía no hay planes Plus.")}
          {planList("RECHARGE", "Recargas, para motorizados", "Todavía no hay tarjetas de recarga.")}
        </>
      )}

      {activeTab === "promotions" && <PromotionsPanel />}
      {activeTab === "restaurant_plans" && <RestaurantPlansPanel />}

      {/* ---------- Categorias ---------- */}
      {activeTab === "saas_categories" && (
        categories.length === 0 ? (
          <p className="adm-empty">{loadingCategories ? "Cargando..." : "Todavía no hay categorías."}</p>
        ) : (
          <ul className="adm-list">
            {categories.map((cat) => (
              <li key={cat.id} className="adm-row">
                <div className="adm-row-main">
                  <div className="adm-row-name">{cat.name}</div>
                  {cat.description && <p className="adm-meta">{cat.description}</p>}
                </div>
                <div className="adm-row-end">
                  <button type="button" className="adm-btn" onClick={() => openCategory(cat)}>Editar</button>
                  <button type="button" className="adm-btn is-icon" aria-label={`Eliminar ${cat.name}`} title="Eliminar" onClick={() => handleDeleteCategory(cat.id)}>
                    <Trash2 size={17} aria-hidden="true" />
                  </button>
                </div>
                <div className="adm-subs">
                  {(cat.subcategories ?? []).map((sub: any) => (
                    <span key={sub.id} className="adm-sub">
                      <button type="button" title="Cambiar el nombre" onClick={() => { setEditingSubcategory(sub); setEditingSubcategoryName(sub.name); }}>{sub.name}</button>
                      <button type="button" aria-label={`Eliminar ${sub.name}`} title="Eliminar" onClick={() => handleDeleteSubcategory(sub.id)}><X size={15} aria-hidden="true" /></button>
                    </span>
                  ))}
                  <form className="adm-sub-new" onSubmit={(e) => { e.preventDefault(); handleCreateSubcategory(cat.id); }}>
                    <input
                      type="text"
                      className="input-field"
                      aria-label={`Nueva subcategoría de ${cat.name}`}
                      placeholder="Nueva subcategoría"
                      value={newSubcategoryNames[cat.id] || ""}
                      onChange={(e) => setNewSubcategoryNames((prev) => ({ ...prev, [cat.id]: e.target.value }))}
                    />
                    <button type="submit" className="adm-btn">Agregar</button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )
      )}

      {activeTab === "emails" && <EmailNotificationsTab />}
      {activeTab === "push" && <PushPanel />}

      {/* ---------- Ventanas ---------- */}
      {showModal && (
        <AdminModal title="Nuevo restaurante" subtitle="Se crea el local y la cuenta de su dueño." onClose={() => setShowModal(false)}>
          {modalError && <p className="adm-note is-bad" role="alert">{modalError}</p>}
          <form onSubmit={handleRegisterRestaurant}>
            <div className="adm-form is-two">
              <label className="adm-field is-wide">
                Nombre del restaurante
                <input type="text" required className="input-field" placeholder="Pizzería La Esquina" value={restaurantName} onChange={(e) => setRestaurantName(e.target.value)} />
              </label>
              <label className="adm-field is-wide">
                Enlace de su carta
                <input type="text" required className="input-field" placeholder="pizzeria-la-esquina" value={slug} onChange={(e) => handleSlugChange(e.target.value)} />
                <small>Letras minúsculas, números y guiones. Quedará en /r/{slug || "enlace"}</small>
              </label>
              <label className="adm-field">
                Nombre del dueño
                <input type="text" required className="input-field" value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <label className="adm-field">
                Correo
                <input type="email" required className="input-field" value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
              <label className="adm-field">
                Usuario para entrar
                <input type="text" required autoComplete="off" className="input-field" value={username} onChange={(e) => setUsername(e.target.value)} />
              </label>
              <div className="adm-field">
                <label htmlFor="ownerPassword">Contraseña</label>
                <div className="adm-pass">
                  <input id="ownerPassword" type={showPassword ? "text" : "password"} required autoComplete="new-password" className="input-field" value={password} onChange={(e) => setPassword(e.target.value)} />
                  <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Ocultar contraseña" : "Ver contraseña"}>
                    {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                  </button>
                </div>
              </div>
            </div>
            <div className="adm-modal-foot">
              <button type="button" className="adm-btn" onClick={() => setShowModal(false)} disabled={submitting}>Cancelar</button>
              <button type="submit" className="adm-btn is-main" disabled={submitting}>{submitting ? "Creando..." : "Crear restaurante"}</button>
            </div>
          </form>
        </AdminModal>
      )}

      {showRechargeModal && selectedDriver && (
        <AdminModal
          title={selectedDriver.walletBalance < 0 ? "Abonar deuda" : "Recargar saldo"}
          subtitle={`${selectedDriver.name}, saldo actual ${money(selectedDriver.walletBalance)}`}
          width={460}
          onClose={closeRecharge}
        >
          <form onSubmit={handleRechargeWallet} className="adm-form">
            {pendingByUser.has(selectedDriver.id) && (
              <p className="adm-note is-bad" role="alert" style={{ margin: 0 }}>
                Tiene una recarga por transferencia de {money(pendingByUser.get(selectedDriver.id) || 0)} esperando revisión. Si este dinero es por esa transferencia, apruébala en Pagos en vez de recargar aquí; si no, se le pagaría dos veces.
              </p>
            )}
            <label className="adm-field">
              Monto en dólares
              <input type="number" step="0.01" min="0.01" required inputMode="decimal" className="input-field" placeholder="10.00" value={rechargeAmount} onChange={(e) => setRechargeAmount(e.target.value)} />
            </label>
            <label className="adm-field">
              Detalle (opcional)
              <input type="text" className="input-field" placeholder="Pagó en efectivo" value={rechargeDescription} onChange={(e) => setRechargeDescription(e.target.value)} />
            </label>
            <div className="adm-modal-foot">
              <button type="button" className="adm-btn" onClick={closeRecharge} disabled={recharging}>Cancelar</button>
              <button type="submit" className="adm-btn is-main" disabled={recharging}>{recharging ? "Guardando..." : "Recargar"}</button>
            </div>
          </form>
        </AdminModal>
      )}

      {selectedReceiptOrder && (
        <AdminModal
          title={`${paymentType(selectedReceiptOrder.type)} de ${money(selectedReceiptOrder.amount)}`}
          subtitle={selectedReceiptOrder.paymentMethod === "CARD" ? "Compara el cobro con tu cuenta de PayPhone Business antes de aprobar." : "Compara el comprobante con tu cuenta del banco antes de aprobar."}
          onClose={() => setSelectedReceiptOrder(null)}
        >
          {selectedReceiptOrder.warning && <p className="adm-note is-bad" role="alert">{selectedReceiptOrder.warning}</p>}
          <dl className="adm-data">
            <dt>{payerOf(selectedReceiptOrder.user)}</dt>
            <dd>{payerName(selectedReceiptOrder)} (@{selectedReceiptOrder.user.username})</dd>
            <dt>Plan</dt>
            <dd>{selectedReceiptOrder.planName}{selectedReceiptOrder.branches ? `, ${placesText(selectedReceiptOrder.branches).toLowerCase()}` : ""}</dd>
            <dt>Pedido el</dt>
            <dd>{shortDate(selectedReceiptOrder.createdAt)}</dd>
          </dl>
          {selectedReceiptOrder.paymentMethod === "CARD" ? null : selectedReceiptOrder.paymentReceipt ? (
            <img className="adm-receipt" src={selectedReceiptOrder.paymentReceipt} alt="Comprobante de la transferencia" />
          ) : (
            <p className="adm-note is-bad">No subió la foto del comprobante.</p>
          )}
          <div className="adm-modal-foot">
            <button type="button" className="adm-btn is-danger" onClick={() => handleRejectSaaSOrder(selectedReceiptOrder.id)}>Rechazar</button>
            <button type="button" className="adm-btn is-main" onClick={() => handleApproveSaaSOrder(selectedReceiptOrder.id)}>
              {selectedReceiptOrder.type === "RECHARGE" ? "Aprobar y acreditar" : `Aprobar ${paymentType(selectedReceiptOrder.type).replace("S", "s")}`}
            </button>
          </div>
        </AdminModal>
      )}

      {identityOf && (
        <IdentityModal
          person={identityOf}
          onClose={() => setIdentityOf(null)}
          onDone={(message) => { setIdentityOf(null); appAlert(message); loadAttention(); loadSaasCustomers(); }}
        />
      )}

      {selectedApproveRestaurant && (() => {
        const restaurant = selectedApproveRestaurant;
        const owner = ownerOf(restaurant);
        return (
          <AdminModal title={restaurant.name} subtitle={isRejected(restaurant) ? "Está rechazado o suspendido." : restaurant.parent ? `Nueva sucursal de ${restaurant.parent.name}.` : "Solicitud para vender en GoEats."} onClose={() => setSelectedApproveRestaurant(null)}>
            <dl className="adm-data">
              <dt>Enlace</dt><dd>/r/{restaurant.slug}</dd>
              <dt>Dirección</dt><dd>{restaurant.address || "No la escribió"}</dd>
              <dt>Teléfono</dt><dd>{restaurant.phone || owner?.phone || "No lo escribió"}</dd>
              <dt>Dueño</dt><dd>{owner ? `${owner.name} (@${owner.username})` : "Sin dueño asignado"}</dd>
              <dt>Correo</dt><dd>{owner?.email || "Sin correo"}</dd>
            </dl>
            <p className="adm-note">
              {restaurant.applicant ? "Ya es cliente de GoEats: al aprobarlo, su misma cuenta pasa a ser la del dueño." : restaurant.parent ? "Tiene el menú de su central. Al aprobarla aparece para los clientes." : "Al aprobarlo, el local aparece para los clientes y el dueño ya puede entrar."}{owner?.email ? " Le avisamos por correo." : ""}
            </p>
            <div className="adm-modal-foot">
              {!isRejected(restaurant) && (
                <button
                  type="button"
                  className="adm-btn is-danger"
                  disabled={approvingRestaurant}
                  onClick={() => { setSelectedApproveRestaurant(null); setSelectedRejectRestaurant(restaurant); setRejectReason(""); }}
                >
                  Rechazar
                </button>
              )}
              {restaurant.status === "PENDING" && (
                <button type="button" className="adm-btn" disabled={approvingRestaurant} onClick={() => handleReviewRestaurant(restaurant)}>Dejar en revisión</button>
              )}
              <button type="button" className="adm-btn is-main" disabled={approvingRestaurant} onClick={() => handleApproveRestaurant(restaurant)}>
                {approvingRestaurant ? "Aprobando..." : restaurant.parent ? "Aprobar sucursal" : "Aprobar restaurante"}
              </button>
            </div>
          </AdminModal>
        );
      })()}

      {selectedRejectRestaurant && (
        <AdminModal
          title={`${isApproved(selectedRejectRestaurant) ? "Suspender" : "Rechazar"} ${selectedRejectRestaurant.name}`}
          subtitle={selectedRejectRestaurant.applicant ? "La persona sigue como cliente y puede enviar otra solicitud." : selectedRejectRestaurant.parent ? "Deja de aparecer para los clientes. Su dueño sigue trabajando en la central." : "Deja de aparecer para los clientes y su dueño no podrá entrar."}
          onClose={() => { setSelectedRejectRestaurant(null); setRejectReason(""); }}
        >
          <label className="adm-field">
            Motivo
            <textarea rows={4} className="input-field" placeholder="Faltan los datos del RUC" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
            <small>Se le envía al dueño por correo. Escribe al menos 5 letras.</small>
          </label>
          <div className="adm-modal-foot">
            <button type="button" className="adm-btn" disabled={rejectingRestaurant} onClick={() => { setSelectedRejectRestaurant(null); setRejectReason(""); }}>Cancelar</button>
            <button type="button" className="adm-btn is-main" disabled={rejectingRestaurant || rejectReason.trim().length < 5} onClick={() => handleRejectRestaurant(selectedRejectRestaurant)}>
              {rejectingRestaurant ? "Guardando..." : isApproved(selectedRejectRestaurant) ? "Suspender" : "Rechazar solicitud"}
            </button>
          </div>
        </AdminModal>
      )}

      {rateOpen && (
        <AdminModal title={selectedRate ? "Editar tarifa" : "Nueva tarifa"} subtitle="El envío lo paga el cliente al motorizado." width={600} onClose={() => setRateOpen(false)}>
          <form onSubmit={handleSaveRate}>
            <div className="adm-form is-two">
              <label className="adm-field is-wide">
                Nombre
                <input type="text" required className="input-field" placeholder="Tarifa normal" value={rateName} onChange={(e) => setRateName(e.target.value)} />
              </label>
              <label className="adm-field">
                Precio base del envío ($)
                <input type="number" step="0.01" min="0" required className="input-field" value={rateBasePrice} onChange={(e) => setRateBasePrice(e.target.value)} />
              </label>
              <label className="adm-field">
                Precio por kilómetro ($)
                <input type="number" step="0.01" min="0" required className="input-field" value={ratePricePerKm} onChange={(e) => setRatePricePerKm(e.target.value)} />
              </label>
              <label className="adm-field">
                Cargo al motorizado por pedido ($)
                <input type="number" step="0.01" min="0" required className="input-field" value={rateCostPerOrder} onChange={(e) => setRateCostPerOrder(e.target.value)} />
                <small>Se descuenta de su saldo al tomar un pedido. Sin saldo suficiente no puede tomarlo.</small>
              </label>
              <label className="adm-field">
                Pago al motorizado por pedido Plus ($)
                <input type="number" step="0.01" min="0" required className="input-field" value={ratePlusDriverBonus} onChange={(e) => setRatePlusDriverBonus(e.target.value)} />
                <small>Bono que GoEats le paga por entregar a un cliente Plus.</small>
              </label>
              <label className="adm-field is-wide">
                Radio de motorizados cercanos (km)
                <input type="number" step="0.5" min="0.5" max="50" required className="input-field" value={rateRadiusKm} onChange={(e) => setRateRadiusKm(e.target.value)} />
                <small>El pedido listo se ofrece 1 minuto a los que están dentro del radio. Después lo ven todos y, si nadie lo toma, te llega un aviso.</small>
              </label>
              <label className="adm-check is-wide">
                <input type="checkbox" checked={rateIsActive} onChange={(e) => setRateIsActive(e.target.checked)} />
                Usar esta tarifa desde ahora
              </label>
            </div>
            <div className="adm-modal-foot">
              <button type="button" className="adm-btn" onClick={() => setRateOpen(false)} disabled={savingRate}>Cancelar</button>
              <button type="submit" className="adm-btn is-main" disabled={savingRate}>{savingRate ? "Guardando..." : "Guardar tarifa"}</button>
            </div>
          </form>
        </AdminModal>
      )}

      {planOpen && (
        <AdminModal title={selectedPlan ? "Editar plan" : "Nuevo plan"} onClose={() => setPlanOpen(false)}>
          <form onSubmit={handleSavePlan}>
            <div className="adm-form is-two">
              <label className="adm-field is-wide">
                Para quién es
                <select
                  className="input-field"
                  value={planType}
                  onChange={(e) => {
                    setPlanType(e.target.value);
                    if (e.target.value === "RECHARGE") {
                      setPlanPeriod("");
                      setPlanDiscount("");
                    }
                  }}
                >
                  <option value="PLUS_SUBSCRIPTION">Clientes: GoEats Plus</option>
                  <option value="RECHARGE">Motorizados: recarga de saldo</option>
                </select>
              </label>
              <label className="adm-field">
                Nombre
                <input type="text" required className="input-field" placeholder={planType === "RECHARGE" ? "Recarga de $10" : "Plus mensual"} value={planName} onChange={(e) => setPlanName(e.target.value)} />
              </label>
              <label className="adm-field">
                Precio ($)
                <input type="number" step="0.01" min="0" required className="input-field" placeholder="4.99" value={planAmount} onChange={(e) => setPlanAmount(e.target.value)} />
              </label>
              {planType === "PLUS_SUBSCRIPTION" && (
                <>
                  <label className="adm-field">
                    Cada cuánto se paga
                    <input type="text" className="input-field" placeholder="mes, 6 meses, año" value={planPeriod} onChange={(e) => setPlanPeriod(e.target.value)} />
                  </label>
                  <label className="adm-field">
                    Etiqueta (opcional)
                    <input type="text" className="input-field" placeholder="Ahorra 15%" value={planDiscount} onChange={(e) => setPlanDiscount(e.target.value)} />
                  </label>
                </>
              )}
              <label className="adm-field is-wide">
                Descripción
                <textarea required rows={3} className="input-field" placeholder="Qué incluye" value={planDescription} onChange={(e) => setPlanDescription(e.target.value)} />
              </label>
            </div>
            <div className="adm-modal-foot">
              <button type="button" className="adm-btn" onClick={() => setPlanOpen(false)} disabled={savingPlan}>Cancelar</button>
              <button type="submit" className="adm-btn is-main" disabled={savingPlan}>{savingPlan ? "Guardando..." : "Guardar plan"}</button>
            </div>
          </form>
        </AdminModal>
      )}

      {categoryOpen && (
        <AdminModal title={editingCategory ? "Editar categoría" : "Nueva categoría"} width={460} onClose={() => setCategoryOpen(false)}>
          <form onSubmit={handleSaveCategory} className="adm-form">
            <label className="adm-field">
              Nombre
              <input type="text" required className="input-field" placeholder="Comida rápida" value={categoryName} onChange={(e) => setCategoryName(e.target.value)} />
            </label>
            <label className="adm-field">
              Descripción (opcional)
              <textarea rows={3} className="input-field" value={categoryDesc} onChange={(e) => setCategoryDesc(e.target.value)} />
            </label>
            <div className="adm-modal-foot">
              <button type="button" className="adm-btn" onClick={() => setCategoryOpen(false)}>Cancelar</button>
              <button type="submit" className="adm-btn is-main">Guardar categoría</button>
            </div>
          </form>
        </AdminModal>
      )}

      {editingSubcategory && (
        <AdminModal title="Cambiar el nombre" subtitle={`Subcategoría ${editingSubcategory.name}`} width={420} onClose={() => setEditingSubcategory(null)}>
          <form onSubmit={handleUpdateSubcategory} className="adm-form">
            <label className="adm-field">
              Nombre
              <input type="text" required className="input-field" value={editingSubcategoryName} onChange={(e) => setEditingSubcategoryName(e.target.value)} />
            </label>
            <div className="adm-modal-foot">
              <button type="button" className="adm-btn" onClick={() => setEditingSubcategory(null)}>Cancelar</button>
              <button type="submit" className="adm-btn is-main">Guardar</button>
            </div>
          </form>
        </AdminModal>
      )}
    </div>
  );
};
