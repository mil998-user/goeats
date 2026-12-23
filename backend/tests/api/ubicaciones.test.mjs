// A customer keeps up to 5 saved places and picks one when ordering (22 Dec 2026).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { api, configError, newCustomer } from "./helpers.mjs";

const opts = { skip: configError };
const PATH = "/api/orders/customer/addresses";
const place = (label) => ({ label, address: `Calle ${label}, Loja`, latitude: -3.99, longitude: -79.2, references: "Puerta negra" });
const add = (who, label) => api("POST", PATH, { token: who.token, body: place(label) });
const list = async (who) => (await api("GET", PATH, { token: who.token })).json.addresses;

const fillUpTo = async (who, total) => {
  for (let n = (await list(who)).length; n < total; n++) assert.equal((await add(who, `Lugar ${n}`)).status, 201);
};

// Two accounts for the whole file: the server limits how many are created from one connection
let customer;
let other;
before(async () => {
  if (configError) return;
  customer = await newCustomer("ubia");
  other = await newCustomer("ubib");
});

test("dos guardados a la vez no pasan del máximo de 5", opts, async () => {
  await fillUpTo(customer, 4);
  const codes = (await Promise.all([add(customer, "A"), add(customer, "B")])).map((r) => r.status).sort();
  assert.deepEqual(codes, [201, 409]);
  assert.equal((await list(customer)).length, 5);
});

test("la sexta ubicación se rechaza con un mensaje claro", opts, async () => {
  await fillUpTo(customer, 5);
  const sixth = await add(customer, "Sexta");
  assert.equal(sixth.status, 409);
  assert.match(sixth.json.message, /hasta 5 ubicaciones/);
  assert.equal((await list(customer)).length, 5);
});

test("al borrar una se puede guardar otra", opts, async () => {
  await fillUpTo(customer, 5);
  const [, second] = await list(customer);
  assert.equal((await api("DELETE", `${PATH}/${second.id}`, { token: customer.token })).status, 200);
  assert.equal((await add(customer, "Nueva")).status, 201);
  assert.equal((await list(customer)).length, 5);
});

test("un cliente no puede cambiar ni borrar la ubicación de otro", opts, async () => {
  await fillUpTo(customer, 1);
  const [mine] = await list(customer);
  assert.equal((await api("PUT", `${PATH}/${mine.id}`, { token: other.token, body: place("Robada") })).status, 404);
  assert.equal((await api("DELETE", `${PATH}/${mine.id}`, { token: other.token })).status, 404);
  assert.equal((await list(customer))[0].label, mine.label);
});
