import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Bike,
  Car,
  Check,
  Mail,
  MapPin,
  Phone,
  ShoppingBag,
  Store,
  User as UserIcon,
  Link as LinkIcon,
} from "lucide-react";
import { AuthShell } from "../components/auth/AuthShell";
import { Field, PasswordField } from "../components/auth/AuthField";
import { useAuth, type User } from "../context/AuthContext";
import { canShop, forThisApp } from "../utils/shopper";
import { apiRequest, getBaseApiUrl } from "../utils/api";
import { APP, APP_NAME, IS_APP, STORE_LINK } from "../platform/app";
import { roleProblem, type AppId } from "../platform/rules";
import { thisDevice } from "../platform/session";
import { IdentityFields } from "../components/auth/IdentityFields";
import { EMPTY_IDENTITY, getIdentityError, identityPayload, identityParts } from "../utils/identity";
import { PlaceFields } from "../components/checkout/PlaceFields";
import { getDevicePlace } from "../hooks/usePlace";
import { EMPTY_PLACE, getPlaceError, placeLabel, placePayload } from "../utils/addresses";
import { slugFrom } from "../utils/slug";
import {
  getEmailError,
  getNameError,
  getPasswordError,
  getPhoneError,
  getUsernameError,
} from "../utils/accountValidation";

declare global {
  interface Window {
    google?: any;
    FB?: any;
  }
}

// Only pages of this site, so a link can't send someone elsewhere after logging in
function getSafeReturnTo() {
  const params = new URLSearchParams(window.location.search);
  const returnTo = params.get("returnTo");
  if (returnTo === "/eliminar-cuenta") return returnTo;
  if (!params.get("expired") || !returnTo) return null;
  if (!returnTo.startsWith("/") || returnTo.startsWith("//") || returnTo.startsWith("/\\") || returnTo.startsWith("/login")) {
    return null;
  }
  return returnTo;
}

// A customer who logs in from a restaurant page goes back to it (and to the cart kept there)
function getRestaurantReturnTo() {
  const returnTo = new URLSearchParams(window.location.search).get("returnTo");
  return returnTo && /^\/r\/[a-z0-9-]+(\/mesa\/\d+)?(\?paso=entrega)?$/.test(returnTo) ? returnTo : null;
}

// A customer without an address sets it first, keeping the restaurant to go back to afterwards
function getLocationSetupPath() {
  const restaurantPath = getRestaurantReturnTo();
  // The delivery step of the order already asks for the address, and at a table there is no delivery
  if (restaurantPath?.endsWith("?paso=entrega") || restaurantPath?.includes("/mesa/")) return restaurantPath;
  return restaurantPath ? `/customer/location-setup?returnTo=${encodeURIComponent(restaurantPath)}` : "/customer/location-setup";
}

// They came to buy Plus: back to its plans
function getPlusReturnTo() {
  const returnTo = new URLSearchParams(window.location.search).get("returnTo");
  return returnTo === "/plus#pricing-plans" ? returnTo : null;
}

// Where a customer lands: back to the Plus plans when they came to buy one, else to order
function getCustomerHome(deliveryAddress?: string | null) {
  const plus = getPlusReturnTo();
  if (plus) return plus;
  return deliveryAddress ? getRestaurantReturnTo() || "/restaurants" : getLocationSetupPath();
}

// Each role lands on its own panel after logging in. The owner and the courier who came to order go on ordering
function getHomeForRole(account: User) {
  const user = forThisApp(account);
  const ordering = getRestaurantReturnTo() || getPlusReturnTo();
  if (ordering && user.role !== "CUSTOMER" && canShop(user.role)) return ordering;
  switch (user.role) {
    case "SUPER_ADMIN":
      return "/admin/restaurants";
    case "PRODUCCION":
      return "/kitchen";
    case "MOTORIZADO":
      return "/delivery";
    case "CUSTOMER":
      return getCustomerHome(user.deliveryAddress);
    case "RESTAURANT_OWNER":
    case "ENCARGADO":
      return "/reports";
    default:
      return "/pos";
  }
}

// Some server messages are still in English
function translateError(message?: string) {
  if (!message) return "No se pudo completar. Intenta de nuevo.";
  if (/username is already taken/i.test(message)) return "Ese nombre de usuario ya está en uso. Prueba con otro.";
  if (/slug is already taken/i.test(message)) return "Ese enlace del restaurante ya está en uso. Prueba con otro.";
  if (/username and password are required/i.test(message)) return "Escribe tu correo o tu cédula, y tu contraseña.";
  return message;
}

type Role = "customer" | "driver" | "restaurant";
type StepId = "role" | "identity" | "personal" | "vehicle" | "business" | "place" | "account";

const ROLE_INFO: Record<Role, { label: string; desc: string; icon: React.ElementType }> = {
  customer: { label: "Cliente", desc: "Pide comida a domicilio o para retirar.", icon: ShoppingBag },
  driver: { label: "Repartidor", desc: "Lleva pedidos cuando tú quieras.", icon: Bike },
  restaurant: { label: "Restaurante", desc: "Recibe y gestiona los pedidos de tu local.", icon: Store },
};

// Steps of the sign up, one small group of fields at a time
const ROLE_STEPS: Record<Role, StepId[]> = {
  customer: ["identity", "personal", "place"], // It enters with its e-mail or ID: there is no user name to invent
  driver: ["identity", "personal", "vehicle", "account"],
  restaurant: ["identity", "personal", "business", "account"],
};

const STEP_TITLES: Record<StepId, string> = {
  role: "¿Qué cuenta quieres crear?",
  identity: "Tu identificación",
  personal: "Cuéntanos quién eres",
  vehicle: "Tu vehículo",
  business: "Tu restaurante",
  place: "¿Dónde te entregamos?",
  account: "Crea tu acceso",
};

const VEHICLES = [
  { id: "MOTO", label: "Moto", icon: Bike },
  { id: "BICI", label: "Bicicleta", icon: Bike },
  { id: "AUTO", label: "Auto", icon: Car },
] as const;

// Each app signs up only its own people
const APP_ROLES: Role[] = !IS_APP ? ["customer", "driver", "restaurant"] : APP === "socios" ? ["driver", "restaurant"] : ["customer"];

const readRoleParam = (): Role | null => {
  if (APP_ROLES.length === 1) return APP_ROLES[0];
  const role = new URLSearchParams(window.location.search).get("role");
  return APP_ROLES.find((allowed) => allowed === role) ?? null;
};

interface SocialLogin {
  provider: "google" | "facebook";
  idToken?: string;
  accessToken?: string;
}

export const Auth: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<"login" | "register">(() =>
    new URLSearchParams(window.location.search).get("mode") === "register" ? "register" : "login"
  );
  // The role only matters to sign up; logging in is the same for everyone
  const [regRole, setRegRole] = useState<Role | null>(readRoleParam);
  // "Crear cuenta" always asks which kind. Only a link that already says it skips the question ("Registrar mi restaurante"),
  // and the apps with a single kind of account
  const [skipRole, setSkipRole] = useState(() => APP_ROLES.length === 1 || (mode === "register" && regRole !== null));
  const [stepIndex, setStepIndex] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [registeredRole, setRegisteredRole] = useState<Role | null>(null);

  const [error, setError] = useState<string | null>(() =>
    new URLSearchParams(window.location.search).get("expired")
      ? "Tu sesión se cerró por seguridad. Vuelve a ingresar para continuar."
      : null
  );
  const [loading, setLoading] = useState(false);
  const [wrongApp, setWrongApp] = useState<AppId | "web" | null>(null);

  // After choosing a new password, the user name is already written
  const [username, setUsername] = useState((useLocation().state as { account?: string } | null)?.account || "");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [identity, setIdentity] = useState(EMPTY_IDENTITY);
  const [taken, setTaken] = useState(false); // That ID already has an account
  // Google or Facebook said who they are; the ID is missing to create the account
  const [social, setSocial] = useState<SocialLogin | null>(null);
  // The point chosen before having an account is already on the map
  const [place, setPlace] = useState(() => ({ ...EMPTY_PLACE, ...getDevicePlace() }));
  const [restaurantName, setRestaurantName] = useState("");
  const [slug, setSlug] = useState("");
  const [address, setAddress] = useState("");
  const [vehicleType, setVehicleType] = useState<"MOTO" | "BICI" | "AUTO">("MOTO");
  const [vehiclePlate, setVehiclePlate] = useState("");

  const cardRef = useRef<HTMLDivElement>(null);

  // Steps of the current sign up; the role choice comes first unless the link already chose it
  // At a table there is no delivery, so whoever orders from it is not asked for a location
  const atTable = !!getRestaurantReturnTo()?.includes("/mesa/");
  const steps: StepId[] = regRole ? [...(skipRole ? [] : (["role"] as StepId[])), ...ROLE_STEPS[regRole].filter((s) => s !== "place" || !atTable)] : ["role"];
  const step = steps[Math.min(stepIndex, steps.length - 1)];
  const countedSteps = steps.filter((s) => s !== "role");
  const stepNumber = step === "role" ? 0 : countedSteps.indexOf(step) + 1;

  useEffect(() => {
    window.scrollTo(0, 0);
    // Moving between sign up steps puts the focus on the first field, so the keyboard can keep going.
    // Not on the login screen: on a phone it would open the keyboard as soon as the page loads.
    // Nor on the map, whose first field is the search
    if (mode === "login" || step === "place") return;
    const first = cardRef.current?.querySelector<HTMLInputElement>(".au-step input, .au-step button.au-choice");
    first?.focus({ preventScroll: true });
  }, [mode, step, confirming]);

  const handleRestaurantNameChange = (val: string) => {
    setRestaurantName(val);
    setSlug(slugFrom(val));
  };

  const goTo = (next: "login" | "register") => {
    setMode(next);
    if (next === "register") setSkipRole(APP_ROLES.length === 1);
    setWrongApp(null);
    setError(null);
    setTaken(false);
    setSocial(null);
    setConfirming(false);
    setStepIndex(0);
  };

  const handleSocialSuccess = async (data: SocialLogin & Record<string, unknown>) => {
    if (IS_APP) return;
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest("/auth/social-login", { method: "POST", body: JSON.stringify(data) });
      if (!res?.success || !res?.token || !res?.user) {
        throw new Error(res?.message || "La autenticación social no fue autorizada por el servidor.");
      }
      login(res.token, res.user);
      navigate(res.user.role === "CUSTOMER" ? getCustomerHome(res.user.deliveryAddress) : "/restaurants");
    } catch (err: any) {
      if (err.code === "IDENTITY_NEEDED") {
        setSocial(data);
        setIdentity(EMPTY_IDENTITY);
        return;
      }
      if (err.code === "IDENTITY_TAKEN") setTaken(true);
      setError(err.message || "Error al autenticar credenciales con el servidor.");
    } finally {
      setLoading(false);
    }
  };

  const showSocial = !IS_APP && !social && (mode === "login" || (regRole === "customer" && step === "identity" && !confirming));

  // Google Identity Services: one tap and the official button where the social buttons are shown.
  // El script de Google carga aparte (async): se espera a que este listo antes de prepararlo
  const socialSuccessRef = useRef(handleSocialSuccess);
  socialSuccessRef.current = handleSocialSuccess;
  const googleReady = useRef(false);
  const initGoogle = () => {
    const clientId = (import.meta as any).env.VITE_GOOGLE_CLIENT_ID;
    if (!clientId || !window.google?.accounts?.id) return false;
    if (!googleReady.current) {
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: (response: any) => {
          if (response.credential) socialSuccessRef.current({ provider: "google", idToken: response.credential });
        },
        auto_select: false,
      });
      googleReady.current = true;
    }
    return true;
  };

  useEffect(() => {
    if (!(import.meta as any).env.VITE_GOOGLE_CLIENT_ID || !showSocial) return;
    let tries = 0;
    let timer: number | undefined;
    let observer: ResizeObserver | undefined;
    let lastWidth = 0;
    // Google dibuja el boton con un ancho fijo: se vuelve a dibujar si cambia el ancho
    const draw = () => {
      const container = document.getElementById("google-signin-official-btn");
      if (!container || !window.google?.accounts?.id) return;
      const width = Math.round(Math.min(container.clientWidth || 320, 400));
      if (width === lastWidth) return;
      lastWidth = width;
      window.google.accounts.id.renderButton(container, {
        theme: "outline",
        size: "large",
        width,
        text: "continue_with",
        shape: "pill",
        logo_alignment: "center",
      });
    };
    const setup = () => {
      try {
        if (!initGoogle()) {
          // Hasta 10 segundos esperando el script de Google
          if (++tries < 40) timer = window.setTimeout(setup, 250);
          return;
        }
        if (mode === "login") window.google.accounts.id.prompt();
        timer = window.setTimeout(() => {
          draw();
          const container = document.getElementById("google-signin-official-btn");
          if (container && "ResizeObserver" in window) {
            observer = new ResizeObserver(() => {
              window.clearTimeout(timer);
              timer = window.setTimeout(draw, 200);
            });
            observer.observe(container);
          }
        }, 150);
      } catch (err) {
        console.warn("Google GIS init error:", err);
      }
    };
    setup();
    return () => {
      window.clearTimeout(timer);
      observer?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showSocial, mode]);

  // Facebook SDK
  useEffect(() => {
    const fbAppId = (import.meta as any).env.VITE_FACEBOOK_APP_ID;
    if (IS_APP || !fbAppId) return;
    const initFB = () => {
      if (window.FB) window.FB.init({ appId: fbAppId, cookie: true, xfbml: true, version: "v19.0" });
    };
    if (window.FB) initFB();
    else (window as any).fbAsyncInit = initFB;
  }, []);

  const handleGoogleClick = () => {
    setError(null);
    if (!(import.meta as any).env.VITE_GOOGLE_CLIENT_ID) {
      setError("El acceso con Google todavía no está configurado.");
      return;
    }
    try {
      if (!initGoogle()) {
        setError("No se pudo cargar Google. Revisa tu conexión a internet.");
        return;
      }
      window.google.accounts.id.prompt((notification: any) => {
        if (notification.isNotDisplayed()) {
          setError("No se pudo abrir el selector de Google (" + notification.getNotDisplayedReason() + ").");
        }
      });
    } catch (err: any) {
      setError("Error iniciando Google: " + err.message);
    }
  };

  const handleFacebookClick = () => {
    setError(null);
    if (!(import.meta as any).env.VITE_FACEBOOK_APP_ID) {
      setError("El acceso con Facebook todavía no está configurado.");
      return;
    }
    if (!window.FB) {
      setError("No se pudo cargar Facebook. Puede que una extensión del navegador lo esté bloqueando.");
      return;
    }
    setLoading(true);
    try {
      window.FB.login(
        (response: any) => {
          setLoading(false);
          if (response.authResponse?.accessToken) {
            handleSocialSuccess({ provider: "facebook", accessToken: response.authResponse.accessToken });
          } else {
            setError("Cancelaste el ingreso con Facebook.");
          }
        },
        { scope: (import.meta as any).env.VITE_FACEBOOK_SCOPE || "public_profile,email" }
      );
    } catch (err: any) {
      setLoading(false);
      setError("Error iniciando Facebook: " + err.message);
    }
  };

  // ---------- Login (same for every role) ----------
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setError("Escribe tu correo o tu cédula, y tu contraseña.");
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest("/auth/login", {
        method: "POST",
        body: JSON.stringify({ username: username.trim(), password, ...(await thisDevice()) }),
      });
      const wrong = IS_APP ? roleProblem(APP, res.user.role) : null;
      if (wrong) {
        // This session is not going to be used: it is closed on the server too
        await fetch(`${getBaseApiUrl()}/auth/logout`, { method: "POST", headers: { Authorization: `Bearer ${res.token}` } }).catch(() => {});
        setWrongApp(wrong);
        setPassword("");
        return;
      }
      login(res.token, res.user, res.refreshToken);
      navigate(getSafeReturnTo() || getHomeForRole(res.user));
    } catch (err: any) {
      setError(translateError(err.message));
    } finally {
      setLoading(false);
    }
  };

  // ---------- Sign up, step by step ----------
  const stepError = (id: StepId): string | null => {
    switch (id) {
      case "role":
        return regRole ? null : "Elige el tipo de cuenta.";
      case "identity":
        return getIdentityError(identity);
      case "personal":
        return getNameError(name) || getEmailError(email) || (regRole === "restaurant" ? null : getPhoneError(phone)) || (regRole === "customer" ? getPasswordError(password) : null);
      case "vehicle":
        if (vehicleType === "BICI") return null;
        return /^[A-Z0-9-]{5,9}$/.test(vehiclePlate.trim()) ? null : "Escribe la placa del vehículo (ej. ABC-1234).";
      case "business":
        if (restaurantName.trim().length < 2) return "Escribe el nombre de tu restaurante.";
        if (address.trim().length < 5) return "Escribe la dirección del local.";
        if (getPhoneError(phone)) return getPhoneError(phone);
        return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) ? null : "El enlace solo puede tener letras, números y guiones.";
      case "place":
        return getPlaceError(place);
      case "account":
        return getUsernameError(username.trim()) || getPasswordError(password);
    }
  };

  // What the person checks before moving on
  const stepSummary = (id: StepId): { label: string; value: string }[] => {
    switch (id) {
      case "identity": {
        const sent = identityPayload(identity);
        const [label, value] = identityParts({ cedula: sent.cedula, passport: sent.passport && `${sent.passportCountry}:${sent.passport}` }) ?? ["Cédula", ""];
        return [{ label, value }];
      }
      case "personal":
        return [
          { label: regRole === "restaurant" ? "Responsable" : "Nombre", value: name.trim() },
          { label: "Correo", value: email.trim() },
          ...(regRole === "restaurant" ? [] : [{ label: "Celular", value: phone.trim() }]),
        ];
      case "vehicle":
        return [
          { label: "Vehículo", value: VEHICLES.find((v) => v.id === vehicleType)?.label || "" },
          ...(vehicleType !== "BICI" ? [{ label: "Placa", value: vehiclePlate.trim() }] : []),
        ];
      case "business":
        return [
          { label: "Restaurante", value: restaurantName.trim() },
          { label: "Dirección", value: address.trim() },
          { label: "Teléfono", value: phone.trim() },
          { label: "Enlace", value: `/r/${slug}` },
        ];
      case "place":
        return [
          { label: placeLabel(place), value: place.address.trim() },
          ...(place.reference.trim() ? [{ label: "Referencia", value: place.reference.trim() }] : []),
          { label: "Entras con", value: `${email.trim()} o tu ${identity.kind === "cedula" ? "cédula" : "pasaporte"}` },
        ];
      case "account":
        return [{ label: "Usuario", value: username.trim() }];
      default:
        return [];
    }
  };

  const handleContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setTaken(false);
    const problem = stepError(step);
    if (problem) {
      setError(problem);
      return;
    }
    if (step === "role") {
      setStepIndex((i) => i + 1);
      return;
    }
    // Known before filling in the rest
    if (step === "identity") {
      setLoading(true);
      try {
        await apiRequest("/auth/check-identity", { method: "POST", body: JSON.stringify(identityPayload(identity)) });
      } catch (err: any) {
        setTaken(err.code === "IDENTITY_TAKEN");
        setError(err.message);
        return;
      } finally {
        setLoading(false);
      }
    }
    setConfirming(true);
  };

  const handleConfirm = () => {
    setError(null);
    if (step === steps[steps.length - 1]) {
      submitRegistration();
      return;
    }
    setConfirming(false);
    setStepIndex((i) => i + 1);
  };

  const handleSocialIdentity = (e: React.FormEvent) => {
    e.preventDefault();
    const problem = getIdentityError(identity);
    setTaken(false);
    setError(problem);
    if (!problem && social) handleSocialSuccess({ ...social, ...identityPayload(identity) });
  };

  const handleBack = () => {
    setError(null);
    setTaken(false);
    if (social) {
      setSocial(null);
      return;
    }
    if (mode === "login") {
      navigate("/");
      return;
    }
    if (registeredRole) {
      setRegisteredRole(null);
      goTo("login");
      return;
    }
    if (confirming) {
      setConfirming(false);
      return;
    }
    if (stepIndex > 0) {
      setStepIndex((i) => i - 1);
      return;
    }
    goTo("login");
  };

  const submitRegistration = async () => {
    if (!regRole) return;
    setLoading(true);
    try {
      const payload: Record<string, unknown> = {
        password,
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        ...identityPayload(identity),
        ...(regRole === "customer" ? !atTable && { place: placePayload(place) } : { username: username.trim() }),
      };
      let endpoint = "/auth/register-customer";
      if (regRole === "driver") {
        endpoint = "/auth/register-driver";
        payload.vehicleType = vehicleType;
        payload.vehiclePlate = vehicleType === "BICI" ? "" : vehiclePlate.trim();
      } else if (regRole === "restaurant") {
        endpoint = "/auth/register-owner";
        payload.restaurantName = restaurantName.trim();
        payload.slug = slug;
        payload.address = address.trim();
      }

      const res = await apiRequest(endpoint, { method: "POST", body: JSON.stringify({ ...payload, ...(await thisDevice()) }) });

      if (regRole === "customer") {
        if (!res?.token || !res?.user) throw new Error("No se pudo crear la cuenta. Intenta de nuevo.");
        login(res.token, res.user, res.refreshToken);
        const home = getCustomerHome(res.user.deliveryAddress);
        navigate(home === "/restaurants" ? `${home}?setup_preferences=true` : home);
        return;
      }
      // Drivers and restaurants wait for the team to approve them
      setPassword("");
      setConfirming(false);
      setRegisteredRole(regRole);
    } catch (err: any) {
      setConfirming(false);
      // The e-mail is written two screens before
      if (err.code === "EMAIL_TAKEN") setStepIndex(steps.indexOf("personal"));
      setError(translateError(err.message));
    } finally {
      setLoading(false);
    }
  };

  // Test accounts, only while developing (never in a published build)
  const sandboxLogin = async (user: string, fallback?: () => Promise<unknown>) => {
    setError(null);
    setLoading(true);
    try {
      let res;
      try {
        res = await apiRequest("/auth/login", { method: "POST", body: JSON.stringify({ username: user, password: user }) });
      } catch (loginErr) {
        if (!fallback) throw loginErr;
        await fallback();
        res = await apiRequest("/auth/login", { method: "POST", body: JSON.stringify({ username: user, password: user }) });
      }
      login(res.token, res.user);
      navigate(getHomeForRole(res.user));
    } catch (err: any) {
      setError(err.message || "Error sandbox");
    } finally {
      setLoading(false);
    }
  };

  const SANDBOX = [
    {
      label: "Cliente",
      user: "cliente",
      fallback: () =>
        apiRequest("/auth/register-customer", {
          method: "POST",
          body: JSON.stringify({ username: "cliente", password: "cliente", name: "Cliente Sandbox", email: "cliente@sandbox.com", cedula: "1712345678" }),
        }),
    },
    {
      label: "Motorizado",
      user: "driver",
      fallback: () =>
        apiRequest("/auth/register-driver", {
          method: "POST",
          body: JSON.stringify({ username: "driver", password: "driver", name: "Motorizado Sandbox", email: "driver@sandbox.com", cedula: "1787654321" }),
        }),
    },
    { label: "Dueño", user: "owner" },
    { label: "Cajero", user: "cajero" },
    { label: "Cocina", user: "cocina" },
    { label: "Mesero", user: "mesero" },
    { label: "Admin", user: "admin" },
  ];

  // ---------- Pieces of the form ----------
  const socialButtons = (
    <div className="au-social">
      <div className="au-divider">
        <span>{mode === "login" ? "o entra con" : "o regístrate con"}</span>
      </div>
      <div id="google-signin-official-btn" className="au-google-slot">
        <button type="button" className="au-social-btn" onClick={handleGoogleClick}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
          </svg>
          Google
        </button>
      </div>
      <button type="button" className="au-social-btn" onClick={handleFacebookClick}>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#1877F2" d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
          <path fill="#ffffff" d="M16.671 15.543l.532-3.47h-3.328v-2.25c0-.949.465-1.874 1.956-1.874h1.513V4.996s-1.374-.235-2.686-.235c-2.741 0-4.533 1.662-4.533 4.669v2.643H7.078v3.47h3.047v8.385a12.09 12.09 0 003.75 0v-8.385h2.796z" />
        </svg>
        Facebook
      </button>
      {mode === "login" && <p className="au-social-note">Google y Facebook son solo para cuentas de cliente.</p>}
      <p className="au-social-note">
        Al continuar aceptas la <Link to="/privacidad">política de privacidad</Link>.
      </p>
    </div>
  );

  const renderStepFields = () => {
    switch (step) {
      case "role":
        return (
          <div className="au-choices" role="radiogroup" aria-label="Tipo de cuenta">
            {APP_ROLES.map((role) => {
              const info = ROLE_INFO[role];
              const Icon = info.icon;
              const selected = regRole === role;
              return (
                <button
                  key={role}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={`${info.label}: ${info.desc}`}
                  className={`au-choice tone-${role}${selected ? " is-selected" : ""}`}
                  onClick={() => {
                    setRegRole(role);
                    setError(null);
                  }}
                >
                  <span className="au-choice-icon">
                    <Icon size={22} />
                  </span>
                  <span className="au-choice-text">
                    <strong>{info.label}</strong>
                    <small>{info.desc}</small>
                  </span>
                  <span className="au-choice-check" aria-hidden="true">
                    <Check size={14} />
                  </span>
                </button>
              );
            })}
          </div>
        );
      case "identity":
        return (
          <>
            <IdentityFields value={identity} onChange={(value) => { setIdentity(value); setError(null); setTaken(false); }} />
            <p className="au-hint">Cada persona tiene una sola cuenta. Con ella pides comida y, si quieres, también trabajas en GoEats.</p>
          </>
        );
      case "personal":
        return (
          <>
            <Field label={regRole === "restaurant" ? "Nombre del responsable" : "Nombre y apellido"} icon={UserIcon}>
              <input
                className="au-input"
                placeholder={regRole === "restaurant" ? "Ej. Carlos Andrade" : "Ej. Juan Pérez"}
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Field label="Correo electrónico" icon={Mail} hint="Aquí te llegan la bienvenida y los avisos de tus pedidos.">
              <input
                type="email"
                className="au-input"
                placeholder="tucorreo@ejemplo.com"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            {regRole !== "restaurant" && (
              <Field label="Celular (WhatsApp)" icon={Phone}>
                <input
                  type="tel"
                  inputMode="tel"
                  className="au-input"
                  placeholder="Ej. 0991234567"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </Field>
            )}
            {regRole === "customer" && (
              <PasswordField
                label="Crea tu contraseña"
                hint={`Al menos 8 caracteres, con letras y números. Entrarás con tu correo o tu ${identity.kind === "cedula" ? "cédula" : "pasaporte"}.`}
                autoComplete="new-password"
                value={password}
                onChange={setPassword}
              />
            )}
          </>
        );
      case "place":
        return (
          <div className="au-place">
            <PlaceFields value={place} onChange={(fields) => { setPlace((now) => ({ ...now, ...fields })); setError(null); }} height="clamp(220px, 34dvh, 300px)" />
          </div>
        );
      case "vehicle":
        return (
          <>
            <span className="au-label">¿Con qué vas a repartir?</span>
            <div className="au-chips" role="radiogroup" aria-label="Vehículo">
              {VEHICLES.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  role="radio"
                  aria-checked={vehicleType === v.id}
                  className={`au-chip${vehicleType === v.id ? " is-selected" : ""}`}
                  onClick={() => setVehicleType(v.id)}
                >
                  <v.icon size={18} /> {v.label}
                </button>
              ))}
            </div>
            {vehicleType !== "BICI" && (
              <Field label="Placa" icon={Car}>
                <input
                  className="au-input"
                  placeholder="Ej. ABC-1234"
                  maxLength={9}
                  value={vehiclePlate}
                  onChange={(e) => setVehiclePlate(e.target.value.toUpperCase())}
                />
              </Field>
            )}
          </>
        );
      case "business":
        return (
          <>
            <Field label="Nombre del restaurante" icon={Store}>
              <input
                className="au-input"
                placeholder="Ej. Picantería El Sabor"
                value={restaurantName}
                onChange={(e) => handleRestaurantNameChange(e.target.value)}
              />
            </Field>
            <Field label="Dirección del local" icon={MapPin}>
              <input
                className="au-input"
                placeholder="Ej. Av. Universitaria y 10 de Agosto"
                autoComplete="street-address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </Field>
            <Field label="Teléfono del local" icon={Phone}>
              <input
                type="tel"
                inputMode="tel"
                className="au-input"
                placeholder="Ej. 0991234567"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </Field>
            <Field label="Enlace de tu menú" icon={LinkIcon} hint={`${window.location.host}/r/${slug || "tu-restaurante"}`}>
              <input
                className="au-input"
                placeholder="tu-restaurante"
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
              />
            </Field>
          </>
        );
      case "account":
        return (
          <>
            <Field label="Nombre de usuario" icon={UserIcon} hint="Con este usuario vas a ingresar. Sin espacios.">
              <input
                className="au-input"
                placeholder="Ej. juanperez"
                autoComplete="username"
                autoCapitalize="none"
                value={username}
                onChange={(e) => setUsername(e.target.value.replace(/\s/g, ""))}
              />
            </Field>
            <PasswordField
              hint="Al menos 8 caracteres, con letras y números."
              autoComplete="new-password"
              value={password}
              onChange={setPassword}
            />
          </>
        );
    }
  };

  const takenHelp = taken && (
    <div className="au-taken">
      <button type="button" className="au-btn au-btn-primary" onClick={() => goTo("login")}>Iniciar sesión</button>
      <Link to="/recuperar" className="au-btn au-btn-ghost">Recuperar mi contraseña</Link>
      {regRole && regRole !== "customer" && <p className="au-hint">¿Tu cuenta es de cliente? Entra con ella{IS_APP ? " en la web o en la app GoEats" : ""} y en tu perfil elige «Trabaja con GoEats».</p>}
    </div>
  );

  // ---------- Screens ----------
  const renderSocialIdentity = () => (
    <>
      <div className="au-head">
        <h1>Un último paso</h1>
        <p>Escribe tu identificación para crear tu cuenta. Solo se pide esta vez.</p>
      </div>
      {error && <p className="au-error" role="alert">{error}</p>}
      <form className="au-step" onSubmit={handleSocialIdentity} noValidate>
        <IdentityFields value={identity} onChange={(value) => { setIdentity(value); setError(null); setTaken(false); }} />
        {!taken && <button type="submit" className="au-btn au-btn-primary" disabled={loading}>{loading ? "Creando..." : "Crear mi cuenta"}</button>}
      </form>
      {takenHelp}
    </>
  );

  const renderLogin = () => (
    <>
      <div className="au-head">
        <h1>Bienvenido de vuelta</h1>
        <p>{!IS_APP ? "Clientes, restaurantes y repartidores entran por aquí." : APP === "socios" ? "Para restaurantes y repartidores de GoEats." : "Entra para pedir y seguir tus pedidos."}</p>
      </div>

      {error && (
        <p className="au-error" role="alert">
          {error}
        </p>
      )}

      {wrongApp && (
        <div className="au-error" role="alert">
          {wrongApp === "web" ? "El Administrador se usa desde la página web de GoEats." : `Tu cuenta se usa en la app ${APP_NAME[wrongApp]}.`}
          {wrongApp !== "web" && STORE_LINK[wrongApp] && <> <a href={STORE_LINK[wrongApp]} target="_blank" rel="noreferrer">Abrir {APP_NAME[wrongApp]}</a></>}
        </div>
      )}

      <form className="au-step" onSubmit={handleLogin} noValidate>
        <Field label="Correo, cédula o usuario" icon={UserIcon}>
          <input
            className="au-input"
            placeholder="tucorreo@ejemplo.com"
            autoComplete="username"
            autoCapitalize="none"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </Field>
        <div className="au-pass">
          <PasswordField autoComplete="current-password" value={password} onChange={setPassword} />
          <Link to="/recuperar" state={{ account: username.trim() }} className="au-forgot">
            ¿Olvidaste tu contraseña?
          </Link>
        </div>
        <button type="submit" className="au-btn au-btn-primary" disabled={loading}>
          {loading ? "Ingresando..." : "Ingresar"}
          {!loading && <ArrowRight size={18} />}
        </button>
      </form>

      {IS_APP ? (
        <p className="au-social-note app-note">
          Al continuar aceptas la <Link to="/privacidad">política de privacidad</Link>.{APP === "goeats" && " Si te registraste con Google o Facebook, crea tu clave con «¿Olvidaste tu contraseña?»."}
        </p>
      ) : (
        socialButtons
      )}

      <p className="au-switch">
        ¿No tienes cuenta?{" "}
        <button type="button" onClick={() => goTo("register")}>
          Crear cuenta
        </button>
      </p>

      {import.meta.env.DEV && (
        <details className="au-sandbox">
          <summary>Accesos de prueba</summary>
          <div className="au-sandbox-grid">
            {SANDBOX.map((s) => (
              <button key={s.user} type="button" disabled={loading} onClick={() => sandboxLogin(s.user, s.fallback)}>
                {s.label}
              </button>
            ))}
          </div>
        </details>
      )}
    </>
  );

  const renderRegister = () => {
    if (registeredRole) {
      return (
        <div className="au-done">
          <span className="au-done-icon">
            <Check size={30} />
          </span>
          <h1>¡Solicitud enviada!</h1>
          <p>
            {registeredRole === "restaurant"
              ? "Revisaremos los datos de tu restaurante y te avisaremos por correo cuando esté aprobado."
              : "Revisaremos tus datos de repartidor y te avisaremos por correo cuando tu cuenta esté aprobada."}{" "}
            Después podrás ingresar con tu usuario <strong>{username}</strong>.
          </p>
          <button
            type="button"
            className="au-btn au-btn-primary"
            onClick={() => {
              setRegisteredRole(null);
              goTo("login");
            }}
          >
            Ir a iniciar sesión <ArrowRight size={18} />
          </button>
        </div>
      );
    }

    const summary = stepSummary(step);
    const isLast = step === steps[steps.length - 1];

    return (
      <>
        <div className="au-head">
          {stepNumber > 0 && (
            <div className="au-progress" aria-label={`Paso ${stepNumber} de ${countedSteps.length}`}>
              <span className="au-progress-text">
                Paso {stepNumber} de {countedSteps.length}
                {regRole && ` · ${ROLE_INFO[regRole].label}`}
              </span>
              <span className="au-progress-bar">
                {countedSteps.map((s, i) => (
                  <i key={s} className={i < stepNumber ? "is-done" : ""} />
                ))}
              </span>
            </div>
          )}
          <h1>{confirming ? (step === "identity" ? "¿Tu identificación está bien?" : "¿Tus datos están bien?") : STEP_TITLES[step]}</h1>
          {step === "role" && <p>Elige una opción para empezar.</p>}
          {step === "place" && !confirming && <p>Así ves de una vez los restaurantes que llegan a tu puerta.</p>}
          {confirming && <p>{step === "identity" ? "Revísala bien: después solo GoEats la puede corregir." : "Revísalos antes de seguir. Si algo está mal, puedes corregirlo."}</p>}
        </div>

        {error && (
          <p className="au-error" role="alert">
            {error}
          </p>
        )}

        {confirming ? (
          <div className="au-step au-confirm" key={`confirm-${step}`}>
            <dl>
              {summary.map((row) => (
                <div key={row.label}>
                  <dt>{row.label}</dt>
                  <dd>{row.value}</dd>
                </div>
              ))}
            </dl>
            <div className="au-actions">
              <button type="button" className="au-btn au-btn-ghost" onClick={() => setConfirming(false)} disabled={loading}>
                Corregir
              </button>
              <button type="button" className="au-btn au-btn-primary" onClick={handleConfirm} disabled={loading}>
                {loading ? "Creando..." : isLast ? "Crear mi cuenta" : "Sí, continuar"}
              </button>
            </div>
          </div>
        ) : (
          <form className="au-step" key={step} onSubmit={handleContinue} noValidate>
            {renderStepFields()}
            {!taken && (
              <button type="submit" className="au-btn au-btn-primary" disabled={loading}>
                Continuar <ArrowRight size={18} />
              </button>
            )}
          </form>
        )}
        {takenHelp}

        {showSocial && socialButtons}

        <p className="au-switch">
          ¿Ya tienes cuenta?{" "}
          <button type="button" onClick={() => goTo("login")}>
            Inicia sesión
          </button>
        </p>
      </>
    );
  };

  return (
    <AuthShell backLabel={mode === "login" ? "Inicio" : "Volver"} onBack={IS_APP && APP === "socios" && mode === "login" ? undefined : handleBack} intro cardRef={cardRef}>
      {social ? renderSocialIdentity() : mode === "login" ? renderLogin() : renderRegister()}
    </AuthShell>
  );
};
