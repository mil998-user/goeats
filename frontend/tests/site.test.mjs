import assert from "node:assert/strict";
import { test } from "node:test";
import { courierGain, getFoods, matchesSearch, planMonths, plusSaving, safeImage } from "../src/components/site/storeRules.ts";

const place = (id, name, foods, coverImage = `/fotos/${id}.webp`) => ({ id, name, slug: `l${id}`, coverImage, categories: foods.map((f, i) => ({ id: i, name: f })) });
const RATES = { basePrice: 1, pricePerKm: 0.5, costPerOrder: 0.5, plusDriverBonus: 0.1, freeOrders: 2, maxOrders: 4 };

test("la búsqueda encuentra por local, comida o plato en promoción, sin tildes ni mayúsculas", () => {
  const r = place(1, "La Nonna", ["Pizzería"]);
  assert.ok(matchesSearch(r, "PIZZERIA"));
  assert.ok(matchesSearch(r, "nonna"));
  assert.ok(matchesSearch(r, ""));
  assert.ok(matchesSearch(r, "cecina", ["Hamburguesa Cecina Lojana"]));
  assert.ok(!matchesSearch(r, "sushi"));
});
test("los antojos salen de los locales reales, sin repetir foto", () => {
  const foods = getFoods([place(1, "A", ["Pizza", "Bebidas"]), place(2, "B", ["Hamburguesas"]), place(3, "C", ["Sushi"], null)]);
  assert.deepEqual(foods.map((f) => f.name), ["Hamburguesas", "Pizza"]);
  assert.equal(new Set(foods.map((f) => f.photo)).size, foods.length);
});
test("lo que le queda al motorizado: normal menos el costo, Plus con el bono", () => {
  assert.deepEqual(courierGain(RATES, 3), { fare: 2.5, cost: 0.5, bonus: 0, total: 2 });
  assert.deepEqual(courierGain(RATES, 3, true), { fare: 2.5, cost: 0, bonus: 0.1, total: 2.6 });
});
test("el ahorro de Plus puede ser negativo, y el plan se compara por mes", () => {
  assert.deepEqual(plusSaving(RATES, 6, 2, 4.99), { shipping: 12, saving: 7.01 });
  assert.ok(plusSaving(RATES, 1, 1, 4.99).saving < 0);
  assert.deepEqual(["mes", "6 meses", "año", null].map(planMonths), [1, 6, 12, 1]);
});
test("solo se muestran imágenes propias o https", () => {
  assert.equal(safeImage("javascript:alert(1)"), null);
  assert.equal(safeImage("https://a.b/c.jpg"), "https://a.b/c.jpg");
});
