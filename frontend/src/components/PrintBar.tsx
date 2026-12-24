import React, { useEffect, useRef, useState } from "react";
import { Printer, AlertTriangle, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { usePrinting } from "../context/usePrinting";
import { ORDER_TYPE_LABEL } from "../utils/orderLabels";
import type { PrintJob } from "../utils/printStation";
import { errorText } from "../utils/useLoad";
import "../styles/admin.css";
import "../styles/printing.css";

const KIND: Record<PrintJob["kind"], string> = {
  NEW: "Comanda nueva", ADDED: "Platos agregados", VOID: "Platos anulados", CHANGE: "Cambio en el pedido", MOVE: "Cambio de mesa", TEST: "Comanda de prueba",
};
const kindOf = (job: PrintJob) => (job.isCopy ? "Copia" : KIND[job.kind]);
const placeOf = (job: PrintJob) =>
  job.kind === "TEST" ? "" : `${job.tableName ?? ORDER_TYPE_LABEL[job.type]} · Pedido #${job.orderId}`;

// Above every screen of the restaurant: the next ticket on the device that prints,
// and on all of them a warning when the kitchen has not received something
export const PrintBar: React.FC = () => {
  const { user } = useAuth();
  const { info, isStation, auto, printNext } = usePrinting();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!info || user?.role === "PRODUCCION") return null;

  const late = info.waiting.filter((job) => job.late && job.kind !== "TEST");
  const ready = isStation ? info.waiting.filter((job) => job.state === "WAITING") : [];
  const next = auto ? undefined : ready[0];
  const print = async () => {
    setBusy(true);
    try {
      await printNext();
    } catch (err) {
      alert(errorText(err, "No se pudo imprimir la comanda."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {next && (
        <div className="pb" role="status">
          <Printer size={20} aria-hidden="true" />
          <p>
            <strong>{kindOf(next)}</strong> {placeOf(next)}
            {ready.length > 1 && <span> · {ready.length - 1} más en espera</span>}
          </p>
          <button type="button" className="adm-btn is-dark" disabled={busy} onClick={print}>Imprimir</button>
        </div>
      )}
      {late.length > 0 && (
        <div className="pb is-late" role="alert">
          <AlertTriangle size={20} aria-hidden="true" />
          <p><strong>{late.length === 1 ? "Hay 1 comanda sin imprimir." : `Hay ${late.length} comandas sin imprimir.`}</strong> Cocina todavía no la{late.length === 1 ? "" : "s"} recibe.</p>
          <button type="button" className="adm-btn" onClick={() => setOpen(true)}>Revisar</button>
        </div>
      )}
      {open && <UnprintedDialog jobs={late} onClose={() => setOpen(false)} />}
    </>
  );
};

const UnprintedDialog: React.FC<{ jobs: PrintJob[]; onClose: () => void }> = ({ jobs, onClose }) => {
  const { user } = useAuth();
  const { info, isStation, printJob, finishJob } = usePrinting();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => dialog.current?.showModal(), []);
  // Everything was solved, here or on another device
  useEffect(() => {
    if (jobs.length === 0) onClose();
  }, [jobs.length, onClose]);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      alert(errorText(err, "No se pudo completar. Intenta de nuevo."));
    } finally {
      setBusy(false);
    }
  };
  const printer = info?.printer;

  return (
    <dialog ref={dialog} className="pb-dialog" aria-labelledby="pb-title" onClose={onClose}>
      <header>
        <h2 id="pb-title">Comandas sin imprimir</h2>
        <button type="button" className="adm-btn is-icon" aria-label="Cerrar" onClick={onClose}><X size={20} aria-hidden="true" /></button>
      </header>
      <p>
        {!printer?.stationId
          ? "Todavía no hay un equipo que imprima. El dueño o la caja lo eligen en Ajustes, Cocina."
          : isStation
            ? "Revisa que la impresora esté encendida y tenga papel."
            : `Las imprime: ${printer.name}. ${printer.online ? "Revisa que la impresora tenga papel." : "Ese equipo no responde: enciéndelo y abre GoEats."}`}
      </p>
      <ul>
        {jobs.map((job) => (
          <li key={job.id}>
            <div>
              <strong>{placeOf(job)}</strong>
              <span>{kindOf(job)}, hace {job.minutes} min</span>
            </div>
            <div className="set-actions">
              {user?.role !== "MOZO" && (
                <button type="button" className="adm-btn is-dark" disabled={busy} onClick={() => run(async () => (await printJob(job.id)) && finishJob(job.id))}>
                  <Printer size={17} aria-hidden="true" /> Imprimir aquí
                </button>
              )}
              <button type="button" className="adm-btn" disabled={busy} onClick={() => run(() => finishJob(job.id, true))}>Ya avisé a cocina</button>
            </div>
          </li>
        ))}
      </ul>
    </dialog>
  );
};
