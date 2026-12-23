import React, { useState } from "react";
import { apiRequest } from "../utils/api";
import { appConfirm } from "./AppDialogs";
import { JoinTablesDialog, type JoinableTable } from "./JoinTablesDialog";
import { getReservedSoon, reservationPeople, reservationWhen } from "../utils/tableReservation";
import { useNow } from "../utils/useNow";

// Join more tables to this one, separate them, or move the order to another table
export const TableGroupActions: React.FC<{
  table: JoinableTable;
  orderId?: number; // a group can be seated before it orders
  areas: { id: number; name: string; tables: JoinableTable[] }[];
  onChanged: (message: string) => void;
}> = ({ table, orderId, areas, onChanged }) => {
  const [moveTo, setMoveTo] = useState("");
  const [joining, setJoining] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const now = useNow();

  const allTables = areas.flatMap((area) => area.tables || []);
  const joined = table.joinedTables ?? [];
  // Free tables that are not part of any group
  const freeTables = allTables.filter((t) => t.id !== table.id && t.status === "FREE" && !t.joinedToId && !t.joinedTables?.length);

  // Taking a table reserved for the next 2 hours asks first, as when opening it
  const confirmReserved = async (id: string) => {
    const target = allTables.find((t) => t.id === Number(id));
    const reserved = getReservedSoon(target?.reservations);
    if (!target || !reserved) return true;
    return appConfirm(
      `La mesa ${target.number} está reservada para ${reserved.name} (${reservationWhen(reserved.reservedAt)}, ${reservationPeople(reserved.people)}). ¿Cambiar el pedido a esa mesa igual?`
    );
  };

  const run = async (path: string, body?: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest(path, { method: "POST", body: body ? JSON.stringify(body) : undefined });
      onChanged(res.message || "Listo.");
      setMoveTo("");
    } catch (err) {
      setError((err instanceof Error && err.message) || "No se pudo completar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="table-group-actions" style={{ display: "flex", flexDirection: "column", gap: "10px", borderTop: "1px dashed var(--border-light)", paddingTop: "12px", marginBottom: "12px" }}>
      {joined.length > 0 && (
        <div className="for-table" role="group" aria-label="Separar una mesa del grupo">
          <span>Separar:</span>
          {joined.map((t) => (
            <button key={t.id} type="button" aria-label={`Separar la mesa ${t.number}`} disabled={busy} onClick={() => run(`/tables/${t.id}/separate`)}>{t.number}</button>
          ))}
        </div>
      )}

      <button type="button" className="secondary-btn" style={{ minHeight: "44px", width: "100%" }} disabled={busy} onClick={() => setJoining(true)}>
        {joined.length > 0 ? "Agregar otra mesa" : "Unir con otra mesa"}
      </button>

      {orderId && joined.length === 0 && (
        <div style={{ display: "flex", gap: "8px", alignItems: "flex-end" }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <label htmlFor="move-table" style={{ fontSize: "13px", fontWeight: 600, display: "block", marginBottom: "4px" }}>
              Cambiar el pedido a otra mesa
            </label>
            <select id="move-table" className="input-field" style={{ fontSize: "16px", width: "100%" }} value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
              <option value="">Elegir mesa libre</option>
              {freeTables.map((t) => (
                <option key={t.id} value={t.id}>
                  Mesa {t.number}{getReservedSoon(t.reservations, now) ? " (reservada)" : ""}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="secondary-btn"
            style={{ minHeight: "44px" }}
            disabled={busy || !moveTo}
            onClick={async () => (await confirmReserved(moveTo)) && run(`/orders/${orderId}/change-table`, { newTableId: Number(moveTo) })}
          >
            Cambiar
          </button>
        </div>
      )}

      {error && (
        <p role="alert" style={{ color: "var(--accent-primary)", fontSize: "13px", margin: 0 }}>
          {error}
        </p>
      )}

      {joining && (
        <JoinTablesDialog
          areas={areas}
          startWith={table}
          takesOrder={false}
          onClose={() => setJoining(false)}
          onDone={(_, message) => {
            setJoining(false);
            onChanged(message);
          }}
        />
      )}
    </div>
  );
};
