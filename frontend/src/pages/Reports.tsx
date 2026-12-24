import { showQuantity } from "../utils/quantity";
import React, { useEffect, useState } from "react";
import { CountUp } from "../components/CountUp";
import { StatTile } from "../components/StatTile";
import { EmptyState } from "../components/EmptyState";
import { usePrinting } from "../context/usePrinting";
import { apiRequest } from "../utils/api";
import { useSocket } from "../context/SocketContext";
import { RestaurantRatings } from "../components/RestaurantRatings";
import {
  TrendingUp,
  Award,
  DollarSign,
  Coffee,
  ShoppingBag,
  Clock,
  Loader2,
  Calendar,
  Sparkles,
  ChevronRight
} from "lucide-react";
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend
} from "recharts";

interface DashboardData {
  salesHistory: Array<{
    dayName: string;
    dayOfWeek: number;
    dateString: string;
    total: number;
    targetAmount: number;
  }>;
  indicators: {
    todaySales: number;
    activeTables: number;
    pendingOrders: number;
  };
  topSellingToday: Array<{
    name: string;
    quantity: number;
    total: number;
  }>;
}

interface CookStat {
  id: number;
  name: string;
  dishCount: number;
}

interface WaiterStat {
  id: number;
  name: string;
  orderCount: number;
  salesTotal: number;
}

interface ProductStat {
  id: number;
  name: string;
  quantity: number;
  salesTotal: number;
}

interface ChannelStat {
  count: number;
  total: number;
}

interface SalesSummary {
  count: number;
  total: number;
  channels: Record<"REGISTER" | "TAKEOUT" | "DELIVERY", ChannelStat>;
}

const CHANNELS = [
  ["REGISTER", "En el local"],
  ["TAKEOUT", "Para llevar por la app"],
  ["DELIVERY", "A domicilio"],
] as const;

export const Reports: React.FC = () => {
  const [data, setData] = useState<DashboardData | null>(null);
  const [waiters, setWaiters] = useState<WaiterStat[]>([]);
  const { usesTickets } = usePrinting();
  const [cooks, setCooks] = useState<CookStat[]>([]);
  const [products, setProducts] = useState<ProductStat[]>([]);
  const [summary, setSummary] = useState<SalesSummary | null>(null);
  const [loading, setLoading] = useState(true);

  // Date filters
  const [startDate, setStartDate] = useState(
    new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split("T")[0]
  );
  const [endDate, setEndDate] = useState(
    new Date().toISOString().split("T")[0]
  );

  const fetchReports = async () => {
    try {
      setLoading(true);
      const dash = await apiRequest("/reports/dashboard");
      setData(dash.dashboard);

      const params = { startDate, endDate };
      const wait = await apiRequest("/reports/waiters", { params });
      setWaiters(wait.waiters || []);
      setCooks(wait.cooks || []);

      const sales = await apiRequest("/reports/sales", { params });
      setSummary(sales.summary?.channels ? sales.summary : null);

      const prod = await apiRequest("/reports/products", { params });
      setProducts(prod.products || []);
    } catch (error) {
      console.error("Error loading reports:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReports();
  }, [startDate, endDate]);

  // Tiempo real: ventas y pedidos del dia sin recargar
  const { socket } = useSocket();
  useEffect(() => {
    let timer: number | undefined;
    const refresh = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(fetchReports, 1500);
    };
    const events = ["new-order", "order-status-updated", "order-cancelled", "sale-emitted", "tables-updated"];
    events.forEach((name) => socket?.on(name, refresh));
    return () => {
      window.clearTimeout(timer);
      events.forEach((name) => socket?.off(name, refresh));
    };
  }, [socket, startDate, endDate]);

  if (loading && !data) {
    return (
      <div style={{ display: "flex", justifyContent: "center", padding: "100px", backgroundColor: "var(--bg-primary)", minHeight: "100vh" }}>
        <Loader2 className="spinner" size={48} style={{ animation: "spin 1s linear infinite" }} />
      </div>
    );
  }

  const indicators = data?.indicators || { todaySales: 0, activeTables: 0, pendingOrders: 0 };
  const history = data?.salesHistory || [];
  const topSellingToday = data?.topSellingToday || [];

  return (
    <div style={{ padding: "30px", minHeight: "100vh", backgroundColor: "var(--bg-primary)" }}>
      {/* Header and Filter */}
      <div style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: "30px",
        flexWrap: "wrap",
        gap: "15px"
      }}>
        <div>
          <h1 style={{ fontSize: "28px" }}>Tablero de Control e Informes</h1>
          <p style={{ color: "var(--text-secondary)", fontSize: "14px" }}>
            Estadísticas de venta, metas y rendimiento de personal en tiempo real.
          </p>
        </div>

        {/* Date Filter Form */}
        <div className="glass-card" style={{
          display: "flex",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "10px",
          padding: "10px 15px",
          borderRadius: "var(--radius-sm)",
          maxWidth: "100%",
          boxSizing: "border-box"
        }}>
          <Calendar size={16} style={{ color: "var(--text-muted)" }} />
          <input
            type="date"
            className="input-field"
            aria-label="Desde"
            style={{ flex: "1 1 130px", minWidth: 0, width: "auto", padding: "4px 8px", fontSize: "13px", border: "none", background: "none" }}
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
          <ChevronRight size={12} style={{ color: "var(--text-muted)" }} />
          <input
            type="date"
            className="input-field"
            aria-label="Hasta"
            style={{ flex: "1 1 130px", minWidth: 0, width: "auto", padding: "4px 8px", fontSize: "13px", border: "none", background: "none" }}
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </div>
      </div>

      {/* KPI Cards */}
      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))",
        gap: "20px",
        marginBottom: "30px"
      }}>
        <StatTile
          tone="yellow"
          label="Ventas del Día"
          value={<CountUp value={indicators.todaySales} decimals={2} prefix="$" />}
          hint="Local, para llevar y domicilio"
          icon={<DollarSign size={20} />}
        />
        <StatTile
          tone="black"
          label="Mesas Ocupadas"
          value={<CountUp value={Number(indicators.activeTables) || 0} />}
          hint="Clientes en mesa activos"
          icon={<Coffee size={20} />}
        />
        <StatTile
          tone="red"
          label="Pedidos Pendientes"
          value={<CountUp value={Number(indicators.pendingOrders) || 0} />}
          hint="En espera en el KDS"
          icon={<Clock size={20} />}
        />
      </div>

      {summary && (
        <div className="glass-card" data-testid="sales-by-channel" style={{ padding: "25px", borderRadius: "var(--radius-md)", marginBottom: "30px" }}>
          <h3 style={{ fontSize: "16px", marginBottom: "4px", display: "flex", alignItems: "center", gap: "8px" }}>
            <ShoppingBag size={18} aria-hidden="true" />
            Ventas por canal
          </h3>
          <p style={{ fontSize: "13px", color: "var(--text-secondary)", margin: "0 0 16px" }}>
            En las fechas elegidas. Solo la comida: el envío es del motorizado.
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "16px" }}>
            {[...CHANNELS.map(([key, label]) => ({ label, ...summary.channels[key] })), { label: "Total", count: summary.count, total: summary.total }].map((row) => (
              <div key={row.label}>
                <div style={{ fontSize: "13px", color: "var(--text-secondary)" }}>{row.label}</div>
                <div style={{ fontSize: "22px", fontWeight: 600, marginTop: "2px" }}>${row.total.toFixed(2)}</div>
                <div style={{ fontSize: "13px", color: "var(--text-muted)" }}>{row.count} venta{row.count === 1 ? "" : "s"}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Section: Sales History Chart */}
      <div className="reports-grid" style={{
        display: "grid",
        gridTemplateColumns: "2fr 1fr",
        gap: "30px",
        marginBottom: "30px",
        alignItems: "start"
      }}>
        {/* Sales vs Target chart */}
        <div className="glass-card" style={{ padding: "25px", borderRadius: "var(--radius-md)" }}>
          <h3 style={{ fontSize: "16px", marginBottom: "20px", display: "flex", alignItems: "center", gap: "8px" }}>
            <TrendingUp size={18} style={{ color: "var(--accent-primary)" }} />
            Ventas de la Última Semana vs Metas Diarias
          </h3>
          <div style={{ width: "100%", height: "300px" }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={history} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                {/* Barras por dia (como el panel de RestroPOS) y la meta como linea punteada */}
                <CartesianGrid vertical={false} stroke="var(--border-light)" />
                <XAxis dataKey="dayName" stroke="var(--text-secondary)" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="var(--text-secondary)" fontSize={12} tickLine={false} axisLine={false} width={44} />
                <Tooltip
                  cursor={{ fill: "color-mix(in srgb, var(--brand-red) 6%, transparent)" }}
                  contentStyle={{
                    backgroundColor: "var(--surface)",
                    borderColor: "var(--border-light)",
                    color: "var(--text-primary)",
                    borderRadius: "8px"
                  }}
                  itemStyle={{ color: "var(--text-primary)" }}
                  labelStyle={{ color: "var(--text-secondary)" }}
                />
                <Legend iconType="circle" iconSize={8} />
                <Bar name="Ventas ($)" dataKey="total" fill="var(--brand-red)" radius={[6, 6, 0, 0]} maxBarSize={38} />
                <Line name="Meta diaria ($)" type="monotone" dataKey="targetAmount" stroke="#1e8f4e" strokeWidth={2} strokeDasharray="5 5" dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Top Products Today */}
        <div className="glass-card" style={{ padding: "25px", borderRadius: "var(--radius-md)" }}>
          <h3 style={{ fontSize: "16px", marginBottom: "20px", display: "flex", alignItems: "center", gap: "8px" }}>
            <Sparkles size={18} style={{ color: "var(--warning)" }} />
            Lo Más Vendido Hoy
          </h3>
          
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            {topSellingToday.length === 0 ? (
              <EmptyState size={48} title="El día recién empieza" message="Aún no hay ventas registradas hoy." />
            ) : (
              topSellingToday.map((item, idx) => (
                <div
                  key={idx}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "10px 12px",
                    backgroundColor: "var(--bg-primary)",
                    border: "1px solid var(--border-light)",
                    borderRadius: "var(--radius-sm)"
                  }}
                >
                  <div>
                    <div style={{ fontSize: "13px", fontWeight: 500 }}>{item.name}</div>
                    <div style={{ fontSize: "13px", color: "var(--text-muted)", marginTop: "2px" }}>
                      Cant: {showQuantity(item.quantity)} unidades
                    </div>
                  </div>
                  <strong style={{ color: "var(--text-primary)", fontSize: "14px" }}>
                    ${item.total.toFixed(2)}
                  </strong>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Waiters performance & Top products by range */}
      <div className="reports-grid" style={{
        display: "grid",
        gridTemplateColumns: "1fr 1fr",
        gap: "30px",
        alignItems: "start",
        flexWrap: "wrap"
      }}>
        {/* Waiter report */}
        <div className="glass-card" style={{ padding: "25px", borderRadius: "var(--radius-md)" }}>
          <h3 style={{ fontSize: "16px", marginBottom: "20px", display: "flex", alignItems: "center", gap: "8px" }}>
            <Award size={18} style={{ color: "var(--accent-secondary)" }} />
            Rendimiento de Meseros (Mozo)
          </h3>

          <div style={{ overflowX: "auto" }}>
            <table className="mobile-cards" style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "13px" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border-light)", color: "var(--text-muted)" }}>
                  <th style={{ padding: "10px" }}>Mesero</th>
                  <th style={{ padding: "10px", textAlign: "center" }}>Pedidos Servidos</th>
                  <th style={{ padding: "10px", textAlign: "right" }}>Total Ventas (USD)</th>
                </tr>
              </thead>
              <tbody>
                {waiters.length === 0 ? (
                  <tr>
                    <td colSpan={3} style={{ padding: "20px", textAlign: "center", color: "var(--text-muted)" }}>
                      Sin datos en el rango seleccionado
                    </td>
                  </tr>
                ) : (
                  waiters.map(waiter => (
                    <tr key={waiter.id} style={{ borderBottom: "1px solid var(--border-light)" }}>
                      <td style={{ padding: "10px", fontWeight: 500 }}>{waiter.name}</td>
                      <td style={{ padding: "10px", textAlign: "center" }}>{waiter.orderCount}</td>
                      <td style={{ padding: "10px", textAlign: "right", color: "var(--text-primary)", fontWeight: 600 }}>
                        ${waiter.salesTotal.toFixed(2)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* With printed tickets nobody says who cooked each dish; older data is still shown */}
          {(!usesTickets || cooks.length > 0) && <>
          <h3 style={{ fontSize: "16px", margin: "25px 0 12px" }}>Platos preparados en cocina</h3>
          <div style={{ overflowX: "auto" }}>
            <table data-testid="cooks-report" className="mobile-cards" style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "13px" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border-light)", color: "var(--text-muted)" }}>
                  <th style={{ padding: "10px" }}>Cocinero</th>
                  <th style={{ padding: "10px", textAlign: "right" }}>Platos preparados</th>
                </tr>
              </thead>
              <tbody>
                {cooks.length === 0 ? (
                  <tr>
                    <td colSpan={2} style={{ padding: "20px", textAlign: "center", color: "var(--text-muted)" }}>
                      Sin datos en el rango seleccionado
                    </td>
                  </tr>
                ) : (
                  cooks.map((cook) => (
                    <tr key={cook.id} style={{ borderBottom: "1px solid var(--border-light)" }}>
                      <td style={{ padding: "10px", fontWeight: 500 }}>{cook.name}</td>
                      <td style={{ padding: "10px", textAlign: "right", fontWeight: 600 }}>{showQuantity(cook.dishCount)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          </>}
        </div>

        {/* Product sales in range */}
        <div className="glass-card" style={{ padding: "25px", borderRadius: "var(--radius-md)" }}>
          <h3 style={{ fontSize: "16px", marginBottom: "20px", display: "flex", alignItems: "center", gap: "8px" }}>
            <ShoppingBag size={18} style={{ color: "var(--success)" }} />
            Productos Vendidos en el Rango
          </h3>

          <div style={{ overflowX: "auto" }}>
            <table className="mobile-cards" style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "13px" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border-light)", color: "var(--text-muted)" }}>
                  <th style={{ padding: "10px" }}>Producto</th>
                  <th style={{ padding: "10px", textAlign: "center" }}>Cantidad Vendida</th>
                  <th style={{ padding: "10px", textAlign: "right" }}>Total Recaudado (USD)</th>
                </tr>
              </thead>
              <tbody>
                {products.length === 0 ? (
                  <tr>
                    <td colSpan={3} style={{ padding: "20px", textAlign: "center", color: "var(--text-muted)" }}>
                      Sin datos en el rango seleccionado
                    </td>
                  </tr>
                ) : (
                  products.map(prod => (
                    <tr key={prod.id} style={{ borderBottom: "1px solid var(--border-light)" }}>
                      <td style={{ padding: "10px", fontWeight: 500 }}>{prod.name}</td>
                      <td style={{ padding: "10px", textAlign: "center" }}>{showQuantity(prod.quantity)}</td>
                      <td style={{ padding: "10px", textAlign: "right", color: "var(--text-primary)", fontWeight: 600 }}>
                        ${prod.salesTotal.toFixed(2)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <RestaurantRatings />
    </div>
  );
};
