export type PaymentMethod = "CASH" | "CARD" | "TRANSFER";
export const PAYMENT_LABEL: Record<PaymentMethod, string> = { CASH: "Efectivo", CARD: "Tarjeta", TRANSFER: "Transferencia" };

export type CheckoutStep = "pedido" | "entrega" | "pago" | "revisar";

export const STEP_LABEL: Record<CheckoutStep, string> = {
  pedido: "Pedido",
  entrega: "Entrega",
  pago: "Pago",
  revisar: "Revisar",
};

// At the table, or when adding dishes to an order already placed, there is no address or payment to ask for
export const getCheckoutSteps = (atTable: boolean, appending: boolean): CheckoutStep[] =>
  atTable || appending ? ["pedido", "revisar"] : ["pedido", "entrega", "pago", "revisar"];

// The step in the address bar is only a wish: nobody lands on a step without passing the previous ones
export function resolveStep(wanted: string | null, steps: CheckoutStep[], reached: number): CheckoutStep {
  const index = steps.indexOf(wanted as CheckoutStep);
  return steps[Math.max(0, Math.min(index, reached, steps.length - 1))];
}
