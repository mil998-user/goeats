import { simulatedPaymentsAllowed } from "../../utils/validation";

// PayPhone, "botón de pago por redirección" (docs.payphone.app/boton-de-pago-por-redireccion, read 24 Dec 2026).
// The card is written on the page of PayPhone: GoEats never sees it.
const API_URL = "https://pay.payphonetodoesposible.com";
const TIMEOUT_MS = 15000;
const APPROVED = 3;
const CANCELED = 2;

export interface Charge {
  clientTransactionId: string;
  amountCents: number;
  reference: string;
  returnUrl: string; // Page of the web that receives `id` and `clientTransactionId`
}

export type Confirmation =
  | { result: "paid"; clientTransactionId: string; amountCents: number; currency: string }
  | { result: "canceled"; clientTransactionId: string }
  | { result: "unknown"; message: string };

export interface PayGateway {
  demo: boolean;
  prepare(charge: Charge): Promise<string>; // Address of the payment page
  confirm(payphoneId: string, clientTransactionId: string): Promise<Confirmation>;
}

// Prices already include the VAT. Everything in whole cents, and the parts always add up to the total
export function splitTax(amountCents: number, taxRate: number) {
  if (!(taxRate > 0)) return { amount: amountCents, amountWithoutTax: amountCents, amountWithTax: 0, tax: 0 };
  const amountWithTax = Math.round(amountCents / (1 + taxRate / 100));
  return { amount: amountCents, amountWithoutTax: 0, amountWithTax, tax: amountCents - amountWithTax };
}

async function call(path: string, body: unknown) {
  const base = (process.env.PAYPHONE_API_URL || API_URL).replace(/\/+$/, "");
  const res = await fetch(base + path, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.PAYPHONE_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // A failure of PayPhone itself is not an answer: it is asked again later
  if (res.status >= 500 || res.status === 429) throw new Error(`PayPhone answered ${res.status}`);
  return { ok: res.ok, json: (await res.json()) as Record<string, unknown> };
}

const payphone: PayGateway = {
  demo: false,
  async prepare({ clientTransactionId, amountCents, reference, returnUrl }) {
    const rate = Number(process.env.PAYPHONE_TAX_RATE ?? 15);
    const { ok, json } = await call("/api/button/Prepare", {
      ...splitTax(amountCents, rate),
      service: 0,
      tip: 0,
      currency: "USD",
      clientTransactionId,
      storeId: process.env.PAYPHONE_STORE_ID,
      reference: reference.slice(0, 100),
      responseUrl: returnUrl,
      cancellationUrl: returnUrl,
      lang: "es",
    });
    const url = json.payWithCard ?? json.payWithPayPhone;
    if (!ok || typeof url !== "string" || !/^https?:\/\//.test(url)) {
      throw new Error(`PayPhone did not prepare the payment: ${json.errorCode ?? ""} ${json.message ?? ""}`);
    }
    return url;
  },
  async confirm(payphoneId, clientTransactionId) {
    const { ok, json } = await call("/api/button/V2/Confirm", { id: Number(payphoneId), clientTxId: clientTransactionId });
    const answered = String(json.clientTransactionId ?? "");
    if (ok && Number(json.statusCode) === APPROVED) {
      return { result: "paid", clientTransactionId: answered, amountCents: Number(json.amount), currency: String(json.currency ?? "") };
    }
    if (ok && Number(json.statusCode) === CANCELED) return { result: "canceled", clientTransactionId: answered };
    return { result: "unknown", message: String(json.message ?? json.transactionStatus ?? "Sin respuesta clara") };
  },
};

// Without an account of PayPhone, on this machine: a page of ours that says it charges nothing.
// Its numbers end in 1 (approved) or 2 (canceled)
const demo: PayGateway = {
  demo: true,
  async prepare({ clientTransactionId, amountCents, returnUrl }) {
    const params = new URLSearchParams({ clientTransactionId, amount: String(amountCents) });
    return `${returnUrl.replace(/\/pago\/payphone$/, "/pago/demostracion")}?${params}`;
  },
  async confirm(payphoneId, clientTransactionId) {
    if (payphoneId.endsWith("1")) return { result: "paid", clientTransactionId, amountCents: NaN, currency: "USD" };
    return { result: "canceled", clientTransactionId };
  },
};

// null: cards are off
export function getPayGateway(): PayGateway | null {
  if (process.env.PAYPHONE_TOKEN && process.env.PAYPHONE_STORE_ID) return payphone;
  return simulatedPaymentsAllowed() && process.env.NODE_ENV !== "production" ? demo : null;
}
