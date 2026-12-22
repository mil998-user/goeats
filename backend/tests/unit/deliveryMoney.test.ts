import { test } from "node:test";
import assert from "node:assert/strict";
import { getDeliveryPayout, getFinancialBreakdown, getSettlement, getTakeCost } from "../../src/modules/delivery/deliveryMoney";

const rate = { basePrice: 1, pricePerKm: 0.5, plusDriverBonus: 0.5 };
// $20 of food and $2 of shipping. Without coordinates the distance is 2.5 km: a Plus fare of $2.25
const order = (extra = {}) => ({
  id: 1, total: 22, shippingCost: 2, paymentMethodString: "CASH", shippingPaidToDriver: true,
  providerPayAmount: null, driverEarnings: null, customer: { isPlus: false }, ...extra,
});
const plus = (extra = {}) => order({ total: 20, shippingCost: 0, customer: { isPlus: true }, ...extra });

test("efectivo: paga 20 al local, cobra 22 y gana 2", () => {
  const p = getDeliveryPayout(order(), rate, false);
  assert.deepEqual([p.providerPay, p.collectFromCustomer, p.driverEarnings, p.bonus], [20, 22, 2, 0]);
  assert.equal(getSettlement(order(), rate).amount, 0);
});

test("transferencia: no paga en el local, cobra 2 de envío y gana 2", () => {
  const o = order({ paymentMethodString: "TRANSFER" });
  const p = getDeliveryPayout(o, rate, false);
  assert.deepEqual([p.providerPay, p.collectFromCustomer, p.driverEarnings], [0, 2, 2]);
  assert.equal(getSettlement(o, rate).amount, 0);
});

test("la comisión configurada en el local no cambia lo que recibe", () => {
  const o = order({ restaurant: { deliveryCommissionPercentage: 10 } });
  assert.equal(getDeliveryPayout(o, rate, false).providerPay, 20);
});

test("Plus: GoEats paga tarifa y bono", () => {
  assert.equal(getDeliveryPayout(plus(), rate, true).collectFromCustomer, 20);
  assert.equal(getSettlement(plus(), rate).amount, 2.75);
  const transfer = plus({ paymentMethodString: "TRANSFER" });
  assert.equal(getDeliveryPayout(transfer, rate, true).collectFromCustomer, 0);
  assert.equal(getSettlement(transfer, rate).amount, 2.75);
  assert.equal(getSettlement(transfer, rate).type, "PLUS_BONUS");
});

test("si el Plus vence antes de entregar, se paga lo fijado al tomar", () => {
  const o = plus({ customer: { isPlus: false }, providerPayAmount: 20, driverEarnings: 2.75 });
  assert.equal(getSettlement(o, rate).amount, 2.75);
});

test("pedidos anteriores terminan con sus condiciones", () => {
  // Cash taken with 10 % commission and a $0.10 bonus: he still owes GoEats 1.90
  const cash = order({ shippingPaidToDriver: false, providerPayAmount: 18, driverEarnings: 2.1 });
  assert.equal(getSettlement(cash, rate).amount, -1.9);
  assert.equal(getSettlement(cash, rate).type, "CASH_COLLECTED_DEDUCTION");
  // Transfer that already included the shipping and a $1 tip
  const transfer = order({ paymentMethodString: "TRANSFER", shippingPaidToDriver: false, tipAmount: 1, providerPayAmount: 0, driverEarnings: 2.1 });
  assert.equal(getDeliveryPayout(transfer, rate, false).collectFromCustomer, 0);
  assert.equal(getSettlement(transfer, rate).amount, 3.1);
});

test("tomar cuesta el cargo configurado, salvo en Plus o si no deja ganancia", () => {
  const withCost = { ...rate, costPerOrder: 0.5 };
  assert.equal(getTakeCost(order(), withCost, 2), 0.5);
  assert.equal(getTakeCost(order({ total: 20, shippingCost: 0 }), withCost, 0), 0);
  assert.equal(getFinancialBreakdown(plus({ isPlusOrder: true }), withCost).takeCost, 0);
  assert.equal(getFinancialBreakdown(order(), withCost).takeCost, 0.5);
});

test("los centavos no se desvían", () => {
  const o = order({ total: 4.85, shippingCost: 0.95 });
  assert.equal(getDeliveryPayout(o, rate, false).providerPay, 3.9);
  assert.equal(getSettlement(o, rate).amount, 0);
});

test("si el Plus vence antes de que lo tomen, el pedido sigue siendo Plus", () => {
  const o = plus({ isPlusOrder: true, customer: { isPlus: false } });
  assert.equal(getFinancialBreakdown(o, rate).driverEarnings, 2.75);
  assert.equal(getSettlement(o, rate).amount, 2.75);
});

test("un pedido normal no pasa a ser Plus si el cliente se suscribe después", () => {
  const o = order({ total: 20, shippingCost: 0, isPlusOrder: false, customer: { isPlus: true } });
  assert.equal(getSettlement(o, rate).amount, 0);
});
