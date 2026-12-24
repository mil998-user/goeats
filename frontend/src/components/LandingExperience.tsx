import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Bike, Check, ChefHat, Menu, Receipt, Search, X } from "lucide-react";
import { BrandLogo } from "./BrandLogo";
import { Photo } from "./Photo";
import { useAuth } from "../context/AuthContext";
import { useLive } from "../hooks/useLive";
import { useNow } from "../hooks/useNow";
import { apiRequest } from "../utils/api";
import { getOpenStatus, parseWeeklyHours } from "../utils/openingHours";
import { prefersReducedMotion } from "../utils/useReveal";
import "../styles/home.css";

interface NamedItem {
  id: number;
  name: string;
}

interface PublicRestaurant {
  id: number;
  name: string;
  slug: string;
  logo?: string | null;
  coverImage?: string | null;
  promoText?: string | null;
  openingHours?: string | null;
  ordersThisWeek?: number;
  categories?: NamedItem[];
  subcategories?: NamedItem[];
}

const LINKS = [
  { id: "locales", label: "Restaurantes" },
  { id: "como-funciona", label: "Cómo funciona" },
  { id: "restaurantes", label: "Para tu local" },
  { id: "repartidores", label: "Repartir" },
];

// Only our own images or https ones
const safeImage = (value?: string | null) =>
  typeof value === "string" && /^(https:\/\/|\/[\w./-]+$|data:image\/)/.test(value) ? value : null;

const searchPath = (text: string) => (text.trim() ? `/restaurants?q=${encodeURIComponent(text.trim())}` : "/restaurants");

const foodNames = (r: PublicRestaurant) => [...new Set([...(r.subcategories || []), ...(r.categories || [])].map((c) => c.name))];

// Open first, then the ones without a schedule, and the closed ones last
const withStatus = (list: PublicRestaurant[], now: number) =>
  list
    .map((r) => {
      const week = parseWeeklyHours(r.openingHours);
      const status = week ? getOpenStatus(week, new Date(now)) : null;
      return { r, status, rank: status ? (status.isOpen ? 0 : 2) : 1 };
    })
    .sort((a, b) => a.rank - b.rank || Number(!!b.r.promoText) - Number(!!a.r.promoText) || (b.r.ordersThisWeek || 0) - (a.r.ordersThisWeek || 0));

// Order of the cravings; a name that is not here goes after these
const CRAVINGS = ["hamburguesas", "pizza", "pollo", "sushi", "mexicana", "bbq", "postres", "china", "saludable"];
// Too general to be a craving: only shown when there is nothing else
const GENERIC = ["comida rápida", "bebidas"];
const cravingRank = (name: string) => {
  const key = name.toLocaleLowerCase("es");
  const at = CRAVINGS.indexOf(key);
  return at >= 0 ? at : CRAVINGS.length + Number(GENERIC.includes(key));
};

// What there is to eat, from the real restaurants: each food with a photo of a place that serves it
const getFoods = (list: PublicRestaurant[]) => {
  const byName = new Map<string, PublicRestaurant[]>();
  list.forEach((r) => foodNames(r).forEach((name) => byName.set(name, [...(byName.get(name) || []), r])));
  const used = new Set<string>();
  return [...byName]
    .sort((a, b) => cravingRank(a[0]) - cravingRank(b[0]) || b[1].length - a[1].length)
    .map(([name, places]) => {
      // The place with the fewest categories shows that food best: pizza gets the pizzeria
      const covers = [...places].sort((a, b) => foodNames(a).length - foodNames(b).length).map((r) => safeImage(r.coverImage));
      const photo = covers.find((c) => c && !used.has(c)) || null;
      if (photo) used.add(photo);
      return { name, photo };
    })
    .filter((food) => food.photo)
    .slice(0, 8);
};

const SearchBox: React.FC<{ id: string }> = ({ id }) => {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  return (
    <form
      className="hm-search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        navigate(searchPath(text));
      }}
    >
      <Search size={22} aria-hidden="true" />
      <label htmlFor={id} className="sr-only">Busca una comida o un restaurante</label>
      <input id={id} type="search" enterKeyHint="search" autoComplete="off" placeholder="¿Qué buscas?" value={text} onChange={(e) => setText(e.target.value)} />
      <button type="submit">Buscar</button>
    </form>
  );
};

const LandingHeader: React.FC = () => {
  const { isAuthenticated } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const close = () => setMenuOpen(false);

  return (
    <header className={`hm-header${scrolled || menuOpen ? " is-solid" : ""}`}>
      <div className="hm-wrap hm-nav">
        <Link to="/" className="hm-brand" aria-label="GoEats, ir al inicio" onClick={close}>
          <BrandLogo size={34} color="negra" />
        </Link>
        <nav id="hm-links" className={`hm-links${menuOpen ? " is-open" : ""}`} aria-label="Navegación principal">
          {LINKS.map((l) => (
            <a key={l.id} href={`#${l.id}`} onClick={close}>{l.label}</a>
          ))}
          {/* With a session open, /login takes each role to its own screen */}
          <Link to="/login" onClick={close}>{isAuthenticated ? "Mi cuenta" : "Iniciar sesión"}</Link>
        </nav>
        <Link to="/restaurants" className="hm-btn is-small" onClick={close}>Pedir<span className="hm-now">&nbsp;ahora</span></Link>
        <button type="button" className="hm-menu" onClick={() => setMenuOpen((o) => !o)} aria-label={menuOpen ? "Cerrar menú" : "Abrir menú"} aria-expanded={menuOpen} aria-controls="hm-links">
          {menuOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
      </div>
    </header>
  );
};

const HOW_STEPS = [
  { title: "Elige", text: "Busca por antojo o por restaurante y arma tu pedido.", photo: "pedir-celular", alt: "Una persona elige platos en su celular" },
  { title: "Pide", text: "Paga en efectivo o con transferencia. El local lo recibe y lo cocina.", photo: "sarten-llamas", alt: "Sartén con llamas en la cocina de un restaurante" },
  { title: "Recibe", text: "En tu puerta, o pasa a retirarlo por el local.", photo: "caja-para-llevar", alt: "Caja para llevar con hamburguesa y papas" },
];

// The same four states the customer sees in a real order
const TRACK_STEPS = [
  { label: "Recibido", title: "El local recibió tu pedido", detail: "Te avisamos cuando empiecen a cocinar.", Icon: Receipt },
  { label: "Preparando", title: "Tu pedido está en la cocina", detail: "El restaurante lo está preparando.", Icon: ChefHat },
  { label: "En camino", title: "El motorizado va hacia ti", detail: "Míralo en el mapa hasta tu puerta.", Icon: Bike },
  { label: "Entregado", title: "¡Buen provecho!", detail: "Califica al local y al motorizado.", Icon: Check },
];

// Goes through the steps once when it is seen; touching a step stops it
const TrackDemo: React.FC = () => {
  const boxRef = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const el = boxRef.current;
    if (!el || prefersReducedMotion() || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setPlaying(true);
      observer.disconnect();
    }, { threshold: 0.5 });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!playing || idx >= TRACK_STEPS.length - 1) return;
    const timer = window.setTimeout(() => setIdx(idx + 1), 1800);
    return () => window.clearTimeout(timer);
  }, [playing, idx]);

  const { title, detail, Icon } = TRACK_STEPS[idx];
  return (
    <div className="hm-track" ref={boxRef}>
      <ol className="hm-track-steps">
        {TRACK_STEPS.map((s, i) => (
          <li key={s.label}>
            <button
              type="button"
              className={i < idx ? "is-done" : ""}
              aria-current={i === idx ? "step" : undefined}
              onClick={() => {
                setPlaying(false);
                setIdx(i);
              }}
            >
              <span className="hm-track-mark" aria-hidden="true">{i < idx ? <Check size={18} strokeWidth={3} /> : <s.Icon size={18} />}</span>
              {s.label}
            </button>
          </li>
        ))}
      </ol>
      <div className="hm-phone">
        <div className="hm-phone-top">Tu pedido</div>
        <div className="hm-phone-bar" aria-hidden="true">
          {TRACK_STEPS.map((s, i) => <i key={s.label} className={i <= idx ? "is-on" : ""} />)}
        </div>
        <div className="hm-phone-now" key={idx}>
          <span className="hm-phone-ico" aria-hidden="true"><Icon size={44} strokeWidth={1.8} /></span>
          <strong>{title}</strong>
          <span>{detail}</span>
        </div>
      </div>
    </div>
  );
};

type Listed = ReturnType<typeof withStatus>[number];

const RestaurantCard: React.FC<{ item: Listed }> = ({ item: { r, status } }) => {
  const cover = safeImage(r.coverImage) || safeImage(r.logo);
  return (
    <Link to={`/r/${encodeURIComponent(r.slug)}`} className={`hm-card${status && !status.isOpen ? " is-closed" : ""}`}>
      <span className="hm-card-photo">
        {cover && <img src={cover} alt="" loading="lazy" decoding="async" />}
        {r.promoText && <span className="hm-card-promo">{r.promoText}</span>}
      </span>
      <strong>{r.name}</strong>
      <span className="hm-card-food">{foodNames(r).slice(0, 2).join(", ") || "Restaurante"}</span>
      {status && <span className={`hm-card-status${status.isOpen ? " is-open" : ""}`}>{status.label.replace(" · ", ", ")}</span>}
    </Link>
  );
};

// The offer on the hero photo: a real one from a restaurant, or GoEats Plus when nobody has one
const HeroOffer: React.FC<{ item?: Listed }> = ({ item }) => {
  const cover = item && (safeImage(item.r.coverImage) || safeImage(item.r.logo));
  return (
    <Link to={item ? `/r/${encodeURIComponent(item.r.slug)}` : "/plus"} className="hm-offer">
      {cover && <img src={cover} alt="" decoding="async" />}
      <span className="hm-offer-text">
        <span>{item ? item.r.name : "GoEats Plus"}</span>
        <strong>{item ? item.r.promoText : "Envío $0 en todos tus pedidos"}</strong>
      </span>
      <span className="hm-offer-go">{item ? "Pedir" : "Ver"} <ArrowRight size={20} aria-hidden="true" /></span>
    </Link>
  );
};

export const LandingExperience: React.FC = () => {
  // null while they load
  const [restaurants, setRestaurants] = useState<PublicRestaurant[] | null>(null);

  const loadList = () =>
    apiRequest("/restaurants/public/list")
      .then((res) => setRestaurants((res.restaurants || []).filter((r: PublicRestaurant) => r.slug)))
      // What was on screen stays there if the signal fails
      .catch(() => setRestaurants((shown) => shown ?? []));
  useEffect(() => {
    loadList();
  }, []);
  useLive({ topics: ["restaurants-list"], watch: { name: "watch-list" }, waitMs: 1500 }, loadList);
  const now = useNow(); // Opens and closes by itself at its hour

  const listed = useMemo(() => withStatus(restaurants || [], now), [restaurants, now]);
  const foods = useMemo(() => getFoods(restaurants || []), [restaurants]);
  const loading = restaurants === null;
  const total = listed.length;
  // A closed restaurant's offer cannot be ordered now
  const offers = listed.filter((x) => x.r.promoText && x.status?.isOpen !== false).slice(0, 4);
  const openNow = listed.filter((x) => x.status?.isOpen).length;

  return (
    <div className="hm">
      <LandingHeader />

      <main>
        <section className="hm-hero" id="inicio">
          <div className="hm-hero-text">
            <h1>
              La c<img className="hm-mouth" src="/brand/boca-negra.png" alt="o" />mida
              <br />
              de Loja,
              <br />
              a tu puerta.
            </h1>
            <SearchBox id="hm-search-top" />
            <ul className="hm-perks">
              {total > 0 && (
                <li>
                  <Link to="/restaurants">
                    {openNow > 0 && <i aria-hidden="true" />}
                    {openNow > 0 ? `${openNow} ${openNow === 1 ? "local abierto" : "locales abiertos"} ahora` : `${total} ${total === 1 ? "restaurante" : "restaurantes"} de Loja`}
                  </Link>
                </li>
              )}
              <li>Paga en efectivo o transferencia</li>
            </ul>
          </div>
          <div className="hm-hero-photo">
            <Photo name="inicio-hamburguesa" alt="Bandeja con hamburguesas, papas y pollo crujiente" priority />
            {!loading && <HeroOffer item={offers[0]} />}
          </div>
        </section>

        {(loading || foods.length > 2) && (
          <section className="hm-foods" aria-label="Elige por antojo">
            <ul className="hm-wrap">
              {loading
                ? Array.from({ length: 8 }, (_, i) => <li key={i} className="hm-ghost is-food" aria-hidden="true" />)
                : foods.map((f) => (
                    <li key={f.name}>
                      <Link to={searchPath(f.name)}>
                        <img src={f.photo || ""} alt="" decoding="async" />
                        <strong>{f.name}</strong>
                      </Link>
                    </li>
                  ))}
            </ul>
          </section>
        )}

        {offers.length > 0 && (
          <section className="hm-offers" id="ofertas">
            <div className="hm-wrap">
              <h2>Ofertas para pedir hoy</h2>
              <ul>
                {offers.map(({ r }) => {
                  const cover = safeImage(r.coverImage) || safeImage(r.logo);
                  return (
                    <li key={r.id}>
                      <Link to={`/r/${encodeURIComponent(r.slug)}`}>
                        <span className="hm-offers-text">
                          <strong>{r.promoText}</strong>
                          <span>{r.name}</span>
                          <span className="hm-btn is-small">Pedir ahora</span>
                        </span>
                        {cover && <img src={cover} alt="" loading="lazy" decoding="async" />}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        )}

        {(loading || total > 0) && (
          <section className="hm-section" id="locales">
            <div className="hm-wrap">
              <div className="hm-head">
                <h2>{openNow > 0 ? "Pide ahora mismo" : "Restaurantes de Loja"}</h2>
                <Link to="/restaurants" className="hm-link">{total > 1 ? `Ver los ${total} locales` : "Ver restaurantes"} <ArrowRight size={18} aria-hidden="true" /></Link>
              </div>
              <ul className="hm-cards" aria-busy={loading}>
                {loading
                  ? Array.from({ length: 4 }, (_, i) => <li key={i} className="hm-ghost is-card" aria-hidden="true" />)
                  : listed.slice(0, 8).map((item) => <li key={item.r.id}><RestaurantCard item={item} /></li>)}
              </ul>
            </div>
          </section>
        )}

        <section className="hm-section is-cream" id="como-funciona">
          <div className="hm-wrap">
            <h2>Pedir toma tres pasos</h2>
            <ol className="hm-how">
              {HOW_STEPS.map((s, i) => (
                <li key={s.title}>
                  <Photo name={s.photo} alt={s.alt} />
                  <h3>{i + 1}. {s.title}</h3>
                  <p>{s.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="hm-section" id="seguimiento">
          <div className="hm-wrap hm-two">
            <div>
              <h2>Sabes dónde va tu pedido, todo el tiempo</h2>
              <p className="hm-lead">Desde la cocina hasta tu puerta, con el motorizado en el mapa.</p>
            </div>
            <TrackDemo />
          </div>
        </section>

        <section className="hm-plus" id="plus">
          <div className="hm-plus-photo">
            <Photo name="amigos-comiendo" alt="Dos personas disfrutan unas hamburguesas" />
          </div>
          <div className="hm-plus-text">
            <h2>Envío $0 en todos tus pedidos</h2>
            <p className="hm-lead">Con GoEats Plus pides a domicilio las veces que quieras y no pagas envío.</p>
            <Link to="/plus" className="hm-btn">Conocer GoEats Plus</Link>
          </div>
        </section>

        <section className="hm-local" id="restaurantes">
          <div className="hm-wrap hm-local-grid">
            <div className="hm-local-text">
              <h2>Tu local recibe, cocina y cobra en un solo sistema</h2>
              <ul>
                <li>Los pedidos de la web, las mesas y para llevar llegan a una sola pantalla de cocina.</li>
                <li>Cada mesa tiene su código QR: el cliente mira la carta y pide desde su celular.</li>
                <li>La caja calcula el vuelto, divide cuentas y te dice si cuadra al cerrar.</li>
              </ul>
              <Link to="/login?role=restaurant&mode=register" className="hm-btn">Registrar mi restaurante</Link>
            </div>
            <div className="hm-local-shots">
              <img className="is-kitchen" src="/pantallas/cocina.webp" width={728} height={1084} loading="lazy" decoding="async" alt="Pantalla de cocina de GoEats con los platos de la Mesa 2, sus notas y el tiempo que queda" />
              <img className="is-pay" src="/pantallas/cobro.webp" width={1120} height={1592} loading="lazy" decoding="async" alt="Pantalla de cobro de GoEats: total $23.90, paga con $50 y el vuelto es $26.10" />
            </div>
          </div>
        </section>

        <section className="hm-ride" id="repartidores">
          <Photo name="repartidor-moto" alt="Repartidor en moto con la caja de pedidos" />
          <div className="hm-wrap">
            <div className="hm-ride-text">
              <h2>Reparte cuando tú quieras</h2>
              <p className="hm-lead">Te conectas, ves los pedidos listos cerca de ti y tomas los que te sirven.</p>
              <Link to="/login?role=driver&mode=register" className="hm-btn">Quiero repartir</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="hm-footer">
        <div className="hm-wrap">
          <div className="hm-footer-ask">
            <h2>¿Qué se te antoja hoy?</h2>
            <SearchBox id="hm-search-end" />
          </div>
          <nav className="hm-footer-cols" aria-label="Enlaces del sitio">
            <div className="hm-footer-brand"><BrandLogo size={48} color="negra" /></div>
            <div>
              <h3>Para clientes</h3>
              <Link to="/restaurants">Ver restaurantes</Link>
              <Link to="/plus">GoEats Plus</Link>
              <Link to="/login?role=customer&mode=register">Crear mi cuenta</Link>
            </div>
            <div>
              <h3>Para negocios</h3>
              <Link to="/login?role=restaurant&mode=register">Registrar mi restaurante</Link>
              <Link to="/login?role=driver&mode=register">Quiero repartir</Link>
            </div>
            <div>
              <h3>Ayuda</h3>
              <Link to="/support">Escríbenos</Link>
              <Link to="/privacidad">Política de privacidad</Link>
            </div>
          </nav>
          <p className="hm-footer-end">© {new Date().getFullYear()} GoEats. Hecho en Loja, Ecuador.</p>
        </div>
      </footer>
    </div>
  );
};
