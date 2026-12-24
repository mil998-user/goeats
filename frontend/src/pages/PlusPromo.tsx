// GoEats Plus: what it gives, how much is saved and the purchase itself
import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Check, Minus, X } from "lucide-react";
import { Photo } from "../components/Photo";
import { PlusCheckout, type PlusPlan } from "../components/PlusCheckout";
import { Faq, SiteFooter, SiteHeader, Slider } from "../components/site/SiteChrome";
import { money, planMonths, plusSaving, type CourierTerms } from "../components/site/storeRules";
import { useStore, useTerms } from "../components/site/useStore";
import { useAuth } from "../context/AuthContext";
import { canShop } from "../utils/shopper";
import "../styles/plus.css";

const PLANS_LINK = "/login?role=customer&mode=register&returnTo=%2Fplus%23pricing-plans";

const Savings: React.FC<{ courier: CourierTerms; monthly: number }> = ({ courier, monthly }) => {
  const [orders, setOrders] = useState(6);
  const [km, setKm] = useState(2.5);
  const { shipping, saving } = plusSaving(courier, orders, km, monthly);
  return (
    <section className="st-section" id="ahorro">
      <div className="st-wrap st-two">
        <div>
          <h2>Calcula tu ahorro en envíos</h2>
          <Slider id="st-orders" label="Pedidos a domicilio al mes" value={orders} min={1} max={20} step={1} show={`${orders}`} onChange={setOrders} />
          <Slider id="st-far" label="Distancia hasta tus locales" value={km} min={0.5} max={8} step={0.5} show={`${km} km`} onChange={setKm} />
        </div>
        <dl className="st-bill" aria-live="polite">
          <div><dt>Envíos sin Plus</dt><dd>{money(shipping)}</dd></div>
          <div><dt>Envíos con Plus</dt><dd>$0.00</dd></div>
          <div><dt>Plan de un mes</dt><dd>{money(monthly)}</dd></div>
          <div className="is-total">
            <dt>{saving > 0 ? "Ahorras al mes" : "Este mes te conviene sin Plus"}</dt>
            <dd>{saving > 0 ? money(saving) : "Pide más seguido"}</dd>
          </div>
        </dl>
      </div>
    </section>
  );
};

export const PlusPromo: React.FC = () => {
  const { user, isAuthenticated } = useAuth();
  const { hash } = useLocation();
  const terms = useTerms();
  const { dishes } = useStore();
  const [selected, setSelected] = useState<PlusPlan | null>(null);

  const plans = terms?.plans ?? [];
  const isCustomer = canShop(user?.role);
  const perMonth = (p: PlusPlan) => p.amount / planMonths(p.period);
  const cheapest = plans.length ? plans.reduce((a, b) => (perMonth(b) < perMonth(a) ? b : a)) : null;
  const monthly = plans.find((p) => planMonths(p.period) === 1);
  const example = dishes.find((d) => d.plusPrice && d.regularPrice);

  // Coming back from the sign up, straight to the plans
  const ready = plans.length > 0;
  useEffect(() => {
    if (ready && hash === "#pricing-plans") document.getElementById("pricing-plans")?.scrollIntoView();
  }, [hash, ready]);

  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  return (
    <div className="st">
      <SiteHeader />
      <main id="contenido">
        <section className="st-wrap st-hero">
          <div className="st-hero-text">
            <h1>Envío $0 en todos tus pedidos a domicilio</h1>
            <p className="st-lead">Con GoEats Plus pides las veces que quieras, a cualquier local, y pagas menos en los platos en promoción.{cheapest && ` Desde ${money(perMonth(cheapest))} al mes.`}</p>
            <div className="st-actions"><a href="#pricing-plans" className="st-btn is-main">{user?.isPlus ? "Renovar mi plan" : "Ver los planes"}</a></div>
          </div>
          <div className="st-hero-photo">
            <Photo name="mesa-compartida" alt="Dos personas comparten una pizza y hamburguesas" priority />
            <div className="st-offer is-plain"><span><strong>Envío a domicilio</strong><span>Con GoEats Plus</span></span><b>$0.00</b></div>
          </div>
        </section>

        <section className="st-section" id="beneficios">
          <div className="st-wrap st-two">
            <div>
              <h2>Qué cambia con Plus</h2>
              <p className="st-lead">Los mismos locales y los mismos platos. Cambia lo que pagas.</p>
            </div>
            <table className="st-table">
              <thead><tr><td /><th scope="col">Sin Plus</th><th scope="col">Con Plus</th></tr></thead>
              <tbody>
                <tr><th scope="row">Envío a domicilio</th><td>{terms ? `Desde ${money(terms.courier.basePrice)}` : "Según la distancia"}</td><td><strong>$0.00</strong></td></tr>
                <tr><th scope="row">{example ? `${example.name}, en promoción` : "Platos en promoción"}</th><td>{example ? money(example.price) : "Precio de promoción"}</td><td><strong>{example?.plusPrice ? money(example.plusPrice) : "Un precio menor"}</strong></td></tr>
                <tr><th scope="row">Bono de GoEats al motorizado</th><td><Minus size={20} aria-label="No" /></td><td><strong>{terms ? money(terms.courier.plusDriverBonus) : <Check size={20} aria-label="Sí" />}</strong></td></tr>
              </tbody>
            </table>
          </div>
        </section>

        {terms && monthly && <Savings courier={terms.courier} monthly={monthly.amount} />}

        <section className="st-section" id="pricing-plans">
          <div className="st-wrap">
            <h2>Elige tu plan</h2>
            <p className="st-lead">Todos los planes dan lo mismo. Solo cambia cuánto dura. No se renuevan solos.</p>
            {!terms ? (
              <p className="st-lead" role="status">Cargando los planes…</p>
            ) : plans.length === 0 ? (
              <p className="st-lead">No hay planes disponibles por ahora.</p>
            ) : (
              <ul className="st-plans">
                {plans.map((plan) => {
                  const best = plan.id === cheapest?.id && plans.length > 1;
                  return (
                    <li key={plan.id} className={best ? "is-best" : ""}>
                      <h3>{plan.name.replace(/^Plan Plus /i, "")}</h3>
                      {best && <span className="st-tag">El menor precio al mes</span>}
                      <p className="st-plan-price"><b>{money(plan.amount)}</b> / {plan.period || "mes"}</p>
                      <p className="st-soft">{planMonths(plan.period) > 1 ? `Equivale a ${money(perMonth(plan))} al mes` : "Para probarlo un mes"}</p>
                      {!isAuthenticated ? (
                        <Link to={PLANS_LINK} className={`st-btn${best ? " is-main" : " is-line"}`}>Crear cuenta y elegir</Link>
                      ) : (
                        <button type="button" className={`st-btn${best ? " is-main" : " is-line"}`} disabled={!isCustomer} onClick={() => setSelected(plan)}>
                          {!isCustomer ? "Solo para clientes" : user?.isPlus ? "Renovar" : "Elegir este plan"}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {!isAuthenticated && <p className="st-soft">¿Ya tienes cuenta? <Link to="/login?role=customer&returnTo=%2Fplus%23pricing-plans">Inicia sesión</Link></p>}
          </div>
        </section>

        <Faq
          items={[
            { q: "¿Cómo se paga?", a: "Con tarjeta por PayPhone o por transferencia. La tarjeta activa tu plan al confirmarse el pago; la transferencia, cuando GoEats revisa tu comprobante." },
            { q: "¿Se renueva solo?", a: "No. Al terminar el tiempo que pagaste, tu cuenta vuelve a ser normal. Si renuevas antes, el tiempo nuevo se suma al que te queda." },
            { q: "¿Hay un pedido mínimo o un límite de envíos?", a: "No. El envío cuesta $0 en cada pedido a domicilio mientras tu plan esté activo." },
            { q: "¿El motorizado pierde por mi envío gratis?", a: "No. GoEats le paga el envío completo y además un bono." },
            { q: "¿Sirve en todos los locales?", a: "Sí, en todos los restaurantes de GoEats." },
          ]}
        />
      </main>
      <SiteFooter />

      {selected && (
        <div className="global-modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setSelected(null); }}>
          <div className="global-modal-card" role="dialog" aria-modal="true" aria-labelledby="plus-buy" style={{ maxWidth: "440px", padding: "20px" }}>
            <div className="pk-head">
              <h2 id="plus-buy">{user?.isPlus ? "Renovar GoEats Plus" : "Comprar GoEats Plus"}</h2>
              <button type="button" onClick={() => setSelected(null)} aria-label="Cerrar"><X size={22} aria-hidden="true" /></button>
            </div>
            <PlusCheckout plan={selected} />
          </div>
        </div>
      )}
    </div>
  );
};
