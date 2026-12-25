// A restaurant suspended for not paying: the owner sees how to pay and the staff, why nothing opens.
// When the payment is approved everything comes back by itself
import React, { useCallback, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { CalendarClock, Lock } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useLive } from "../hooks/useLive";
import { canShop, isShopPath } from "../utils/shopper";
import { apiRequest, PLAN_PAUSED_EVENT } from "../utils/api";
import { describePlan, needsNotice, type PlanState } from "../utils/restaurantPlan";
import { useNow } from "../utils/useNow";
import { PlanTab } from "./settings/PlanTab";
import "../styles/admin.css";
import "../styles/settings.css";

const ALWAYS_OPEN = ["/aparatos", "/support"];

export const PlanGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [paused, setPaused] = useState(false);
  const inRestaurant = !!user?.restaurantId && user.role !== "SUPER_ADMIN" && user.role !== "CUSTOMER";

  const check = useCallback(async () => {
    try {
      setPaused((await apiRequest("/restaurant-plan/status")).paused);
    } catch {
      // Without signal it stays as it was
    }
  }, []);
  useEffect(() => {
    if (!inRestaurant) return;
    const timer = window.setTimeout(check, 0);
    const onPaused = () => setPaused(true);
    window.addEventListener(PLAN_PAUSED_EVENT, onPaused);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(PLAN_PAUSED_EVENT, onPaused);
    };
  }, [inRestaurant, check]);
  useLive({ topics: ["restaurant"], enabled: inRestaurant }, check);

  if (!inRestaurant || !paused || ALWAYS_OPEN.includes(pathname) || (canShop(user.role) && isShopPath(pathname))) return <>{children}</>;
  if (user.role === "RESTAURANT_OWNER") {
    return (
      <div className="adm set" data-testid="plan-paused">
        <header className="adm-head"><div><h1>Activa tu local</h1><p>Paga tu suscripción y tu local vuelve a abrir en GoEats.</p></div></header>
        <PlanTab />
      </div>
    );
  }
  return (
    <div className="adm" data-testid="plan-paused">
      <div className="adm-empty plan-closed" role="status">
        <Lock size={28} aria-hidden="true" />
        <h1>El local está suspendido</h1>
        <p>Avísale al dueño. Cuando pague la suscripción, esta pantalla se abre sola.</p>
      </div>
    </div>
  );
};

// Some days before the end, on the first screen of the owner
export const PlanNotice: React.FC = () => {
  const [plan, setPlan] = useState<PlanState | null>(null);
  const now = useNow();
  const isOwner = useAuth().user?.role === "RESTAURANT_OWNER"; // The subscription is not a matter of a manager
  const load = () => apiRequest("/restaurant-plan/mine").then(setPlan).catch(() => undefined);
  useEffect(() => {
    if (isOwner) load();
  }, [isOwner]);
  useLive({ topics: ["restaurant", "plans"], enabled: isOwner }, load);
  if (!plan || !needsNotice(plan, now)) return null;
  const { title, text, tone } = describePlan(plan, now);
  return (
    <div className={`adm-note${tone === "bad" ? " is-bad" : ""}`} role="status" data-testid="plan-notice">
      <span><CalendarClock size={18} aria-hidden="true" style={{ verticalAlign: "-3px", marginRight: 8 }} />Tu suscripción: {title.toLowerCase()}. {text}</span>
      <Link className="adm-btn" to="/settings?tab=suscripcion">Ver y pagar</Link>
    </div>
  );
};
