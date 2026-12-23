// Charging an order: total in view, big payment choices, change to give back and who the invoice is for.
import React, { useEffect, useRef, useState } from "react";
import { ArrowLeftRight, Banknote, CreditCard, Search, Split, X } from "lucide-react";
import { apiRequest } from "../utils/api";
import { appPrompt } from "./AppDialogs";
import type { SplitChoice } from "./SplitBillDialog";
import "../styles/restaurant.css";

interface Client {
  id: number;
  name: string;
  identification: string;
}

interface OrderCustomer {
  name: string;
  typeId: string;
  identification: string;
  email: string;
  phone: string;
  address: string;
}

type PaymentMethod = "cash" | "card" | "transfer" | "mixed";

const METHODS = [
  { id: "cash", label: "Efectivo", Icon: Banknote },
  { id: "card", label: "Tarjeta", Icon: CreditCard },
  { id: "transfer", label: "Transferencia", Icon: ArrowLeftRight },
  { id: "mixed", label: "Combinado", Icon: Split },
] as const;

const DOCUMENTS = [
  { id: "1", name: "Factura" },
  { id: "2", name: "Nota de venta" },
  { id: "4", name: "Ticket" },
];

const BILLS = [5, 10, 20, 50, 100];
const EMPTY_CLIENT = { name: "", typeId: "05", identification: "", address: "", email: "", phone: "" };

const cents = (value: string | number) => Math.round((Number(value) || 0) * 100);
const money = (value: number) => `$${(value / 100).toFixed(2)}`;
const errorText = (error: unknown, fallback: string) => (error instanceof Error && error.message) || fallback;

interface Props {
  orderId: number;
  title: string;
  subtotal: number;
  split?: SplitChoice; // separate bills: only this part is charged
  onClose: () => void;
  // part: only a part was charged. Its message is shown with what is left, not in a window of its own
  onPaid: (part: { orderId: number; message: string } | null) => void;
}

export const CheckoutDialog: React.FC<Props> = ({ orderId, title, subtotal, split, onClose, onPaid }) => {
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [parts, setParts] = useState({ cash: "", card: "", transfer: "" });
  const [received, setReceived] = useState("");
  const [showDiscount, setShowDiscount] = useState(false);
  const [discount, setDiscount] = useState("");
  const [docTypeId, setDocTypeId] = useState("1");
  // Off by default: only the restaurants with the SRI set up use it
  const [fiscalEmit, setFiscalEmit] = useState(false);
  const [paying, setPaying] = useState(false);
  const payingRef = useRef(false);

  const [choosingClient, setChoosingClient] = useState(false);
  const [search, setSearch] = useState("");
  const [client, setClient] = useState<Client | null>(null);
  const [orderCustomer, setOrderCustomer] = useState<OrderCustomer | null>(null);
  const [newClient, setNewClient] = useState<typeof EMPTY_CLIENT | null>(null);

  // If an app customer placed this order, their data is offered so the cashier does not retype it
  useEffect(() => {
    let cancelled = false;
    apiRequest(`/orders/${orderId}/billing-customer`)
      .then((res) => {
        if (cancelled || !res.customer) return;
        setOrderCustomer(res.customer);
        setSearch(res.customer.identification);
      })
      .catch(() => {
        /* the cashier can still search the client */
      });
    return () => {
      cancelled = true;
    };
  }, [orderId]);

  const total = Math.max(0, cents(subtotal) - cents(discount));
  const payment =
    method === "mixed"
      ? { cash: cents(parts.cash), card: cents(parts.card), transfer: cents(parts.transfer) }
      : { cash: 0, card: 0, transfer: 0, [method]: total };
  const missing = total - payment.cash - payment.card - payment.transfer;
  const change = received === "" ? null : cents(received) - total;
  const canPay = !paying && missing === 0 && !(method === "cash" && change !== null && change < 0);

  const pay = async () => {
    if (payingRef.current || !canPay) return;
    payingRef.current = true;
    setPaying(true);
    try {
      // A discount always says why (it stays with the order)
      let discountReason: string | null = null;
      if (cents(discount) > 0) {
        discountReason = await appPrompt("¿Por qué el descuento?", { placeholder: "Ej. cliente frecuente", confirmLabel: "Cobrar" });
        if (!discountReason) return;
      }
      const res = await apiRequest("/sales", {
        method: "POST",
        body: JSON.stringify({
          discountReason,
          orderId: String(orderId),
          docTypeId,
          paymentCash: payment.cash / 100,
          paymentCard: payment.card / 100,
          paymentTransfer: payment.transfer / 100,
          discount: cents(discount) / 100,
          clientId: client?.id || undefined,
          fiscalEmit,
          split,
        }),
      });
      const back = method === "cash" && change ? ` Entrega ${money(change)} de vuelto.` : "";
      const invoice = !res.fiscal ? "" : res.fiscal.success ? " La factura se envía sola al SRI; mira cómo va en Ventas." : ` La factura no se creó: ${res.fiscal.error}`;
      const message = `Pago registrado.${back}${invoice}`;
      if (!res.rest) alert(message);
      onPaid(res.rest ? { orderId: res.rest.orderId, message } : null);
    } catch (error) {
      alert(errorText(error, "No se pudo registrar el pago"));
    } finally {
      payingRef.current = false;
      setPaying(false);
    }
  };

  const searchClient = async (e: React.FormEvent) => {
    e.preventDefault();
    const term = search.trim();
    if (!term) return;
    try {
      const res = await apiRequest("/clients");
      const clients: Client[] = res.clients || [];
      const byName = clients.filter((c) => (c.name || "").toLowerCase().includes(term.toLowerCase()));
      const found = clients.find((c) => c.identification === term) || (byName.length === 1 ? byName[0] : null);
      if (found) {
        setClient(found);
        setChoosingClient(false);
      } else if (byName.length > 1) {
        alert(`Hay ${byName.length} clientes con ese nombre: ${byName.slice(0, 5).map((c) => c.name).join(", ")}. Busca por cédula para elegir uno.`);
      } else if (!/^\d+$/.test(term)) {
        alert("No hay un cliente con ese nombre. Busca por cédula o RUC para registrarlo.");
      } else {
        // Not a client yet: the form opens, filled in when the order came from the app
        setNewClient(
          orderCustomer?.identification === term
            ? { name: orderCustomer.name, typeId: orderCustomer.typeId, identification: orderCustomer.identification, address: orderCustomer.address, email: orderCustomer.email, phone: orderCustomer.phone }
            : { ...EMPTY_CLIENT, typeId: term.length === 13 ? "04" : "05", identification: term }
        );
      }
    } catch (error) {
      alert(errorText(error, "No se pudo buscar el cliente"));
    }
  };

  const saveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClient) return;
    try {
      const res = await apiRequest("/clients", { method: "POST", body: JSON.stringify(newClient) });
      setClient(res.client || res);
      setNewClient(null);
      setChoosingClient(false);
    } catch (error) {
      alert(errorText(error, "No se pudo guardar el cliente"));
    }
  };

  const field = (key: keyof typeof EMPTY_CLIENT, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="pay-field">
      {label}
      <input
        className="input-field"
        value={newClient?.[key] || ""}
        onChange={(e) => setNewClient((prev) => prev && { ...prev, [key]: e.target.value })}
        {...props}
      />
    </label>
  );

  return (
    <div className="global-modal-overlay">
      <div
        className="global-modal-card pay"
        role="dialog"
        aria-modal="true"
        aria-label={`Cobrar ${title}`}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !paying) onClose();
        }}
      >
        <header className="pay-head">
          <h2>Cobrar {title}</h2>
          <button type="button" className="rst-icon" onClick={onClose} aria-label="Cerrar" disabled={paying}>
            <X size={22} aria-hidden="true" />
          </button>
        </header>

        <div className="pay-body">
          <div className="pay-total">
            <span>{split ? "Esta persona paga" : "Total"}</span>
            <strong>{money(total)}</strong>
          </div>

          <div className="pay-methods" role="group" aria-label="¿Cómo paga?">
            {METHODS.map(({ id, label, Icon }) => (
              <button key={id} type="button" className="rst-pick" aria-pressed={method === id} onClick={() => setMethod(id)} autoFocus={id === "cash"}>
                <Icon size={26} aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>

          {method === "cash" && (
            <div className="pay-cash">
              <label className="pay-field">
                ¿Con cuánto paga? (opcional)
                <input className="input-field" type="number" inputMode="decimal" step="0.01" min="0" placeholder={(total / 100).toFixed(2)} value={received} onChange={(e) => setReceived(e.target.value)} />
              </label>
              <div className="pay-bills">
                {BILLS.filter((bill) => bill * 100 > total).slice(0, 3).map((bill) => (
                  <button key={bill} type="button" className="rst-pick" aria-pressed={cents(received) === bill * 100} onClick={() => setReceived(String(bill))}>
                    ${bill}
                  </button>
                ))}
              </div>
              {change !== null && (
                <p role="status" className={`pay-change ${change < 0 ? "is-short" : ""}`}>
                  {change < 0 ? "Faltan" : "Vuelto"} <strong>{money(Math.abs(change))}</strong>
                </p>
              )}
            </div>
          )}

          {method === "mixed" && (
            <div>
              <div className="pay-parts">
                {([["cash", "Efectivo"], ["card", "Tarjeta"], ["transfer", "Transferencia"]] as const).map(([key, label]) => (
                  <label key={key} className="pay-field">
                    {label}
                    <input className="input-field" type="number" inputMode="decimal" step="0.01" min="0" placeholder="0.00" value={parts[key]} onChange={(e) => setParts((prev) => ({ ...prev, [key]: e.target.value }))} />
                  </label>
                ))}
              </div>
              <p role="status" className={`pay-change ${missing === 0 ? "" : "is-short"}`}>
                {missing === 0 ? "Las partes suman el total." : <>{missing > 0 ? "Faltan" : "Sobran"} <strong>{money(Math.abs(missing))}</strong></>}
              </p>
            </div>
          )}

          <section className="pay-bill">
            <div className="pay-row">
              <span>
                Comprobante a nombre de
                <strong>{client ? `${client.name} (${client.identification})` : "Consumidor final"}</strong>
              </span>
              {client ? (
                <button type="button" className="rst-link" onClick={() => setClient(null)}>Quitar</button>
              ) : (
                <button type="button" className="rst-link" aria-expanded={choosingClient} onClick={() => { setChoosingClient((open) => !open); setNewClient(null); }}>
                  {choosingClient ? "Cerrar" : "Cambiar"}
                </button>
              )}
            </div>

            {choosingClient && !client && !newClient && (
              <form className="pay-search" onSubmit={searchClient}>
                {orderCustomer && <p>Pedido hecho desde la app por {orderCustomer.name}. Pulsa Buscar para usar sus datos.</p>}
                <input className="input-field" aria-label="Cédula, RUC o nombre" placeholder="Cédula, RUC o nombre" value={search} onChange={(e) => setSearch(e.target.value)} />
                <button type="submit" className="rst-btn"><Search size={18} aria-hidden="true" /> Buscar</button>
                <button type="button" className="rst-link" onClick={() => setNewClient(EMPTY_CLIENT)}>Registrar cliente nuevo</button>
              </form>
            )}

            {newClient && (
              <form className="pay-client" onSubmit={saveClient}>
                {field("name", "Nombre completo", { required: true })}
                <label className="pay-field">
                  Documento
                  <select className="input-field" value={newClient.typeId} onChange={(e) => setNewClient({ ...newClient, typeId: e.target.value })}>
                    <option value="05">Cédula</option>
                    <option value="04">RUC</option>
                    <option value="06">Pasaporte</option>
                    <option value="07">Consumidor final</option>
                  </select>
                </label>
                {field("identification", "Número", { required: true })}
                {field("phone", "Teléfono", { type: "tel" })}
                {field("address", "Dirección")}
                {field("email", "Correo para la factura", { type: "email" })}
                <div className="pay-client-end">
                  <button type="button" className="rst-btn" onClick={() => setNewClient(null)}>Volver</button>
                  <button type="submit" className="rst-btn is-dark">Guardar cliente</button>
                </div>
              </form>
            )}

            <div className="pay-row">
              <label htmlFor="pay-doc">Tipo</label>
              <select id="pay-doc" className="input-field" value={docTypeId} onChange={(e) => setDocTypeId(e.target.value)}>
                {DOCUMENTS.map((doc) => <option key={doc.id} value={doc.id}>{doc.name}</option>)}
              </select>
            </div>
            <label className="pay-row">
              Enviar factura electrónica al SRI
              <input type="checkbox" checked={fiscalEmit} onChange={(e) => setFiscalEmit(e.target.checked)} />
            </label>
            <div className="pay-row">
              {showDiscount ? (
                <>
                  <label htmlFor="pay-discount">Descuento en dólares</label>
                  <input id="pay-discount" className="input-field" type="number" inputMode="decimal" step="0.01" min="0" placeholder="0.00" autoFocus value={discount} onChange={(e) => setDiscount(e.target.value)} />
                </>
              ) : (
                <button type="button" className="rst-link" onClick={() => setShowDiscount(true)}>Agregar descuento</button>
              )}
            </div>
          </section>
        </div>

        <footer className="pay-foot">
          <button type="button" className="rst-main" onClick={pay} disabled={!canPay}>
            {paying ? "Guardando…" : `Cobrar ${money(total)}`}
          </button>
        </footer>
      </div>
    </div>
  );
};
