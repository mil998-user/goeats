import React, { useState } from "react";
import { Bell, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { APP, IS_APP } from "../platform/app";
import { usePush } from "../push/usePush";
import "../styles/admin.css";
import "../styles/printing.css";

const WHY: Record<string, string> = {
  CUSTOMER: "Te contamos cuando acepten tu pedido, cuando salga y cuando llegue, aunque cierres GoEats.",
  MOTORIZADO: "Te avisamos de pedidos cerca, aunque tengas otra aplicación abierta.",
  MOZO: "Te avisamos cuando un plato esté listo o una mesa pida desde el QR, aunque tengas otra ventana abierta.",
  PRODUCCION: "Te avisamos de cada pedido nuevo, aunque tengas otra ventana abierta.",
  SUPER_ADMIN: "Puedes probar aquí que los avisos de GoEats llegan.",
};
const STAFF = "Te avisamos de pedidos y reservas nuevas, aunque tengas otra ventana abierta.";
const why = (role?: string) => (WHY[role ?? ""] ?? STAFF).replace("otra ventana", IS_APP ? "otra aplicación" : "otra ventana");

const NOT_POSSIBLE = {
  loading: "Un momento...",
  "off-server": "GoEats todavía no tiene activado el envío de avisos. Mientras tanto, los verás aquí con la página abierta.",
  unsupported: "Este navegador no recibe avisos. Prueba con Chrome, Edge o Firefox en una computadora o un Android.",
  denied: "Este navegador tiene bloqueados los avisos de GoEats. Toca el candado junto a la dirección, permite las notificaciones y recarga la página.",
};

const IN_THE_APP: Partial<typeof NOT_POSSIBLE> = {
  "off-server": "GoEats todavía no tiene activado el envío de avisos. Mientras tanto, los verás aquí con la app abierta.",
  unsupported: "Este teléfono no tiene los servicios de Google, y sin ellos no llegan los avisos con la app cerrada.",
  denied: "Los avisos de GoEats están bloqueados en este teléfono. Actívalos en Ajustes, Aplicaciones, Notificaciones.",
};
const problemText = (state: keyof typeof NOT_POSSIBLE) => (IS_APP && IN_THE_APP[state]) || NOT_POSSIBLE[state];

export const PushSettings: React.FC = () => {
  const { user } = useAuth();
  const { state, busy, message, turnOn, turnOff, test } = usePush();
  return (
    <section className="adm-block">
      <div className="adm-block-head"><h2>{IS_APP && APP === "socios" && user?.role !== "MOTORIZADO" ? "Recibir pedidos en este aparato" : "Avisos en este aparato"}</h2></div>
      <div className="adm-list">
        <div className="adm-row">
          <div className="adm-row-main">
            <div className="adm-row-name">{state === "on" ? <>Avisos <span className="adm-tag is-good">Activados</span></> : "Avisos"}</div>
            <p className="adm-meta">{state === "on" || state === "off" ? why(user?.role) : problemText(state)}</p>
          </div>
          {state === "off" && (
            <div className="adm-row-end"><button type="button" className="adm-btn is-main" disabled={busy} onClick={turnOn}>{busy ? "Activando..." : "Activar avisos"}</button></div>
          )}
          {state === "on" && (
            <div className="adm-row-end">
              <button type="button" className="adm-btn is-dark" disabled={busy} onClick={test}>Enviar prueba</button>
              <button type="button" className="adm-btn" disabled={busy} onClick={turnOff}>Desactivar</button>
            </div>
          )}
        </div>
      </div>
      {message && <p className={`adm-note ${message.ok ? "is-good" : "is-bad"}`} style={{ marginTop: 12 }} role="status">{message.text}</p>}
    </section>
  );
};

// One line above the page. Whoever closes it is not asked again on this device
export const PushPrompt: React.FC = () => {
  const { user } = useAuth();
  const { state, busy, message, turnOn } = usePush();
  const key = `goeats_push_later_${user?.id}`;
  const [closed, setClosed] = useState(() => localStorage.getItem(key) === "1");
  if (state !== "off" || closed) return null;
  return (
    <div className="pb is-ask" role="status">
      <Bell size={20} aria-hidden="true" />
      <p>{message?.text ?? why(user?.role)}</p>
      <button type="button" className="adm-btn is-dark" disabled={busy} onClick={turnOn}>{busy ? "Activando..." : "Activar avisos"}</button>
      <button
        type="button"
        className="adm-btn is-icon"
        aria-label="Ahora no"
        onClick={() => {
          localStorage.setItem(key, "1");
          setClosed(true);
        }}
      >
        <X size={18} aria-hidden="true" />
      </button>
    </div>
  );
};
