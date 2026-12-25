// The owner sees until when the restaurant is up to date, pays and reviews the payments
import React, { useCallback, useState } from "react";
import { useLive } from "../../hooks/useLive";
import { apiRequest } from "../../utils/api";
import { showDate } from "../../utils/dates";
import { annualSaving, describePlan, placesText, planDay, planMoney, priceParts, type PlanOffer, type PlanState } from "../../utils/restaurantPlan";
import { errorText, useLoad } from "../../utils/useLoad";
import { useNow } from "../../utils/useNow";
import { appConfirm } from "../AppDialogs";
import { PlusCheckout } from "../PlusCheckout";
import { Block, LoadError, Loading } from "./parts";
import "../../styles/plus.css";

interface Payment {
  id: number;
  planName: string;
  amount: number;
  paymentMethod: "CARD" | "TRANSFER" | "GIFT";
  status: string;
  createdAt: string;
  coversFrom: string | null;
  coversUntil: string | null;
  branches: number | null;
}
type MyPlan = PlanState & { branches: number; offer: PlanOffer & { central: Pick<PlanOffer, "monthly" | "annual"> }; payments: Payment[] };

const PAYMENT_TAG: Record<string, [string, string]> = {
  PENDING: ["En revisión", "is-wait"],
  APPROVED: ["Aprobado", "is-good"],
  CANCELLED: ["Cancelado", ""],
  REJECTED: ["Rechazado", "is-bad"],
};
const METHOD = { CARD: "Tarjeta", TRANSFER: "Transferencia", GIFT: "Regalo de GoEats" };
const PLANS = [
  { id: 1, key: "MONTHLY", name: "Mensual", every: "por 1 mes" },
  { id: 2, key: "ANNUAL", name: "Anual", every: "por 12 meses" },
] as const;

export const PlanTab: React.FC = () => {
  const load = useCallback((): Promise<MyPlan> => apiRequest("/restaurant-plan/mine"), []);
  const { data, error, reload } = useLoad(load, ["restaurant", "plans"]);
  useLive({ events: ["saas-order-changed"] }, reload);
  const now = useNow();
  const [chosen, setChosen] = useState<(typeof PLANS)[number]["key"]>("MONTHLY");
  const [round, setRound] = useState(0);

  if (!data) return error ? <LoadError text={error} onRetry={reload} /> : <Loading />;
  const { offer, payments } = data;
  const state = describePlan(data, now);
  const pending = payments.find((p) => p.status === "PENDING");
  const saving = annualSaving(offer);
  const priceOf = (key: string) => (key === "ANNUAL" ? offer.annual : offer.monthly);
  const plan = PLANS.find((p) => p.key === chosen)!;
  const amount = priceOf(chosen).amount;
  const [period, central] = chosen === "ANNUAL" ? (["annual", offer.central.annual] as const) : (["monthly", offer.central.monthly] as const);
  const parts = priceParts(central, offer.branch[period], data.branches);

  const cancel = async (id: number) => {
    if (!(await appConfirm("¿Cancelar este pago? Hazlo solo si te equivocaste de comprobante.", "Cancelar pago"))) return;
    try {
      await apiRequest(`/restaurant-plan/payments/${id}/cancel`, { method: "POST" });
      setRound((n) => n + 1);
      await reload();
    } catch (err) {
      alert(errorText(err));
    }
  };

  return (
    <>
      <Block title="Tu suscripción">
        <div role="status" data-testid="plan-state" className="plan-state">
          <span className={`adm-tag is-${state.tone}`}>{state.tone === "bad" ? "Falta pagar" : state.tone === "wait" ? "Por terminar" : "Al día"}</span>
          <strong>{state.title}</strong>
          <p className="set-note">{state.text}</p>
          {data.branches > 0 && <p className="set-note">Cubre: {placesText(data.branches).toLowerCase()}. Un solo pago para todos.</p>}
        </div>
      </Block>

      {data.endsAt ? (
        <Block title="Pagar" text="Pagas una vez por el tiempo que elijas. No se renueva solo ni guardamos tu tarjeta.">
          {offer.promo && <p className="adm-note is-good">Promoción: {offer.promo.percent} % menos hasta el {planDay(offer.promo.endsAt)}.</p>}
          <div className="pk-plans plan-options" role="group" aria-label="Plan">
            {PLANS.map((p) => {
              const price = priceOf(p.key);
              return (
                <button key={p.key} type="button" aria-pressed={chosen === p.key} onClick={() => setChosen(p.key)}>
                  <b>{p.name}</b>
                  <strong>{planMoney(price.amount)} {price.amount < price.regular && <s>{planMoney(price.regular)}</s>}</strong>
                  <small>{p.every}{p.key === "ANNUAL" && saving > 0 ? `. Ahorras ${planMoney(saving)}` : ""}</small>
                </button>
              );
            })}
          </div>
          {parts && <p className="set-note" data-testid="plan-parts">{parts}</p>}
          {pending ? (
            <div className="adm-note">
              <span>{pending.paymentMethod === "CARD" ? "Estamos revisando tu pago con tarjeta. No pagues otra vez." : "Estamos revisando tu comprobante. No tienes que hacer nada más."}</span>
              {pending.paymentMethod === "TRANSFER" && <button type="button" className="adm-btn" onClick={() => cancel(pending.id)}>Cancelar pago</button>}
            </div>
          ) : (
            <div className="pk-buy">
              <PlusCheckout
                key={`${chosen}:${amount}:${round}`}
                plan={{ id: plan.id, name: `Plan ${plan.name.toLowerCase()}`, type: "RESTAURANT_PLAN", amount }}
                shop={{
                  card: ["/restaurant-plan/pay", { plan: chosen, amount }],
                  transfer: ["/restaurant-plan/transfer", { plan: chosen, amount }],
                  paid: ["Tu suscripción está al día", "Tu pago fue aprobado. Arriba ves la nueva fecha."],
                  sent: "Lo revisamos y tu suscripción se actualiza sola. No tienes que hacer nada más.",
                }}
                onChanged={reload}
              />
            </div>
          )}
        </Block>
      ) : (
        <Block title="Precio después de la etapa gratis" text="Puede cambiar antes de que empiece el cobro.">
          <p className="set-note">{planMoney(offer.monthly.amount)} al mes o {planMoney(offer.annual.amount)} al año. No tienes que pagar nada ahora.</p>
          <p className="set-note">{priceParts(offer.central.monthly, offer.branch.monthly, data.branches) ?? `Cada sucursal que abras suma ${planMoney(offer.branch.monthly.amount)} al mes o ${planMoney(offer.branch.annual.amount)} al año.`}</p>
        </Block>
      )}

      <Block title="Tus pagos">
        {payments.length === 0 ? (
          <p className="adm-empty">Todavía no hay pagos.</p>
        ) : (
          <ul className="adm-list">
            {payments.map((payment) => {
              const [tag, tone] = PAYMENT_TAG[payment.status] ?? PAYMENT_TAG.REJECTED;
              return (
                <li key={payment.id} className="adm-row">
                  <div className="adm-row-main">
                    <div className="adm-row-name">{payment.planName} <span className={`adm-tag ${tone}`}>{tag}</span></div>
                    <div className="adm-meta">
                      <span>{showDate(payment.createdAt)}</span>
                      <span>{METHOD[payment.paymentMethod]}</span>
                      {!!payment.branches && <span>{placesText(payment.branches)}</span>}
                      {payment.coversFrom && payment.coversUntil && <span>Cubre del {showDate(payment.coversFrom)} al {showDate(payment.coversUntil)}</span>}
                    </div>
                  </div>
                  <div className="adm-money">{planMoney(payment.amount)}</div>
                </li>
              );
            })}
          </ul>
        )}
      </Block>
    </>
  );
};
