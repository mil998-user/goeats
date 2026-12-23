import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { apiRequest } from "../utils/api";
import { groupNumbers, mainTableOf, type GroupedTable } from "../utils/tableName";
import { getReservedSoon, reservationPeople, reservationWhen, type TableReservation } from "../utils/tableReservation";
import "../styles/table-qr.css";
import "../styles/join-tables.css";

export interface JoinableTable extends GroupedTable {
  id: number;
  capacity: number;
  status: string;
  reservations?: TableReservation[];
}

interface Bill {
  orderId: number;
  table: string;
  total: number;
}

interface JoinTablesDialogProps {
  areas: { id: number; name: string; tables: JoinableTable[] }[];
  startWith?: JoinableTable | null; // the group that needs more tables
  takesOrder: boolean; // the waiter goes on to the order
  onClose: () => void;
  onDone: (mainTableId: number, message: string) => void;
}

// Mark the tables that were put together and join them at once. A group already joined counts as one
export const JoinTablesDialog: React.FC<JoinTablesDialogProps> = ({ areas, startWith, takesOrder, onClose, onDone }) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const all = areas.flatMap((area) => area.tables || []);
  const fixedId = startWith ? mainTableOf(startWith, all).id : null;
  const [picked, setPicked] = useState<number[]>(fixedId ? [fixedId] : []);
  const [bills, setBills] = useState<Bill[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => dialogRef.current?.showModal(), []);

  const chosen = picked.map((id) => all.find((t) => t.id === id)).filter((t): t is JoinableTable => !!t);
  const members = all.filter((t) => picked.includes(t.joinedToId ?? t.id));
  const seats = members.reduce((sum, t) => sum + t.capacity, 0);
  const hasGroup = chosen.some((t) => t.joinedTables?.length);
  const reserved = members
    .filter((t) => (t.joinedToId ?? t.id) !== fixedId)
    .map((t) => ({ table: t, reservation: getReservedSoon(t.reservations) }))
    .filter((r) => r.reservation);

  const toggle = (id: number) => {
    setError(null);
    setPicked((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));
  };

  const join = async (choice?: "merge" | "keep") => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest("/tables/join", { method: "POST", body: JSON.stringify({ tableIds: picked, bills: choice }) });
      onDone(res.mainTableId, res.message);
    } catch (err) {
      const failure = err as Error & { code?: string; data?: { bills?: Bill[] } };
      if (failure.code === "BILLS" && failure.data?.bills) setBills(failure.data.bills);
      else setError(failure.message || "No se pudieron unir las mesas.");
      setBusy(false);
    }
  };

  return (
    <dialog ref={dialogRef} className="tq jt" aria-labelledby="jt-title" onClose={onClose} onClick={(e) => e.target === e.currentTarget && dialogRef.current?.close()}>
      <div className="tq-in">
        <header className="tq-head">
          <h2 id="jt-title">{bills ? "Ya hay cuentas abiertas" : startWith ? "Agregar otra mesa" : "Unir mesas"}</h2>
          <button type="button" className="tq-close" onClick={() => dialogRef.current?.close()} aria-label="Cerrar"><X size={20} aria-hidden="true" /></button>
        </header>

        {bills ? (
          <>
            <ul className="jt-bills">
              {bills.map((bill) => (
                <li key={bill.orderId}><span>Mesa {bill.table} · Pedido #{bill.orderId}</span><strong>${bill.total.toFixed(2)}</strong></li>
              ))}
            </ul>
            <p className="jt-text">Si las juntas, todo queda en una sola cuenta de <strong>${bills.reduce((sum, bill) => sum + bill.total, 0).toFixed(2)}</strong>. Después no se pueden volver a separar.</p>
          </>
        ) : (
          <>
            <p className="jt-text">{startWith ? "Toca la mesa que se suma al grupo." : "Toca las mesas que juntaste para el grupo."}</p>
            {areas.map((area) => {
              const units = (area.tables || []).filter((t) => !t.joinedToId);
              return units.length > 0 && (
                <section key={area.id}>
                  <h3>{area.name}</h3>
                  <div className="tq-tables jt-tables">
                    {units.map((t) => {
                      const isPicked = picked.includes(t.id);
                      const isGroup = !!t.joinedTables?.length;
                      const soon = getReservedSoon(t.reservations);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          aria-pressed={isPicked}
                          // Only one group at a time, and the group being enlarged can't be taken out
                          disabled={busy || t.id === fixedId || (isGroup && hasGroup && !isPicked)}
                          onClick={() => toggle(t.id)}
                        >
                          {groupNumbers(t).join(" + ")}
                          <small>{isGroup ? "Grupo" : t.status === "OCCUPIED" ? "Ocupada" : soon ? "Reservada" : "Libre"}</small>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
            {reserved.map(({ table, reservation }) => (
              <p key={table.id} className="rst-note" role="status">
                La mesa {table.number} está reservada para {reservation!.name} ({reservationWhen(reservation!.reservedAt)}, {reservationPeople(reservation!.people)}).
              </p>
            ))}
          </>
        )}

        {error && <p className="jt-error" role="alert">{error}</p>}

        <footer className="jt-foot">
          {bills ? (
            <>
              <button type="button" className="rst-main" disabled={busy} onClick={() => join("merge")}>Juntar en una sola cuenta</button>
              <button type="button" className="rst-btn" disabled={busy} onClick={() => join("keep")}>Dejarlas separadas</button>
            </>
          ) : (
            <>
              <p aria-live="polite">{members.length} {members.length === 1 ? "mesa" : "mesas"} · {seats} puestos</p>
              <button type="button" className="rst-main" disabled={busy || picked.length < 2} onClick={() => join()}>
                {busy ? "Uniendo..." : `${reserved.length > 0 ? "Unir igual" : "Unir"}${takesOrder ? " y tomar pedido" : " mesas"}`}
              </button>
            </>
          )}
        </footer>
      </div>
    </dialog>
  );
};
