// Genera dist/sitemap.xml al compilar: páginas públicas + la carta de cada restaurante.
// Si la API no responde (por ejemplo, dormida), deja solo las páginas públicas y la compilación sigue.
import { writeFileSync } from "node:fs";

const SITE = (process.env.VITE_SITE_URL || "https://goeats.onrender.com").replace(/\/$/, "");
const API = (process.env.VITE_API_URL || "").replace(/\/$/, "");
const today = new Date().toISOString().slice(0, 10);

const pages = [
  { path: "/", priority: "1.0", changefreq: "daily" },
  { path: "/restaurants", priority: "0.9", changefreq: "daily" },
  { path: "/para-restaurantes", priority: "0.8", changefreq: "monthly" },
  { path: "/para-motorizados", priority: "0.7", changefreq: "monthly" },
  { path: "/plus", priority: "0.6", changefreq: "monthly" },
  { path: "/support", priority: "0.4", changefreq: "monthly" },
  { path: "/privacidad", priority: "0.3", changefreq: "yearly" },
];

let restaurants = [];
if (API.startsWith("http")) {
  try {
    const res = await fetch(`${API}/restaurants/public/list`, { signal: AbortSignal.timeout(60000) });
    const data = await res.json();
    restaurants = (data.restaurants || []).filter((r) => typeof r.slug === "string" && /^[a-z0-9-]+$/.test(r.slug));
  } catch (err) {
    console.warn("sitemap: no se pudo leer la lista de restaurantes; van solo las páginas públicas.", err?.message || err);
  }
}

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const urls = [
  ...pages.map((p) => ({ loc: SITE + p.path, ...p })),
  ...restaurants.map((r) => ({ loc: `${SITE}/r/${r.slug}`, priority: "0.8", changefreq: "weekly" })),
];

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${esc(u.loc)}</loc><lastmod>${today}</lastmod><changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`).join("\n")}
</urlset>
`;

writeFileSync(new URL("../dist/sitemap.xml", import.meta.url), xml);
console.log(`sitemap: ${urls.length} direcciones (${restaurants.length} restaurantes)`);
