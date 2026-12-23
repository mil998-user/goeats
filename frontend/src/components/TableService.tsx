import { showQuantity } from "../utils/quantity";
import React, { useState } from "react";
import { BellRing, Check, Clock, Receipt, Wifi } from "lucide-react";
import { copyText } from "../utils/copyText";
import { describeChoices } from "../utils/dishOptions";

export interface TableOrderStatus {
  id: number;
  status: string;
  total: number;
  items: { name: string; variant: string; choices?: string | null; quantity: number; price: number; status: string }[];
}

export interface TableNotice {
  ok: boolean;
  text: string;
}

const ITEM_LABEL: Record<string, string> = {
  PENDING: "En cocina",
  PREPARING: "En cocina",
  READY: "Listo, ya te lo llevan",
  SERVED: "Servido",
};

interface TableActionsProps {
  canCall: boolean;
  busy: boolean;
  notice: TableNotice | null;
  onAsk: (action: "CALL" | "BILL") => void;
}

// Call the waiter or ask for the bill, with the answer right below
export const TableActions: React.FC<TableActionsProps> = ({ canCall, busy, notice, onAsk }) => (
  <>
    <div className="pc-table-actions">
      {canCall && (
        <button type="button" className="pc-table-btn is-call" onClick={() => onAsk("CALL")} disabled={busy}>
          <BellRing size={20} aria-hidden="true" /> Llamar al mesero
        </button>
      )}
      <button type="button" className="pc-table-btn is-bill" onClick={() => onAsk("BILL")} disabled={busy}>
        <Receipt size={20} aria-hidden="true" /> Pedir la cuenta
      </button>
    </div>
    {notice && (
      <p className={`pc-table-status ${notice.ok ? "is-ok" : "is-wait"}`} role="status">
        {notice.ok ? <Check size={18} aria-hidden="true" /> : <Clock size={18} aria-hidden="true" />}
        <span>{notice.text}</span>
      </p>
    )}
  </>
);

interface TableServiceProps extends TableActionsProps {
  tableNumber?: string; // without it, the key of the QR is missing, old or of a deleted table
  menuOnly: boolean;
  payFirst: boolean;
  wifiSsid: string | null;
  wifiPassword: string | null;
  orders: TableOrderStatus[];
  showActions: boolean;
}

// Top of the menu for who scanned the QR of the table: the table, the Wi-Fi, the waiter and the bill so far
export const TableService: React.FC<TableServiceProps> = ({ tableNumber, menuOnly, payFirst, wifiSsid, wifiPassword, orders, showActions, ...actions }) => {
  const [copied, setCopied] = useState(false);

  if (!tableNumber) {
    return (
      <section className="pc-table-bar" aria-label="Servicio en tu mesa">
        <p className="pc-table-bar-title">Escanea el QR de tu mesa</p>
        <p className="pc-table-bar-text">Este enlace solo muestra el menú. Para pedir desde el celular, escanea otra vez el código de tu mesa. Si no funciona, avisa al mesero.</p>
      </section>
    );
  }

  const help = menuOnly
    ? actions.canCall ? "Mira el menú con calma y llama al mesero para pedir." : "Mira el menú con calma. El mesero toma tu pedido."
    : payFirst ? "Elige tus platos y envíalos. Pasan a cocina cuando pagas en caja." : "Elige tus platos y envíalos: llegan directo a cocina.";

  return (
    <section className="pc-table-bar" aria-label="Servicio en tu mesa">
      <div className="pc-table-bar-head">
        <span className="pc-table-chip" aria-hidden="true"><small>Mesa</small>{tableNumber}</span>
        <div style={{ minWidth: 0 }}>
          <p className="pc-table-bar-title">Estás en la Mesa {tableNumber}</p>
          <p className="pc-table-bar-text">{help}</p>
        </div>
      </div>

      {showActions && <TableActions {...actions} />}

      {orders.map((order) => (
        <div key={order.id} className="pc-table-orders">
          <p className="pc-table-orders-title">La cuenta de tu mesa</p>
          {order.status === "PENDING" && payFirst && <p className="pc-table-order-note">Paga en caja para que tu pedido pase a cocina.</p>}
          <ul className="pc-table-order">
            {order.items.map((item, index) => (
              <li key={index} className="pc-table-order-item">
                <span>
                  <strong>{showQuantity(item.quantity)}×</strong> {item.name}
                  <small>{[item.variant !== "Unidad" && item.variant, describeChoices(item.choices)].filter(Boolean).join(" · ")}</small>
                  <span key={`${order.status}-${item.status}`} className={`pc-dish-state pc-dish-state--${item.status.toLowerCase()}`}>
                    {order.status === "PENDING" ? (payFirst ? "Por pagar" : "Enviado") : ITEM_LABEL[item.status] || item.status}
                  </span>
                </span>
                <span className="pc-table-order-price">${(item.price * item.quantity).toFixed(2)}</span>
              </li>
            ))}
          </ul>
          <p className="pc-table-total"><span>Total</span><strong>${order.total.toFixed(2)}</strong></p>
        </div>
      ))}

      {wifiSsid && (
        <div className="pc-table-wifi">
          <Wifi size={20} aria-hidden="true" />
          <p>Wi-Fi: <strong>{wifiSsid}</strong><br />{wifiPassword ? <>Clave: <strong>{wifiPassword}</strong></> : "Sin clave"}</p>
          {wifiPassword && (
            <button type="button" onClick={async () => {
              if (!(await copyText(wifiPassword))) return;
              setCopied(true);
              window.setTimeout(() => setCopied(false), 2500);
            }}>{copied ? "Copiada" : "Copiar clave"}</button>
          )}
        </div>
      )}
    </section>
  );
};
