// Branches: invoices with the RUC of the central and their own number, and reports of all the places together
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { adminSession, api, configError, login, testCedula, TEST_PASSWORD } from "./helpers.mjs";

const opts = { skip: configError };
const stamp = Date.now();
let admin, owner, boss, central, north, south;
let guests = 0;

const ok = (res, status = 200) => {
  assert.equal(res.status, status, res.text.slice(0, 300));
  return res.json;
};
const at = (restaurantId, method, path, body, who = owner) => api(method, `/api${path}`, { token: who.token, restaurantId, body });
const issuer = (change = {}) => ({
  ruc: owner.ruc, razonSocial: "Casa de Prueba S.A.", nombreEmpresa: "Casa", direccion: "Matriz 100", email: "casa@example.test", celular: "0991112233",
  establecimiento: "001", puntoEmision: "001", regimen: "REGIMEN GENERAL", obligadoContabilidad: false, startSecuencial: "10", ...change,
});
const series = (change = {}) => ({ establecimiento: "002", puntoEmision: "001", startSecuencial: "1", direccion: "Av. del Norte 200", ...change });

async function sell(place, quantity = 1, extra = {}) {
  const item = ok(await at(place, "GET", "/menu/categories?includeHidden=true")).categories.flatMap((c) => c.items).find((i) => i.name === "Encebollado");
  const { order } = ok(await at(place, "POST", "/orders", { type: "TAKEOUT", customerName: `Mostrador ${++guests}`, items: [{ variantId: item.variants[0].id, quantity }] }), 201);
  ok(await at(place, "PUT", `/orders/${order.id}/status`, { status: "READY" }));
  return at(place, "POST", "/sales", { orderId: order.id, docTypeId: 1, paymentCash: order.total, ...extra });
}
const invoiceOf = async (place, res) => ok(await at(place, "GET", `/sales/${ok(res, 201).sale.id}`)).sale.invoice;
const numberOf = ({ establecimiento, puntoEmision, secuencial }) => `${establecimiento}-${puntoEmision}-${Number(secuencial)}`;

before(async () => {
  if (opts.skip) return;
  admin = await adminSession();
  const username = `din${stamp}`;
  ok(await api("POST", "/api/auth/register-owner", { body: { username, password: TEST_PASSWORD, name: "Dueño Dinero", email: `${username}@example.test`, phone: "0991234567", cedula: testCedula(), restaurantName: `Casa ${stamp}`, slug: username, address: "Calle Uno" } }), 201);
  central = ok(await api("GET", "/api/restaurants", { token: admin.token })).restaurants.find((r) => r.slug === username).id;
  ok(await api("POST", `/api/restaurants/${central}/approve`, { token: admin.token, body: {} }));
  owner = { ...(await login(username, TEST_PASSWORD)), ruc: `${testCedula()}001` };
  const { category } = ok(await at(central, "POST", "/menu/categories", { name: "Platos" }), 201);
  const { menuItem } = ok(await at(central, "POST", "/menu/items", { name: "Encebollado", categoryId: category.id }), 201);
  ok(await at(central, "POST", "/menu/variants", { menuItemId: menuItem.id, name: "Normal", price: 4 }), 201);
  for (const name of ["Norte", "Sur"]) {
    const { branch } = ok(await api("POST", "/api/branches", { token: owner.token, body: { name: `Casa ${name} ${stamp}`, address: `Av. ${name}`, phone: "0991234567", mapLatitude: -0.1, mapLongitude: -78.4 } }), 201);
    ok(await api("POST", `/api/restaurants/${branch.id}/approve`, { token: admin.token, body: {} }));
    if (name === "Norte") north = branch.id;
    else south = branch.id;
  }
  for (const place of [central, north, south]) {
    const { register } = ok(await at(place, "POST", "/cash/registers", { name: "Caja" }), 201);
    ok(await at(place, "POST", "/cash/sessions/open", { cashRegisterId: register.id, openAmount: 0 }), 201);
  }
  const manager = `enc${stamp}`;
  ok(await at(north, "POST", "/auth/register-staff", { username: manager, password: TEST_PASSWORD, name: "Encargado", role: "ENCARGADO" }), 201);
  boss = await login(manager, TEST_PASSWORD);
});

test("la sucursal factura con el RUC de la central y su propio establecimiento", opts, async () => {
  assert.equal((await at(north, "PUT", "/billing/issuer", series())).status, 409, "primero los datos del RUC");
  ok(await at(central, "PUT", "/billing/issuer", issuer()));
  const before = ok(await at(north, "GET", "/billing/issuer"));
  assert.deepEqual([before.issuer.ruc, before.branch.establecimiento, before.branch.direccion], [owner.ruc, "", "Av. Norte"]);

  // Without its number nothing is charged by mistake
  const blocked = await sell(north, 1, { fiscalEmit: true });
  assert.equal(blocked.status, 409);
  assert.match(blocked.json.message, /establecimiento/);

  assert.equal((await at(north, "PUT", "/billing/issuer", series({ establecimiento: "001" }))).status, 409, "ese es de la central");
  assert.equal((await at(north, "PUT", "/billing/issuer", series({ establecimiento: "2" }))).status, 400);
  assert.equal((await at(north, "PUT", "/billing/issuer", series(), boss)).status, 403, "lo tributario es del dueño");
  assert.equal((await at(north, "PUT", "/billing/issuer/signature", { file: "x", password: "x" })).status, 409, "la firma se sube en la central");
  const saved = ok(await at(north, "PUT", "/billing/issuer", series()));
  assert.deepEqual([saved.branch.establecimiento, saved.issuer.ruc], ["002", owner.ruc]);
  assert.equal((await at(south, "PUT", "/billing/issuer", series())).status, 409, "ya lo usa Norte");
  ok(await at(south, "PUT", "/billing/issuer", series({ establecimiento: "003", direccion: "Av. del Sur 300", startSecuencial: "7" })));
  assert.equal((await at(central, "PUT", "/billing/issuer", issuer({ establecimiento: "003" }))).status, 409, "tampoco la central puede repetirlo");

  const numbers = [];
  for (const place of [central, north, south, north]) numbers.push(numberOf(await invoiceOf(place, await sell(place, 1, { fiscalEmit: true }))));
  assert.deepEqual(numbers, ["001-001-10", "002-001-1", "003-001-7", "002-001-2"]);
  assert.equal(ok(await at(north, "GET", `/restaurants/${north}`)).restaurant.issuer.ruc, owner.ruc, "la comanda lleva el RUC");
});

test("el archivo de la factura lleva la dirección de la matriz y la de la sucursal", { skip: opts.skip || (!/@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL || "") && "Falta DATABASE_URL de una base de prueba en este equipo.") }, async () => {
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient();
  try {
    const invoice = await db.invoice.findFirst({ where: { sale: { restaurantId: north } }, orderBy: { id: "asc" } });
    assert.match(invoice.xmlNoFirmado, /<dirMatriz>Matriz 100<\/dirMatriz>/);
    assert.match(invoice.xmlNoFirmado, /<dirEstablecimiento>Av\. del Norte 200<\/dirEstablecimiento>/);
    assert.match(invoice.xmlNoFirmado, /<estab>002<\/estab>/);
    assert.equal(invoice.claveAcceso.slice(24, 30), "002001");
  } finally {
    await db.$disconnect();
  }
});

test("los reportes juntan todos los locales, y solo el dueño los ve", opts, async () => {
  ok(await sell(south, 3), 201);
  const day = new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
  const report = ok(await at(north, "GET", `/reports/branches?startDate=${day}&endDate=${day}`));
  assert.deepEqual(report.places.map((p) => [p.id, p.isCentral, p.count, p.total]), [[south, false, 2, 16], [north, false, 2, 8], [central, true, 1, 4]]);
  assert.deepEqual([report.total.count, report.total.total, report.total.channels.REGISTER.total], [5, 28, 28]);
  assert.deepEqual(report.products.map((p) => [p.name, p.quantity, p.total]), [["Encebollado (Normal)", 7, 28]]);
  assert.equal((await at(north, "GET", "/reports/branches", undefined, boss)).status, 403);
  // Each place goes on seeing only its own
  assert.equal(ok(await at(north, "GET", `/reports/sales?startDate=${day}&endDate=${day}`, undefined, boss)).summary.total, 8);
});
