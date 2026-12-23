// Password recovery by e-mail, with a fake mailbox on this machine (nothing leaves it).
// Start the API with SMTP_HOST=127.0.0.1 SMTP_PORT=PORT SMTP_SECURE=false and run with TEST_SMTP_PORT=PORT.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { adminSession, api, configError, login, ownerSession, TEST_PASSWORD } from "./helpers.mjs";

const PORT = Number(process.env.TEST_SMTP_PORT || 0);
const opts = { skip: configError || (!PORT && "Falta TEST_SMTP_PORT (buzón de prueba).") };
const NEW_PASSWORD = "Nueva.5678";
const mails = [];
let server;
let owner;

const decode = (raw) =>
  Buffer.from(raw.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16))), "latin1").toString("utf8");

before(async () => {
  if (opts.skip) return;
  server = net.createServer((socket) => {
    let data = null;
    let pending = "";
    socket.on("error", () => {});
    socket.write("220 buzon\r\n");
    socket.on("data", (chunk) => {
      pending += chunk.toString("latin1");
      let end;
      while ((end = pending.indexOf("\r\n")) >= 0) {
        const line = pending.slice(0, end);
        pending = pending.slice(end + 2);
        if (data) {
          if (line !== ".") {
            data.push(line.replace(/^\.\./, ".")); // SMTP doubles a leading dot
            continue;
          }
          const raw = data.join("\r\n");
          mails.push({ to: /^To: (.+)$/m.exec(raw)?.[1].trim(), body: decode(raw) });
          data = null;
          socket.write("250 ok\r\n");
        } else if (/^DATA/i.test(line)) {
          data = [];
          socket.write("354 ok\r\n");
        } else if (/^QUIT/i.test(line)) socket.end("221 ok\r\n");
        else socket.write("250 ok\r\n");
      }
    });
  });
  await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve));
  owner = await ownerSession();
});
after(() => server?.close());

// Staff accounts don't use up the hourly limit of sign ups, which the other test files need
async function newStaff(tag) {
  const username = `t${tag}${Date.now()}`;
  const body = { username, name: `Persona ${tag}`, email: `${username}@example.test`, password: TEST_PASSWORD, role: "MOZO" };
  const made = await api("POST", "/api/auth/register-staff", { token: owner.token, body });
  assert.equal(made.status, 201, made.text);
  return login(username, TEST_PASSWORD);
}

const forgot = (account) => api("POST", "/api/auth/forgot-password", { body: { account } });
const reset = (token, password = NEW_PASSWORD) => api("POST", "/api/auth/reset-password", { body: { token, password } });
const check = (token) => api("POST", "/api/auth/reset-password/check", { body: { token } });
const canLogin = (username, password) => login(username, password).then(() => true, () => false);
const linksTo = (email) => mails.filter((m) => m.to === email).flatMap((m) => /\/nueva-contrasena#([\w.-]+)/.exec(m.body)?.[1] ?? []);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function linkFor(email, count = 1) {
  for (let i = 0; i < 50; i++) {
    if (linksTo(email).length >= count) return linksTo(email)[count - 1];
    await wait(100);
  }
  throw new Error("No llegó el correo con el enlace");
}

test("con el enlace se pone una contraseña nueva una sola vez y se cierran las otras sesiones", opts, async () => {
  const { user, token: session } = await newStaff("rec");
  const email = `${user.username}@example.test`;
  assert.equal((await forgot(user.username)).status, 200);
  const link = await linkFor(email);
  assert.equal(await canLogin(user.username, TEST_PASSWORD), true, "pedir el enlace no cambia nada");

  const checked = await check(link);
  assert.equal(checked.status, 200);
  assert.equal(checked.json.username, user.username);

  assert.equal((await reset(link, "corta1")).status, 400);
  assert.equal((await reset(link, "sinnumeros")).status, 400);
  const done = await reset(link);
  assert.equal(done.status, 200);
  assert.equal(done.json.username, user.username);

  assert.equal(await canLogin(user.username, TEST_PASSWORD), false);
  assert.equal(await canLogin(user.username, NEW_PASSWORD), true);
  assert.equal((await api("GET", "/api/auth/profile", { token: session })).status, 401);
  assert.equal((await reset(link, "Otra.91011")).status, 400);
  assert.equal((await check(link)).status, 400);
});

test("dos usos a la vez del mismo enlace: solo uno vale", opts, async () => {
  const { user } = await newStaff("recdos");
  await forgot(user.username);
  const link = await linkFor(`${user.username}@example.test`);
  const results = await Promise.all([reset(link, "Primera.123"), reset(link, "Segunda.123")]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
});

test("se responde igual exista o no la cuenta, y también se puede pedir con el correo", opts, async () => {
  const { user } = await newStaff("recmail");
  const email = `${user.username}@example.test`;
  const real = await forgot(` ${email.toUpperCase()} `);
  const missing = await forgot("nadie.con.este.correo@example.test");
  assert.equal(real.status, 200);
  assert.deepEqual(missing.json, real.json);
  assert.equal(missing.status, real.status);
  await linkFor(email);
  for (const bad of [undefined, "", "   ", 5, {}, { contains: "a" }]) assert.equal((await forgot(bad)).status, 400);
});

test("una cuenta desactivada no recibe enlace ni puede usar el que ya tenía", opts, async () => {
  const { user } = await newStaff("reccerrada");
  const email = `${user.username}@example.test`;
  await forgot(user.username);
  const link = await linkFor(email);
  assert.equal((await api("PUT", `/api/auth/staff/${user.id}`, { token: owner.token, body: { isActive: false } })).status, 200);
  assert.equal((await reset(link)).status, 400);
  assert.equal((await forgot(user.username)).status, 200);
  await wait(800);
  assert.equal(linksTo(email).length, 1);
});

test("si varias cuentas usan el mismo correo, llega un enlace para cada una con su usuario", opts, async () => {
  const tag = Date.now();
  const email = `equipo${tag}@example.test`;
  for (const name of ["uno", "dos"]) {
    const made = await api("POST", "/api/auth/register-staff", {
      token: owner.token,
      body: { username: `rec${name}${tag}`, name: `Mesero ${name}`, email: `${name}${email}`, password: TEST_PASSWORD, role: "MOZO" },
    });
    assert.equal(made.status, 201, made.text);
    const changed = await api("PUT", `/api/auth/staff/${made.json.user.id}`, { token: owner.token, body: { email } });
    assert.equal(changed.status, 200, changed.text);
  }
  await forgot(email);
  await linkFor(email, 2);
  const names = await Promise.all(linksTo(email).map(async (link) => (await check(link)).json.username));
  assert.deepEqual(names.sort(), [`recdos${tag}`, `recuno${tag}`]);
});

test("a una misma cuenta no se le llena el correo", opts, async () => {
  const { user } = await newStaff("recspam");
  for (let i = 0; i < 5; i++) assert.equal((await forgot(user.username)).status, 200);
  await linkFor(`${user.username}@example.test`, 3);
  await wait(800);
  assert.equal(linksTo(`${user.username}@example.test`).length, 3);
});

test("el enlace secreto no queda a la vista del administrador, ni se reenvía vencido", opts, async () => {
  const { user } = await newStaff("reclog");
  const email = `${user.username}@example.test`;
  await forgot(user.username);
  const link = await linkFor(email);
  await wait(300);
  const admin = await adminSession();
  const logs = await api("GET", `/api/notifications/logs?search=${encodeURIComponent(email)}`, { token: admin.token });
  assert.equal(logs.status, 200);
  const entry = logs.json.logs.find((l) => l.type.includes("PASSWORD_RESET"));
  assert.ok(entry, "el envío sí queda registrado");
  assert.equal(entry.status, "SENT");
  assert.equal(logs.text.includes(link), false);
  assert.equal(logs.text.includes(link.split(".")[2]), false);
  const retry = await api("POST", `/api/notifications/retry/${entry.id}`, { token: admin.token });
  assert.equal(retry.json.success, false);
  assert.equal(mails.filter((m) => m.to === email && /contrase/i.test(m.body)).length, 1);
});
