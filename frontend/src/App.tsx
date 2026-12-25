import React from "react";
import { BrowserRouter as Router, Routes, Route, Navigate, Link, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { SocketProvider } from "./context/SocketContext";
import { ConnectionBar } from "./components/ConnectionBar";
import { useLive } from "./hooks/useLive";
import { apiRequest } from "./utils/api";
import { PrintingProvider } from "./context/PrintingContext";
import { usePrinting } from "./context/usePrinting";
import { AccountGate } from "./components/AccountGate";
import { WorkWithUs } from "./pages/WorkWithUs";
import { PlanGate } from "./components/PlanGate";
import { PrintBar } from "./components/PrintBar";
import { AppDialogHost, installAppAlert } from "./components/AppDialogs";

installAppAlert();
import { Aggregator } from "./pages/Aggregator";
import { PublicCatalog } from "./pages/PublicCatalog";
import { Auth } from "./pages/Auth";
import { ForgotPassword } from "./pages/ForgotPassword";
import { ResetPassword } from "./pages/ResetPassword";
import { POS } from "./pages/POS";
import { Kitchen } from "./pages/Kitchen";
import { Cash } from "./pages/Cash";
import { Menu } from "./pages/Menu";
import { Reports } from "./pages/Reports";
import { SuperAdmin } from "./pages/SuperAdmin";
import { DeliveryDashboard } from "./pages/DeliveryDashboard";
import { Settings as SettingsPage } from "./pages/Settings";
import { CustomerDashboard } from "./pages/CustomerDashboard";
import { PlusPromo } from "./pages/PlusPromo";
import { PaymentDemo, PaymentReturn } from "./pages/PaymentReturn";
import { PlusSync } from "./components/PlusSync";
import { PushSync } from "./components/PushSync";
import { PushPrompt } from "./components/PushSettings";
import { Devices } from "./pages/Devices";
import { Orders } from "./pages/Orders";
import { TablesPage } from "./pages/TablesPage";
import { Sales } from "./pages/Sales";
import { Reservations } from "./pages/Reservations";
import { KitchenNotificationManager } from "./components/KitchenNotificationManager";
import { SupportPage } from "./pages/SupportPage";
import { Privacy } from "./pages/Privacy";
import { CustomerLocationSetup } from "./pages/CustomerLocationSetup";
import { Home } from "./pages/Home";
import { ForRestaurants } from "./pages/ForRestaurants";
import { ForDrivers } from "./pages/ForDrivers";
import { MobileTableLabels } from "./components/MobileTableLabels";
import { PlaceButton } from "./components/site/PlaceBar";
import { CustomerTabBar } from "./components/CustomerTabBar";
import { RateReminder } from "./components/RateReminder";
import { CustomerOrderAlerts } from "./components/CustomerOrderAlerts";
import { ArrowLeft, ShoppingBag, ChefHat, Wallet, Settings, TrendingUp, LogOut, Shield, Truck, BookOpen, Menu as MenuIcon, Utensils, ClipboardList, Receipt, User, HelpCircle, CalendarDays, Bell } from "lucide-react";
import "./styles/polish.css"; // Pulido final: va despues de los estilos de cada pagina
import "./styles/modern.css"; // Paneles modernos: menu, segmentos, tarjetas
import "./styles/theme.css"; // Modo claro y oscuro: va al final
import { canShop, isShopPath, SHOPPERS, workPlace } from "./utils/shopper";
import { canEnter, runsLocal } from "./utils/roles";
import { BranchSwitcher } from "./components/BranchSwitcher";
import { useBranches } from "./hooks/useBranches";
import { useThemeSync } from "./utils/theme";
import { APP, IS_APP } from "./platform/app";
import { DeleteAccount } from "./pages/DeleteAccount";
import { metaForPath, setPageMeta } from "./utils/seo";

const SociosBridge = IS_APP && APP === "socios" ? React.lazy(() => import("./platform/SociosBridge").then((m) => ({ default: m.SociosBridge }))) : null;
const AppBridge = IS_APP ? React.lazy(() => import("./platform/AppBridge").then((m) => ({ default: m.AppBridge }))) : null;

// Protected Route Guard
interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: string[];
}

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, allowedRoles }) => {
  const { isAuthenticated, user } = useAuth();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && user && !canEnter(user.role, allowedRoles)) {
    return <Navigate to={homeForRole(user.role)} replace />;
  }

  return <>{children}</>;
};

// What the sidebar shows under the name, in the words the staff use
const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: "Administrador GoEats",
  RESTAURANT_OWNER: "Dueño del local",
  ENCARGADO: "Encargado",
  CAJERO: "Caja",
  MOZO: "Mesero",
  PRODUCCION: "Cocina",
  MOTORIZADO: "Motorizado",
  CUSTOMER: "Cliente",
};

const isOwner = (role?: string) => role === "RESTAURANT_OWNER";

const homeForRole = (role?: string) => {
  if (role === "SUPER_ADMIN") return "/admin/restaurants";
  if (role === "PRODUCCION") return "/kitchen";
  if (role === "MOTORIZADO") return "/delivery";
  if (runsLocal(role)) return "/reports";
  if (role === "CAJERO" || role === "MOZO") return "/pos";
  return "/restaurants";
};

// Con la sesion abierta, el login no se muestra (por ejemplo al tocar "atras")
const GuestOnly: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, user } = useAuth();
  // Solo se decide al entrar, para no cortar la redireccion propia del login
  const [alreadyIn] = React.useState(isAuthenticated);
  // Someone who already has an account asks to work with it, instead of creating another one
  const wanted = new URLSearchParams(useLocation().search).get("role");
  if (alreadyIn && user?.role === "CUSTOMER" && (wanted === "driver" || wanted === "restaurant")) return <Navigate to={`/customer/trabajar?como=${wanted}`} replace />;
  if (alreadyIn) return <Navigate to={homeForRole(user?.role)} replace />;
  return <>{children}</>;
};

// The app opens where the work is: the landing page is for whoever does not know GoEats yet
const AppHome: React.FC = () => {
  const { user, isAuthenticated } = useAuth();
  return <Navigate to={isAuthenticated ? homeForRole(user?.role) : APP === "socios" ? "/login" : "/restaurants"} replace />;
};

const SHOP_LINKS = ["/restaurants", "/customer/dashboard", "/customer/profile"];

// The owner who is ordering, outside the panel, still hears the restaurant
const WorkNotices: React.FC = () => {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const inPanel = pathname.startsWith("/customer/") && pathname !== "/customer/location-setup";
  return isOwner(user?.role) && isShopPath(pathname) && !inPanel ? <KitchenNotificationManager onlyNotices /> : null;
};

// Main Layout with Navbar for Auth Users
const AppLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = React.useState(false);
  const location = useLocation();
  const { info: printing, usesTickets } = usePrinting();
  const [pendingCounts, setPendingCounts] = React.useState<{ orders: number; kitchen: number }>({ orders: 0, kitchen: 0 });

  const role = user?.role;
  // The owner and the courier also order: on those pages the panel is the one of a customer
  const shopping = role === "CUSTOMER" || (canShop(role) && isShopPath(location.pathname));
  const work = workPlace(role);
  const owner = isOwner(role);
  const { branches } = useBranches(owner ? user?.id : undefined);
  const seesOrders = runsLocal(role) || role === "CAJERO" || role === "MOZO";
  // Until it is known how the kitchen works, its count is not asked for
  const seesKitchen = !!printing && !usesTickets && (runsLocal(role) || role === "PRODUCCION");

  // Contador de pedidos por atender junto a "Pedidos" y "Cocina KDS"
  // Ajustes has ten entries: the open one must be visible in the menu
  React.useEffect(() => {
    document.querySelectorAll(".pos-sidebar-sublink.active").forEach((link) => link.scrollIntoView({ block: "nearest" }));
  }, [location.pathname, location.search, branches]);

  const loadCounts = React.useCallback(async () => {
    if (!seesOrders && !seesKitchen) return;
    const [ordersRes, kitchenRes] = await Promise.all([
      seesOrders ? apiRequest("/orders?active=1").catch(() => null) : null,
      seesKitchen ? apiRequest("/kitchen/pending").catch(() => null) : null,
    ]);
    setPendingCounts((prev) => ({
      orders: ordersRes?.orders
        ? ordersRes.orders.filter((o: any) => o.status === "PENDING" || o.status === "PREPARING").length
        : prev.orders,
      kitchen: kitchenRes?.items
        ? new Set(
            kitchenRes.items
              .filter((i: any) => i.status === "PENDING" || i.status === "PREPARING")
              .map((i: any) => i.order?.id)
          ).size
        : prev.kitchen,
    }));
  }, [seesOrders, seesKitchen]);

  React.useEffect(() => {
    const timer = setTimeout(loadCounts, 0);
    return () => clearTimeout(timer);
  }, [loadCounts]);
  useLive({ topics: ["orders"], events: ["new-order", "order-status-updated", "order-cancelled", "kitchen-item-status-updated"], enabled: seesOrders || seesKitchen }, loadCounts);

  if (!user) return <>{children}</>;

  const badgeFor = (to: string) => (to === "/orders" ? pendingCounts.orders : to === "/kitchen" ? pendingCounts.kitchen : 0);

  const links = [
    {
      to: "/reports",
      label: "Reportes",
      icon: TrendingUp,
      visible: runsLocal(user.role),
    },
    {
      to: "/pos",
      label: "Vender",
      icon: ShoppingBag,
      visible: user.role === "CAJERO" || user.role === "MOZO",
    },
    {
      to: "/orders",
      label: "Pedidos",
      icon: ClipboardList,
      visible: runsLocal(user.role) || user.role === "CAJERO" || user.role === "MOZO",
    },
    {
      to: "/tables",
      label: "Mesas",
      icon: Utensils,
      visible: runsLocal(user.role) || user.role === "CAJERO" || user.role === "MOZO",
    },
    {
      to: "/reservations",
      label: "Reservas",
      icon: CalendarDays,
      visible: runsLocal(user.role) || user.role === "CAJERO" || user.role === "MOZO",
    },
    {
      to: "/kitchen",
      label: "Cocina",
      icon: ChefHat,
      visible: user.role === "PRODUCCION" || (runsLocal(user.role) && !usesTickets),
    },
    {
      to: "/cash",
      label: "Caja",
      icon: Wallet,
      visible: runsLocal(user.role) || user.role === "CAJERO",
    },
    {
      to: "/sales",
      label: "Ventas",
      icon: Receipt,
      visible: runsLocal(user.role) || user.role === "CAJERO",
    },
    {
      to: "/menu",
      label: "Menú (Carta)",
      icon: BookOpen,
      visible: runsLocal(user.role),
    },
    {
      to: "/settings",
      label: "Ajustes",
      icon: Settings,
      visible: runsLocal(user.role),
      subLinks: [
        { to: "/settings?tab=general", label: "Mi local" },
        { to: "/settings?tab=ubicacion", label: "Ubicación y horario" },
        { to: "/settings?tab=atencion", label: "Atención" },
        { to: "/settings?tab=cocina", label: "Cocina" },
        { to: "/settings?tab=payments", label: "Cobros" },
        { to: "/settings?tab=tables", label: "Mesas y QR" },
        { to: "/settings?tab=personal", label: "Personal" },
        { to: "/settings?tab=cajas", label: "Cajas" },
        { to: "/settings?tab=facturacion", label: "Facturación" },
        { to: "/settings?tab=clientes", label: "Clientes" },
        { to: "/settings?tab=inventario", label: "Inventario" },
        ...(owner ? [{ to: "/settings?tab=sucursales", label: "Sucursales" }, { to: "/settings?tab=suscripcion", label: "Suscripción" }] : []),
      ]
    },
    {
      to: "/admin/restaurants",
      label: "Administración",
      icon: Shield,
      visible: user.role === "SUPER_ADMIN",
      subLinks: [
        { to: "/admin/restaurants?tab=home", label: "Inicio" },
        { to: "/admin/restaurants?tab=deliveries", label: "Entregas" },
        { to: "/admin/restaurants?tab=restaurants", label: "Restaurantes" },
        { to: "/admin/restaurants?tab=restaurant_plans", label: "Suscripciones" },
        { to: "/admin/restaurants?tab=wallet", label: "Motorizados" },
        { to: "/admin/restaurants?tab=saas_orders", label: "Pagos" },
        { to: "/admin/restaurants?tab=saas_customers", label: "Clientes" },
        { to: "/admin/restaurants?tab=delivery", label: "Tarifas de envío" },
        { to: "/admin/restaurants?tab=saas_plans", label: "Planes y recargas" },
        { to: "/admin/restaurants?tab=promotions", label: "Promociones" },
        { to: "/admin/restaurants?tab=saas_categories", label: "Categorías" },
        { to: "/admin/restaurants?tab=emails", label: "Correos" },
        { to: "/admin/restaurants?tab=push", label: "Avisos" },
      ]
    },
    {
      to: "/delivery",
      label: "Reparto",
      icon: Truck,
      visible: user.role === "MOTORIZADO",
    },
    {
      to: "/restaurants",
      label: "Restaurantes",
      icon: Utensils,
      visible: shopping,
    },
    {
      to: "/customer/dashboard",
      label: "Mis Pedidos",
      icon: ShoppingBag,
      visible: shopping,
    },
    {
      to: "/customer/profile",
      label: "Mi Perfil",
      icon: User,
      visible: shopping,
    },
    {
      to: "/aparatos",
      label: "Avisos y aparatos",
      icon: Bell,
      visible: true,
    },
    {
      to: "/support",
      label: "Ayuda & Soporte",
      icon: HelpCircle,
      visible: true,
    },
  ];

  const visibleLinks = shopping && work ? links.filter((l) => SHOP_LINKS.includes(l.to)) : links.filter((l) => l.visible);
  const place = (!shopping && user.restaurantName) || "GoEats";

  // Generate initials
  const initials = user.name
    ? user.name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2)
    : "US";

  // Sidebar component to render on desktop and as mobile drawer
  const renderSidebar = (isMobile: boolean = false) => {
    const fullCurrentPath = location.pathname + location.search;
    return (
      <div className={`pos-sidebar ${isMobile ? "open" : "mobile-hide"}`}>
        {/* Logo / Restaurant Name */}
        <div className="pos-sidebar-logo">
          <div className="pos-sidebar-logo-icon">
            <img src="/brand/boca-negra.png" alt="GoEats" width={24} height={24} style={{ objectFit: "contain" }} />
          </div>
          <span className="pos-sidebar-logo-text" title={place}>
            {place}
          </span>
        </div>

        {owner && !shopping && <BranchSwitcher branches={branches} current={user.restaurantId} />}

        {/* Navigation Items */}
        <div className="pos-sidebar-menu">
          {visibleLinks.map(link => {
            const Icon = link.icon;
            const isParentActive = location.pathname === link.to.split("?")[0];
            const isActive = link.to.includes("?") 
              ? fullCurrentPath === link.to
              : location.pathname === link.to && !location.search;
            return (
              <div key={link.to} style={{ display: "flex", flexDirection: "column" }}>
                <Link
                  to={link.to}
                  onClick={() => setMenuOpen(false)}
                  className={`pos-sidebar-link ${isActive ? "active" : ""}`}
                >
                  <Icon size={18} />
                  <span>{link.label}</span>
                  {badgeFor(link.to) > 0 && (
                    <span className="pos-sidebar-badge" title="Pedidos por atender">
                      {badgeFor(link.to) > 99 ? "99+" : badgeFor(link.to)}
                    </span>
                  )}
                </Link>
                
                {/* Submenus if present and parent is active */}
                {link.subLinks && isParentActive && (
                  <div className="pos-sidebar-submenu">
                    {link.subLinks.map(sub => {
                      const isSubActive = fullCurrentPath === sub.to || (sub.to.includes("tab=general") && !location.search.includes("tab=")) || (sub.to.includes("tab=home") && !location.search.includes("tab=")) || (sub.to.includes("tab=restaurants") && location.search === "?tab=approvals");
                      return (
                        <Link
                          key={sub.to}
                          to={sub.to}
                          onClick={() => setMenuOpen(false)}
                          className={`pos-sidebar-sublink ${isSubActive ? "active" : ""}`}
                        >
                          <span className="pos-sidebar-sublink-dot" />
                          <span>{sub.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer Profile & Logout */}
        <div className="pos-sidebar-footer">
          <div className="pos-sidebar-profile">
            <div className="pos-sidebar-avatar">{initials}</div>
            <div className="pos-sidebar-profile-info">
              <span className="pos-sidebar-profile-name" title={user.name}>{user.name}</span>
              <span className="pos-sidebar-profile-role">{ROLE_LABELS[user.role] ?? user.role}</span>
            </div>
          </div>
          {work && canShop(role) && (
            <Link to={shopping ? work.to : "/"} onClick={() => setMenuOpen(false)} className="pos-sidebar-switch">
              {shopping ? <ArrowLeft size={18} aria-hidden="true" /> : <ShoppingBag size={18} aria-hidden="true" />}
              <span>{shopping ? work.label : "Pedir comida"}</span>
            </Link>
          )}
          <button onClick={logout} className="pos-sidebar-logout-btn">
            <LogOut size={16} />
            <span>Salir</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="app-shell" data-panel={shopping ? "customer" : "staff"} style={{ display: "flex", width: "100%", overflow: "hidden", backgroundColor: "var(--bg-primary)" }}>
      <KitchenNotificationManager onlyNotices={shopping} />

      {/* Left Sidebar navigation (Desktop) */}
      {renderSidebar(false)}

      {/* Mobile Drawer (Overlay and Menu Drawer) */}
      {menuOpen && (
        <div className="pos-sidebar-overlay" onClick={() => setMenuOpen(false)} />
      )}
      {menuOpen && renderSidebar(true)}

      {/* Right Column: Mobile Header & Main Page Content */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", position: "relative" }}>
        
        {/* Mobile Header (Hidden on Desktop) */}
        <div
          className="mobile-show-flex app-mobile-header"
          style={{
            height: "56px",
            backgroundColor: "var(--surface)",
            color: "var(--text-primary)",
            borderBottom: "1px solid var(--border-light)",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 14px",
            flexShrink: 0,
            zIndex: 90
          }}
        >
          <button
            onClick={() => setMenuOpen(!menuOpen)}
            style={{
              cursor: "pointer",
              color: "var(--text-primary)",
              padding: "8px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              minWidth: "40px",
              minHeight: "40px"
            }}
            title="Abrir menú"
          >
            <MenuIcon size={22} />
          </button>
          
          <div style={{ display: "flex", alignItems: "center", gap: "8px", maxWidth: "calc(100vw - 120px)", overflow: "hidden" }}>
            <img src="/brand/boca-roja.png" alt="" width={24} height={21} style={{ objectFit: "contain", flexShrink: 0 }} />
            {place !== "GoEats" ? (
              <span style={{
                fontSize: "15px",
                fontFamily: "var(--font-body)",
                fontWeight: 600,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis"
              }}>
                {place}
              </span>
            ) : (
              // Sin local (cliente, motorizado, admin): la palabra del logo, igual que en restaurantes y catalogo
              <span className="brand-wordmark" style={{ fontSize: "18px", fontWeight: 700, lineHeight: 1 }}>GOEATS</span>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "4px", flexShrink: 0 }}>
          {shopping && <PlaceButton />}
          <div
            onClick={() => setMenuOpen(!menuOpen)}
            style={{
              width: "34px",
              height: "34px",
              borderRadius: "50%",
              backgroundColor: "var(--brand-yellow)",
              color: "var(--brand-black)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: 600,
              fontSize: "13px",
              cursor: "pointer",
              flexShrink: 0
            }}
          >
            {initials}
          </div>
          </div>
        </div>

        {/* Barra de arriba en computadora: donde estoy y quien soy (la campanita se ubica aqui por CSS) */}
        {(() => {
          const here = visibleLinks.find(l => location.pathname === l.to.split("?")[0]);
          const sub = here?.subLinks?.find(s => (location.pathname + location.search).replace("tab=approvals", "tab=restaurants") === s.to);
          return (
            <header className="app-topbar mobile-hide">
              <nav className="app-topbar-trail" aria-label="Ubicación">
                <span>{place}</span>
                {here && <><span aria-hidden="true">/</span><strong>{sub?.label ?? here.label}</strong></>}
              </nav>
              <div className="app-topbar-user">
                <span className="app-topbar-date">
                  {new Date().toLocaleDateString("es-EC", { weekday: "long", day: "numeric", month: "long" })}
                </span>
                {shopping && <PlaceButton />}
                <span className="app-topbar-avatar" title={user.name}>{initials}</span>
              </div>
            </header>
          );
        })()}

        {/* Notices above the page (push permission): they push the page down, never cover it */}
        <MobileTableLabels />
        <PrintBar />
        {/* A customer is asked in "Mis pedidos", after the first order */}
        {!shopping && user.role !== "SUPER_ADMIN" && location.pathname !== "/aparatos" && <PushPrompt />}

        {/* Page Content Viewport */}
        {/* La clave por ruta hace que cada pantalla entre suave (styles/anim.css) */}
        <div key={location.pathname} className="app-content route-enter" style={{ flex: 1, overflowY: "auto", position: "relative" }}>
          <PlanGate>{children}</PlanGate>
        </div>
      </div>
    </div>
  );
};

// SEO: titulo, descripcion y canonico de cada pagina; los paneles privados no se indexan
const RouteMeta: React.FC = () => {
  const { pathname } = useLocation();
  React.useEffect(() => {
    const meta = metaForPath(pathname);
    if (meta) setPageMeta(meta);
  }, [pathname]);
  return null;
};

// Aplica el tema claro/oscuro segun la pantalla y la preferencia guardada
const ThemeSync: React.FC = () => {
  const { pathname } = useLocation();
  useThemeSync(pathname);
  return null;
};

function App() {
  return (
    <Router>
      <AuthProvider>
        <SocketProvider>
        <PrintingProvider>
          <ThemeSync />
          <RouteMeta />
          <AppDialogHost />
          <ConnectionBar />
          <CustomerTabBar />
          <AccountGate />
          <RateReminder />
          <CustomerOrderAlerts />
          <WorkNotices />
          <PlusSync />
          <PushSync />
          {AppBridge && <React.Suspense><AppBridge /></React.Suspense>}
          {SociosBridge && <React.Suspense><SociosBridge /></React.Suspense>}
          <Routes>
            {/* Public Routes */}
            <Route path="/" element={IS_APP ? <AppHome /> : <Home />} />
            <Route path="/para-restaurantes" element={<ForRestaurants />} />
            <Route path="/para-motorizados" element={<ForDrivers />} />
            <Route path="/restaurants" element={<Aggregator />} />
            <Route path="/r/:slug" element={<PublicCatalog />} />
            <Route path="/r/:slug/mesa/:tableId" element={<PublicCatalog />} />
            <Route path="/qr/:slug/:tableId" element={<PublicCatalog />} />
            <Route path="/qr/:slug" element={<PublicCatalog />} />
            <Route path="/login" element={<GuestOnly><Auth /></GuestOnly>} />
            <Route path="/recuperar" element={<GuestOnly><ForgotPassword /></GuestOnly>} />
            <Route path="/nueva-contrasena" element={<ResetPassword />} />
            <Route path="/plus" element={<PlusPromo />} />
            <Route path="/pago/payphone" element={<PaymentReturn />} />
            {!IS_APP && <Route path="/pago/demostracion" element={<PaymentDemo />} />}
            <Route path="/support" element={<SupportPage />} />
            <Route path="/privacidad" element={<Privacy />} />
            <Route path="/eliminar-cuenta" element={<DeleteAccount />} />

            {/* Protected POS / Admin Routes */}
            <Route path="/pos" element={
              <ProtectedRoute allowedRoles={["CAJERO", "MOZO"]}>
                <AppLayout>
                  <POS />
                </AppLayout>
              </ProtectedRoute>
            } />
            <Route path="/orders" element={
              <ProtectedRoute allowedRoles={["RESTAURANT_OWNER", "CAJERO", "MOZO"]}>
                <AppLayout>
                  <Orders />
                </AppLayout>
              </ProtectedRoute>
            } />
            <Route path="/tables" element={
              <ProtectedRoute allowedRoles={["RESTAURANT_OWNER", "CAJERO", "MOZO"]}>
                <AppLayout>
                  <TablesPage />
                </AppLayout>
              </ProtectedRoute>
            } />
            <Route path="/kitchen" element={
              <ProtectedRoute allowedRoles={["RESTAURANT_OWNER", "PRODUCCION"]}>
                <AppLayout>
                  <Kitchen />
                </AppLayout>
              </ProtectedRoute>
            } />
            <Route path="/reservations" element={
              <ProtectedRoute allowedRoles={["RESTAURANT_OWNER", "CAJERO", "MOZO"]}>
                <AppLayout>
                  <Reservations />
                </AppLayout>
              </ProtectedRoute>
            } />
            <Route path="/sales" element={
              <ProtectedRoute allowedRoles={["RESTAURANT_OWNER", "CAJERO"]}>
                <AppLayout>
                  <Sales />
                </AppLayout>
              </ProtectedRoute>
            } />
            <Route path="/cash" element={
              <ProtectedRoute allowedRoles={["RESTAURANT_OWNER", "CAJERO"]}>
                <AppLayout>
                  <Cash />
                </AppLayout>
              </ProtectedRoute>
            } />
            <Route path="/menu" element={
              <ProtectedRoute allowedRoles={["RESTAURANT_OWNER"]}>
                <AppLayout>
                  <Menu />
                </AppLayout>
              </ProtectedRoute>
            } />
            <Route path="/settings" element={
              <ProtectedRoute allowedRoles={["RESTAURANT_OWNER"]}>
                <AppLayout>
                  <SettingsPage />
                </AppLayout>
              </ProtectedRoute>
            } />
            <Route path="/reports" element={
              <ProtectedRoute allowedRoles={["RESTAURANT_OWNER"]}>
                <AppLayout>
                  <Reports />
                </AppLayout>
              </ProtectedRoute>
            } />
            <Route path="/admin/restaurants" element={
              <ProtectedRoute allowedRoles={["SUPER_ADMIN"]}>
                <AppLayout>
                  <SuperAdmin />
                </AppLayout>
              </ProtectedRoute>
            } />
            <Route path="/delivery" element={
              <ProtectedRoute allowedRoles={["MOTORIZADO"]}>
                <AppLayout>
                  <DeliveryDashboard />
                </AppLayout>
              </ProtectedRoute>
            } />
            <Route path="/customer/dashboard" element={
              <ProtectedRoute allowedRoles={SHOPPERS}>
                <AppLayout>
                  <CustomerDashboard />
                </AppLayout>
              </ProtectedRoute>
            } />
            <Route path="/customer/location-setup" element={
              <ProtectedRoute allowedRoles={SHOPPERS}>
                <CustomerLocationSetup />
              </ProtectedRoute>
            } />
            <Route path="/customer/profile" element={
              <ProtectedRoute allowedRoles={SHOPPERS}>
                <AppLayout>
                  <CustomerDashboard defaultTab="profile" />
                </AppLayout>
              </ProtectedRoute>
            } />

            <Route path="/customer/trabajar" element={
              <ProtectedRoute allowedRoles={["CUSTOMER"]}>
                <AppLayout>
                  <WorkWithUs />
                </AppLayout>
              </ProtectedRoute>
            } />
            <Route path="/aparatos" element={
              <ProtectedRoute>
                <AppLayout>
                  <Devices />
                </AppLayout>
              </ProtectedRoute>
            } />

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </PrintingProvider>
        </SocketProvider>
      </AuthProvider>
    </Router>
  );
}

export default App;
