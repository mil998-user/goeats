// The customer has no user name to invent: they enter with their e-mail or ID, and the account is born with its first place.
import { test } from "node:test";
import assert from "node:assert/strict";
import { adminSession, api, configError, newCustomer, testCedula, TEST_PASSWORD } from "./helpers.mjs";

const opts = { skip: configError };
let n = 0;
const from = () => `10.9.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}`;
const email = () => `reg${Date.now()}${++n}@example.test`;
const register = (extra) => api("POST", "/api/auth/register-customer", { body: { password: TEST_PASSWORD, name: "Ana Registro", email: email(), phone: "0991234567", cedula: testCedula(), ...extra } });
const enter = (username, password = TEST_PASSWORD, ip = from()) => api("POST", "/api/auth/login", { body: { username, password }, from: ip });
const HOME = { label: "Trabajo", address: "Reina Victoria y Cordero", latitude: -0.2005, longitude: -78.4905, references: "Portón negro" };

test("sin nombre de usuario: entra con su correo o con su cédula", opts, async () => {
  const mine = { email: email(), cedula: testCedula() };
  const made = await register(mine);
  assert.equal(made.status, 201, made.text.slice(0, 200));
  assert.equal(made.json.user.username, mine.email);
  for (const typed of [mine.email, mine.email.toUpperCase(), ` ${mine.email} `, mine.cedula, `${mine.cedula.slice(0, 9)}-${mine.cedula.slice(9)}`]) {
    const res = await enter(typed);
    assert.equal(res.status, 200, typed);
    assert.equal(res.json.user.id, made.json.user.id);
  }
  assert.equal((await enter(mine.cedula, "Otra.12345")).status, 401);
});

test("con pasaporte también, y las cuentas de antes siguen con su usuario", opts, async () => {
  const passport = `R${Date.now()}`.slice(0, 14);
  const made = await register({ cedula: undefined, passport, passportCountry: "CO" });
  assert.equal(made.status, 201, made.text.slice(0, 200));
  assert.equal((await enter(passport.toLowerCase())).json.user.id, made.json.user.id);

  const old = await newCustomer("viejo");
  for (const typed of [old.user.username, `${old.user.username}@example.test`, old.user.cedula]) {
    assert.equal((await enter(typed)).json.user?.id, old.user.id, typed);
  }
});

test("el correo es obligatorio, y nadie se queda con el correo de otra persona como usuario", opts, async () => {
  assert.equal((await register({ email: "" })).status, 400);
  const victim = email();
  const squatter = await register({ username: victim.slice(0, 30) });
  if (squatter.status === 201 && victim.length <= 30) {
    const real = await register({ email: victim });
    assert.equal(real.status, 201, real.text.slice(0, 200));
    assert.equal((await enter(victim)).status, 200);
    assert.equal((await enter(real.json.user.cedula)).json.user.id, real.json.user.id);
  }
});

test("cambiar entre correo y cédula no da más intentos para adivinar la clave", opts, async () => {
  const mine = { email: email(), cedula: testCedula() };
  await register(mine);
  const ip = from();
  for (let i = 0; i < 8; i++) assert.equal((await enter(i % 2 ? mine.email : mine.cedula, "Mala.12345", ip)).status, 401);
  assert.equal((await enter(mine.email, TEST_PASSWORD, ip)).status, 429);
  assert.equal((await enter(mine.cedula, TEST_PASSWORD, ip)).status, 429);
});

test("la cuenta nace con su primera ubicación como principal", opts, async () => {
  const made = await register({ place: HOME });
  assert.equal(made.status, 201, made.text.slice(0, 200));
  assert.deepEqual([made.json.user.deliveryAddress, made.json.user.deliveryLatitude, made.json.user.deliveryLongitude], [HOME.address, HOME.latitude, HOME.longitude]);
  const { addresses } = (await api("GET", "/api/orders/customer/addresses", { token: made.json.token })).json;
  assert.deepEqual(addresses.map((a) => [a.label, a.address, a.latitude, a.references, a.isDefault]), [[HOME.label, HOME.address, HOME.latitude, HOME.references, true]]);
});

test("una ubicación mal escrita no deja la cuenta a medias", opts, async () => {
  const mine = { email: email(), cedula: testCedula() };
  for (const place of [{ ...HOME, latitude: 200 }, { ...HOME, address: "" }, "Quito", { ...HOME, latitude: null, longitude: null }]) {
    assert.equal((await register({ ...mine, place })).status, 400, JSON.stringify(place));
  }
  assert.equal((await register({ ...mine, place: HOME })).status, 201);
});

test("el administrador y el personal entran igual que siempre", { skip: configError || (!process.env.TEST_ADMIN_USER && "Falta la cuenta del administrador.") }, async () => {
  assert.ok((await adminSession()).token);
});
