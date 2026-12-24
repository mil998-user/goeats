// Online orders still in the kitchen after 3 hours: what was already charged is never cancelled alone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { closesAsDelivered } from "../../src/utils/orderRules";

test("para llevar ya cobrado en caja se da por entregado; sin cobrar se cancela", () => {
  assert.equal(closesAsDelivered({ type: "TAKEOUT", sale: { id: 1 } }), true);
  assert.equal(closesAsDelivered({ type: "TAKEOUT", sale: null }), false);
});

test("un domicilio nunca se da por entregado solo", () => {
  assert.equal(closesAsDelivered({ type: "DELIVERY", sale: null }), false);
  assert.equal(closesAsDelivered({ type: "DELIVERY", sale: { id: 1 } }), false);
});
