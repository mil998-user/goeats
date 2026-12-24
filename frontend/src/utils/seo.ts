// SEO de cada página: título, descripción, dirección canónica, tarjeta al compartir y si Google la indexa.
// index.html trae los valores de la portada; aquí se cambian al navegar.
export const SITE_URL = "https://goeats.onrender.com";
export const DEFAULT_TITLE = "GoEats Loja | Pide comida local";
export const DEFAULT_DESCRIPTION =
  "Pide comida de los restaurantes de Loja: a domicilio, para llevar o en la mesa. Mira los platos en promoción de hoy y sigue tu pedido en el mapa.";
export const DEFAULT_IMAGE = `${SITE_URL}/og/goeats-og.jpg`;

export interface PageMeta {
  title?: string;
  description?: string;
  path?: string; // dirección canónica, sin dominio
  image?: string;
  noindex?: boolean;
}

function setMeta(attr: "name" | "property", key: string, value: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", value);
}

export function setPageMeta(meta: PageMeta) {
  const title = meta.title || DEFAULT_TITLE;
  const description = (meta.description || DEFAULT_DESCRIPTION).replace(/\s+/g, " ").trim().slice(0, 160);
  const url = SITE_URL + (meta.path ?? window.location.pathname);
  const image = meta.image && /^https:\/\//.test(meta.image) ? meta.image : DEFAULT_IMAGE;

  document.title = title;
  setMeta("name", "description", description);
  setMeta("name", "robots", meta.noindex ? "noindex, nofollow" : "index, follow");
  setMeta("property", "og:title", title);
  setMeta("property", "og:description", description);
  setMeta("property", "og:url", url);
  setMeta("property", "og:image", image);
  setMeta("name", "twitter:title", title);
  setMeta("name", "twitter:description", description);
  setMeta("name", "twitter:image", image);

  let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement("link");
    canonical.rel = "canonical";
    document.head.appendChild(canonical);
  }
  canonical.href = url;
}

// Datos estructurados (JSON-LD) de una página; se reemplazan al cambiar de página
export function setStructuredData(id: string, data: object | null) {
  const selector = `script[data-ld="${id}"]`;
  document.head.querySelector(selector)?.remove();
  if (!data) return;
  const script = document.createElement("script");
  script.type = "application/ld+json";
  script.dataset.ld = id;
  script.textContent = JSON.stringify(data);
  document.head.appendChild(script);
}

// Páginas públicas con su título y descripción. Todo lo demás (paneles, cuentas, QR) no se indexa.
const PUBLIC_PAGES: Record<string, PageMeta> = {
  "/": { title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION },
  "/restaurants": {
    title: "Restaurantes en Loja a domicilio | GoEats",
    description: "Elige entre los restaurantes de Loja: comida típica lojana, pizzerías, parrillas y más. Pide a domicilio, para llevar o en la mesa con GoEats.",
  },
  "/plus": {
    title: "GoEats Plus: envío $0 en tus pedidos | GoEats",
    description: "Con GoEats Plus pagas $0 de envío en tus pedidos a domicilio en Loja. Conoce los planes y sus beneficios.",
  },
  "/para-restaurantes": {
    title: "Sistema para restaurantes en Loja, sin comisión | GoEats",
    description: "Pedidos a domicilio, mesas con QR, cocina, caja, inventario y facturas en un solo sistema. El restaurante recibe el 100 % de la comida. Mira el precio y registra tu local.",
  },
  "/para-motorizados": {
    title: "Trabaja como repartidor en Loja | GoEats",
    description: "Reparte en moto, auto o bicicleta y cobra el envío en la puerta. Calcula cuánto ganas por entrega y mira los requisitos para unirte.",
  },
  "/support": {
    title: "Ayuda y soporte | GoEats",
    description: "¿Tienes un problema con un pedido o tu cuenta? Escríbele al equipo de GoEats y te ayudamos.",
  },
  "/privacidad": {
    title: "Política de privacidad | GoEats",
    description: "Qué datos guarda GoEats, para qué se usan, con quién se comparten y cómo borrar tu cuenta.",
  },
};

export function metaForPath(pathname: string): PageMeta | null {
  if (PUBLIC_PAGES[pathname]) return { ...PUBLIC_PAGES[pathname], path: pathname };
  // La carta del restaurante pone su propio título al cargar; aquí solo el canónico
  const catalog = pathname.match(/^\/r\/([a-z0-9-]+)\/?$/i);
  if (catalog) return null;
  // Mesas por QR: privadas, apuntan a la carta del local
  const table = pathname.match(/^\/(?:r|qr)\/([a-z0-9-]+)/i);
  if (table) return { title: "Pedir en la mesa | GoEats", path: `/r/${table[1]}`, noindex: true };
  if (pathname === "/login") return { title: "Ingresar o crear cuenta | GoEats", path: "/login", noindex: true };
  return { title: "GoEats", noindex: true };
}
