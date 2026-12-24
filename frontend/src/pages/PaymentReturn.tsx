import React, { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Check, Clock, X } from "lucide-react";
import { AuthShell } from "../components/auth/AuthShell";
import { apiRequest } from "../utils/api";

type Status = "checking" | "PAID" | "CANCELED" | "EXPIRED" | "OPEN" | "CONFIRMING" | "REVIEW" | "bad";

const RETRY_MS = 3000;
const TEXT: Record<Exclude<Status, "checking">, [string, string]> = {
  PAID: ["Pago aprobado", "Vuelve a GoEats: tu cuenta ya está actualizada."],
  CANCELED: ["Pago cancelado", "No se te cobró nada. Puedes intentarlo otra vez cuando quieras."],
  EXPIRED: ["El pago se venció", "No se te cobró nada. Puedes intentarlo otra vez cuando quieras."],
  OPEN: ["No se completó el pago", "PayPhone no nos confirmó un cobro. Vuelve a GoEats e inténtalo otra vez."],
  CONFIRMING: ["Confirmando tu pago", "PayPhone está tardando en responder. Seguimos preguntando nosotros; no pagues otra vez."],
  REVIEW: ["Estamos revisando tu pago", "PayPhone no nos confirmó el pago. Lo revisamos nosotros; no pagues otra vez."],
  bad: ["No encontramos ese pago", "Vuelve a GoEats y revisa tu plan desde tu cuenta."],
};

// Where PayPhone leaves the customer: /pago/payphone?id=...&clientTransactionId=...
// It confirms at once: a payment not confirmed in 5 minutes is given back by PayPhone
export const PaymentReturn: React.FC = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const id = params.get("id") ?? "";
  const clientTransactionId = params.get("clientTransactionId") ?? params.get("clientTransactionID") ?? "";
  const [status, setStatus] = useState<Status>("checking");
  const [home, setHome] = useState("/customer/dashboard");

  useEffect(() => {
    let timer = 0;
    let closed = false;
    const confirm = async () => {
      let next: Status = "bad";
      let again = false;
      try {
        const payment = await fetchReturn(id, clientTransactionId);
        next = payment.status;
        again = next === "CONFIRMING";
        if (payment.type === "RESTAURANT_PLAN" && !closed) setHome("/settings?tab=suscripcion");
      } catch (error) {
        // Without signal it keeps trying: the money depends on this answer
        const code = (error as { status?: number }).status ?? 0;
        if (code !== 400 && code !== 404) {
          next = "CONFIRMING";
          again = true;
        }
      }
      if (closed) return;
      setStatus(next);
      if (again) timer = window.setTimeout(confirm, RETRY_MS);
    };
    confirm();
    return () => {
      closed = true;
      window.clearTimeout(timer);
    };
  }, [id, clientTransactionId]);

  const [title, text] = status === "checking" ? ["Confirmando tu pago...", "Espera un momento, no cierres esta ventana."] : TEXT[status];
  const good = status === "PAID";
  const waiting = status === "checking" || status === "CONFIRMING" || status === "REVIEW";
  return (
    <AuthShell backLabel="Mi cuenta" onBack={() => navigate(home)}>
      <div className="au-done" role="status">
        <span className={`au-done-icon${good ? "" : " is-off"}`}>{good ? <Check size={28} /> : waiting ? <Clock size={28} /> : <X size={28} />}</span>
        <h1>{title}</h1>
        <p>{text}</p>
        {status !== "checking" && (
          <>
            <Link className="au-btn au-btn-primary" to={home}>Volver a GoEats</Link>
            {window.opener && <button type="button" className="au-btn au-btn-ghost" onClick={() => window.close()}>Cerrar esta ventana</button>}
          </>
        )}
      </div>
    </AuthShell>
  );
};

async function fetchReturn(id: string, clientTransactionId: string): Promise<{ status: Exclude<Status, "checking">; type: string }> {
  const res = await apiRequest("/payments/payphone/return", { method: "POST", body: JSON.stringify({ id, clientTransactionId }) });
  return res.payment;
}

// Stands in for PayPhone while there is no account. It never asks for a card
export const PaymentDemo: React.FC = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const clientTransactionId = params.get("clientTransactionId");
  const amount = Number(params.get("amount")) / 100;
  if (!clientTransactionId || !(amount > 0)) return <Navigate to="/plus" replace />;
  // The last number tells the server what to answer: 1 approved, 2 canceled
  const finish = (last: 1 | 2) => {
    const id = `${Math.floor(1e8 + Math.random() * 9e8)}${last}`;
    navigate(`/pago/payphone?${new URLSearchParams({ id, clientTransactionId })}`, { replace: true });
  };
  return (
    <AuthShell backLabel="Cancelar" onBack={() => finish(2)}>
      <div className="au-done">
        <h1>Pago de demostración</h1>
        <p>Aquí irá la página de PayPhone. <strong>No se cobra nada</strong> y no te pedimos ninguna tarjeta.</p>
        <p>Total: <strong>${amount.toFixed(2)}</strong></p>
        <button type="button" className="au-btn au-btn-primary" onClick={() => finish(1)}>Simular pago aprobado</button>
        <button type="button" className="au-btn au-btn-ghost" onClick={() => finish(2)}>Simular pago cancelado</button>
      </div>
    </AuthShell>
  );
};
