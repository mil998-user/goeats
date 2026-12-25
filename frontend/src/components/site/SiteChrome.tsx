// Header, footer and small pieces shared by the public pages: ordering, restaurants, couriers and Plus
import React, { useEffect, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { Menu, Search, X } from "lucide-react";
import { BrandLogo } from "../BrandLogo";
import { PlaceButton } from "./PlaceBar";
import { useAuth } from "../../context/AuthContext";
import { IS_APP } from "../../platform/app";
import { canShop, workPlace } from "../../utils/shopper";
import "../../styles/site.css";

export const REGISTER = {
  any: "/login?mode=register", // Asks which kind of account
  restaurant: "/login?role=restaurant&mode=register",
  driver: "/login?role=driver&mode=register",
};

const SECTIONS = [
  { to: "/", label: "Pedir comida" },
  { to: "/plus", label: "GoEats Plus" },
  { to: "/para-restaurantes", label: "Para restaurantes" },
  { to: "/para-motorizados", label: "Para motorizados" },
];

interface HeaderProps {
  /** Main button of the page. Without it, the header offers to create an account */
  action?: { to: string; label: string; short: string };
}

export const SiteHeader: React.FC<HeaderProps> = ({ action }) => {
  const { isAuthenticated, user } = useAuth();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // The app has its own bar below; the pages for restaurants and couriers belong to the web
  if (IS_APP) {
    return (
      <header className="st-header">
        <div className="st-wrap st-nav"><Link to="/restaurants" className="st-brand" aria-label="GoEats, ir a restaurantes"><BrandLogo size={32} color="roja" /></Link><PlaceButton /></div>
      </header>
    );
  }

  const close = () => setOpen(false);
  const work = workPlace(user?.role);
  const button = action ?? (isAuthenticated ? (canShop(user?.role) ? { to: "/customer/dashboard", label: "Mis pedidos", short: "Pedidos" } : { to: "/login", label: "Ir a mi panel", short: "Mi panel" }) : { to: REGISTER.any, label: "Crear cuenta", short: "Crear cuenta" });
  return (
    <header className="st-header">
      <a className="st-skip" href="#contenido">Ir al contenido</a>
      <div className="st-wrap st-nav">
        <Link to="/" className="st-brand" aria-label="GoEats, ir al inicio" onClick={close}><BrandLogo size={34} color="roja" /></Link>
        <nav id="st-links" className={`st-links${open ? " is-open" : ""}`} aria-label="Secciones de GoEats">
          {SECTIONS.map((s) => <NavLink key={s.to} to={s.to} end onClick={close}>{s.label}</NavLink>)}
          {/* With a session open, /login takes each role to its own screen */}
          <Link to={work?.to ?? "/login"} className="st-login" onClick={close}>{work?.label ?? (isAuthenticated ? "Mi cuenta" : "Iniciar sesión")}</Link>
        </nav>
        {/* The pages for restaurants and couriers do not deliver */}
        {!action && <PlaceButton />}
        <Link to={button.to} className="st-btn is-small" onClick={close}>
          <span className="st-long">{button.label}</span><span className="st-short">{button.short}</span>
        </Link>
        <button type="button" className="st-menu" onClick={() => setOpen((o) => !o)} aria-label={open ? "Cerrar menú" : "Abrir menú"} aria-expanded={open} aria-controls="st-links">
          {open ? <X size={24} aria-hidden="true" /> : <Menu size={24} aria-hidden="true" />}
        </button>
      </div>
    </header>
  );
};

export const SiteFooter: React.FC = () => {
  if (IS_APP) return null;
  return (
    <footer className="st-footer">
      <div className="st-wrap">
        <nav className="st-footer-cols" aria-label="Enlaces del sitio">
          <div className="st-footer-brand">
            <BrandLogo size={44} color="roja" />
            <p>Comida a domicilio, para llevar y en la mesa.</p>
          </div>
          <div>
            <h3>Pedir</h3>
            <Link to="/restaurants">Todos los restaurantes</Link>
            <Link to="/plus">GoEats Plus</Link>
            <Link to={REGISTER.any}>Crear mi cuenta</Link>
          </div>
          <div>
            <h3>Trabajar con GoEats</h3>
            <Link to="/para-restaurantes">Para restaurantes</Link>
            <Link to="/para-motorizados">Para motorizados</Link>
            <Link to="/login">Iniciar sesión</Link>
          </div>
          <div>
            <h3>Ayuda</h3>
            <Link to="/support">Escríbenos</Link>
            <Link to="/privacidad">Política de privacidad</Link>
            <Link to="/eliminar-cuenta">Eliminar mi cuenta</Link>
          </div>
        </nav>
        <p className="st-footer-end">© {new Date().getFullYear()} GoEats.</p>
      </div>
    </footer>
  );
};

export const SearchBox: React.FC<{ value: string; onSearch: (text: string) => void }> = ({ value, onSearch }) => {
  const [text, setText] = useState(value);
  // A craving chosen below, or the filter removed, is also seen here
  useEffect(() => setText(value), [value]);
  return (
    <form className="st-search" role="search" onSubmit={(e) => { e.preventDefault(); onSearch(text.trim()); }}>
      <Search size={22} aria-hidden="true" />
      <label htmlFor="st-search" className="sr-only">Busca un plato o un restaurante</label>
      <input id="st-search" type="search" enterKeyHint="search" autoComplete="off" placeholder="Busca un plato o un local" value={text} onChange={(e) => setText(e.target.value)} />
      <button type="submit">Buscar</button>
    </form>
  );
};

export const Faq: React.FC<{ items: { q: string; a: React.ReactNode }[] }> = ({ items }) => (
  <section className="st-section" id="preguntas">
    <div className="st-wrap st-faq">
      <h2>Preguntas frecuentes</h2>
      <div>
        {items.map(({ q, a }) => (
          <details key={q}>
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
      </div>
    </div>
  </section>
);

export const Steps: React.FC<{ id: string; title: string; items: { title: string; text: React.ReactNode }[]; children?: React.ReactNode }> = ({ id, title, items, children }) => (
  <section className="st-section" id={id}>
    <div className="st-wrap">
      <h2>{title}</h2>
      <ol className="st-steps">
        {items.map((s, i) => (
          <li key={s.title}>
            <span className="st-num" aria-hidden="true">{i + 1}</span>
            <h3>{s.title}</h3>
            <p>{s.text}</p>
          </li>
        ))}
      </ol>
      {children}
    </div>
  </section>
);

// A number that is chosen by dragging
export const Slider: React.FC<{ id: string; label: string; value: number; min: number; max: number; step: number; show: string; onChange: (n: number) => void }> = ({ id, label, value, min, max, step, show, onChange }) => (
  <div className="st-slider">
    <label htmlFor={id}>{label}</label>
    <output htmlFor={id}>{show}</output>
    <input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={show} onChange={(e) => onChange(Number(e.target.value))} />
  </div>
);
