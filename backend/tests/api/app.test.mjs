// What the phone apps need from the server: version, access from the app and closing the account
import { test } from "node:test";
import assert from "node:assert/strict";
import { adminSession, api, API_URL, configError, newCustomer, newDriver } from "./helpers.mjs";

const opts = { skip: configError };

test("dice qué versión de la app es la mínima y la última", opts, async () => {
  const { status, json } = await api("GET", "/api/app/version");
  assert.equal(status, 200);
  assert.match(json.minimum, /^\d+\.\d+\.\d+$/);
  assert.match(json.latest, /^\d+\.\d+\.\d+$/);
});

test("acepta a la app de Android y a la de iPhone", opts, async () => {
  for (const origin of ["https://localhost", "capacitor://localhost"]) {
    const res = await fetch(`${API_URL}/api/app/version`, { headers: { Origin: origin } });
    assert.equal(res.headers.get("access-control-allow-origin"), origin);
  }
});

test("el cliente y el motorizado borran su cuenta; la sesión deja de servir", opts, async () => {
  const admin = await adminSession();
  assert.ok(admin?.token, "hace falta la cuenta de Administrador de prueba");
  const driver = await newDriver(admin, "borra");
  for (const token of [(await newCustomer("borra")).token, driver.token]) {
    const res = await api("DELETE", "/api/auth/account", { token });
    assert.equal(res.status, 200, res.text);
    assert.equal((await api("GET", "/api/auth/profile", { token })).status, 401);
  }
});

test("con un pago en revisión la cuenta no se borra: ese dinero quedaría sin dueño", opts, async () => {
  const { token } = await newCustomer("paga");
  const plans = (await api("GET", "/api/saas/plans", { token })).json;
  const plan = (plans.plans ?? plans.saasPlans ?? []).find((p) => p.type === "PLUS_SUBSCRIPTION");
  assert.ok(plan, "hace falta un plan Plus");
  const bought = await api("POST", "/api/saas/purchase", {
    token,
    body: { type: "PLUS_SUBSCRIPTION", planName: plan.name, amount: plan.amount, paymentMethod: "TRANSFER", paymentReceipt: "data:image/png;base64,iVBORw0KGgo=" },
  });
  assert.ok(bought.status < 300, bought.text);
  const res = await api("DELETE", "/api/auth/account", { token });
  assert.equal(res.status, 409, res.text);
  assert.match(res.json.message, /pago/i);
});
