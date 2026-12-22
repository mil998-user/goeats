import { test } from "node:test";
import assert from "node:assert/strict";
import { getSaleTotals, splitPayment } from "../../src/modules/sales/saleMoney";

const totals = (extra = {}) => getSaleTotals({ orderTotal: 15.8, shippingCost: 0, discount: 0, taxRate: 15, ...extra });

test("el precio ya incluye el IVA: 15,80 son 13,74 más 2,06", () => {
  assert.deepEqual(totals(), { total: 15.8, subtotal0: 0, subtotalTax: 13.74, taxValue: 2.06 });
});

test("la venta no incluye el envío", () => {
  assert.equal(totals({ orderTotal: 22, shippingCost: 2 }).total, 20);
});

test("el descuento baja la base y el IVA, y todo sigue sumando el total", () => {
  const t = totals({ discount: 1 });
  assert.equal(t.total, 14.8);
  assert.equal(Math.round((t.subtotalTax + t.taxValue) * 100), 1480);
});

test("un local con IVA 0 deja todo sin impuesto", () => {
  assert.deepEqual(totals({ taxRate: 0 }), { total: 15.8, subtotal0: 15.8, subtotalTax: 0, taxValue: 0 });
});

test("un descuento mayor que la comida no da una venta negativa", () => {
  assert.equal(totals({ discount: 16 }), null);
});

test("el pago se reparte entre efectivo, tarjeta y transferencia", () => {
  assert.deepEqual(splitPayment({ cash: 10, card: 20 }, 30), { cash: 10, card: 20, transfer: 0 });
  assert.deepEqual(splitPayment({ cash: 0.1, transfer: 0.2 }, 0.3), { cash: 0.1, card: 0, transfer: 0.2 });
});

test("un pago que no suma el total no se acepta", () => {
  assert.equal(splitPayment({ cash: 10, card: 19 }, 30), null);
  assert.equal(splitPayment({ cash: 40, card: -10 }, 30), null);
});

test("un centavo de redondeo va a la parte mayor", () => {
  assert.deepEqual(splitPayment({ cash: 10, card: 19.99 }, 30), { cash: 10, card: 20, transfer: 0 });
});
