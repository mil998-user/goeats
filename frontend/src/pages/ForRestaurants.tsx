// Everything a restaurant owner wants to know before joining. Only what the system does today
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Banknote, Check, ChefHat, ClipboardList, Package, QrCode, Receipt, Users } from "lucide-react";
import { Photo } from "../components/Photo";
import { Faq, REGISTER, SiteFooter, SiteHeader, Slider, Steps } from "../components/site/SiteChrome";
import { courierGain, money } from "../components/site/storeRules";
import { useTerms } from "../components/site/useStore";
import { annualSaving, freeText, planDay, type PlanOffer } from "../utils/restaurantPlan";
import { useNow } from "../utils/useNow";

const EXAMPLE_KM = 2;

// A home delivery, cent by cent
const MoneySplit: React.FC = () => {
  const terms = useTerms();
  const [food, setFood] = useState(20);
  const fare = terms ? courierGain(terms.courier, EXAMPLE_KM).fare : null;
  return (
    <section className="st-section" id="dinero">
      <div className="st-wrap st-two">
        <div>
          <h2>De la comida, todo es tuyo</h2>
          <p className="st-lead">El restaurante no paga comisión por pedido. El envío lo paga el cliente al motorizado, así que tampoco sale de tu caja.</p>
          <Slider id="st-food" label="Si el cliente pide comida por" value={food} min={5} max={60} step={1} show={money(food)} onChange={setFood} />
        </div>
        <dl className="st-bill">
          <div><dt>El cliente pide comida por</dt><dd>{money(food)}</dd></div>
          <div><dt>Comisión de GoEats a tu local</dt><dd>$0.00</dd></div>
          <div className="is-total"><dt>Tu local recibe</dt><dd>{money(food)}</dd></div>
          <div><dt>Envío{fare !== null && `, a ${EXAMPLE_KM} km`}. Lo cobra el motorizado</dt><dd>{fare !== null ? money(fare) : "Aparte"}</dd></div>
        </dl>
      </div>
    </section>
  );
};

const FLOW = [
  { title: "Mesas", text: "El mesero toma el pedido en su celular, o el cliente lo hace con el código QR de su mesa. Puedes unir mesas y dividir la cuenta por platos o en partes iguales.", image: "mesas", alt: "Pantalla de mesas de GoEats: tres mesas ocupadas, con su consumo y el tiempo que llevan", w: 1280, h: 1090 },
  { title: "Cocina", text: "Los pedidos de la web, las mesas y para llevar llegan a una sola pantalla, con las notas de cada plato y el tiempo que queda.", image: "cocina", alt: "Pantalla de cocina de GoEats con los platos de la Mesa 2 y sus notas", w: 728, h: 1084 },
  { title: "Cobro", text: "Efectivo, tarjeta, transferencia o dividido. Calcula el vuelto y emite nota de venta o factura.", image: "cobro", alt: "Pantalla de cobro de GoEats: total $23.90, paga con $50 y el vuelto es $26.10", w: 1120, h: 1592 },
  { title: "Caja", text: "Sabes cuánto efectivo debe haber en cualquier momento, con cada venta y cada gasto. Al cerrar te dice si cuadra.", image: "caja", alt: "Pantalla de caja de GoEats: efectivo que debe haber, ventas, entradas y salidas", w: 1010, h: 1280 },
];

const SystemTour: React.FC = () => {
  const [at, setAt] = useState(0);
  const shot = FLOW[at];
  return (
    <section className="st-section" id="sistema">
      <div className="st-wrap st-tour">
        <div>
          <h2>Del pedido al cierre de caja</h2>
          <ol className="st-tour-list">
            {FLOW.map((f, i) => (
              <li key={f.title}>
                <button type="button" aria-expanded={i === at} aria-controls="st-shot" onClick={() => setAt(i)}>
                  <strong>{f.title}</strong>
                </button>
                {i === at && <p>{f.text}</p>}
              </li>
            ))}
          </ol>
        </div>
        <div className="st-shot" id="st-shot">
          <img key={shot.image} src={`/pantallas/${shot.image}.webp`} width={shot.w} height={shot.h} alt={shot.alt} loading="lazy" decoding="async" />
        </div>
      </div>
    </section>
  );
};

const KITCHENS = [
  { title: "Con pantalla", need: "Una tablet, un televisor o una computadora en cocina", rows: ["Cocina marca cada plato cuando está listo", "Ves el tiempo de cada pedido", "El mesero recibe el aviso para servir"] },
  { title: "Solo con comandas", need: "Una impresora de tickets de 58 u 80 mm", rows: ["Cada pedido sale impreso, sin equipos en cocina", "Si algo no se imprimió, el sistema te avisa", "Caja marca \"Está listo\" con un toque"] },
];

// Prices and free stage as the administrator has them today
const Pricing: React.FC<{ offer: PlanOffer; free: string | null }> = ({ offer, free }) => {
  const { monthly, annual, promo } = offer;
  const saving = annualSaving(offer);
  const price = ({ amount, regular }: PlanOffer["monthly"]) => <>{money(amount)} {amount < regular && <s>{money(regular)}</s>}</>;
  return (
    <section className="st-section" id="precio">
      <div className="st-wrap">
        <h2>{free ? "Empieza gratis" : "Un solo precio, todo incluido"}</h2>
        <p className="st-lead">
          {free ? `${free}. Después eliges pagar por mes o por año.` : "Eliges pagar por mes o por año."} Nunca pagas comisión por pedido.
          {promo && ` Promoción: ${promo.percent} % menos hasta el ${planDay(promo.endsAt)}.`}
        </p>
        <ul className="st-pair">
          {free && (
            <li>
              <h3>Ahora: gratis</h3>
              <p>{free}.</p>
              <ul>{["Todas las funciones de esta página", "Registrar tu local no cuesta", "No pedimos tarjeta"].map((r) => <li key={r}><Check size={20} aria-hidden="true" /> {r}</li>)}</ul>
            </li>
          )}
          <li>
            <h3>{free ? "Después: " : ""}{price(monthly)} al mes</h3>
            <p>O {price(annual)} al año{saving > 0 && <>. Ahorras {money(saving)}</>}.</p>
            <ul>{["Todas las funciones, sin planes recortados", "No se renueva solo", "Te avisamos antes de que venza"].map((r) => <li key={r}><Check size={20} aria-hidden="true" /> {r}</li>)}</ul>
          </li>
        </ul>
        <p className="st-lead" style={{ marginTop: 24, marginBottom: 0 }}>
          ¿Tienes varios locales? {offer.branch.monthly.amount > 0 ? <>Cada sucursal suma {price(offer.branch.monthly)} al mes o {price(offer.branch.annual)} al año, en un solo pago.</> : "Tus sucursales no cuestan más."}
        </p>
      </div>
    </section>
  );
};

const FEATURES = [
  { Icon: ClipboardList, title: "Pedidos", items: ["Domicilio, para llevar y en mesa", "Aceptar, rechazar o avisar una demora", "Reservas de mesa"] },
  { Icon: QrCode, title: "Carta y QR", items: ["Platos con foto, tamaños e ingredientes a elegir", "Código QR por mesa, para ver la carta o también pedir", "Platos agotados y límite por día"] },
  { Icon: ChefHat, title: "Cocina", items: ["Pantalla o solo comandas", "Notas del cliente en cada plato", "Tiempos e historial"] },
  { Icon: Banknote, title: "Caja", items: ["Varias cajas y turnos", "Entradas, gastos y cierre", "Cuentas divididas"] },
  { Icon: Receipt, title: "Facturación", items: ["Nota de venta y factura electrónica con tu firma", "Datos del cliente guardados", "Copia en PDF"] },
  { Icon: Package, title: "Inventario", items: ["Recetas que descuentan insumos", "Compras y proveedores", "Aviso de existencias bajas"] },
  { Icon: Users, title: "Equipo", items: ["Accesos para cajero, mesero y cocina", "Cada uno ve solo lo suyo", "Quién atendió y quién preparó"] },
];

export const ForRestaurants: React.FC = () => {
  const terms = useTerms();
  const now = useNow();
  const min = terms?.minPromoDishes ?? 1;
  const offer = terms?.restaurantPlan;
  const free = offer ? freeText(offer, now) : null;
  return (
    <div className="st">
      <SiteHeader action={{ to: REGISTER.restaurant, label: "Registrar mi restaurante", short: "Registrarme" }} />
      <main id="contenido">
        <section className="st-wrap st-hero">
          <div className="st-hero-text">
            <h1>El sistema completo para tu restaurante</h1>
            <p className="st-lead">Pedidos a domicilio, mesas, cocina, caja y facturas en un solo lugar. {free ? `${free} y sin` : "Sin"} comisión por la comida que vendes.</p>
            <div className="st-actions">
              <Link to={REGISTER.restaurant} className="st-btn is-main">Registrar mi restaurante</Link>
              <a href="#sistema" className="st-btn is-line">Ver el sistema</a>
            </div>
          </div>
          <div className="st-hero-photo is-screen">
            <Photo name="chef-fuego" alt="Cocinero saltea en una sartén con fuego en la cocina de un restaurante" priority />
            <img className="st-hero-shot" src="/pantallas/cocina.webp" width={728} height={1084} alt="Pantalla de cocina de GoEats con los platos de una mesa" />
          </div>
        </section>

        <MoneySplit />
        <SystemTour />

        <section className="st-section" id="cocina">
          <div className="st-wrap">
            <h2>Tu cocina, a tu manera</h2>
            <p className="st-lead">Elige una de las dos formas de trabajar. Puedes cambiarla cuando quieras.</p>
            <ul className="st-pair">
              {KITCHENS.map((k) => (
                <li key={k.title}>
                  <h3>{k.title}</h3>
                  <p>{k.need}.</p>
                  <ul>{k.rows.map((r) => <li key={r}><Check size={20} aria-hidden="true" /> {r}</li>)}</ul>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="st-section" id="funciones">
          <div className="st-wrap">
            <h2>Lo que incluye el sistema</h2>
            <ul className="st-features">
              {FEATURES.map(({ Icon, title, items }) => (
                <li key={title}>
                  <h3><Icon size={24} aria-hidden="true" /> {title}</h3>
                  <ul>{items.map((i) => <li key={i}>{i}</li>)}</ul>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {offer && <Pricing offer={offer} free={free} />}

        <Steps
          id="empezar"
          title="Cómo entra tu restaurante"
          items={[
            { title: "Regístralo", text: "Tu nombre, correo, el nombre del local, su dirección y un teléfono. También eliges el enlace de tu carta." },
            { title: "Lo revisamos", text: "GoEats confirma los datos y activa tu cuenta." },
            { title: "Sube tu carta", text: "Agrega platos, precios, fotos y tu horario. Si tienes mesas, imprime sus códigos QR." },
            { title: "Pon tu promoción", text: `Con ${min === 1 ? "un plato" : `${min} platos`} en promoción, tu local aparece en GoEats y empieza a recibir pedidos.` },
          ]}
        >
          <Link to={REGISTER.restaurant} className="st-btn is-main">Registrar mi restaurante</Link>
        </Steps>

        <Faq
          items={[
            ...(offer
              ? [
                  { q: "¿Cuánto cuesta usar el sistema?", a: `${free ? `${free}. Después cuesta` : "Cuesta"} ${money(offer.monthly.amount)} al mes o ${money(offer.annual.amount)} al año, a precios de hoy.` },
                  { q: "¿Qué pasa si no pago?", a: `Te avisamos antes de que venza${offer.graceDays > 0 ? ` y tienes ${offer.graceDays} ${offer.graceDays === 1 ? "día" : "días"} más para pagar` : ""}. Después tu local se suspende: no recibe pedidos ni se puede usar el sistema. Tus datos se guardan y todo vuelve cuando se aprueba tu pago.` },
                ]
              : []),
            { q: "¿Cuánto cobra GoEats por cada pedido?", a: "Al restaurante, nada. Recibes el 100 % del valor de la comida." },
            { q: "¿Cómo recibo el dinero?", a: "Si el cliente paga por transferencia, el dinero llega directo a tu cuenta y tú revisas el comprobante antes de cocinar. Si paga en efectivo, el motorizado te paga la comida al retirarla." },
            { q: "¿Quién responde por el envío?", a: "El envío es entre el cliente y el motorizado. El cliente se lo paga al recibir y tu local no se hace cargo de ese valor." },
            { q: "¿Necesito comprar equipos?", a: "No para empezar. Funciona en el navegador de un celular, una tablet o una computadora. Una impresora de tickets sirve si quieres comandas en papel." },
            { q: "¿Los clientes de mesa pueden pedir sin mesero?", a: "Tú decides. Puedes dejar que pidan desde su celular o que el código QR solo muestre la carta." },
            { q: "¿Por qué piden un plato en promoción?", a: "Todos los locales de GoEats tienen al menos una promoción para los clientes y un precio un poco mejor para quienes tienen GoEats Plus. Tú eliges el plato, los precios y hasta cuándo dura." },
            { q: "¿Puedo rechazar un pedido?", a: "Sí. Puedes aceptarlo, rechazarlo con un motivo o avisar que demorará. El cliente se entera al momento." },
          ]}
        />
      </main>
      <SiteFooter />
    </div>
  );
};
