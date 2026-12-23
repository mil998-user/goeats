import React, { useCallback, useEffect, useRef, useState } from "react";
import { FileDown, Receipt, Search } from "lucide-react";
import { appAlert, appPrompt } from "../components/AppDialogs";
import { useSocket } from "../context/SocketContext";
import { apiRequest, downloadFile } from "../utils/api";

interface Invoice {
  id: number;
  estado: string;
  establecimiento: string | null;
  puntoEmision: string | null;
  secuencial: string;
  observaciones: string | null;
  proximoIntento: string | null;
  tipoAmbiente: number;
}

interface Sale {
  id: number;
  orderId: number;
  order?: { splitFromId: number | null };
  createdAt: string;
  channel: "REGISTER" | "TAKEOUT" | "DELIVERY";
  total: number;
  client: { name: string; identification: string };
  invoice: Invoice | null;
}

const CHANNEL = { REGISTER: "En caja", TAKEOUT: "App, para llevar", DELIVERY: "App, a domicilio" };
const FINAL_CONSUMER = "9999999999999";

const STATUS: Record<string, string> = {
  PENDIENTE: "Enviando al SRI",
  SIN_FIRMA: "Falta la firma",
  EN_PROCESO: "En el SRI",
  AUTORIZADA: "Autorizada",
  DEVUELTA: "Devuelta",
  RECHAZADA: "Rechazada",
};
const NEEDS_FIX = ["DEVUELTA", "RECHAZADA"];
// Se intentó 24 horas y ya no sigue sola
const hasStopped = (invoice: Invoice) => ["PENDIENTE", "EN_PROCESO"].includes(invoice.estado) && !invoice.proximoIntento;

const dateLabel = (iso: string) => new Date(iso).toLocaleString("es-EC", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit" });

// Lo que pasa con la factura y, si hay que hacer algo, qué
function invoiceNote(invoice: Invoice) {
  if (invoice.estado === "AUTORIZADA") return "";
  if (invoice.estado === "SIN_FIRMA") return `${invoice.observaciones ?? "Falta la firma electrónica."} El dueño la sube en Ajustes, Facturación, y la factura sale sola.`;
  const next = invoice.proximoIntento ? new Date(invoice.proximoIntento) : null;
  const retry = next && next.getTime() > Date.now() ? ` Próximo intento: ${timeLabel(invoice.proximoIntento as string)}` : "";
  return `${invoice.observaciones ?? ""}${retry}`.trim();
}

export const Sales: React.FC = () => {
  const { socket } = useSocket();
  const [sales, setSales] = useState<Sale[]>([]);
  const [nextBefore, setNextBefore] = useState<number | null>(null);
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [unfinished, setUnfinished] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const request = useRef(0);

  const load = useCallback(
    async (before?: number) => {
      const current = ++request.current;
      try {
        const params: Record<string, string> = {};
        if (search) params.search = search;
        if (unfinished) params.unfinished = "1";
        if (before) params.before = String(before);
        const res = await apiRequest("/sales/history", { params });
        // Una búsqueda más nueva ya reemplazó a esta
        if (current !== request.current) return;
        setSales((list) => (before ? [...list, ...res.sales] : res.sales));
        setNextBefore(res.nextBefore);
        setError("");
      } catch (err) {
        if (current === request.current) setError(err instanceof Error ? err.message : "No se pudieron cargar las ventas.");
      } finally {
        if (current === request.current) setLoading(false);
      }
    },
    [search, unfinished]
  );

  useEffect(() => {
    const timer = setTimeout(() => load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(text.trim()), 350);
    return () => clearTimeout(timer);
  }, [text]);

  // Solo se refresca la venta que cambió: la lista no salta mientras se lee
  const refreshSale = useCallback(async (saleId: number) => {
    const { sale } = await apiRequest(`/sales/${saleId}`);
    setSales((list) => list.map((item) => (item.id === saleId ? { ...item, client: sale.client, invoice: sale.invoice } : item)));
  }, []);

  useEffect(() => {
    if (!socket) return;
    const onInvoice = (payload: { saleId: number | null }) => {
      if (payload.saleId) refreshSale(payload.saleId).catch(() => undefined);
    };
    const reload = () => load();
    socket.on("invoice-updated", onInvoice);
    socket.on("sale-emitted", reload);
    socket.on("connect", reload);
    return () => {
      socket.off("invoice-updated", onInvoice);
      socket.off("sale-emitted", reload);
      socket.off("connect", reload);
    };
  }, [socket, load, refreshSale]);

  const send = async (sale: Sale, askClient: boolean) => {
    let identification: string | undefined;
    if (askClient) {
      const answer = await appPrompt(`Cédula o RUC del cliente. Déjalo vacío para facturar a ${sale.client.identification === FINAL_CONSUMER ? "consumidor final" : sale.client.name}.`, {
        placeholder: "Cédula o RUC",
        maxLength: 20,
        confirmLabel: "Facturar",
      });
      if (answer === null) return;
      identification = answer.trim() || undefined;
    }
    setBusyId(sale.id);
    try {
      await apiRequest(`/sales/${sale.id}/invoice`, { method: "POST", body: JSON.stringify({ identification }) });
      await refreshSale(sale.id);
    } catch (err) {
      appAlert(err instanceof Error ? err.message : "No se pudo enviar la factura.");
    } finally {
      setBusyId(null);
    }
  };

  const download = async (invoice: Invoice) => {
    try {
      await downloadFile(`/sales/invoices/${invoice.id}/pdf`, `Factura_${invoice.secuencial}.pdf`);
    } catch (err) {
      appAlert(err instanceof Error ? err.message : "No se pudo descargar la factura.");
    }
  };

  return (
    <div style={{ padding: "clamp(12px, 3vw, 25px)", display: "flex", flexDirection: "column", gap: "20px", maxWidth: "1000px", margin: "0 auto" }}>
      <div>
        <h1 style={{ fontSize: "clamp(20px, 4vw, 24px)", fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>Ventas</h1>
        <p style={{ fontSize: "14px", color: "var(--text-secondary)", margin: "4px 0 0 0" }}>Factura una venta y mira cómo va cada factura en el SRI.</p>
      </div>

      <div style={{ display: "flex", gap: "14px", flexWrap: "wrap", alignItems: "center" }}>
        <label style={{ position: "relative", flex: "1 1 260px" }}>
          <Search size={16} aria-hidden="true" style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)", color: "var(--text-secondary)" }} />
          <input
            className="input-field"
            type="search"
            aria-label="Buscar venta"
            placeholder="Pedido, cliente, cédula o RUC"
            maxLength={60}
            value={text}
            onChange={(event) => setText(event.target.value)}
            style={{ width: "100%", boxSizing: "border-box", padding: "10px 12px 10px 36px" }}
          />
        </label>
        <label style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontSize: "14px", color: "var(--text-secondary)" }}>
          <input type="checkbox" checked={unfinished} onChange={(event) => setUnfinished(event.target.checked)} />
          Solo facturas sin autorizar
        </label>
      </div>

      {error && <p role="alert" style={{ margin: 0, color: "var(--brand-red)" }}>{error}</p>}

      {loading ? (
        <p style={{ color: "var(--text-secondary)" }}>Cargando ventas...</p>
      ) : sales.length === 0 && !error ? (
        <div className="glass-card" style={{ padding: "30px", textAlign: "center", color: "var(--text-secondary)" }}>
          <Receipt size={32} style={{ marginBottom: "8px" }} />
          <p style={{ margin: 0 }}>{unfinished ? "No hay facturas por autorizar." : search ? "Ninguna venta coincide." : "Todavía no hay ventas."}</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          {sales.map((sale) => {
            const { invoice } = sale;
            const busy = busyId === sale.id;
            const alert = !!invoice && (NEEDS_FIX.includes(invoice.estado) || invoice.estado === "SIN_FIRMA" || hasStopped(invoice));
            const note = invoice ? invoiceNote(invoice) : "";
            return (
              <article key={sale.id} className="glass-card" data-testid={`sale-${sale.id}`} style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: "10px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}>
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ fontSize: "16px" }}>Pedido #{sale.orderId}</strong>{sale.order?.splitFromId ? ` · Cuenta separada del #${sale.order.splitFromId}` : ""}{" "}
                    <span style={{ fontSize: "16px", fontWeight: 600 }}>${sale.total.toFixed(2)}</span>
                    <div style={{ fontSize: "14px", color: "var(--text-secondary)", marginTop: "4px", overflowWrap: "anywhere" }}>
                      {dateLabel(sale.createdAt)} · {CHANNEL[sale.channel]} · {sale.client.identification === FINAL_CONSUMER ? "Consumidor final" : sale.client.name}
                    </div>
                  </div>
                  <span style={{ alignSelf: "flex-start", padding: "4px 10px", borderRadius: "var(--r-tag)", border: "1px solid var(--border-light)", fontSize: "13px", fontWeight: 600, background: "var(--bg-secondary)", color: alert ? "var(--brand-red)" : "var(--text-primary)" }}>
                    {!invoice ? "Sin factura" : hasStopped(invoice) ? "Sin respuesta del SRI" : STATUS[invoice.estado] ?? "Sin enviar"}
                  </span>
                </div>
                {invoice && (
                  <div style={{ fontSize: "14px", overflowWrap: "anywhere" }}>
                    Factura {[invoice.establecimiento, invoice.puntoEmision, invoice.secuencial].filter(Boolean).join("-")}
                    {invoice.tipoAmbiente !== 2 && <span style={{ color: "var(--text-secondary)" }}> · Prueba, sin validez tributaria</span>}
                    {note && <p style={{ margin: "4px 0 0", color: alert ? "var(--brand-red)" : "var(--text-secondary)" }}>{note}</p>}
                  </div>
                )}
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  {!invoice && sale.total > 0 && <button className="glow-btn" disabled={busy} onClick={() => send(sale, true)}>Facturar</button>}
                  {invoice?.estado === "AUTORIZADA" && (
                    <button className="secondary-btn" onClick={() => download(invoice)} style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                      <FileDown size={16} aria-hidden="true" /> Descargar PDF
                    </button>
                  )}
                  {invoice && invoice.estado !== "AUTORIZADA" && invoice.estado !== "SIN_FIRMA" && (
                    <button className="glow-btn" disabled={busy} onClick={() => send(sale, false)}>{invoice.estado === "EN_PROCESO" ? "Consultar ahora" : "Reintentar ahora"}</button>
                  )}
                  {invoice && NEEDS_FIX.includes(invoice.estado) && <button className="secondary-btn" disabled={busy} onClick={() => send(sale, true)}>Cambiar cliente</button>}
                </div>
              </article>
            );
          })}
          {nextBefore && <button className="secondary-btn" onClick={() => load(nextBefore)}>Ver ventas anteriores</button>}
        </div>
      )}
    </div>
  );
};
