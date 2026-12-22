import { appConfirm } from "../components/AppDialogs";
import { useAuth } from "../context/AuthContext";
import { CountUp } from "../components/CountUp";
import React, { useEffect, useState } from "react";
import { apiRequest } from "../utils/api";
import { useSocket } from "../context/SocketContext";
import { Loader2 } from "lucide-react";
import "../styles/restaurant.css";

interface CashRegister {
  id: number;
  name: string;
  isActive: boolean;
  sessions: Array<{
    id: number;
    user: { name: string };
  }>;
}

interface CashSession {
  id: number;
  openAmount: number;
  openTime: string;
  status: "OPEN" | "CLOSED";
  cashRegister: { name: string };
  user: { id: number; name: string };
}

interface Transaction {
  id: number;
  type: "SALE" | "EXPENSE" | "INCOME";
  amount: number;
  cashAmount?: number;
  cashTip?: number;
  fromDriver?: boolean;
  description: string;
  createdAt: string;
}

// "Efectivo", "Tarjeta"... o cada parte con su monto si el pago fue dividido
const describePayment = (sale: { paymentCash?: number; paymentCard?: number; paymentTransfer?: number | string }) => {
  const parts = [
    ["Efectivo", Number(sale.paymentCash || 0)],
    ["Tarjeta", Number(sale.paymentCard || 0)],
    ["Transferencia", Number(sale.paymentTransfer || 0)],
  ].filter(([, amount]) => (amount as number) > 0) as [string, number][];
  if (parts.length === 0) return "Sin cobro";
  return parts.length === 1 ? parts[0][0] : parts.map(([name, amount]) => `${name} $${amount.toFixed(2)}`).join(" + ");
};

export const Cash: React.FC = () => {
  const { socket } = useSocket();
  const [activeSession, setActiveSession] = useState<CashSession | null>(null);
  const [registers, setRegisters] = useState<CashRegister[]>([]);
  const [pendingIncomes, setPendingIncomes] = useState({ count: 0, total: 0 });
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);

  const [showAll, setShowAll] = useState(false);

  // Opening form states
  const [selectedRegisterId, setSelectedRegisterId] = useState("");
  const [openAmount, setOpenAmount] = useState("");

  // Closing form states
  const { user } = useAuth();
  const [closeAmount, setCloseAmount] = useState("");

  // Expense/Income form states
  const [transactionType, setTransactionType] = useState<"expense" | "income">("expense");
  const [txAmount, setTxAmount] = useState("");
  const [txDescription, setTxDescription] = useState("");
  const [txCategory, setTxCategory] = useState("Otro"); // Compras, Servicios, Remuneración, Crédito, Otro

  const fetchSessionData = async () => {
    try {
      const sessionRes = await apiRequest("/cash/sessions/active");
      if (sessionRes.session) {
        setActiveSession(sessionRes.session);
        // Load transactions for this session
        const txRes = await apiRequest(`/cash/sessions/${sessionRes.session.id}/transactions`);
        
        const unifiedTx: Transaction[] = [];
        if (txRes.transactions) {
          const { sales = [], expenses = [], incomes = [] } = txRes.transactions;
          
          sales.forEach((s: any) => {
            unifiedTx.push({
              id: s.id,
              type: "SALE",
              amount: s.total,
              cashAmount: s.paymentCash,
              // Tip paid in cash: it is in the drawer but belongs to the waiter, not to the sale
              cashTip: s.paymentMethod === "01" ? Number(s.order?.tipAmount || 0) : 0,
              description: `Venta #${s.id} (${describePayment(s)})${Number(s.order?.tipAmount || 0) > 0 ? ` + propina $${Number(s.order.tipAmount).toFixed(2)}` : ""}`,
              createdAt: s.createdAt
            });
          });
          
          expenses.forEach((e: any) => {
            unifiedTx.push({
              id: e.id,
              type: "EXPENSE",
              amount: e.amount,
              description: e.description,
              createdAt: e.createdAt
            });
          });
          
          incomes.forEach((inc: any) => {
            unifiedTx.push({
              id: inc.id,
              type: "INCOME",
              amount: inc.amount,
              description: inc.description,
              fromDriver: !!inc.orderId,
              createdAt: inc.createdAt
            });
          });
          
          unifiedTx.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        }
        
        setTransactions(unifiedTx);
      } else {
        setActiveSession(null);
        // Load cash registers to open one
        const regRes = await apiRequest("/cash/registers");
        setRegisters(regRes.registers || []);
        // With a single register there is nothing to choose
        const usable = (regRes.registers || []).filter((r: CashRegister) => r.isActive);
        if (usable.length === 1) setSelectedRegisterId(String(usable[0].id));
        setPendingIncomes(regRes.pendingIncomes || { count: 0, total: 0 });
      }
    } catch (error) {
      console.error("Error loading cash session data:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSessionData();
  }, []);

  useEffect(() => {
    if (!socket) return;
    const handleCashSessionChange = () => {
      fetchSessionData();
    };
    socket.on("cash-session-changed", handleCashSessionChange);
    // Al volver la conexion (senal, celular desbloqueado) se piden los datos de nuevo
    socket.on("connect", handleCashSessionChange);
    return () => {
      socket.off("cash-session-changed", handleCashSessionChange);
      socket.off("connect", handleCashSessionChange);
    };
  }, [socket]);

  const handleOpenSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRegisterId || !openAmount) return;
    setLoading(true);
    try {
      const res = await apiRequest("/cash/sessions/open", {
        method: "POST",
        body: JSON.stringify({
          cashRegisterId: selectedRegisterId,
          openAmount: parseFloat(openAmount)
        })
      });
      if (res.message) {
        alert(res.message);
      }
      setOpenAmount("");
      setSelectedRegisterId("");
      await fetchSessionData();
    } catch (error: any) {
      alert(error.message || "Error al abrir la caja");
      setLoading(false);
    }
  };

  const handleCloseSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!closeAmount) return;
    if (!(await appConfirm("¿Cerrar la caja? Las ventas nuevas necesitarán abrir otra.", "Cerrar caja"))) return;
    setLoading(true);
    try {
      const close = (force: boolean) =>
        apiRequest("/cash/sessions/close", { method: "POST", body: JSON.stringify({ sessionId: activeSession?.id, closeAmount: parseFloat(closeAmount), force }) });
      let res;
      try {
        res = await close(false);
      } catch (err: any) {
        // Orders still to charge: the cashier decides with the number in front of them
        if (!/sin cobrar/.test(err?.message || "")) throw err;
        if (!(await appConfirm(err.message, "Cerrar igual"))) {
          setLoading(false);
          return;
        }
        res = await close(true);
      }
      setCloseAmount("");
      alert(`Caja cerrada. Debía haber $${res.session.systemAmount.toFixed(2)} y contaste $${res.session.closeAmount.toFixed(2)}.`);
      await fetchSessionData();
    } catch (error: any) {
      alert(error.message || "Error al cerrar la caja");
      setLoading(false);
    }
  };

  const handleAddTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txAmount || !txDescription) return;
    setLoading(true);
    try {
      const endpoint = transactionType === "expense" ? "/cash/expenses" : "/cash/incomes";
      const body: any = {
        amount: parseFloat(txAmount),
        description: txDescription
      };
      if (transactionType === "expense") {
        body.category = txCategory;
      }
      await apiRequest(endpoint, {
        method: "POST",
        body: JSON.stringify(body)
      });
      setTxAmount("");
      setTxDescription("");
      await fetchSessionData();
    } catch (error: any) {
      alert(error.message || "Error al registrar movimiento");
      setLoading(false);
    }
  };

  const calculateTotals = () => {
    if (!activeSession) return { cashSales: 0, cashTips: 0, expenses: 0, incomes: 0, driverCash: 0, expected: 0 };
    const cashSales = transactions
      .filter(t => t.type === "SALE")
      .reduce((sum, t) => sum + (t.cashAmount ?? 0), 0);
    const cashTips = transactions
      .filter(t => t.type === "SALE")
      .reduce((sum, t) => sum + (t.cashTip ?? 0), 0);
    const expenses = transactions
      .filter(t => t.type === "EXPENSE")
      .reduce((sum, t) => sum + t.amount, 0);
    const incomes = transactions
      .filter(t => t.type === "INCOME")
      .reduce((sum, t) => sum + t.amount, 0);
    const driverCash = transactions.filter(t => t.fromDriver).reduce((sum, t) => sum + t.amount, 0);
    const expected = activeSession.openAmount + cashSales + cashTips - expenses + incomes;

    return { cashSales, cashTips, expenses, incomes, driverCash, expected };
  };

  const totals = calculateTotals();

  if (loading && !activeSession && registers.length === 0) {
    return (
      <div style={{ display: "flex", justifyContent: "center", padding: "100px", backgroundColor: "var(--bg-primary)", minHeight: "100vh" }}>
        <Loader2 className="spinner" size={48} style={{ animation: "spin 1s linear infinite" }} />
      </div>
    );
  }

  const signed = (amount: number) => (
    <strong className={amount > 0 ? "is-plus" : amount < 0 ? "is-minus" : undefined}>
      {amount > 0 ? "+" : amount < 0 ? "-" : ""}${Math.abs(amount).toFixed(2)}
    </strong>
  );
  const counted = closeAmount === "" ? null : Math.round((parseFloat(closeAmount) || 0) * 100) - Math.round(totals.expected * 100);

  return (
    <div className="csh">
      <h1>Caja</h1>

      {!activeSession ? (
        <div className="csh-open">
          <p className="csh-sub">Cuenta el efectivo con el que empiezas. Al cerrar, la caja te dirá si cuadra.</p>
          <form onSubmit={handleOpenSession}>
            {pendingIncomes.count > 0 && (
              <p role="status" className="rst-note">
                Los motorizados dejaron <strong>${pendingIncomes.total.toFixed(2)}</strong> de {pendingIncomes.count} pedido{pendingIncomes.count === 1 ? "" : "s"} con la caja cerrada.
                Se sumarán solos a la caja que abras: no los cuentes ahora.
              </p>
            )}
            <label className="pay-field">
              ¿Qué caja abres?
              <select className="input-field" value={selectedRegisterId} onChange={(e) => setSelectedRegisterId(e.target.value)} required>
                <option value="">Elige una caja</option>
                {registers.map((reg) => (
                  <option key={reg.id} value={reg.id} disabled={!reg.isActive}>
                    {reg.name}{reg.sessions?.length > 0 ? ` (ya abierta por ${reg.sessions[0].user.name}; entrarás en la misma)` : ""}{!reg.isActive ? " (inactiva)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="pay-field">
              ¿Con cuánto efectivo empiezas?
              <input className="input-field" type="number" inputMode="decimal" step="0.01" min="0" placeholder="0.00" value={openAmount} onChange={(e) => setOpenAmount(e.target.value)} required />
            </label>
            <button type="submit" className="rst-main" disabled={loading}>Abrir caja</button>
          </form>
        </div>
      ) : (
        <>
          <p className="csh-sub">
            {activeSession.cashRegister.name}, abierta por {activeSession.user.name} a las {new Date(activeSession.openTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </p>
          <div className="csh-cols">
            <div>
              <section>
                <div className="csh-total">
                  <span>Efectivo que debe haber en la caja</span>
                  <strong><CountUp value={totals.expected} decimals={2} prefix="$" /></strong>
                </div>
                <ul className="csh-rows">
                  <li><span>Con lo que empezó</span><strong>${activeSession.openAmount.toFixed(2)}</strong></li>
                  <li><span>Ventas en efectivo</span>{signed(totals.cashSales)}</li>
                  {totals.cashTips > 0 && (
                    <li>
                      <span>Propinas en efectivo<small>Son de los meseros: al entregarlas, regístralas como salida.</small></span>
                      <strong className="is-plus">+${totals.cashTips.toFixed(2)}</strong>
                    </li>
                  )}
                  {totals.driverCash > 0 && (
                    <li><span>Pagado por motorizados al retirar</span><strong className="is-plus">+${totals.driverCash.toFixed(2)}</strong></li>
                  )}
                  <li><span>Otras entradas</span>{signed(totals.incomes - totals.driverCash)}</li>
                  <li><span>Salidas y gastos</span>{signed(-totals.expenses)}</li>
                </ul>
              </section>

              <section>
                <h2>Cerrar la caja</h2>
                {/* Same rule as the server: a cashier closes the register they opened, the owner closes any */}
                {user?.role === "CAJERO" && activeSession.user.id !== user.id ? (
                  <p>Esta caja la abrió {activeSession.user.name}. La cierra esa persona o el dueño del restaurante.</p>
                ) : (
                  <form onSubmit={handleCloseSession}>
                    <label className="pay-field">
                      Cuenta los billetes y monedas. ¿Cuánto hay?
                      <input className="input-field" type="number" inputMode="decimal" step="0.01" min="0" placeholder="0.00" value={closeAmount} onChange={(e) => setCloseAmount(e.target.value)} required />
                    </label>
                    {counted !== null && (
                      <p role="status" className={`csh-diff ${counted === 0 ? "" : "is-off"}`}>
                        {counted === 0 ? "Cuadra exacto." : `${counted < 0 ? "Faltan" : "Sobran"} $${(Math.abs(counted) / 100).toFixed(2)}.`}
                      </p>
                    )}
                    <button type="submit" className="rst-main" disabled={loading}>Cerrar caja</button>
                  </form>
                )}
              </section>
            </div>

            <div>
              <section>
                <h2>Anotar una entrada o salida</h2>
                <form onSubmit={handleAddTransaction}>
                  <div className="csh-pair" role="group" aria-label="Tipo de movimiento">
                    <button type="button" className="rst-pick" aria-pressed={transactionType === "expense"} onClick={() => setTransactionType("expense")}>Sale dinero</button>
                    <button type="button" className="rst-pick" aria-pressed={transactionType === "income"} onClick={() => setTransactionType("income")}>Entra dinero</button>
                  </div>
                  <div className={transactionType === "expense" ? "csh-pair" : undefined}>
                    <label className="pay-field">
                      ¿Cuánto?
                      <input className="input-field" type="number" inputMode="decimal" step="0.01" min="0.01" placeholder="0.00" value={txAmount} onChange={(e) => setTxAmount(e.target.value)} required />
                    </label>
                    {transactionType === "expense" && (
                      <label className="pay-field">
                        Categoría
                        <select className="input-field" value={txCategory} onChange={(e) => setTxCategory(e.target.value)}>
                          <option value="Compras">Compras</option>
                          <option value="Servicios">Servicios</option>
                          <option value="Remuneración">Remuneración</option>
                          <option value="Crédito">Crédito</option>
                          <option value="Otro">Otro</option>
                        </select>
                      </label>
                    )}
                  </div>
                  <label className="pay-field">
                    ¿Por qué?
                    <input className="input-field" type="text" placeholder={transactionType === "expense" ? "Ej. compra de verduras" : "Ej. cambio en monedas"} value={txDescription} onChange={(e) => setTxDescription(e.target.value)} required />
                  </label>
                  <button type="submit" className="rst-btn is-dark" disabled={loading}>{transactionType === "expense" ? "Anotar salida" : "Anotar entrada"}</button>
                </form>
              </section>

              <section>
                <h2>Movimientos de esta caja</h2>
                {transactions.length === 0 ? (
                  <p className="csh-sub">Todavía no hay movimientos.</p>
                ) : (
                  <ul className="csh-rows">
                    {transactions.slice(0, showAll ? undefined : 8).map((tx) => (
                      <li key={tx.id}>
                        <span>
                          {tx.description}
                          <small>{tx.type === "SALE" ? "Venta" : tx.type === "EXPENSE" ? "Salida" : "Entrada"}, {new Date(tx.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</small>
                        </span>
                        <strong className={tx.type === "EXPENSE" ? "is-minus" : "is-plus"}>{tx.type === "EXPENSE" ? "-" : "+"}${tx.amount.toFixed(2)}</strong>
                      </li>
                    ))}
                  </ul>
                )}
                {transactions.length > 8 && (
                  <button type="button" className="rst-link" onClick={() => setShowAll((all) => !all)}>{showAll ? "Ver menos" : `Ver los ${transactions.length} movimientos`}</button>
                )}
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
