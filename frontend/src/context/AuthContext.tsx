import React, { createContext, useCallback, useContext, useState, useEffect, useRef } from "react";
import { SESSION_EXPIRED_EVENT, apiRequest, getBaseApiUrl } from "../utils/api";
import { normalizeFoodPreferences } from "../utils/foodPreferences";
import { IS_APP } from "../platform/app";
import { dropToken, getToken, saveToken } from "../platform/session";
import { canShop, forThisApp } from "../utils/shopper";
import type { Place } from "../utils/workplace";

// Seguridad: la sesion se cierra sola tras 1 hora sin usar la app, y el servidor la vence a las 8 horas
const IDLE_LIMIT_MS = 60 * 60 * 1000;
// La cocina mira la pantalla sin tocarla y el motorizado va manejando: a ellos solo los cierra el servidor
const NO_IDLE_ROLES = ["PRODUCCION", "MOTORIZADO"];
const LAST_ACTIVE_KEY = "goeats_last_active";
// Gustos de comida elegidos en este navegador (con o sin sesion)
const FOOD_PREFS_KEY = "goeats_food_preferences";

function readLocalFoodPrefs(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(FOOD_PREFS_KEY) || "[]");
    return Array.isArray(parsed) ? normalizeFoodPreferences(parsed.filter((v) => typeof v === "string")) : [];
  } catch {
    return [];
  }
}

// Vencimiento y puesto que trae el token (sin verificar firma; eso lo hace el servidor)
function readToken(token: string): { expiresAt: number; role: string } | null {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof payload.exp === "number" ? { expiresAt: payload.exp * 1000, role: String(payload.role) } : null;
  } catch {
    return null;
  }
}

function readLastActive(): number {
  const value = Number(localStorage.getItem(LAST_ACTIVE_KEY));
  return Number.isFinite(value) ? value : 0;
}

function isSessionStale(token: string | null): boolean {
  // The phone belongs to one person: its session renews itself and the server ends it
  if (!token || IS_APP) return false;
  const session = readToken(token);
  if (!session || session.expiresAt <= Date.now()) return true;
  if (NO_IDLE_ROLES.includes(session.role)) return false;
  return Date.now() - readLastActive() > IDLE_LIMIT_MS;
}

function clearStoredSession() {
  dropToken();
  localStorage.removeItem("goeats_user");
  localStorage.removeItem(LAST_ACTIVE_KEY);
  // Los gustos de la cuenta no deben quedar para la siguiente persona del equipo
  localStorage.removeItem(FOOD_PREFS_KEY);
  try {
    Object.keys(sessionStorage)
      .filter((key) => key.startsWith("goeats_cart_") || key.startsWith("goeats_reorder"))
      .forEach((key) => sessionStorage.removeItem(key));
    // El carrito tambien queda guardado en el equipo; al salir no debe verlo la siguiente persona
    Object.keys(localStorage)
      .filter((key) => key.startsWith("goeats_cart_"))
      .forEach((key) => localStorage.removeItem(key));
  } catch {
    // Storage can be blocked; nothing was saved then
  }
}

// Una sesion vieja guardada en el equipo no debe abrirse sola
if (isSessionStale(getToken())) clearStoredSession();

export type Role = "SUPER_ADMIN" | "RESTAURANT_OWNER" | "ENCARGADO" | "CAJERO" | "PRODUCCION" | "MOZO" | "CUSTOMER" | "MOTORIZADO";

export interface User {
  id: number;
  username: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  cedula?: string | null;
  passport?: string | null; // "CO:AB123456"
  billingRuc?: string | null;
  birthDate?: string | null; // "1990-05-21"
  role: Role;
  restaurantId: number | null;
  restaurantName?: string | null;
  restaurantSlug?: string | null;
  home?: Place; // The central, once an owner has worked in a branch
  isPlus?: boolean;
  walletBalance?: number;
  createdAt?: string;
  preferences?: string[];
  deliveryAddress?: string | null;
  deliveryLatitude?: number | null;
  deliveryLongitude?: number | null;
  deliveryFloorApartment?: string | null;
  deliverySecondaryStreet?: string | null;
  deliveryReferences?: string | null;
}

interface AuthContextType {
  token: string | null;
  user: User | null;
  login: (token: string, user: User, refreshToken?: string) => void; // The last one, only in the apps
  logout: () => void;
  updateUser: (updatedFields: Partial<User>) => void;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(getToken);
  // Read the saved session before the first render, so pages never start with an empty user
  const [user, setUser] = useState<User | null>(() => {
    const storedUser = localStorage.getItem("goeats_user");
    if (!storedUser) return null;
    try {
      return forThisApp(JSON.parse(storedUser));
    } catch {
      localStorage.removeItem("goeats_user");
      return null;
    }
  });

  // Any request rejected with 401 closes the session and sends the person to log in again
  useEffect(() => {
    const handleExpired = () => {
      clearStoredSession();
      setToken(null);
      setUser(null);
      if (window.location.pathname !== "/login") {
        const back = window.location.pathname + window.location.search;
        window.location.assign(`/login?expired=1&returnTo=${encodeURIComponent(back)}`);
      }
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, handleExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, handleExpired);
  }, []);

  // Las pestanas del mismo navegador comparten la sesion: si en otra se entra con otra cuenta
  // o se cierra sesion, esta se recarga para no seguir mostrando una cuenta que ya no es la activa
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.storageArea !== localStorage) return;
      // The owner moved to another of their places
      const placeOf = (saved: string | null) => JSON.parse(saved || "null")?.restaurantId;
      if (e.key === "goeats_user" && e.newValue && placeOf(e.oldValue) !== placeOf(e.newValue)) return window.location.reload();
      if (e.key !== null && e.key !== "goeats_token") return;
      if (e.key === "goeats_token" && e.oldValue === e.newValue) return;
      window.location.reload();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Stable functions, so pages that depend on them don't run their effects again on every render
  const login = useCallback((newToken: string, account: User, refreshToken?: string) => {
    const newUser = forThisApp(account);
    saveToken(newToken, refreshToken);
    localStorage.setItem("goeats_user", JSON.stringify(newUser));
    localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()));
    setToken(newToken);
    setUser(newUser);
  }, []);

  const logout = useCallback(() => {
    // Avisa al servidor para que el token ya no sirva; no se espera la respuesta
    const current = getToken();
    if (current) {
      fetch(`${getBaseApiUrl()}/auth/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${current}` },
        keepalive: true,
      }).catch(() => {});
    }
    // On a shared device the next person must not see the previous customer's cart
    clearStoredSession();
    setToken(null);
    setUser(null);
  }, []);

  // Marca actividad y revisa cada minuto si la sesion vencio o quedo sin uso
  useEffect(() => {
    if (!token) return;
    let lastWrite = 0;
    const markActive = () => {
      const now = Date.now();
      if (now - lastWrite < 30000) return;
      lastWrite = now;
      localStorage.setItem(LAST_ACTIVE_KEY, String(now));
    };
    const check = () => {
      if (!isSessionStale(getToken())) return;
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    const events = ["pointerdown", "keydown", "scroll", "touchstart"];
    events.forEach((e) => window.addEventListener(e, markActive, { passive: true }));
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(check, 60000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, markActive));
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [token]);

  const updateUser = useCallback((updatedFields: Partial<User>) => {
    setUser(prev => {
      if (!prev) return null;
      const updated = { ...prev, ...updatedFields };
      localStorage.setItem("goeats_user", JSON.stringify(updated));
      return updated;
    });
  }, []);

  // Si eligio gustos sin sesion y su cuenta aun no tiene, se guardan solos en la cuenta.
  // Si la cuenta ya tiene gustos propios, se respetan y no se pisan.
  const syncedPrefsFor = useRef<number | null>(null);
  useEffect(() => {
    if (!token || !user || !canShop(user.role)) return;
    if (syncedPrefsFor.current === user.id) return;
    syncedPrefsFor.current = user.id;

    if (user.preferences && user.preferences.length > 0) return;
    const localPrefs = readLocalFoodPrefs();
    if (localPrefs.length === 0) return;

    apiRequest("/auth/preferences", {
      method: "POST",
      body: JSON.stringify({ preferences: localPrefs }),
    })
      .then(() => updateUser({ preferences: localPrefs }))
      .catch(() => {
        // Si falla, se intenta otra vez en el proximo inicio de sesion
        syncedPrefsFor.current = null;
      });
  }, [token, user, updateUser]);

  const isAuthenticated = !!token;

  return (
    <AuthContext.Provider value={{ token, user, login, logout, updateUser, isAuthenticated }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
