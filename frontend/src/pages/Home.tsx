// Main page of the web: people order from here. Restaurants, couriers and Plus have their own pages
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, MapPin, Star, X } from "lucide-react";
import { OpenOrderStrip } from "../components/CustomerOrderAlerts";
import { Photo } from "../components/Photo";
import { SearchBox, SiteFooter, SiteHeader } from "../components/site/SiteChrome";
import { TrackDemo } from "../components/site/TrackDemo";
import { foodNames, getFoods, matchesSearch, money, planMonths, safeImage } from "../components/site/storeRules";
import { useStore, useTerms, type Listed, type PromoDish } from "../components/site/useStore";
import { useAuth } from "../context/AuthContext";
import { canShop } from "../utils/shopper";
import { apiRequest } from "../utils/api";
import type { SavedAddress } from "../utils/addresses";

type Only = "all" | "open" | "promo";
const FILTERS: { id: Only; label: string }[] = [
  { id: "all", label: "Todos" },
  { id: "open", label: "Abiertos ahora" },
  { id: "promo", label: "Con promoción" },
];

const menuPath = (slug: string) => `/r/${encodeURIComponent(slug)}`;

const RestaurantCard: React.FC<{ item: Listed }> = ({ item: { r, status } }) => {
  const cover = safeImage(r.coverImage) || safeImage(r.logo);
  return (
    <Link to={menuPath(r.slug)} className={`st-card${status && !status.isOpen ? " is-closed" : ""}`}>
      <span className="st-card-photo">
        {cover ? <img src={cover} alt="" loading="lazy" decoding="async" /> : <span aria-hidden="true">{r.name[0]}</span>}
        {r.promoText && <span className="st-tag">{r.promoText}</span>}
      </span>
      <span className="st-card-name">
        <strong>{r.name}</strong>
        {(r.ratingCount ?? 0) > 0 && r.ratingAverage != null && <span className="st-rate"><Star size={15} fill="currentColor" aria-hidden="true" /> {r.ratingAverage.toFixed(1)}</span>}
      </span>
      <span className="st-soft">{foodNames(r).slice(0, 2).join(", ") || "Restaurante"}</span>
      {status && <span className={`st-status${status.isOpen ? " is-open" : ""}`}>{status.label.replace(" · ", ", ")}</span>}
    </Link>
  );
};

const DishCard: React.FC<{ dish: PromoDish; cover?: string | null }> = ({ dish, cover }) => {
  const image = safeImage(dish.image) || safeImage(cover);
  return (
    <Link to={menuPath(dish.restaurant.slug)} className="st-dish">
      <span className="st-card-photo">{image ? <img src={image} alt="" loading="lazy" decoding="async" /> : <span aria-hidden="true">{dish.name[0]}</span>}</span>
      <strong>{dish.name}</strong>
      <span className="st-soft">{dish.restaurant.name}</span>
      <span className="st-price">
        <b>{money(dish.price)}</b>
        {dish.regularPrice && <s><span className="sr-only">Antes </span>{money(dish.regularPrice)}</s>}
      </span>
      {dish.plusPrice && <span className="st-plus-price">Con Plus {money(dish.plusPrice)}</span>}
    </Link>
  );
};

// Where a customer with an account receives the order. The order itself asks for it again
const DeliverTo: React.FC = () => {
  const { user } = useAuth();
  const [place, setPlace] = useState<SavedAddress | null | undefined>();
  useEffect(() => {
    if (!canShop(user?.role)) return;
    apiRequest("/orders/customer/addresses")
      .then((res) => setPlace((res.addresses || []).find((a: SavedAddress) => a.isDefault) || res.addresses?.[0] || null))
      .catch(() => undefined);
  }, [user?.role, user?.id]);
  if (!canShop(user?.role) || place === undefined) return null;
  return (
    <Link to={place ? "/customer/profile" : "/customer/location-setup?new=1"} className="st-place">
      <MapPin size={20} aria-hidden="true" />
      <span>{place ? <>Entregar en <strong>{place.label}</strong>, {place.address}</> : "Agrega tu dirección"}</span>
      <u>{place ? "Cambiar" : "Agregar"}</u>
    </Link>
  );
};

export const Home: React.FC = () => {
  const { user } = useAuth();
  const { loading, listed, dishes, openNow } = useStore();
  const terms = useTerms();
  const [params, setParams] = useSearchParams();
  const [only, setOnly] = useState<Only>("all");
  const listRef = useRef<HTMLElement>(null);
  const wanted = params.get("q") || "";

  const foods = useMemo(() => getFoods(listed.map((x) => x.r).sort((a, b) => a.id - b.id)), [listed]);
  const covers = useMemo(() => new Map(listed.map((x) => [x.r.id, x.r.coverImage])), [listed]);
  const dishNames = useMemo(() => {
    const names = new Map<number, string[]>();
    dishes.forEach((d) => names.set(d.restaurant.id, [...(names.get(d.restaurant.id) || []), d.name]));
    return names;
  }, [dishes]);

  const shown = listed.filter(({ r, status }) =>
    (only !== "open" || status?.isOpen) && (only !== "promo" || r.promoText) && matchesSearch(r, wanted, dishNames.get(r.id)));
  const search = (text: string) => {
    setParams(text ? { q: text } : {}, { preventScrollReset: true });
    setOnly("all");
    if (text) listRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const best = dishes[0];
  const bestPhoto = best && (safeImage(best.image) || safeImage(covers.get(best.restaurant.id)));
  const cheapest = terms?.plans.length ? Math.min(...terms.plans.map((p) => p.amount / planMonths(p.period))) : null;
  const isPlus = !!user?.isPlus;

  return (
    <div className="st">
      <SiteHeader />
      <main id="contenido">
        <section className="st-wrap st-hero">
          <div className="st-hero-text">
            <h1>La c<img className="st-mouth" src="/brand/boca-roja.png" alt="o" />mida de Loja, a tu puerta</h1>
            <SearchBox value={wanted} onSearch={search} />
            <DeliverTo />
            <ul className="st-perks">
              {openNow > 0 && <li><i aria-hidden="true" />{openNow} {openNow === 1 ? "local abierto" : "locales abiertos"} ahora</li>}
              <li>Paga en efectivo o por transferencia</li>
            </ul>
          </div>
          <div className="st-hero-photo">
            <Photo name="inicio-hamburguesa" alt="Bandeja con hamburguesas, papas y pollo crujiente" priority />
            {best && (
              <Link to={menuPath(best.restaurant.slug)} className="st-offer">
                {bestPhoto && <img src={bestPhoto} alt="" decoding="async" />}
                <span><strong>{best.name}</strong><span>{best.restaurant.name}</span></span>
                <b>{money(best.price)}{best.regularPrice && <s><span className="sr-only">Antes </span>{money(best.regularPrice)}</s>}</b>
              </Link>
            )}
          </div>
        </section>

        {canShop(user?.role) && <div className="st-wrap"><OpenOrderStrip /></div>}

        {(loading || foods.length > 2) && (
          <section className="st-foods" aria-label="Elige por antojo">
            <ul className="st-wrap">
              {loading
                ? Array.from({ length: 8 }, (_, i) => <li key={i} className="st-ghost is-food" aria-hidden="true" />)
                : foods.map((f) => (
                    <li key={f.name}>
                      <button type="button" aria-pressed={wanted === f.name} onClick={() => search(wanted === f.name ? "" : f.name)}>
                        <img src={f.photo || ""} alt="" decoding="async" />
                        <strong>{f.name}</strong>
                      </button>
                    </li>
                  ))}
            </ul>
          </section>
        )}

        {dishes.length > 0 && (
          <section className="st-section is-tight" id="promociones">
            <div className="st-wrap">
              <h2>Platos en promoción hoy</h2>
              <ul className="st-dishes">
                {dishes.map((d) => <li key={d.id}><DishCard dish={d} cover={covers.get(d.restaurant.id)} /></li>)}
              </ul>
            </div>
          </section>
        )}

        <section className="st-section is-tight" id="locales" ref={listRef}>
          <div className="st-wrap">
            <div className="st-head">
              <h2>{wanted ? `Resultados para “${wanted}”` : "Restaurantes de Loja"}</h2>
              <Link to="/restaurants" className="st-link">Ver por categorías <ArrowRight size={18} aria-hidden="true" /></Link>
            </div>
            <div className="st-chips" role="group" aria-label="Filtrar restaurantes">
              {FILTERS.map((f) => <button key={f.id} type="button" aria-pressed={only === f.id} onClick={() => setOnly(f.id)}>{f.label}</button>)}
              {wanted && <button type="button" onClick={() => search("")}>{wanted} <X size={18} aria-label="Quitar" /></button>}
            </div>
            <ul className="st-cards" aria-busy={loading} aria-live="polite">
              {loading
                ? Array.from({ length: 8 }, (_, i) => <li key={i} className="st-ghost is-card" aria-hidden="true" />)
                : shown.slice(0, 12).map((item) => <li key={item.r.id}><RestaurantCard item={item} /></li>)}
            </ul>
            {!loading && shown.length === 0 && (
              <div className="st-none">
                <p>{listed.length === 0 ? "No pudimos cargar los restaurantes. Revisa tu conexión." : "No hay locales con ese filtro."}</p>
                {listed.length > 0 && <button type="button" className="st-btn is-line" onClick={() => search("")}>Ver todos los locales</button>}
              </div>
            )}
            {/* A phone shows the first six, see site.css */}
            {shown.length > 6 && <Link to="/restaurants" className={`st-btn is-line st-more${shown.length > 12 ? "" : " is-phone"}`}>Ver los {shown.length} locales</Link>}
          </div>
        </section>

        {!isPlus && (
          <section className="st-wrap" aria-label="GoEats Plus">
            <Link to="/plus" className="st-plus">
              <span className="st-plus-photo"><Photo name="mesa-compartida" alt="" /></span>
              <span className="st-plus-text">
                <strong>Con GoEats Plus, tu envío cuesta $0</strong>
                <span>{cheapest ? `Desde ${money(cheapest)} al mes. ` : ""}También pagas menos en los platos en promoción.</span>
                <span className="st-btn">Conocer GoEats Plus</span>
              </span>
            </Link>
          </section>
        )}

        <section className="st-section" id="seguimiento">
          <div className="st-wrap st-two">
            <div>
              <h2>Mira tu pedido desde la cocina hasta tu puerta</h2>
              <p className="st-lead">Te avisamos en cada paso y ves al motorizado en el mapa. No hace falta llamar al local.</p>
            </div>
            <TrackDemo />
          </div>
        </section>

        <section className="st-section is-last" id="trabaja">
          <div className="st-wrap">
            <h2>Trabaja con GoEats</h2>
            <ul className="st-doors">
              <li>
                <Link to="/para-restaurantes">
                  <Photo name="chef-fuego" alt="" />
                  <h3>Tengo un restaurante</h3>
                  <p>Pedidos, mesas, cocina y caja en un solo sistema. No cobramos comisión por la comida.</p>
                  <span className="st-link">Ver el sistema para restaurantes <ArrowRight size={18} aria-hidden="true" /></span>
                </Link>
              </li>
              <li>
                <Link to="/para-motorizados">
                  <Photo name="repartidor-moto" alt="" />
                  <h3>Quiero repartir</h3>
                  <p>En moto, auto o bicicleta. El cliente te paga el envío a ti, en la puerta.</p>
                  <span className="st-link">Ver cuánto se gana <ArrowRight size={18} aria-hidden="true" /></span>
                </Link>
              </li>
            </ul>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
};
