// Sales of the central and its branches, side by side and added up. Only for an owner with branches
import React, { useCallback, useEffect, useState } from "react";
import { Store } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useLive } from "../hooks/useLive";
import { apiRequest } from "../utils/api";
import { showQuantity } from "../utils/quantity";

type Channel = "REGISTER" | "TAKEOUT" | "DELIVERY";
interface Row {
  count: number;
  total: number;
  channels: Record<Channel, { count: number; total: number }>;
}
interface Data {
  places: (Row & { id: number; name: string; isCentral: boolean })[];
  total: Row;
  products: { id: number; name: string; quantity: number; total: number }[];
}
const CHANNELS: [Channel, string][] = [["REGISTER", "En el local"], ["TAKEOUT", "Para llevar"], ["DELIVERY", "A domicilio"]];
const money = (value: number) => `$${value.toFixed(2)}`;
const cell: React.CSSProperties = { padding: 10, textAlign: "right" };

export const BranchesReport: React.FC<{ startDate: string; endDate: string }> = ({ startDate, endDate }) => {
  const isOwner = useAuth().user?.role === "RESTAURANT_OWNER";
  const [data, setData] = useState<Data | null>(null);
  const load = useCallback(async () => {
    try {
      setData(await apiRequest("/reports/branches", { params: { startDate, endDate } }));
    } catch (error) {
      console.error("Error loading the report of the branches:", error);
    }
  }, [startDate, endDate]);
  useEffect(() => {
    if (!isOwner) return;
    const timer = window.setTimeout(load, 0);
    return () => window.clearTimeout(timer);
  }, [isOwner, load]);
  // The sales of the other places do not announce themselves here: they come on returning to the page
  useLive({ topics: ["restaurant"], events: ["sale-emitted", "order-status-updated"], waitMs: 1500, enabled: isOwner }, load);

  if (!isOwner || !data || data.places.length < 2) return null;
  const line = (row: Row, name: React.ReactNode, key: React.Key) => (
    <tr key={key} style={{ borderBottom: "1px solid var(--border-light)" }}>
      <td style={{ padding: 10, fontWeight: 600 }}>{name}</td>
      {CHANNELS.map(([channel, label]) => <td key={channel} data-label={label} style={cell}>{money(row.channels[channel].total)}</td>)}
      <td data-label="Ventas" style={cell}>{row.count}</td>
      <td data-label="Total" style={{ ...cell, fontWeight: 700 }}>{money(row.total)}</td>
    </tr>
  );
  return (
    <section className="glass-card" data-testid="branches-report" style={{ padding: 25, borderRadius: "var(--radius-md)", marginBottom: 30 }}>
      <h2 style={{ fontSize: 18, margin: "0 0 4px", display: "flex", alignItems: "center", gap: 8 }}><Store size={18} aria-hidden="true" /> Todos tus locales</h2>
      <p style={{ fontSize: 13, color: "var(--text-secondary)", margin: "0 0 16px" }}>En las fechas elegidas. Solo la comida: el envío es del motorizado. Más abajo ves el detalle del local donde estás.</p>
      <div style={{ overflowX: "auto" }}>
        <table className="mobile-cards" style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
          <thead>
            <tr style={{ borderBottom: "1px solid var(--border-light)", color: "var(--text-secondary)" }}>
              <th style={{ padding: 10, textAlign: "left" }}>Local</th>
              {CHANNELS.map(([channel, label]) => <th key={channel} style={cell}>{label}</th>)}
              <th style={cell}>Ventas</th>
              <th style={cell}>Total</th>
            </tr>
          </thead>
          <tbody>
            {data.places.map((place) => line(place, <>{place.name}{place.isCentral && <span style={{ color: "var(--text-secondary)", fontWeight: 400 }}> (central)</span>}</>, place.id))}
            {line(data.total, "Total de la marca", "total")}
          </tbody>
        </table>
      </div>
      {data.products.length > 0 && (
        <>
          <h3 style={{ fontSize: 16, margin: "22px 0 8px" }}>Lo más vendido en todos tus locales</h3>
          <ol style={{ margin: 0, padding: 0, listStyle: "none" }}>
            {data.products.slice(0, 5).map((product) => (
              <li key={product.id} style={{ display: "flex", justifyContent: "space-between", gap: 16, padding: "10px 0", borderTop: "1px solid var(--border-light)", fontSize: 14 }}>
                <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{product.name} <span style={{ color: "var(--text-secondary)" }}>× {showQuantity(product.quantity)}</span></span>
                <strong>{money(product.total)}</strong>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
};
