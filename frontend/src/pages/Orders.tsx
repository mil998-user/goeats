import { showQuantity } from "../utils/quantity";
import { describeChoices } from "../utils/dishOptions";
import { tableName } from "../utils/tableName";
import { appAlert, appConfirm, appPrompt } from "../components/AppDialogs";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiRequest } from "../utils/api";
import { useSocket } from "../context/SocketContext";
import { useAuth } from "../context/AuthContext";
import { usePrinting } from "../context/usePrinting";
import { OrderStaffLine } from "../components/OrderStaffLine";
import {
  Search,
  Eye,
  X,
  DollarSign,
  Truck,
  Utensils,
  ShoppingBag,
  User,
  Clock,
  Printer
} from "lucide-react";
import { comandaFromOrder, printComanda } from "../utils/comanda";
import { getPaymentSplit, getRefundAmount } from "../utils/orderMoney";
import { orderStatusLabel } from "../utils/orderLabels";

// Finished orders brought at a time; the ones still open always come
const PAGE = 50;

export const Orders: React.FC = () => {
  const navigate = useNavigate();
  const { socket } = useSocket();
  const { user } = useAuth();
  const { usesTickets, copyOrder } = usePrinting();
  const [orders, setOrders] = useState<any[]>([]);
  const [listedAt, setListedAt] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [activeFilter, setActiveFilter] = useState<"ALL" | "DINE_IN" | "TAKEOUT" | "DELIVERY">("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  // Transfer verification modal states
  const [selectedOrderForReceipt, setSelectedOrderForReceipt] = useState<any | null>(null);
  const [verifying, setVerifying] = useState(false);

  const [search, setSearch] = useState(""); // what was typed, once the person stops typing
  const [closedCount, setClosedCount] = useState(PAGE);
  const [hasMore, setHasMore] = useState(false);
  const [loadError, setLoadError] = useState("");
  const lastRequest = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchTerm.trim());
      setClosedCount(PAGE);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  // The server filters, so the search also finds old orders that are not on screen
  const fetchOrders = useCallback(async () => {
    const request = ++lastRequest.current;
    const params = new URLSearchParams({ closed: String(closedCount) });
    if (search) params.set("q", search);
    if (activeFilter !== "ALL") params.set("type", activeFilter);
    if (statusFilter !== "ALL") params.set("status", statusFilter);
    try {
      const res = await apiRequest(`/orders?${params}`);
      if (request !== lastRequest.current) return; // a newer filter is on its way
      setOrders(res.orders || []);
      setHasMore(Boolean(res.hasMore));
      setListedAt(Date.now());
      setLoadError("");
    } catch (err) {
      if (request === lastRequest.current) setLoadError(err instanceof Error ? err.message : "No se pudieron cargar los pedidos.");
    } finally {
      if (request === lastRequest.current) setLoading(false);
    }
  }, [closedCount, search, activeFilter, statusFilter]);

  useEffect(() => {
    fetchOrders();

    if (socket) {
      const handleSocketUpdate = () => {
        fetchOrders();
      };
      socket.on("new-order", handleSocketUpdate);
      socket.on("order-status-updated", handleSocketUpdate);
      socket.on("order-cancelled", handleSocketUpdate);
      // Platos listos o servidos cambian lo que dice cada pedido
      socket.on("kitchen-item-status-updated", handleSocketUpdate);
      // An order moved to another table, or tables joined or separated
      socket.on("order-table-changed", handleSocketUpdate);
      socket.on("tables-updated", handleSocketUpdate);
      // Al volver la conexion (senal, celular desbloqueado) se piden los datos de nuevo
      socket.on("connect", handleSocketUpdate);

      return () => {
        socket.off("new-order", handleSocketUpdate);
        socket.off("order-status-updated", handleSocketUpdate);
        socket.off("order-cancelled", handleSocketUpdate);
        socket.off("kitchen-item-status-updated", handleSocketUpdate);
        socket.off("order-table-changed", handleSocketUpdate);
        socket.off("tables-updated", handleSocketUpdate);
        socket.off("connect", handleSocketUpdate);
      };
    }
  }, [socket, fetchOrders]);

  const handleApprovePayment = async (orderId: number) => {
    setVerifying(true);
    try {
      const res = await apiRequest(`/orders/${orderId}/status`, {
        method: "PUT",
        body: JSON.stringify({
          status: "PREPARING",
          paymentStatus: "APPROVED"
        })
      });
      if (res.success) {
        alert("Pago aprobado con éxito. El pedido fue enviado a cocina.");
        setSelectedOrderForReceipt(null);
        fetchOrders();
      }
    } catch (err: any) {
      alert("Error al aprobar pago: " + err.message);
    } finally {
      setVerifying(false);
    }
  };

  const handleRejectPayment = async (orderId: number) => {
    if (!(await appConfirm("¿Estás seguro de rechazar este pago y cancelar el pedido?"))) return;
    setVerifying(true);
    try {
      const res = await apiRequest(`/orders/${orderId}/status`, {
        method: "PUT",
        body: JSON.stringify({
          status: "CANCELLED",
          paymentStatus: "REJECTED"
        })
      });
      if (res.success) {
        alert("Pago rechazado. El pedido fue cancelado.");
        setSelectedOrderForReceipt(null);
        fetchOrders();
      }
    } catch (err: any) {
      alert("Error al rechazar pago: " + err.message);
    } finally {
      setVerifying(false);
    }
  };

  const handleAttend = async (orderId: number) => {
    try {
      await apiRequest(`/orders/${orderId}/attend`, { method: "POST" });
      fetchOrders();
    } catch (err) {
      alert(err instanceof Error ? err.message : "No se pudo tomar el pedido.");
      fetchOrders();
    }
  };

  const askReason = (text: string) =>
    appPrompt(`${text}\nEscribe el motivo: lo verá el cliente.`, { placeholder: "Ej. Se nos acabó el pollo", confirmLabel: "Confirmar" });

  // Cash and transfer orders wait for the register (engineers, 25 nov)
  const handleAccept = async (order: any) => {
    try {
      await apiRequest(`/orders/${order.id}/status`, { method: "PUT", body: JSON.stringify({ status: "PREPARING" }) });
      fetchOrders();
    } catch (err) {
      appAlert(err instanceof Error ? err.message : "No se pudo aceptar.");
    }
  };

  const handleReject = async (order: any) => {
    const reason = await askReason(`Rechazar el pedido #${order.id} de ${order.customerName}`);
    if (!reason) return;
    try {
      await apiRequest(`/orders/${order.id}/cancel`, { method: "POST", body: JSON.stringify({ cancelReason: reason }) });
      fetchOrders();
    } catch (err) {
      appAlert(err instanceof Error ? err.message : "No se pudo rechazar.");
    }
  };

  const handleCancel = async (order: any) => {
    const reason = await askReason(`Cancelar el pedido #${order.id}`);
    if (!reason) return;
    // Nobody marks the dishes in the kitchen, so it has to be asked: food already made is waste, the rest is stopped
    const alreadyCooked =
      usesTickets && order.status === "PREPARING" &&
      (await appConfirm("¿La comida ya se preparó? Si todavía no, se imprime un aviso para que cocina no la haga.", "Sí, ya se preparó", "Todavía no"));
    try {
      const res = await apiRequest(`/orders/${order.id}/cancel`, { method: "POST", body: JSON.stringify({ cancelReason: reason, alreadyCooked }) });
      if (res.order?.paymentStatus === "REFUND_PENDING") appAlert("Pedido cancelado. El cliente ya pagó: devuélvele el dinero y márcalo como devuelto.");
      fetchOrders();
    } catch (err) {
      appAlert(err instanceof Error ? err.message : "No se pudo cancelar.");
    }
  };

  const handleRefundDone = async (order: any) => {
    if (!(await appConfirm(`¿Ya le devolviste $${getRefundAmount(order).toFixed(2)} a ${order.customerName}?`, "Sí, ya devolví"))) return;
    try {
      await apiRequest(`/orders/${order.id}/refund-done`, { method: "POST" });
      fetchOrders();
    } catch (err) {
      appAlert(err instanceof Error ? err.message : "No se pudo guardar.");
    }
  };

  const handleReady = async (order: { id: number }) => {
    try {
      await apiRequest(`/orders/${order.id}/status`, { method: "PUT", body: JSON.stringify({ status: "READY" }) });
      fetchOrders();
    } catch (err) {
      appAlert(err instanceof Error ? err.message : "No se pudo guardar.");
    }
  };

  const handleMarkDelivered = async (orderId: number) => {
    try {
      await apiRequest(`/orders/${orderId}/status`, {
        method: "PUT",
        body: JSON.stringify({ status: "DELIVERED" })
      });
      fetchOrders();
    } catch (err: any) {
      alert("Error al cerrar el pedido: " + err.message);
    }
  };

  // Comanda: only date and time, service, order number and dishes (bosses, 17 nov)
  const handlePrintComanda = async (order: any) => {
    // With printed tickets the copy goes to the device that prints
    if (usesTickets) {
      try {
        await copyOrder(order.id);
        appAlert("La copia va a la impresora de cocina.");
      } catch (err) {
        appAlert(err instanceof Error ? err.message : "No se pudo imprimir la copia.");
      }
      return;
    }
    printComanda(comandaFromOrder(order));
  };

  // Mesa con todo servido: sigue abierta solo para cobrar
  const isServed = (order: any) =>
    order.type === "DINE_IN" && order.status === "READY" && order.items?.length > 0 && order.items.every((i: any) => i.status === "SERVED");

  const getOrderTypeBadge = (type: string) => {
    switch (type) {
      case "DINE_IN":
        return (
          <span className="ord-type ord-type--dine">
            <Utensils size={12} /> Mesa
          </span>
        );
      case "TAKEOUT":
        return (
          <span className="ord-type ord-type--takeout">
            <ShoppingBag size={12} /> Llevar
          </span>
        );
      case "DELIVERY":
        return (
          <span className="ord-type ord-type--delivery">
            <Truck size={12} /> Domicilio
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div style={{ padding: "clamp(12px, 3vw, 25px)", display: "flex", flexDirection: "column", gap: "20px", maxWidth: "1200px", margin: "0 auto" }}>
      {/* Title Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
        <div>
          <h1 style={{ fontSize: "clamp(20px, 4vw, 24px)", fontWeight: 700, color: "var(--text-primary)", margin: 0, fontFamily: "var(--font-body)" }}>
            Listado de Pedidos
          </h1>
          <p style={{ fontSize: "13px", color: "var(--text-secondary)", margin: "4px 0 0 0" }}>
            Visualiza y administra todos los pedidos activos, entregados y sus cobros.
          </p>
        </div>
      </div>

      {/* Filters and Search Bar */}
      <div className="glass-card" style={{ padding: "clamp(14px, 2.5vw, 22px)", borderRadius: "var(--radius-lg)", display: "flex", flexDirection: "column", gap: "15px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "15px" }}>
          
          {/* Search Box */}
          <div style={{
            display: "flex",
            alignItems: "center",
            padding: "5px 15px",
            borderRadius: "var(--r-ctl)",
            backgroundColor: "var(--bg-secondary)",
            border: "1px solid var(--border-light)",
            flex: 1,
            maxWidth: "350px",
            gap: "10px"
          }}>
            <Search size={16} style={{ color: "var(--text-secondary)" }} />
            <input
              type="text"
              placeholder="Número de pedido o cliente"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                flex: 1,
                fontSize: "13px",
                padding: "6px 0",
                border: "none",
                background: "none",
                outline: "none",
                color: "var(--text-primary)"
              }}
            />
            {searchTerm && (
              <button onClick={() => setSearchTerm("")} style={{ cursor: "pointer", color: "var(--text-secondary)", background: "none", border: "none" }}>
                <X size={14} />
              </button>
            )}
          </div>

          {/* Status filter dropdown */}
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span style={{ fontSize: "13px", color: "var(--text-secondary)" }}>Estado:</span>
            <select
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setClosedCount(PAGE); }}
              className="input-field"
              style={{ padding: "6px 12px", fontSize: "13px", outline: "none", border: "1px solid var(--border-light)", borderRadius: "var(--radius-sm)" }}
            >
              <option value="ALL">Todos los estados</option>
              <option value="PENDING">Pendientes</option>
              <option value="PREPARING">En cocina</option>
              <option value="READY">Listos</option>
              <option value="DELIVERING">En reparto</option>
              <option value="DELIVERED">Entregados</option>
              <option value="CANCELLED">Cancelados</option>
            </select>
          </div>
        </div>

        {/* Tab Filters */}
        <div className="panel-chips" role="group" aria-label="Tipo de pedido">
          {[
            { id: "ALL", label: "Todos" },
            { id: "DINE_IN", label: "Mesas" },
            { id: "TAKEOUT", label: "Recoger en local" },
            { id: "DELIVERY", label: "Domicilio" }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              className="panel-chip"
              aria-pressed={activeFilter === tab.id}
              onClick={() => { setActiveFilter(tab.id as typeof activeFilter); setClosedCount(PAGE); }}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {loadError && <p role="alert" style={{ margin: 0, color: "var(--danger)", fontSize: "14px" }}>{loadError}</p>}

      {/* Lista de pedidos: filas dentro de una sola tarjeta (referencia RestroPOS "Orders") */}
      <div className={orders.length > 0 && !loading ? "ord-list" : undefined} style={orders.length > 0 && !loading ? undefined : { display: "flex", flexDirection: "column", gap: "15px" }}>
        {loading ? (
          <div style={{ textAlign: "center", padding: "50px", color: "var(--text-secondary)" }}>Cargando pedidos...</div>
        ) : orders.length === 0 ? (
          <div className="glass-card" style={{ padding: "50px", textAlign: "center", color: "var(--text-muted)", borderRadius: "var(--radius-lg)" }}>
            No se encontraron pedidos con los filtros seleccionados.
          </div>
        ) : (
          orders.map((order) => {
            const dateStr = new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                        const isUnpaid = order.paymentStatus !== "APPROVED" && !order.payphoneTransactionId;
            const hasTransferReceipt = order.paymentMethodString === "TRANSFER" && (order.paymentReceipt || order.hasReceipt);
            const canManage = user?.role !== "MOZO";
            const waitsForRegister = order.status === "PENDING" && order.type !== "DINE_IN" && isUnpaid && !hasTransferReceipt;
            const finished = order.status === "DELIVERED" || order.status === "CANCELLED";
            const canCancel =
              !finished && !waitsForRegister && (canManage || order.type === "DINE_IN") && !(order.status === "DELIVERING" && order.pickedUpAt);

            return (
              <div key={order.id} className="ord-row">
                {/* Left Side: Order Basics */}
                <div className="ord-main">
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <span style={{ fontSize: "16px", fontWeight: 600, color: "var(--text-primary)" }}>
                      #{order.id}
                    </span>
                    {getOrderTypeBadge(order.type)}
                    <span style={{ fontSize: "13px", color: "var(--text-secondary)", display: "flex", alignItems: "center", gap: "3px" }}>
                      <Clock size={12} /> {dateStr}
                    </span>
                  </div>
                  <div style={{ fontSize: "14px", fontWeight: 500, color: "var(--text-primary)", display: "flex", alignItems: "center", gap: "5px" }}>
                    <User size={14} style={{ color: "var(--text-muted)" }} />
                    {order.customerName}
                    {order.table && (
                      <span style={{ color: "var(--text-muted)", fontSize: "13px", fontWeight: "normal" }}>
                        ({tableName(order.table)})
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: "13px", color: "var(--text-secondary)" }}>
                    {order.splitFromId && <>Cuenta separada del #{order.splitFromId} • </>}
                    {order.items.length} {order.items.length === 1 ? "plato" : "platos"} • Total: <strong style={{ color: "var(--text-primary)" }}>${order.total.toFixed(2)}</strong>
                  </div>
                  <OrderStaffLine order={order} canAttend={user?.role === "MOZO"} onAttend={handleAttend} />
                </div>

                {/* Center Side: Platos list preview */}
                <div className="ord-items">
                  <ul>
                    {order.items.slice(0, 3).map((item: any) => (
                      <li key={item.id}>
                        {showQuantity(item.quantity)}x {item.variant?.menuItem?.name} {item.variant?.name !== "Unidad" && `(${item.variant?.name})`}{item.choices && `. ${describeChoices(item.choices)}`}
                      </li>
                    ))}
                    {order.items.length > 3 && (
                      <li style={{ listStyleType: "none", color: "var(--text-muted)", fontStyle: "italic", marginLeft: "-15px", marginTop: "3px" }}>
                        + {order.items.length - 3} más
                      </li>
                    )}
                  </ul>
                </div>

                {/* Right Side: Status Badge & Actions */}
                <div className="ord-side">
                  {/* Status Badge */}
                  <span className={`ord-status ord-status--${(order.status === "PENDING" && order.type !== "DINE_IN" && isUnpaid ? "accept" : isServed(order) ? "served" : order.status).toLowerCase()}`}>
                    {order.status === "PENDING" && order.type !== "DINE_IN" && isUnpaid ? "Por aceptar" : isServed(order) ? "Servido · por cobrar" : orderStatusLabel(order.status, order.type)}
                  </span>
                  {!["DELIVERED", "CANCELLED"].includes(order.status) && listedAt - new Date(order.createdAt).getTime() >= 4 * 3600000 && (
                    <span className="ord-age">
                      Abierto hace {(() => {
                        const hours = Math.floor((listedAt - new Date(order.createdAt).getTime()) / 3600000);
                        return hours >= 48 ? `${Math.floor(hours / 24)} días` : `${hours} h`;
                      })()}
                    </span>
                  )}
                  {order.status === "CANCELLED" && order.deliveryObservation && (
                    <span style={{ fontSize: "13px", color: "var(--text-secondary)", maxWidth: "260px", overflowWrap: "anywhere" }}>{order.deliveryObservation}</span>
                  )}

                  {/* Actions buttons panel */}
                  <div className="ord-actions">
                    {/* Print ticket */}
                    <button
                      className="ord-icon-btn"
                      onClick={() => handlePrintComanda(order)}
                      title="Imprimir Comanda"
                      style={{
                        padding: "8px",
                        borderRadius: "var(--radius-sm)",
                        backgroundColor: "var(--bg-secondary)",
                        border: "1px solid var(--border-light)",
                        color: "var(--text-primary)",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center"
                      }}
                    >
                      <Printer size={16} />
                    </button>

                    {/* Verify Bank Transfer Receipt */}
                    {hasTransferReceipt && isUnpaid && user?.role !== "MOZO" && (
                      <button
                        onClick={async () => { const full = order.paymentReceipt ? order : (await apiRequest(`/orders/${order.id}`)).order; setSelectedOrderForReceipt(full); }}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "5px",
                          padding: "6px 12px",
                          borderRadius: "var(--radius-sm)",
                          backgroundColor: "rgba(248, 96, 21, 0.1)",
                          border: "1px solid rgba(248, 96, 21, 0.2)",
                          color: "#f86015",
                          fontSize: "13px",
                          fontWeight: 500,
                          cursor: "pointer"
                        }}
                      >
                        <Eye size={14} /> Verificar Pago
                      </button>
                    )}

                    {/* Cobrar (For unpaid Dine-in or Takeout) */}
                    {isUnpaid && order.status !== "CANCELLED" && (order.type === "DINE_IN" || order.type === "TAKEOUT") && user?.role !== "MOZO" && (
                      <button
                        onClick={() => navigate(`/pos?orderId=${order.id}`)}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "5px",
                          padding: "6px 12px",
                          borderRadius: "var(--radius-sm)",
                          backgroundColor: "var(--accent-primary)",
                          border: "none",
                          color: "#ffffff",
                          fontSize: "13px",
                          fontWeight: 500,
                          cursor: "pointer"
                        }}
                      >
                        <DollarSign size={14} /> Cobrar
                      </button>
                    )}

                    {/* Printed tickets: the register says when the food is ready, and the driver finds out */}
                    {usesTickets && canManage && order.status === "PREPARING" && (order.type === "DELIVERY" || (order.type === "TAKEOUT" && isUnpaid)) && (
                      <button type="button" className="secondary-btn" style={{ padding: "6px 14px", fontSize: "13px" }} onClick={() => handleReady(order)}>
                        Está listo
                      </button>
                    )}

                    {/* Close a paid order the customer already received */}
                    {!isUnpaid && (order.status === "READY" || (usesTickets && order.status === "PREPARING")) && order.type !== "DELIVERY" && (
                      <button
                        onClick={() => handleMarkDelivered(order.id)}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "5px",
                          padding: "6px 12px",
                          borderRadius: "var(--radius-sm)",
                          backgroundColor: "var(--accent-primary)",
                          border: "none",
                          color: "#ffffff",
                          fontSize: "13px",
                          fontWeight: 500,
                          cursor: "pointer"
                        }}
                      >
                        {usesTickets && order.type === "DINE_IN" ? "Liberar mesa" : "Marcar entregado"}
                      </button>
                    )}

                    {waitsForRegister && canManage && (
                      <>
                        <button type="button" className="glow-btn" style={{ padding: "6px 14px", fontSize: "13px" }} onClick={() => handleAccept(order)}>
                          Aceptar
                        </button>
                        <button type="button" className="secondary-btn" style={{ padding: "6px 14px", fontSize: "13px", color: "var(--danger)" }} onClick={() => handleReject(order)}>
                          Rechazar
                        </button>
                      </>
                    )}

                    {canCancel && (
                      <button type="button" className="secondary-btn" style={{ padding: "6px 12px", fontSize: "13px" }} onClick={() => handleCancel(order)}>
                        Cancelar
                      </button>
                    )}

                    {order.paymentStatus === "REFUND_PENDING" && (
                      canManage ? (
                        <button type="button" className="secondary-btn" style={{ padding: "6px 12px", fontSize: "13px", color: "var(--danger)" }} onClick={() => handleRefundDone(order)}>
                          Devolución pendiente: marcar devuelto
                        </button>
                      ) : (
                        <span style={{ fontSize: "13px", fontWeight: 500, color: "var(--danger)", alignSelf: "center" }}>Devolución pendiente</span>
                      )
                    )}
                    {order.paymentStatus === "REFUNDED" && (
                      <span style={{ fontSize: "13px", fontWeight: 500, alignSelf: "center" }}>Dinero devuelto</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {hasMore && !loading && (
        <button type="button" className="secondary-btn" style={{ alignSelf: "center", minHeight: "44px", padding: "0 20px" }} onClick={() => setClosedCount((n) => n + PAGE)}>
          Ver pedidos anteriores
        </button>
      )}

      {/* VERIFY TRANSFER RECEIPT MODAL */}
      {selectedOrderForReceipt && (
        <div className="global-modal-overlay">
          <div className="global-modal-card" style={{ maxWidth: "500px" }}>
            <h2 style={{ fontSize: "20px", fontWeight: 600, borderBottom: "1px solid var(--border-light)", paddingBottom: "12px", margin: 0, color: "var(--text-primary)" }}>
              Comprobante de Transferencia Bancaria
            </h2>

            <div style={{ fontSize: "14px", color: "var(--text-secondary)" }}>
              Pedido <strong>#{selectedOrderForReceipt.id}</strong> • Cliente: <strong>{selectedOrderForReceipt.customerName}</strong>
              <br />
              Debes haber recibido: <strong style={{ color: "var(--accent-primary)" }}>${getPaymentSplit(selectedOrderForReceipt).toRestaurant.toFixed(2)}</strong>
              {getPaymentSplit(selectedOrderForReceipt).toDriver > 0 && (
                <>
                  <br />
                  El envío de ${getPaymentSplit(selectedOrderForReceipt).toDriver.toFixed(2)} lo cobra el motorizado.
                </>
              )}
            </div>

            {/* Receipt Image */}
            <div style={{
              border: "1px solid var(--border-light)",
              borderRadius: "var(--radius-sm)",
              padding: "10px",
              backgroundColor: "var(--bg-secondary)",
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              maxHeight: "350px",
              overflow: "auto"
            }}>
              <img
                src={selectedOrderForReceipt.paymentReceipt}
                alt="Comprobante bancario cargado"
                style={{ maxWidth: "100%", maxHeight: "300px", objectFit: "contain", borderRadius: "4px" }}
              />
            </div>

            {/* Modal Actions */}
            <div style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "12px",
              marginTop: "10px"
            }}>
              <button
                type="button"
                onClick={() => handleApprovePayment(selectedOrderForReceipt.id)}
                className="glow-btn"
                disabled={verifying}
                style={{ padding: "12px", fontSize: "13px", fontWeight: 500 }}
              >
                {verifying ? "Procesando..." : "✓ Aprobar y Enviar a Cocina"}
              </button>

              <button
                type="button"
                onClick={() => handleRejectPayment(selectedOrderForReceipt.id)}
                className="secondary-btn"
                disabled={verifying}
                style={{ padding: "12px", fontSize: "13px", color: "#d42518", borderColor: "rgba(212, 37, 24, 0.3)", fontWeight: 500 }}
              >
                ✗ Rechazar y Cancelar Pedido
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSelectedOrderForReceipt(null)}
              className="secondary-btn"
              style={{ width: "100%", padding: "10px", marginTop: "5px" }}
            >
              Cerrar Vista
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
