// Everything a courier wants to know before joining. The amounts are the rates in force
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Bike, Check, Wallet } from "lucide-react";
import { Photo } from "../components/Photo";
import { Faq, REGISTER, SiteFooter, SiteHeader, Slider, Steps } from "../components/site/SiteChrome";
import { courierGain, money, type CourierTerms } from "../components/site/storeRules";
import { useTerms } from "../components/site/useStore";

const km = (n: number) => `${n.toFixed(1).replace(".0", "")} km`;

const Earnings: React.FC<{ courier: CourierTerms }> = ({ courier }) => {
  const [distance, setDistance] = useState(3);
  const [plus, setPlus] = useState(false);
  const { fare, cost, bonus, total } = courierGain(courier, distance, plus);
  return (
    <section className="st-section" id="ganancias">
      <div className="st-wrap st-two">
        <div>
          <h2>Calcula lo que ganas por entrega</h2>
          <p className="st-lead">El envío empieza en {money(courier.basePrice)} y suma {money(courier.pricePerKm)} por kilómetro entre el local y el cliente.</p>
          <Slider id="st-km" label="Distancia de la entrega" value={distance} min={0.5} max={10} step={0.5} show={km(distance)} onChange={setDistance} />
          <div className="st-chips" role="group" aria-label="Tipo de pedido">
            <button type="button" aria-pressed={!plus} onClick={() => setPlus(false)}>Pedido normal</button>
            <button type="button" aria-pressed={plus} onClick={() => setPlus(true)}>Cliente con Plus</button>
          </div>
        </div>
        <dl className="st-bill" aria-live="polite">
          <div><dt>{plus ? "Envío. Lo paga GoEats a tu saldo" : "Envío. Te lo paga el cliente"}</dt><dd>{money(fare)}</dd></div>
          {plus
            ? <div><dt>Bono por cliente Plus</dt><dd>+{money(bonus)}</dd></div>
            : <div><dt>Costo por tomar el pedido, de tu saldo</dt><dd>-{money(cost)}</dd></div>}
          <div className="is-total"><dt>Te queda</dt><dd>{money(total)}</dd></div>
        </dl>
      </div>
    </section>
  );
};

const CASES = [
  { title: "El cliente paga en efectivo", rows: ["Pagas la comida en el local al retirarla", "El cliente te devuelve la comida y te paga el envío", "Lleva efectivo para la comida y para dar vuelto"] },
  { title: "El cliente ya pagó por transferencia", rows: ["No pagas nada en el local", "Al entregar cobras solo el envío", "Antes de tomar el pedido ves cuánto cobrar"] },
];

export const ForDrivers: React.FC = () => {
  const courier = useTerms()?.courier;
  return (
    <div className="st">
      <SiteHeader action={{ to: REGISTER.driver, label: "Quiero repartir", short: "Registrarme" }} />
      <main id="contenido">
        <section className="st-wrap st-hero">
          <div className="st-hero-text">
            <h1>Reparte en tu ciudad y cobra el envío en la puerta</h1>
            <p className="st-lead">Te conectas cuando quieras, ves cuánto ganas antes de tomar cada pedido y el cliente te paga el envío a ti.</p>
            <div className="st-actions">
              <Link to={REGISTER.driver} className="st-btn is-main">Quiero repartir</Link>
              {courier && <a href="#ganancias" className="st-btn is-line">Calcular mi ganancia</a>}
            </div>
          </div>
          <div className="st-hero-photo is-left"><Photo name="repartidor-moto" alt="Repartidor en moto con la caja de pedidos" priority /></div>
        </section>

        {courier && <Earnings courier={courier} />}

        <Steps
          id="entrega"
          title="Cómo es una entrega"
          items={[
            { title: "Te conectas", text: "Los pedidos listos aparecen primero para quienes están más cerca del local." },
            { title: "Tomas el pedido", text: "Ves el local, el destino, lo que pagas, lo que cobras y lo que ganas. Si no te sirve, no lo tomas." },
            { title: "Retiras y vas", text: "El mapa te guía, y puedes abrir la ruta en la app de mapas de tu teléfono. El cliente ve por dónde vienes." },
            { title: "Entregas con código", text: "El cliente te da un código al recibir. Lo escribes y la entrega queda cerrada." },
          ]}
        />

        <section className="st-section" id="pagos">
          <div className="st-wrap">
            <h2>Cuánto pagas y cuánto cobras</h2>
            <ul className="st-pair">
              {CASES.map((c) => (
                <li key={c.title}>
                  <h3>{c.title}</h3>
                  <ul>{c.rows.map((r) => <li key={r}><Check size={20} aria-hidden="true" /> {r}</li>)}</ul>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="st-section" id="requisitos">
          <div className="st-wrap st-two is-photo">
            <div>
              <h2>Requisitos para repartir</h2>
              <ul className="st-checks">
                <li><Check size={22} aria-hidden="true" /> Cédula, o pasaporte si vienes de otro país</li>
                <li><Check size={22} aria-hidden="true" /> Celular con internet y ubicación</li>
                <li><Bike size={22} aria-hidden="true" /> Moto o auto con placa, o bicicleta</li>
                <li><Wallet size={22} aria-hidden="true" /> Saldo en GoEats para tomar pedidos{courier && `: ${money(courier.costPerOrder)} por cada uno`}</li>
              </ul>
              <p className="st-lead">Te registras en línea y GoEats revisa tus datos antes de activar tu cuenta.</p>
              <Link to={REGISTER.driver} className="st-btn is-main">Quiero repartir</Link>
            </div>
            <Photo name="caja-para-llevar" alt="Manos con guantes cierran una caja con hamburguesa y papas" />
          </div>
        </section>

        <Faq
          items={[
            { q: "¿Tengo un horario fijo?", a: "No. Te conectas y te desconectas cuando quieres." },
            { q: "¿Cuántos pedidos puedo llevar a la vez?", a: courier ? `${courier.freeOrders} sin preguntarte nada. Si confirmas que puedes con más, hasta ${courier.maxOrders}.` : "Más de uno, si confirmas que puedes con ellos." },
            { q: "¿Qué es el saldo y para qué sirve?", a: "Es dinero tuyo dentro de GoEats. De ahí sale el costo por tomar un pedido normal, y ahí recibes lo que GoEats te paga por los pedidos de clientes Plus. Se recarga por transferencia." },
            { q: "¿Cómo retiro mi saldo?", a: "GoEats te transfiere a tu cuenta bancaria el saldo libre y el movimiento queda en tu historial." },
            { q: "¿Qué pasa si el cliente no sale?", a: "Lo reportas desde la misma entrega y el equipo de GoEats revisa el caso." },
            { q: "¿Cuándo se comparte mi ubicación?", a: "Mientras tienes GoEats abierto, para ofrecerte pedidos cercanos. El cliente la ve solo durante su entrega, y al entregar se deja de compartir." },
          ]}
        />
      </main>
      <SiteFooter />
    </div>
  );
};
