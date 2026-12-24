// Kitchen that only works with printed tickets (24 Dec 2026): nobody marks dishes on a screen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getChargeError, getStatusChangeError } from "../../src/utils/orderRules";

type Order = Parameters<typeof getChargeError>[0];
const order = (extra: Partial<Order> = {}): Order => ({
  type: "DINE_IN", status: "PREPARING", paymentStatus: "PENDING", paymentMethodString: null, payphoneTransactionId: null, ...extra,
});
const paid = { paymentStatus: "APPROVED" };
const code = (o: Order, next: Parameters<typeof getStatusChangeError>[1], role: Parameters<typeof getStatusChangeError>[2], mode: "SCREEN" | "TICKETS") =>
  getStatusChangeError(o, next, role, undefined, false, mode)?.code ?? null;

test("la mesa se cobra en cualquier momento solo si la cocina trabaja con comandas", () => {
  assert.equal(getChargeError(order(), false, false, "SCREEN"), "La cocina todavía no termina este pedido");
  assert.equal(getChargeError(order(), false, false), "La cocina todavía no termina este pedido");
  assert.equal(getChargeError(order(), false, false, "TICKETS"), null);
});

test("con comandas siguen las demás reglas de cobro", () => {
  assert.equal(getChargeError(order({ type: "DELIVERY" }), false, false, "TICKETS"), "Los pedidos a domicilio se cobran al entregar");
  assert.equal(getChargeError(order(), true, false, "TICKETS"), "Este pedido ya fue cobrado");
});

test("una mesa o un para llevar ya pagados se cierran sin marcar listo, solo con comandas", () => {
  for (const type of ["DINE_IN", "TAKEOUT"] as const) {
    assert.equal(code(order({ type, ...paid }), "DELIVERED", "CAJERO", "TICKETS"), null);
    assert.equal(code(order({ type, ...paid }), "DELIVERED", "CAJERO", "SCREEN"), 409);
    assert.equal(code(order({ type }), "DELIVERED", "CAJERO", "TICKETS"), 409);
  }
  assert.equal(code(order({ status: "PENDING", ...paid }), "DELIVERED", "CAJERO", "TICKETS"), 409);
  assert.equal(code(order({ type: "DELIVERY", ...paid }), "DELIVERED", "CAJERO", "TICKETS"), 409);
});

test("con comandas, listo lo marcan la caja o el dueño", () => {
  const online = order({ type: "DELIVERY" });
  assert.equal(code(online, "READY", "CAJERO", "TICKETS"), null);
  assert.equal(code(online, "READY", "RESTAURANT_OWNER", "TICKETS"), null);
  assert.equal(code(online, "READY", "MOZO", "TICKETS"), 403);
  assert.equal(code(online, "READY", "PRODUCCION", "TICKETS"), 403);
  assert.equal(code(online, "READY", "PRODUCCION", "SCREEN"), null);
});
