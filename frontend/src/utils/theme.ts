// Todas las pantallas van siempre en claro, con fondo blanco, aunque el equipo este en modo oscuro.
import { useEffect } from "react";

// Las paginas publicas y el ingreso usan las letras de marca; las demas, la letra de la app (styles/theme.css)
const PUBLIC = ["/", "/login", "/plus", "/para-restaurantes", "/para-motorizados"];

export function applyTheme(pathname = window.location.pathname) {
  document.documentElement.dataset.surface = PUBLIC.includes(pathname) ? "public" : "app";
}

export function useThemeSync(pathname: string) {
  useEffect(() => {
    applyTheme(pathname);
  }, [pathname]);
}
