import { IS_APP } from "../platform/app";
import { runsLocal } from "../utils/roles";
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, Download, ExternalLink, Printer, RefreshCw, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { apiRequest } from "../utils/api";
import { copyText } from "../utils/copyText";
import { drawTableCard } from "../utils/tableCard";
import { QrOrderingChoice } from "./QrOrderingChoice";
import "../styles/table-qr.css";

interface TableItem {
  id: number;
  number: string | number;
}
interface DiningAreaItem {
  id: number;
  name: string;
  tables?: TableItem[];
}
interface TableQRModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedTable?: TableItem | null;
  diningAreas: DiningAreaItem[];
  restaurantSlug: string;
  restaurantName: string;
  wifiSsid?: string | null;
  wifiPassword?: string | null;
  suggestedNetworkIp?: string | null;
  qrOrderingEnabled: boolean;
  onOrderingChange: (value: boolean) => void;
}

// On this computer the address "localhost" would not open on a phone: the code carries the local network address
function getBaseUrl(networkIp?: string | null) {
  const { hostname, origin, protocol, port } = window.location;
  const isThisComputer = hostname === "localhost" || hostname === "127.0.0.1";
  return isThisComputer && networkIp && networkIp !== "localhost" ? `${protocol}//${networkIp}${port ? `:${port}` : ""}` : origin;
}

const QRDialog: React.FC<TableQRModalProps> = ({
  onClose, selectedTable, diningAreas, restaurantSlug, restaurantName, wifiSsid, wifiPassword, suggestedNetworkIp, qrOrderingEnabled, onOrderingChange,
}) => {
  const { user } = useAuth();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const tables = diningAreas.flatMap((area) => (area.tables || []).map((table) => ({ ...table, areaName: area.name })));
  const [tableId, setTableId] = useState<number | undefined>(selectedTable?.id);
  const table = tables.find((t) => t.id === tableId) || tables[0];
  const [picture, setPicture] = useState("");
  const [printing, setPrinting] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [keys, setKeys] = useState<Record<number, string> | null>(null);
  const [renewing, setRenewing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const getUrl = (id: number) => `${getBaseUrl(suggestedNetworkIp)}/r/${restaurantSlug}?tableId=${id}&k=${keys?.[id] ?? ""}`;
  const tableKey = table && keys?.[table.id];
  const draw = (t: (typeof tables)[number]) =>
    drawTableCard({ restaurantName, tableNumber: String(t.number), areaName: t.areaName, menuUrl: getUrl(t.id), wifiSsid, wifiPassword });

  useEffect(() => {
    dialogRef.current?.showModal();
    apiRequest("/tables/qr-keys")
      .then((res) => setKeys(res.keys))
      .catch((err) => setError(err.message || "No se pudieron cargar los códigos."));
  }, []);

  useEffect(() => {
    setPicture("");
    if (!table || !tableKey) return;
    let cancelled = false;
    draw(table)
      .then((url) => !cancelled && setPicture(url))
      .catch(() => !cancelled && setError("No se pudo crear el código. Cierra esta ventana y ábrela otra vez."));
    return () => {
      cancelled = true;
    };
  }, [table?.id, tableKey, restaurantSlug, restaurantName, wifiSsid, wifiPassword, suggestedNetworkIp]);

  // The sheet is printed once its pictures are ready
  useEffect(() => {
    if (printing.length === 0) return;
    const clear = () => setPrinting([]);
    window.addEventListener("afterprint", clear);
    const pictures = [...document.querySelectorAll<HTMLImageElement>("#qr-print img")];
    Promise.all(pictures.map((img) => img.decode().catch(() => undefined))).then(async () => {
      if (!IS_APP) return window.print();
      await (await import("../platform/phone")).printPage("Códigos QR").catch((error) => setError(error.message));
      clear();
    });
    return () => window.removeEventListener("afterprint", clear);
  }, [printing]);

  // A download link does nothing inside an app
  const saveInApp = async (event: React.MouseEvent) => {
    if (!IS_APP || !picture || !table) return;
    event.preventDefault();
    try {
      await (await import("../platform/phone")).saveFile(`QR-Mesa-${table.number}.png`, await (await fetch(picture)).blob());
    } catch {
      setError("No se pudo guardar el código. Inténtalo otra vez.");
    }
  };

  const printAll = async () => {
    setBusy(true);
    try {
      const cards: string[] = [];
      for (const t of tables) cards.push(await draw(t));
      setPrinting(cards);
    } catch {
      setError("No se pudieron preparar los códigos. Inténtalo otra vez.");
    } finally {
      setBusy(false);
    }
  };

  const renewCode = async () => {
    if (!table) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiRequest(`/tables/${table.id}/qr-key`, { method: "POST" });
      setKeys((current) => ({ ...current, [table.id]: res.key }));
      setRenewing(false);
    } catch (err: any) {
      setError(err.message || "No se pudo cambiar el código.");
    } finally {
      setSaving(false);
    }
  };

  const changeOrdering = async (value: boolean) => {
    setSaving(true);
    setError(null);
    try {
      await apiRequest(`/restaurants/${user?.restaurantId}`, { method: "PUT", body: JSON.stringify({ qrOrderingEnabled: value }) });
      onOrderingChange(value);
    } catch (err: any) {
      setError(err.message || "No se pudo guardar el cambio.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog ref={dialogRef} className="tq" aria-labelledby="tq-title" onClose={onClose} onClick={(e) => e.target === e.currentTarget && dialogRef.current?.close()}>
      <div className="tq-in">
        <header className="tq-head">
          <h2 id="tq-title">Códigos QR de las mesas</h2>
          <button type="button" className="tq-close" onClick={() => dialogRef.current?.close()} aria-label="Cerrar"><X size={20} /></button>
        </header>

        {error && <p className="tq-error" role="alert">{error}</p>}

        <section>
          <h3>Al escanear, el cliente puede</h3>
          {runsLocal(user?.role) ? (
            <QrOrderingChoice value={qrOrderingEnabled} onChange={changeOrdering} disabled={saving} />
          ) : (
            <p className="tq-note">{qrOrderingEnabled ? "Ver el menú y pedir desde su celular." : "Solo ver el menú. El pedido lo toma el mesero."} Lo cambia el dueño.</p>
          )}
        </section>

        {table ? (
          <>
            <section>
              <h3>Mesa</h3>
              <div className="tq-tables">
                {tables.map((t) => (
                  <button key={t.id} type="button" aria-pressed={t.id === table.id} onClick={() => { setTableId(t.id); setRenewing(false); }}>
                    {t.number}{diningAreas.length > 1 && <small>{t.areaName}</small>}
                  </button>
                ))}
              </div>
            </section>
            {tableKey && <section className="tq-card">
              {picture && <img src={picture} alt={`Tarjeta con el código QR de la Mesa ${table.number}`} />}
              <div className="tq-actions">
                <a className="glow-btn" href={picture || undefined} download={`QR-Mesa-${table.number}.png`} onClick={saveInApp}><Download size={18} aria-hidden="true" /> Descargar</a>
                <button type="button" onClick={() => picture && setPrinting([picture])}><Printer size={18} aria-hidden="true" /> Imprimir Mesa {table.number}</button>
                {tables.length > 1 && (
                  <button type="button" onClick={printAll} disabled={busy}><Printer size={18} aria-hidden="true" /> {busy ? "Preparando..." : `Imprimir las ${tables.length} mesas`}</button>
                )}
                <a href={getUrl(table.id)} target="_blank" rel="noopener noreferrer"><ExternalLink size={18} aria-hidden="true" /> Ver como cliente</a>
                <button type="button" onClick={async () => {
                  if (!(await copyText(getUrl(table.id)))) return;
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 2000);
                }}>
                  {copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />} {copied ? "Enlace copiado" : "Copiar enlace"}
                </button>
                {runsLocal(user?.role) && (renewing ? (
                  <div className="tq-renew" role="alert">
                    <p>El código impreso de la Mesa {table.number} dejará de servir para pedir. Tendrás que imprimir el nuevo.</p>
                    <button type="button" onClick={renewCode} disabled={saving}>Sí, cambiarlo</button>
                    <button type="button" onClick={() => setRenewing(false)}>Cancelar</button>
                  </div>
                ) : (
                  <button type="button" onClick={() => setRenewing(true)}><RefreshCw size={18} aria-hidden="true" /> Cambiar el código</button>
                ))}
                <p className="tq-note">
                  Solo se puede pedir escaneando el código de la mesa. Cámbialo si crees que alguien lo usa desde fuera. El código impreso sirve igual si cambias lo que puede hacer el cliente.{" "}
                  {wifiSsid ? "Si cambias la clave del Wi-Fi, imprime las tarjetas otra vez." : "Agrega tu Wi-Fi en Ajustes, Atención, para que salga en la tarjeta."}
                </p>
              </div>
            </section>}
          </>
        ) : (
          <p className="tq-note">Todavía no hay mesas. Créalas en Ajustes, Mesas y QR, para tener sus códigos.</p>
        )}
      </div>
      {printing.length > 0 && createPortal(
        <div id="qr-print" className={printing.length === 1 ? "is-one" : undefined}>
          {printing.map((src, index) => <img key={index} src={src} alt="" />)}
        </div>,
        document.body
      )}
    </dialog>
  );
};

export const TableQRModal: React.FC<TableQRModalProps> = (props) => (props.isOpen ? <QRDialog {...props} /> : null);
