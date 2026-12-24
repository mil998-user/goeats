// Buying Plus, or the subscription of a restaurant, without leaving GoEats: PayPhone opens in its own window and this screen finds out by itself.
import React, { useEffect, useState } from "react";
import { ArrowLeftRight, Check, Clock, CreditCard, ExternalLink, Loader2 } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useLive } from "../hooks/useLive";
import { apiRequest } from "../utils/api";
import { IS_APP } from "../platform/app";
import { closePage, openPage } from "../platform/phone";
import { ReceiptInput } from "./ReceiptInput";
import { PlatformBankInfo } from "./PlatformBankInfo";
import "../styles/plus.css";

export interface PlusPlan {
  id: number;
  name: string;
  type: string;
  amount: number;
  period?: string | null;
  description?: string | null;
  discount?: string | null;
}

interface Payment {
  id: string;
  status: "OPEN" | "CONFIRMING" | "PAID" | "CANCELED" | "EXPIRED" | "REVIEW";
}

interface Props {
  plan: PlusPlan;
  // Without it, Plus is bought. Each route goes with what it sends
  shop?: { card: [string, object]; transfer: [string, object]; paid: [string, string]; sent: string };
  onChanged?: () => void; // Something was bought or sent
}

type Step = "choose" | "waiting" | "paid" | "review" | "sent";

const errorText = (error: unknown) => (error instanceof Error && error.message) || "Algo salió mal. Intenta de nuevo.";

export const PlusCheckout: React.FC<Props> = ({ plan, shop, onChanged }) => {
  const { updateUser } = useAuth();
  const [options, setOptions] = useState<{ card: boolean; demo: boolean } | null>(null);
  const [method, setMethod] = useState<"CARD" | "TRANSFER">("CARD");
  const [step, setStep] = useState<Step>("choose");
  const [payment, setPayment] = useState<Payment | null>(null);
  const [payUrl, setPayUrl] = useState("");
  const [receipt, setReceipt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    apiRequest("/payments/options")
      .then((res) => {
        setOptions({ card: res.card, demo: res.demo });
        if (!res.card) setMethod("TRANSFER");
      })
      .catch(() => {
        setOptions({ card: false, demo: false });
        setMethod("TRANSFER");
      });
  }, []);

  const checkPayment = async () => {
    if (!payment) return;
    const { payment: now } = (await apiRequest(`/payments/${payment.id}`)) as { payment: Payment };
    setPayment(now);
    if (now.status !== "OPEN" && now.status !== "CONFIRMING") void closePage();
    if (now.status === "PAID") {
      if (!shop) updateUser({ isPlus: true });
      setStep("paid");
      onChanged?.();
    } else if (now.status === "REVIEW") {
      setStep("review");
      onChanged?.();
    } else if (now.status === "CANCELED" || now.status === "EXPIRED") {
      setStep("choose");
      setError(now.status === "CANCELED" ? "Cancelaste el pago. No se te cobró nada." : "El pago se venció. No se te cobró nada.");
    }
  };
  useLive({ events: ["saas-order-changed"], enabled: step === "waiting" }, () => checkPayment().catch(() => {}));

  const payWithCard = async () => {
    setError("");
    setBusy(true);
    // Opened with the tap itself: later the phone would block it
    const page = IS_APP ? null : window.open("", "goeats-pago");
    try {
      const [path, body] = shop?.card ?? ["/payments", { planName: plan.name, amount: plan.amount }];
      const res = await apiRequest(path, { method: "POST", body: JSON.stringify(body) });
      setPayment(res.payment);
      setPayUrl(res.payUrl);
      setStep("waiting");
      if (IS_APP) await openPage(res.payUrl);
      else if (page) page.location.href = res.payUrl;
    } catch (err) {
      page?.close();
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const sendReceipt = async () => {
    setError("");
    setBusy(true);
    try {
      const [path, body] = shop?.transfer ?? ["/saas/purchase", { type: "PLUS_SUBSCRIPTION", planName: plan.name, amount: plan.amount, paymentMethod: "TRANSFER" }];
      await apiRequest(path, { method: "POST", body: JSON.stringify({ ...body, paymentReceipt: receipt }) });
      setStep("sent");
      onChanged?.();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  if (step === "paid") {
    return (
      <div className="pk-done" role="status">
        <span className="pk-icon is-good"><Check size={28} aria-hidden="true" /></span>
        <h3>{shop?.paid[0] ?? "Ya tienes GoEats Plus"}</h3>
        <p>{shop?.paid[1] ?? "Tu pago fue aprobado. Desde ahora ves tus precios Plus y el envío te sale en $0.00."}</p>
      </div>
    );
  }
  if (step === "review" || step === "sent") {
    return (
      <div className="pk-done" role="status">
        <span className="pk-icon"><Clock size={28} aria-hidden="true" /></span>
        <h3>{step === "sent" ? "Recibimos tu comprobante" : "Estamos revisando tu pago"}</h3>
        <p>
          {step === "sent"
            ? shop?.sent ?? "Lo revisamos y tu Plus se activa solo. No tienes que hacer nada más."
            : "PayPhone no nos confirmó el pago. Lo revisamos nosotros; no pagues otra vez."}
        </p>
      </div>
    );
  }
  if (step === "waiting") {
    return (
      <div className="pk-done">
        <span className="pk-icon"><Loader2 size={28} className="pk-spin" aria-hidden="true" /></span>
        <h3 role="status">{payment?.status === "CONFIRMING" ? "Confirmando tu pago" : "Completa el pago en la ventana de PayPhone"}</h3>
        <p>{payment?.status === "CONFIRMING" ? "PayPhone está tardando. Esta pantalla cambia sola; no pagues otra vez." : "Cuando termines, vuelve aquí. Esta pantalla se actualiza sola."}</p>
        {payment?.status !== "CONFIRMING" && (
          <>
            {IS_APP ? (
              <button type="button" className="pk-btn" onClick={() => openPage(payUrl).catch(() => setError("No se pudo abrir PayPhone. Intenta de nuevo."))}>
                <ExternalLink size={18} aria-hidden="true" /> Abrir PayPhone de nuevo
              </button>
            ) : (
              <a className="pk-btn" href={payUrl} target="goeats-pago">
                <ExternalLink size={18} aria-hidden="true" /> Abrir PayPhone de nuevo
              </a>
            )}
            <button type="button" className="pk-link" onClick={() => setStep("choose")}>Pagar de otra forma</button>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="pk">
      <p className="pk-plan">
        <span>{plan.name}</span>
        <strong>${plan.amount.toFixed(2)}</strong>
      </p>
      <div className="pk-methods" role="group" aria-label="Forma de pago">
        <button type="button" aria-pressed={method === "CARD"} disabled={!options?.card} onClick={() => setMethod("CARD")}>
          <CreditCard size={20} aria-hidden="true" /> {options && !options.card ? "Tarjeta (pronto)" : "Tarjeta"}
        </button>
        <button type="button" aria-pressed={method === "TRANSFER"} onClick={() => setMethod("TRANSFER")}>
          <ArrowLeftRight size={20} aria-hidden="true" /> Transferencia
        </button>
      </div>
      {error && <p className="pk-error" role="alert">{error}</p>}

      {method === "CARD" ? (
        <>
          <p className="pk-help">
            {options?.demo
              ? "Demostración: no se cobra nada."
              : "Se abre la página de PayPhone. Tu tarjeta la escribes allá: GoEats nunca la ve ni la guarda."}
          </p>
          <button type="button" className="glow-btn pk-main" onClick={payWithCard} disabled={busy || !options?.card}>
            {busy ? "Abriendo..." : `Pagar $${plan.amount.toFixed(2)}`}
          </button>
        </>
      ) : (
        <>
          <PlatformBankInfo />
          <div className="pk-file">
            <label htmlFor="pk-receipt">Foto del comprobante</label>
            <ReceiptInput id="pk-receipt" onPhoto={setReceipt} />
            {receipt && <span role="status">Comprobante cargado.</span>}
          </div>
          <button type="button" className="glow-btn pk-main" onClick={sendReceipt} disabled={busy || !receipt}>
            {busy ? "Enviando..." : "Enviar comprobante"}
          </button>
        </>
      )}
      <p className="pk-help">Pagas una sola vez por este plan. No se renueva solo.</p>
    </div>
  );
};
