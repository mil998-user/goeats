import React from "react";
import type { LocalForm, SetLocal } from "../../utils/useLocalSettings";
import { QrOrderingChoice } from "../QrOrderingChoice";
import { WifiQR } from "../WifiQR";
import { Block, Field, SwitchRow } from "./parts";

const WAITS = [0, 3, 5, 10, 15, 20, 30];

export const ServiceTab: React.FC<{ form: LocalForm; set: SetLocal }> = ({ form, set }) => (
  <>
    <Block title="QR de la mesa" text="Qué puede hacer el cliente cuando lo escanea.">
      <QrOrderingChoice value={form.qrOrderingEnabled} onChange={(qrOrderingEnabled) => set({ qrOrderingEnabled })} />
    </Block>

    <Block title="Llamar al mesero" text="Pedir la cuenta siempre está disponible.">
      <SwitchRow title="El cliente puede llamar al mesero desde el QR" checked={form.waiterCallEnabled} onChange={(waiterCallEnabled) => set({ waiterCallEnabled })} />
      {form.waiterCallEnabled && (
        <Field label="Espera entre dos llamados de la misma mesa">
          <select className="input-field" value={form.waiterCallWaitMin} onChange={(e) => set({ waiterCallWaitMin: Number(e.target.value) })}>
            {[...new Set([...WAITS, form.waiterCallWaitMin])].sort((a, b) => a - b).map((minutes) => (
              <option key={minutes} value={minutes}>{minutes === 0 ? "Sin espera" : `${minutes} minutos`}</option>
            ))}
          </select>
        </Field>
      )}
    </Block>

    <Block title="Pedidos">
      <SwitchRow
        title="Cobrar antes de preparar"
        text={form.payBeforeEating ? "El pedido de la mesa espera en caja y pasa a cocina cuando se cobra." : "El pedido de la mesa va directo a cocina y se cobra al final."}
        checked={form.payBeforeEating}
        onChange={(payBeforeEating) => set({ payBeforeEating })}
      />
      <SwitchRow
        title="Aceptar solos los pedidos en línea en efectivo"
        text={form.autoAcceptCash ? "Pasan directo a cocina. En las transferencias tú revisas el comprobante." : "Cada pedido en línea espera a que lo aceptes. Tienes 15 minutos."}
        checked={form.autoAcceptCash}
        onChange={(autoAcceptCash) => set({ autoAcceptCash })}
      />
    </Block>

    <Block title="Reservas">
      <SwitchRow title="Recibir reservas desde la app" text="Las confirmas en el menú Reservas." checked={form.reservationsEnabled} onChange={(reservationsEnabled) => set({ reservationsEnabled })} />
    </Block>

    <Block title="Wi-Fi para clientes" text="Sale en la tarjeta QR de cada mesa. Si cambias la clave, imprime las tarjetas otra vez.">
      <div className="adm-form is-two">
        <Field label="Nombre de la red">
          <input className="input-field" autoComplete="off" value={form.wifiSsid} onChange={(e) => set({ wifiSsid: e.target.value })} />
        </Field>
        <Field label="Clave">
          <input className="input-field" autoComplete="off" value={form.wifiPassword} onChange={(e) => set({ wifiPassword: e.target.value })} />
        </Field>
      </div>
      {form.wifiSsid.trim() && <WifiQR ssid={form.wifiSsid} password={form.wifiPassword} />}
    </Block>
  </>
);
