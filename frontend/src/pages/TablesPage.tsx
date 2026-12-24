import { showQuantity } from "../utils/quantity";
import { describeChoices } from "../utils/dishOptions";
import { TableGlyph } from "../components/TableGlyph";
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiRequest } from "../utils/api";
import { useSocket } from "../context/SocketContext";
import { useAuth } from "../context/AuthContext";
import { usePrinting } from "../context/usePrinting";
import { TableQRModal } from "../components/TableQRModal";
import {
  Utensils,
  Users,
  CalendarDays,
  Clock,
  Printer,
  Plus,
  RefreshCw,
  X,
  PlusCircle,
  CreditCard,
  QrCode,
  Link2,
} from "lucide-react";
import { comandaFromOrder, printComanda } from "../utils/comanda";
import { TableGroupActions } from "../components/TableGroupActions";
import { JoinTablesDialog } from "../components/JoinTablesDialog";
import { mainTableOf, tableName } from "../utils/tableName";
import { appConfirm } from "../components/AppDialogs";
import { getReservedSoon, getShownReservation, reservationPeople, reservationWhen } from "../utils/tableReservation";
import { useNow } from "../utils/useNow";

export const TablesPage: React.FC = () => {
  const navigate = useNavigate();
  const { socket } = useSocket();
  const { user } = useAuth();
  const { usesTickets, copyOrder } = usePrinting();
  const now = useNow();

  const [diningAreas, setDiningAreas] = useState<any[]>([]);
  const [activeOrders, setActiveOrders] = useState<any[]>([]);
  const [selectedAreaId, setSelectedAreaId] = useState<number | null>(null);
  const [selectedTable, setSelectedTable] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showQRModal, setShowQRModal] = useState(false);
  const [qrTable, setQrTable] = useState<any | null>(null);
  const [restaurantInfo, setRestaurantInfo] = useState<any | null>(null);
  const [suggestedNetworkIp, setSuggestedNetworkIp] = useState<string | null>(null);
  const [tableNotice, setTableNotice] = useState<string | null>(null);
  const [showJoin, setShowJoin] = useState(false);
  const [pickedOrderId, setPickedOrderId] = useState<number | null>(null);

  const fetchData = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);

    try {
      // Dining areas with tables, and the open dine-in orders, at the same time
      const [areasRes, ordersRes] = await Promise.all([
        apiRequest("/tables/dining-areas"),
        // If the orders fail, the tables still show
        apiRequest("/orders?type=DINE_IN&active=1").catch(() => ({ success: false })),
      ]);
      if (areasRes.success) {
        const areas = areasRes.diningAreas || [];
        setDiningAreas(areas);
        if (areasRes.restaurant) {
          setRestaurantInfo(areasRes.restaurant);
        }
        if (areasRes.serverNetwork?.localIp) {
          setSuggestedNetworkIp(areasRes.serverNetwork.localIp);
        }
        
        // Auto-select first area if none selected
        if (areas.length > 0 && !selectedAreaId) {
          setSelectedAreaId(areas[0].id);
        }
      }

      if (ordersRes.success) {
        // Only active dine-in orders
        const dineInActive = (ordersRes.orders || []).filter(
          (o: any) => o.type === "DINE_IN" && o.status !== "DELIVERED" && o.status !== "CANCELLED"
        );
        setActiveOrders(dineInActive);
      }
    } catch (err) {
      console.error("Error fetching tables data:", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData();

    if (socket) {
      const handleSocketUpdate = () => {
        fetchData();
      };
      socket.on("new-order", handleSocketUpdate);
      socket.on("order-status-updated", handleSocketUpdate);
      socket.on("order-cancelled", handleSocketUpdate);
      socket.on("tables-updated", handleSocketUpdate);
      socket.on("order-table-changed", handleSocketUpdate);
      socket.on("reservation-updated", handleSocketUpdate);
      // Al volver la conexion (senal, celular desbloqueado) se piden los datos de nuevo
      socket.on("connect", handleSocketUpdate);

      return () => {
        socket.off("new-order", handleSocketUpdate);
        socket.off("order-status-updated", handleSocketUpdate);
        socket.off("order-cancelled", handleSocketUpdate);
        socket.off("tables-updated", handleSocketUpdate);
        socket.off("order-table-changed", handleSocketUpdate);
        socket.off("reservation-updated", handleSocketUpdate);
        socket.off("connect", handleSocketUpdate);
      };
    }
  }, [socket, selectedAreaId]);

  // Keep selected table details synced when activeOrders changes
  useEffect(() => {
    if (selectedTable) {
      const updatedAreas = diningAreas;
      let foundTable = null;
      for (const area of updatedAreas) {
        const tbl = area.tables?.find((t: any) => t.id === selectedTable.id);
        if (tbl) {
          foundTable = tbl;
          break;
        }
      }
      if (foundTable) {
        // Another waiter may have joined it to a group: the bill is on the main table
        setSelectedTable(mainTableOf(foundTable, updatedAreas.flatMap((a) => a.tables || [])));
      }
    }
  }, [diningAreas]);

  // Open orders of a table. The one still to charge goes first; a table can keep an older bill
  // or one already paid (charge first) next to the new one, and all of them must show
  const isBillPaid = (o: any) => o.paymentStatus === "APPROVED" || !!o.sale;
  const getTableOrders = (tableId: number) =>
    activeOrders
      .filter((o) => o.tableId === tableId)
      .sort((a, b) => Number(isBillPaid(a)) - Number(isBillPaid(b)) || a.id - b.id);

  const allTables: any[] = diningAreas.flatMap((a) => a.tables || []);
  const findTable = (id: number | null | undefined) => allTables.find((t) => t.id === id);

  const handleTableClick = async (table: any) => {
    // A joined table shares the bill of its main table
    if (table.joinedToId) {
      const main = findTable(table.joinedToId);
      if (main) {
        setSelectedTable(main);
        return;
      }
    }
    if (table.status === "FREE") {
      if (user?.role === "RESTAURANT_OWNER") {
        alert("Los pedidos en mesa los toma un mesero. Si aún no tienes uno, créalo en Ajustes → Personal.");
        return;
      }
      const reserved = getReservedSoon(table.reservations);
      if (
        reserved &&
        !(await appConfirm(
          `La mesa ${table.number} está reservada para ${reserved.name} (${reservationWhen(reserved.reservedAt)}, ${reservationPeople(reserved.people)}). ¿Abrirla igual?`
        ))
      ) {
        return;
      }
      // Redirect to POS with tableId parameter to start order
      navigate(`/pos?tableId=${table.id}`);
    } else {
      // Occupied: open comanda details sidebar
      setSelectedTable(table);
    }
  };

  // Comanda: only date and time, table, order number and dishes (bosses, 17 nov)
  const handlePrintComanda = async (order: any) => {
    if (!order) return;
    // With printed tickets the copy goes to the device that prints
    if (usesTickets) {
      try {
        await copyOrder(order.id);
        alert("La copia va a la impresora de cocina.");
      } catch (error) {
        alert(error instanceof Error ? error.message : "No se pudo imprimir la copia.");
      }
      return;
    }
    const data = comandaFromOrder(order);
    printComanda({ ...data, type: "DINE_IN", tableName: data.tableName ?? (selectedTable ? tableName(selectedTable) : null) });
  };

  const activeArea = diningAreas.find((a) => a.id === selectedAreaId);
  const selectedTableOrders = selectedTable ? getTableOrders(selectedTable.id) : [];
  const selectedTableOrder = selectedTableOrders.find((o) => o.id === pickedOrderId) || selectedTableOrders[0] || null;

  return (
    <div className="mobile-pos-container" style={{ display: "flex", height: "100%", width: "100%", overflow: "hidden", backgroundColor: "var(--bg-primary)" }}>
      {/* LEFT: Tables Viewport */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", padding: "clamp(12px, 3vw, 24px)", overflowY: "auto" }}>
        
        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "24px", flexShrink: 0 }}>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ fontSize: "24px", fontWeight: 700, letterSpacing: "-0.5px", color: "var(--text-primary)", display: "flex", alignItems: "center", gap: "12px" }}>
              <Utensils size={28} className="text-accent" style={{ color: "var(--accent-primary)" }} />
              Servicios de Mesa
            </h1>
            <p style={{ fontSize: "14px", color: "var(--text-secondary)", marginTop: "4px" }}>
              {user?.role === "MOZO" ? "Atiende las mesas y revisa sus consumos. El cobro lo hace caja." : "Administra el salón, revisa consumos y factura directamente."}
            </p>
          </div>
          
          <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
            {/* Imprimir y QR son de caja y del dueño; el mesero solo atiende las mesas */}
            {user?.role !== "MOZO" && (
            <button
              onClick={() => {
                setQrTable(null);
                setShowQRModal(true);
              }}
              className="glow-btn"
              style={{
                padding: "8px 16px",
                fontSize: "13px",
                minHeight: "38px",
                whiteSpace: "nowrap",
                display: "flex",
                alignItems: "center",
                gap: "6px"
              }}
              title="Ver, descargar o imprimir códigos QR para pedidos en mesa"
            >
              <QrCode size={16} />
              Códigos QR de Mesas
            </button>
            )}

            {(user?.role === "MOZO" || user?.role === "CAJERO") && (
              <button type="button" className="secondary-btn" style={{ padding: "8px 16px", fontSize: "14px", minHeight: "44px", whiteSpace: "nowrap", gap: "6px" }} onClick={() => setShowJoin(true)}>
                <Link2 size={18} aria-hidden="true" /> Unir mesas
              </button>
            )}

            <button 
              onClick={() => fetchData(true)} 
              className="secondary-btn" 
              style={{ padding: "8px 16px", fontSize: "13px", minHeight: "38px", whiteSpace: "nowrap" }}
              disabled={refreshing}
            >
              <RefreshCw size={16} className={refreshing ? "spin" : ""} style={{ marginRight: "4px" }} />
              {refreshing ? "Actualizando..." : "Actualizar"}
            </button>
          </div>
        </div>

        {/* Salones Tab bar */}
        {diningAreas.length > 0 ? (
          <div style={{ display: "flex", gap: "10px", marginBottom: "24px", overflowX: "auto", paddingBottom: "8px", flexShrink: 0 }}>
            {diningAreas.map((area) => {
              const isActive = area.id === selectedAreaId;
              const occupiedCount = area.tables?.filter((t: any) => t.status === "OCCUPIED").length || 0;
              const totalCount = area.tables?.length || 0;

              return (
                <button
                  key={area.id}
                  onClick={() => {
                    setSelectedAreaId(area.id);
                    setSelectedTable(null); // Clear selected table when switching areas
                  }}
                  style={{
                    padding: "10px 18px",
                    borderRadius: "var(--radius-md)",
                    fontSize: "14px",
                    fontWeight: 500,
                    fontFamily: "var(--font-body)",
                    cursor: "pointer",
                    transition: "var(--transition-fast)",
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                    backgroundColor: isActive ? "color-mix(in srgb, var(--brand-red) 9%, var(--surface))" : "var(--bg-secondary)",
                    color: isActive ? "var(--brand-red)" : "var(--text-secondary)",
                    border: isActive ? "1px solid color-mix(in srgb, var(--brand-red) 30%, var(--surface))" : "1px solid var(--border-light)"
                  }}
                >
                  {area.name}
                  <span style={{
                    fontSize: "13px",
                    padding: "2px 6px",
                    borderRadius: "var(--r-tag)",
                    backgroundColor: isActive ? "var(--brand-white)" : "var(--bg-tertiary)",
                    color: isActive ? "var(--brand-red)" : "var(--text-secondary)",
                    fontWeight: 600
                  }}>
                    {occupiedCount}/{totalCount}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          !loading && (
            <div className="glass-card" style={{ padding: "30px", textAlign: "center", marginBottom: "24px" }}>
              <p style={{ color: "var(--text-secondary)" }}>No hay salones creados. Ve a Ajustes {`>`} Salones y Mesas para crearlos.</p>
            </div>
          )
        )}

        {/* Grid of Tables */}
        {loading ? (
          <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "center", minHeight: "200px" }}>
            <p style={{ color: "var(--text-secondary)", display: "flex", alignItems: "center", gap: "8px" }}>
              <RefreshCw className="spin" size={18} /> Cargando plano de mesas...
            </p>
          </div>
        ) : activeArea && activeArea.tables && activeArea.tables.length > 0 ? (
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(min(220px, 100%), 1fr))",
            gap: "18px"
          }}>
            {activeArea.tables.map((table: any) => {
              const isOccupied = table.status === "OCCUPIED";
              const tableOrders = getTableOrders(table.id);
              const order = tableOrders[0];
              const tableTotal = tableOrders.reduce((sum, o) => sum + Number(o.total || 0), 0);
              const isSelected = selectedTable?.id === table.id;
              const nextReservation = getShownReservation(table.reservations, now);
              const reservedSoon = !isOccupied ? getReservedSoon(table.reservations, now) : null;

              return (
                <div
                  key={table.id}
                  onClick={() => handleTableClick(table)}
                  className="glass-card"
                  style={{
                    padding: "20px",
                    cursor: "pointer",
                    position: "relative",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    minHeight: "130px",
                    borderWidth: isSelected ? "2px" : "1px",
                    borderColor: isSelected 
                      ? "var(--accent-primary)" 
                      : isOccupied 
                        ? "rgba(212, 37, 24, 0.3)" 
                        : "var(--border-light)",
                    backgroundColor: isOccupied 
                      ? "rgba(212, 37, 24, 0.02)" 
                      : "var(--bg-secondary)",
                    transform: isSelected ? "translateY(-2px)" : "none",
                    boxShadow: isSelected ? "0 4px 12px rgba(0, 0, 0, 0.15)" : "none"
                  }}
                >
                  <TableGlyph seats={table.capacity} state={isOccupied ? "busy" : reservedSoon ? "reserved" : "free"} />
                  {/* Top: Table Number & Capacity */}
                  <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                    <div style={{ minWidth: 0 }}>
                      <h3 style={{ fontSize: "18px", fontWeight: 700, color: "var(--text-primary)" }}>
                        {tableName(table)}
                      </h3>
                      <span style={{
                        fontSize: "13px",
                        color: "var(--text-secondary)",
                        display: "flex",
                        alignItems: "center",
                        gap: "4px",
                        marginTop: "2px",
                        whiteSpace: "nowrap"
                      }}>
                        <Users size={12} /> {allTables.filter((t) => t.id === table.id || t.joinedToId === table.id).reduce((sum, t) => sum + t.capacity, 0)} personas
                      </span>
                      {table.joinedToId && (
                        <span data-testid={`joined-${table.id}`} style={{ fontSize: "13px", fontWeight: 600, color: "var(--text-primary)", display: "block", marginTop: "2px" }}>
                          Unida: {tableName(mainTableOf(table, allTables))}
                        </span>
                      )}
                    </div>

                    {/* Status Badge & QR Button */}
                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                      {user?.role !== "MOZO" && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setQrTable(table);
                          setShowQRModal(true);
                        }}
                        style={{
                          backgroundColor: "var(--bg-tertiary)",
                          border: "1px solid var(--border-light)",
                          borderRadius: "6px",
                          padding: "2px 6px",
                          fontSize: "13px",
                          fontWeight: 600,
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: "3px",
                          color: "var(--text-secondary)"
                        }}
                        title={`Ver código QR de Mesa ${table.number}`}
                      >
                        <QrCode size={12} />
                        QR
                      </button>
                      )}

                      <span style={{
                        fontSize: "13px",
                        fontWeight: 600,
                        padding: "2px 8px",
                        borderRadius: "var(--r-tag)",
                        textTransform: "uppercase",
                        backgroundColor: isOccupied ? "rgba(212, 37, 24, 0.1)" : reservedSoon ? "var(--brand-yellow, #ffca26)" : "rgba(30, 143, 78, 0.1)",
                        color: isOccupied ? "var(--danger)" : reservedSoon ? "var(--brand-black, #000)" : "var(--success)"
                      }}>
                        {isOccupied ? "Ocupada" : reservedSoon ? "Reservada" : "Libre"}
                      </span>
                    </div>
                  </div>

                  {/* Next reservation of this table, with its day and time */}
                  {nextReservation && (
                    <p
                      data-testid={`reservation-${table.id}`}
                      style={{ margin: "12px 0 0", fontSize: "13px", fontWeight: 500, color: "var(--text-primary)", display: "flex", alignItems: "flex-start", gap: "6px", overflowWrap: "anywhere" }}
                    >
                      <CalendarDays size={14} aria-hidden="true" style={{ flexShrink: 0, marginTop: "2px" }} />
                      <span style={{ minWidth: 0 }}>
                        {nextReservation.status === "PENDING" ? "Por confirmar" : "Reservada"}: {reservationWhen(nextReservation.reservedAt)} · {nextReservation.name} ({reservationPeople(nextReservation.people)})
                      </span>
                    </p>
                  )}

                  {/* Bottom: Client Name / Order Total if occupied */}
                  {isOccupied && order && (
                    <div style={{ marginTop: "16px", borderTop: "1px dashed var(--border-light)", paddingTop: "10px" }}>
                      <p style={{ fontSize: "13px", color: "var(--text-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={order.customerName}>
                        {order.customerName || "Cliente"}
                      </p>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "2px" }}>
                        <span style={{ fontSize: "14px", fontWeight: 600, color: "var(--text-primary)" }}>
                          ${tableTotal.toFixed(2)}
                          {tableOrders.length > 1 && (
                            <span data-testid={`bills-${table.id}`} style={{ fontSize: "12px", fontWeight: 600, color: "var(--text-secondary)", marginLeft: "6px" }}>
                              · {tableOrders.length} cuentas
                            </span>
                          )}
                        </span>
                        <span style={{ fontSize: "13px", color: "var(--text-muted)", display: "flex", alignItems: "center", gap: "2px" }}>
                          <Clock size={10} />
                          {(() => {
                            const minutes = Math.floor((Date.now() - new Date(order.createdAt).getTime()) / 60000);
                            return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes/60)}h`;
                          })()}
                        </span>
                      </div>
                    </div>
                  )}

                  {!isOccupied && user?.role === "MOZO" && (
                    <div style={{ marginTop: "16px", display: "flex", justifyContent: "flex-end" }}>
                      <span className="text-accent" style={{
                        fontSize: "13px",
                        fontWeight: 500,
                        color: "var(--text-muted)",
                        display: "flex",
                        alignItems: "center",
                        gap: "2px"
                      }}>
                        <Plus size={12} /> Abrir
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          !loading && (
            <div className="glass-card" style={{ padding: "40px", textAlign: "center", color: "var(--text-secondary)" }}>
              <p>No hay mesas configuradas en este salón.</p>
            </div>
          )
        )}
      </div>

      {/* RIGHT SIDEBAR: Selected Table Comanda */}
      <div
        className={`tables-comanda-sidebar ${selectedTable && selectedTable.status === "OCCUPIED" ? "open" : "mobile-hide"}`}
        style={{
          width: "380px",
          backgroundColor: "var(--bg-secondary)",
          borderLeft: "1px solid var(--border-light)",
          display: "flex",
          flexDirection: "column",
          height: "100%",
          boxShadow: "-2px 0 10px rgba(0,0,0,0.02)"
        }}
      >
        {selectedTable && selectedTable.status === "OCCUPIED" && selectedTableOrder ? (
          <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
            
            {/* Sidebar Header */}
            <div style={{ padding: "20px", borderBottom: "1px solid var(--border-light)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <h2 style={{ fontSize: "18px", fontWeight: 700 }}>
                  {tableName(selectedTable)}
                </h2>
                <div style={{ display: "flex", alignItems: "center", gap: "6px", marginTop: "4px" }}>
                  <span style={{ fontSize: "13px", color: "var(--text-secondary)" }}>
                    Pedido #{selectedTableOrder.id}
                  </span>
                  <span style={{ width: "4px", height: "4px", borderRadius: "50%", backgroundColor: "var(--border-hover)" }} />
                  <span style={{ fontSize: "13px", fontWeight: 500, color: "var(--accent-primary)" }}>
                    {selectedTableOrder.customerName || "Varios"}
                  </span>
                </div>
              </div>
              <button 
                onClick={() => setSelectedTable(null)} 
                style={{ padding: "6px", borderRadius: "50%", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", backgroundColor: "var(--bg-primary)" }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Platos / Items List */}
            <div style={{ flex: 1, overflowY: "auto", padding: "20px" }}>
              {selectedTableOrders.length > 1 && (
                <div data-testid="table-bills" style={{ marginBottom: "16px" }}>
                  <p style={{ fontSize: "13px", fontWeight: 600, color: "var(--text-primary)", margin: "0 0 8px" }}>
                    Esta mesa tiene {selectedTableOrders.length} cuentas abiertas. Revisa y cobra cada una.
                  </p>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                    {selectedTableOrders.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => setPickedOrderId(o.id)}
                        aria-pressed={o.id === selectedTableOrder?.id}
                        className={o.id === selectedTableOrder?.id ? "glow-btn" : "secondary-btn"}
                        style={{ padding: "6px 10px", fontSize: "13px", minWidth: 0 }}
                      >
                        #{o.id} · ${Number(o.total).toFixed(2)}{isBillPaid(o) ? " · pagada" : ""}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <h3 style={{ fontSize: "13px", fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase", marginBottom: "12px", letterSpacing: "0.5px" }}>
                Consumos de la Mesa
              </h3>
              
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                {selectedTableOrder.items && selectedTableOrder.items.map((item: any) => (
                  <div 
                    key={item.id} 
                    style={{ 
                      display: "flex", 
                      justifyContent: "space-between", 
                      alignItems: "flex-start",
                      paddingBottom: "10px",
                      borderBottom: "1px solid var(--bg-tertiary)"
                    }}
                  >
                    <div style={{ flex: 1, marginRight: "10px" }}>
                      <p style={{ fontSize: "13px", fontWeight: 500, color: "var(--text-primary)" }}>
                        {item.variant?.menuItem?.name || "Producto"}
                      </p>
                      <p style={{ fontSize: "13px", color: "var(--text-secondary)" }}>
                        Porción: {item.variant?.name || "Regular"}
                      </p>
                      {item.choices && <p style={{ fontSize: "13px", color: "var(--text-primary)" }}>{describeChoices(item.choices)}</p>}
                      {item.forTable && <p style={{ fontSize: "13px", fontWeight: 600, color: "var(--text-primary)" }}>Para la mesa {item.forTable}</p>}
                      {item.comments && (
                        <p style={{ fontSize: "13px", color: "var(--warning)", fontStyle: "italic", marginTop: "2px" }}>
                          * {item.comments}
                        </p>
                      )}
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <span style={{ fontSize: "13px", color: "var(--text-secondary)" }}>
                        {showQuantity(item.quantity)}x
                      </span>
                      <p style={{ fontSize: "13px", fontWeight: 600, color: "var(--text-primary)", marginTop: "2px" }}>
                        ${(item.price * item.quantity).toFixed(2)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Sidebar Summary & Actions */}
            <div style={{ padding: "20px", borderTop: "1px solid var(--border-light)", backgroundColor: "var(--bg-primary)" }}>
              {/* Total display */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "18px" }}>
                <span style={{ fontSize: "14px", fontWeight: 500, color: "var(--text-secondary)" }}>{isBillPaid(selectedTableOrder) ? "Total (ya pagada)" : "Total a pagar"}</span>
                <span style={{ fontSize: "22px", fontWeight: 700, color: "var(--accent-primary)" }}>
                  ${selectedTableOrder.total.toFixed(2)}
                </span>
              </div>

              {(user?.role === "MOZO" || user?.role === "CAJERO") && (
                <TableGroupActions
                  table={selectedTable}
                  orderId={selectedTableOrder.id}
                  areas={diningAreas}
                  onChanged={(message) => {
                    setTableNotice(message);
                    setTimeout(() => setTableNotice(null), 6000);
                    fetchData(true);
                  }}
                />
              )}
              {tableNotice && (
                <p role="status" style={{ fontSize: "13px", fontWeight: 600, color: "var(--success)", margin: "0 0 12px" }}>
                  {tableNotice}
                </p>
              )}

              {/* Action Buttons */}
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>

                {user?.role === "MOZO" && (
                  <button
                    onClick={() => navigate(`/pos?orderId=${selectedTableOrder.id}`)}
                    className="secondary-btn"
                    style={{ width: "100%", padding: "12px", fontSize: "14px", display: "flex", alignItems: "center", justifyContent: "center", gap: "8px" }}
                  >
                    <PlusCircle size={16} />
                    Agregar más productos
                  </button>
                )}

                {user?.role === "CAJERO" && (
                  <button
                    onClick={() => navigate(`/pos?orderId=${selectedTableOrder.id}&checkout=true`)}
                    className="glow-btn"
                    style={{ width: "100%", padding: "12px", fontSize: "14px", display: "flex", alignItems: "center", justifyContent: "center", gap: "8px" }}
                  >
                    <CreditCard size={16} />
                    Cobrar mesa
                  </button>
                )}

                {(user?.role === "RESTAURANT_OWNER" || user?.role === "PRODUCCION") && (
                  <div style={{ backgroundColor: "rgba(0, 0, 0, 0.05)", borderRadius: "var(--radius-md)", padding: "10px", border: "1px solid var(--accent-glow)", marginBottom: "8px" }}>
                    <p style={{ fontSize: "13px", color: "var(--text-secondary)", textAlign: "center" }}>
                      Acceso de lectura. Las modificaciones y el cobro deben realizarse desde la cuenta del personal autorizado.
                    </p>
                  </div>
                )}

                {user?.role !== "MOZO" && (
                <>
                <button
                  onClick={() => handlePrintComanda(selectedTableOrder)}
                  className="secondary-btn"
                  style={{ width: "100%", padding: "12px", fontSize: "14px", display: "flex", alignItems: "center", justifyContent: "center", gap: "8px" }}
                >
                  <Printer size={16} />
                  {usesTickets ? "Imprimir copia" : "Imprimir comanda"}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setQrTable(selectedTable);
                    setShowQRModal(true);
                  }}
                  className="secondary-btn"
                  style={{
                    width: "100%",
                    padding: "10px",
                    fontSize: "13px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "8px",
                    backgroundColor: "rgba(212, 37, 24, 0.05)",
                    borderColor: "rgba(212, 37, 24, 0.2)",
                    color: "var(--accent-primary)"
                  }}
                >
                  <QrCode size={16} />
                  Ver / Imprimir QR de Mesa {selectedTable.number}
                </button>
                </>
                )}
              </div>
            </div>

          </div>
        ) : selectedTable?.status === "OCCUPIED" ? (
          /* A group already seated that has not ordered yet */
          <div style={{ display: "flex", flexDirection: "column", gap: "16px", padding: "20px", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
              <h2 style={{ fontSize: "18px", fontWeight: 700 }}>{tableName(selectedTable)}</h2>
              <button type="button" className="tq-close" onClick={() => setSelectedTable(null)} aria-label="Cerrar"><X size={18} aria-hidden="true" /></button>
            </div>
            <p style={{ fontSize: "15px", color: "var(--text-secondary)" }}>Todavía no hay pedido.</p>
            {user?.role === "MOZO" && (
              <button type="button" className="glow-btn" style={{ width: "100%", minHeight: "48px" }} onClick={() => navigate(`/pos?tableId=${selectedTable.id}`)}>Tomar pedido</button>
            )}
            {(user?.role === "MOZO" || user?.role === "CAJERO") && (
              <TableGroupActions table={selectedTable} areas={diningAreas} onChanged={() => fetchData(true)} />
            )}
          </div>
        ) : (
          /* Sidebar Empty State */
          <div style={{ display: "flex", flex: 1, flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "40px", textAlign: "center" }}>
            <div style={{
              width: "60px",
              height: "60px",
              borderRadius: "50%",
              backgroundColor: "var(--bg-primary)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              marginBottom: "16px",
              color: "var(--text-muted)"
            }}>
              <Utensils size={24} />
            </div>
            <h3 style={{ fontSize: "16px", fontWeight: 600, color: "var(--text-primary)" }}>
              Detalles de Mesa
            </h3>
            <p style={{ fontSize: "13px", color: "var(--text-secondary)", marginTop: "8px", maxWidth: "240px" }}>
              Selecciona una mesa ocupada en la cuadrícula para ver el detalle de consumos, agregar productos o procesar el cobro.
            </p>
          </div>
        )}
      </div>

      {showJoin && (
        <JoinTablesDialog
          areas={diningAreas}
          takesOrder={user?.role === "MOZO"}
          onClose={() => setShowJoin(false)}
          onDone={(mainTableId) => {
            setShowJoin(false);
            if (user?.role === "MOZO") navigate(`/pos?tableId=${mainTableId}`);
            else fetchData(true);
          }}
        />
      )}

      {/* TABLE QR MODAL */}
      <TableQRModal
        isOpen={showQRModal}
        onClose={() => setShowQRModal(false)}
        selectedTable={qrTable}
        diningAreas={diningAreas}
        restaurantSlug={restaurantInfo?.slug || (user as any)?.restaurantSlug || "prueba"}
        restaurantName={restaurantInfo?.name || user?.restaurantName || "GoEats"}
        wifiSsid={restaurantInfo?.wifiSsid}
        wifiPassword={restaurantInfo?.wifiPassword}
        suggestedNetworkIp={suggestedNetworkIp}
        qrOrderingEnabled={restaurantInfo?.qrOrderingEnabled !== false}
        onOrderingChange={(value) => setRestaurantInfo((info: any) => ({ ...info, qrOrderingEnabled: value }))}
      />
    </div>
  );
};
