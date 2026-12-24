import assert from "node:assert/strict";
import { test } from "node:test";
import { createKeeper } from "../src/platform/keeper.ts";
import { careSteps, isOlder, pathFromLink, ringsNow, roleProblem } from "../src/platform/rules.ts";

const HOUR = 3600_000;
const pass = (hours, n = 0) => `h.${Buffer.from(JSON.stringify({ exp: Math.floor((Date.now() + hours * HOUR) / 1000), n })).toString("base64url")}.s`;
// A phone with its safe and a server that answers what the test says
function phone(saved, answer) {
  const safe = { key: saved };
  let calls = 0;
  const keeper = createKeeper({
    read: async () => safe.key,
    write: async (key) => { safe.key = key; },
    clear: async () => { safe.key = null; },
    renew: async (key) => { calls++; await new Promise((r) => setTimeout(r, 5)); return answer(key, calls); },
  });
  return { safe, keeper, calls: () => calls };
}

test("al abrir la app con la llave guardada, entra sin pedir la clave y guarda la llave nueva", async () => {
  const p = phone("1.vieja", () => ({ token: pass(8), refreshToken: "1.nueva" }));
  assert.equal(await p.keeper.start(), "in");
  assert.ok(p.keeper.token());
  assert.equal(p.safe.key, "1.nueva");
});
test("sin llave no hay sesión; si el servidor la rechaza, se borra", async () => {
  assert.equal(await phone(null, () => null).keeper.start(), "out");
  const p = phone("1.vieja", () => null);
  assert.equal(await p.keeper.start(), "out");
  assert.equal(p.safe.key, null);
});
test("sin internet no se pierde la sesión: se vuelve a intentar", async () => {
  let online = false;
  const p = phone("1.vieja", () => { if (!online) throw new Error("sin señal"); return { token: pass(8), refreshToken: "1.nueva" }; });
  assert.equal(await p.keeper.start(), "offline");
  assert.equal(p.safe.key, "1.vieja");
  online = true;
  assert.equal(await p.keeper.start(), "in");
});
test("muchos pedidos a la vez renuevan una sola vez", async () => {
  const p = phone("1.a", (_key, n) => ({ token: pass(8, n), refreshToken: `1.${n}` }));
  await p.keeper.save(pass(0.001), "1.a");
  const tokens = await Promise.all([p.keeper.fresh(), p.keeper.fresh(), p.keeper.fresh()]);
  assert.equal(p.calls(), 1);
  assert.equal(new Set(tokens).size, 1);
  assert.equal(await p.keeper.renewIf(pass(0.001)), "in", "otro ya la renovó");
  assert.equal(p.calls(), 1);
});
test("si la persona sale mientras se renueva, no vuelve a quedar dentro", async () => {
  const p = phone("1.a", () => ({ token: pass(8), refreshToken: "1.b" }));
  const starting = p.keeper.start();
  await new Promise((r) => setTimeout(r, 1));
  await p.keeper.drop();
  assert.equal(await starting, "out");
  assert.equal(p.keeper.token(), null);
  assert.equal(p.safe.key, null);
});
test("si el teléfono no deja leer la llave, pide entrar en vez de quedarse colgado", async () => {
  const keeper = createKeeper({ read: async () => { throw new Error("cifrado dañado"); }, write: async () => {}, clear: async () => {}, renew: async () => null });
  assert.equal(await keeper.start(), "out");
});

test("compara versiones por número, no por letras", () => {
  assert.equal(isOlder("1.9.0", "1.10.0"), true);
  assert.equal(isOlder("1.10.0", "1.9.9"), false);
  assert.equal(isOlder("2.0.0", "2.0.0"), false);
});
test("cada quien en su app", () => {
  assert.equal(roleProblem("goeats", "CUSTOMER"), null);
  for (const role of ["MOTORIZADO", "RESTAURANT_OWNER"]) assert.equal(roleProblem("goeats", role), null, "también piden comida");
  for (const role of ["CAJERO", "MOZO", "PRODUCCION"]) assert.equal(roleProblem("goeats", role), "socios");
  assert.equal(roleProblem("socios", "CUSTOMER"), "goeats");
  assert.equal(roleProblem("socios", "RESTAURANT_OWNER"), null);
  assert.equal(roleProblem("socios", "SUPER_ADMIN"), "web");
});
test("un enlace solo abre páginas propias de GoEats", () => {
  const web = "https://goeats.example";
  assert.equal(pathFromLink(`${web}/r/el-artesanal?tableId=3&k=ab`, web), "/r/el-artesanal?tableId=3&k=ab");
  assert.equal(pathFromLink(`${web}/customer/dashboard?tab=orders`, web), "/customer/dashboard?tab=orders");
  assert.equal(pathFromLink("https://goeats.example.otra.com/r/x", web), null);
  assert.equal(pathFromLink(`${web}/admin/restaurants`, web), null);
  assert.equal(pathFromLink("javascript:alert(1)", web), null);
});
test("el pedido nuevo suena 20 segundos al llegar y en los minutos 1, 3 y 5", () => {
  const seconds = [0, 19, 20, 59, 60, 79, 80, 120, 180, 199, 200, 300, 319, 320, 900];
  assert.deepEqual(seconds.filter((s) => ringsNow(s * 1000)), [0, 19, 60, 79, 180, 199, 300, 319]);
});
test("cada marca tiene sus pasos para que la batería no calle los avisos", () => {
  assert.match(careSteps("Xiaomi").join(" "), /Inicio automático/);
  assert.match(careSteps("samsung").join(" "), /suspensión/);
  assert.match(careSteps("HUAWEI").join(" "), /Inicio de aplicaciones/);
  assert.ok(careSteps("").length > 0);
});
