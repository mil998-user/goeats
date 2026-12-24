// One session per device: renew, list, close
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { api, configError, login, newCustomer, TEST_PASSWORD } from "./helpers.mjs";

const opts = { skip: configError };
const APP = { app: "goeats", platform: "android", label: "Teléfono de prueba" };
let customer, username;

const enter = async (device) => {
  const res = await api("POST", "/api/auth/login", { body: { username, password: TEST_PASSWORD, device } });
  assert.equal(res.status, 200, res.text);
  return res.json;
};
const refresh = (refreshToken) => api("POST", "/api/auth/refresh", { body: { refreshToken } });
const works = async (token) => (await api("GET", "/api/auth/profile", { token })).status === 200;

before(async () => {
  if (configError) return;
  customer = await newCustomer("dev");
  username = customer.user.username;
});

test("la web no recibe llave para renovar; la app sí, y su sesión se renueva", opts, async () => {
  assert.equal((await enter()).refreshToken, undefined);
  assert.equal((await enter({ app: "otra", platform: "android" })).refreshToken, undefined);
  const phone = await enter(APP);
  const renewed = await refresh(phone.refreshToken);
  assert.equal(renewed.status, 200, renewed.text);
  assert.notEqual(renewed.json.refreshToken, phone.refreshToken);
  assert.ok(await works(renewed.json.token));
  assert.equal((await refresh(renewed.json.refreshToken)).status, 200);
});

test("dos renovaciones a la vez conservan la misma sesión", opts, async () => {
  const phone = await enter(APP);
  const answers = await Promise.all([1, 2, 3].map(() => refresh(phone.refreshToken)));
  assert.deepEqual(answers.map((a) => a.status), [200, 200, 200]);
  assert.equal(new Set(answers.map((a) => a.json.refreshToken)).size, 1);
  assert.equal((await refresh(answers[0].json.refreshToken)).status, 200);
});

test("una llave inventada no entra", opts, async () => {
  const phone = await enter(APP);
  const [id] = phone.refreshToken.split(".");
  for (const bad of [undefined, 5, "", "x", `${id}.`, `${id}.${"a".repeat(43)}`, `999999999.${phone.refreshToken.split(".")[1]}`, "a".repeat(5000)]) {
    assert.equal((await refresh(bad)).status, 401);
  }
  assert.ok(await works(phone.token), "una llave falsa no cierra la sesión de nadie");
});

test("Mis aparatos: cerrar uno lo saca al momento, y nadie cierra el de otra persona", opts, async () => {
  const [mine, phone] = [await enter(), await enter(APP)];
  const { devices } = (await api("GET", "/api/devices", { token: mine.token })).json;
  assert.equal(devices.filter((d) => d.current).length, 1);
  const target = devices.find((d) => d.app === "goeats" && String(d.id) === phone.refreshToken.split(".")[0]);
  assert.equal(target.label, APP.label);
  assert.doesNotMatch(JSON.stringify(devices), /hash|stamp|pushToken/i);

  const other = await newCustomer("dev2");
  assert.equal((await api("DELETE", `/api/devices/${target.id}`, { token: other.token })).status, 404);
  assert.ok(await works(phone.token));
  assert.equal((await api("DELETE", `/api/devices/${target.id}`, { token: mine.token })).status, 200);
  assert.equal(await works(phone.token), false);
  assert.equal((await refresh(phone.refreshToken)).status, 401);
  assert.ok(await works(mine.token));
});

test("salir cierra solo ese aparato", opts, async () => {
  const [a, b] = [await enter(APP), await enter(APP)];
  assert.equal((await api("POST", "/api/auth/logout", { token: a.token })).status, 200);
  assert.equal(await works(a.token), false);
  assert.equal((await refresh(a.refreshToken)).status, 401);
  assert.ok(await works(b.token));
});

test("cambiar la contraseña cierra los demás aparatos y este sigue", opts, async () => {
  const [mine, other] = [await enter(APP), await enter(APP)];
  const password = "OtraClave.5678";
  const res = await api("PUT", "/api/auth/profile", { token: mine.token, body: { password, currentPassword: TEST_PASSWORD } });
  assert.equal(res.status, 200, res.text);
  assert.ok(await works(res.json.token));
  assert.equal(await works(other.token), false);
  assert.equal((await refresh(other.refreshToken)).status, 401);
  assert.equal((await refresh(mine.refreshToken)).status, 200, "este aparato no tiene que volver a entrar");
  const { devices } = (await api("GET", "/api/devices", { token: res.json.token })).json;
  assert.equal(devices.length, 1);
  await login(username, password);
});
