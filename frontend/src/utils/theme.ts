// Tema claro / oscuro de la app.
// La preferencia se guarda en el equipo: "system" sigue al celular o la computadora.
// La landing, el ingreso y la pagina de Plus se ven siempre en claro (son la cara publica).
import { useEffect, useState } from "react";

export type ThemePref = "system" | "light" | "dark";
const KEY = "goeats_theme";
const EVENT = "goeats-theme-change";
const LIGHT_ONLY = ["/", "/login", "/plus"];

export function getThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

function systemDark(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-color-scheme: dark)").matches;
}

// Aplica el tema en <html data-theme> y en la barra del navegador del celular
export function applyTheme(pathname = window.location.pathname) {
  const pref = getThemePref();
  const forcedLight = LIGHT_ONLY.includes(pathname);
  const dark = !forcedLight && (pref === "dark" || (pref === "system" && systemDark()));
  const root = document.documentElement;
  root.dataset.theme = dark ? "dark" : "light";
  // "app" = pantallas de la app (letra Manrope); "public" = landing, ingreso y Plus (letras de marca)
  root.dataset.surface = forcedLight ? "public" : "app";
  root.style.colorScheme = dark ? "dark" : "light";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", dark ? "#121110" : "#d42518");
}

export function setThemePref(pref: ThemePref) {
  try {
    if (pref === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, pref);
  } catch {
    /* sin almacenamiento: el tema vale solo para esta visita */
  }
  // Transicion suave de colores solo al cambiar a mano, no al cargar
  const root = document.documentElement;
  root.classList.add("theme-anim");
  applyTheme();
  window.setTimeout(() => root.classList.remove("theme-anim"), 300);
  window.dispatchEvent(new Event(EVENT));
}

// Mantiene el tema al dia: cambio de pantalla, cambio del sistema o cambio desde el menu
export function useThemeSync(pathname: string) {
  useEffect(() => {
    applyTheme(pathname);
  }, [pathname]);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme();
    mq?.addEventListener?.("change", onChange);
    return () => mq?.removeEventListener?.("change", onChange);
  }, []);
}

export function useThemePref(): [ThemePref, (p: ThemePref) => void] {
  const [pref, setPref] = useState<ThemePref>(getThemePref);
  useEffect(() => {
    const on = () => setPref(getThemePref());
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return [pref, setThemePref];
}
