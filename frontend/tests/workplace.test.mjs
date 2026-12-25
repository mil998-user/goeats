import assert from "node:assert/strict";
import { test } from "node:test";
import { canEnter, runsLocal } from "../src/utils/roles.ts";
import { inBranch, workIn } from "../src/utils/workplace.ts";

const owner = { id: 7, role: "RESTAURANT_OWNER", restaurantId: 1, restaurantName: "Casa", restaurantSlug: "casa" };
const north = { id: 2, name: "Casa Norte", slug: "casa-norte" };
const south = { id: 3, name: "Casa Sur", slug: "casa-sur" };

test("el dueño pasa de un local a otro y siempre puede volver a la central", () => {
  assert.equal(inBranch(owner), false);
  const inNorth = workIn(owner, north);
  assert.deepEqual([inNorth.restaurantId, inNorth.restaurantName, inNorth.restaurantSlug, inBranch(inNorth)], [2, "Casa Norte", "casa-norte", true]);
  const inSouth = workIn(inNorth, south);
  assert.deepEqual(inSouth.home, { id: 1, name: "Casa", slug: "casa" });
  const back = workIn(inSouth, inSouth.home);
  assert.deepEqual([back.restaurantId, back.restaurantName, inBranch(back)], [1, "Casa", false]);
});

test("el encargado entra donde el dueño maneja el local, pero no a comprar", () => {
  assert.ok(runsLocal("ENCARGADO") && runsLocal("RESTAURANT_OWNER") && !runsLocal("CAJERO") && !runsLocal(undefined));
  assert.ok(canEnter("ENCARGADO", ["RESTAURANT_OWNER", "CAJERO"]));
  assert.ok(!canEnter("ENCARGADO", ["CUSTOMER", "RESTAURANT_OWNER", "MOTORIZADO"]));
  assert.ok(!canEnter("ENCARGADO", ["SUPER_ADMIN"]));
  assert.ok(!canEnter("CAJERO", ["RESTAURANT_OWNER"]));
});
