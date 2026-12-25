// Invoices against a fake SRI on this computer (spec 22 Dec 2026, section 6). Never the real one.
// The API must be started with SRI_TEST_URL=http://127.0.0.1:PORT and this file needs TEST_SRI_PORT=PORT
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import forge from "node-forge";
import { api, configError, newCustomer, ownerSession, SLUG, testCedula } from "./helpers.mjs";

const PORT = Number(process.env.TEST_SRI_PORT);
const opts = { skip: configError || (PORT ? false : "Falta TEST_SRI_PORT.") };
const PHOTO = "data:image/png;base64,iVBORw0KGgo=";
const P12_PASSWORD = "solo-pruebas";

let owner;
let customer;
let variantId;
let freeVariantId;
let ruc;
let server;
let names = 0;

// ---- fake SRI: keeps what it received and answers what each test asks
const received = new Map();
const sri = { reception: "RECIBIDA", authorization: "AUTORIZADO", receptions: 0, keys: [] };
const tag = (xml, name) => xml.match(new RegExp(`<${name}>([^<]*)</${name}>`))?.[1];
const tags = (xml, name) => [...xml.matchAll(new RegExp(`<${name}>([^<]*)</${name}>`, "g"))].map((m) => m[1]);
const message = (id, text) => `<mensajes><mensaje><identificador>${id}</identificador><mensaje>${text}</mensaje><tipo>ERROR</tipo></mensaje></mensajes>`;
const envelope = (body) => `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>${body}</soap:Body></soap:Envelope>`;

function answer(url, body) {
  if (url.includes("Recepcion")) {
    sri.receptions++;
    if (sri.reception === "CAIDO") return null;
    const xml = Buffer.from(tag(body, "xml"), "base64").toString("utf8");
    const key = tag(xml, "claveAcceso");
    sri.keys.push(key);
    let state = "RECIBIDA";
    let messages = "";
    if (sri.reception === "DEVUELTA") {
      state = "DEVUELTA";
      messages = message(35, "ARCHIVO NO CUMPLE ESTRUCTURA XML");
    } else if (received.has(key)) {
      state = "DEVUELTA";
      messages = message(43, "CLAVE ACCESO REGISTRADA");
    } else received.set(key, xml);
    // Received, but the answer never arrives
    if (sri.reception === "RECIBIDA_SIN_RESPUESTA") return null;
    return envelope(`<ns2:validarComprobanteResponse xmlns:ns2="http://ec.gob.sri.ws.recepcion"><RespuestaRecepcionComprobante><estado>${state}</estado><comprobantes><comprobante>${messages}</comprobante></comprobantes></RespuestaRecepcionComprobante></ns2:validarComprobanteResponse>`);
  }
  const key = tag(body, "claveAccesoComprobante");
  const xml = received.get(key);
  const list = !xml || sri.authorization === "SIN_DATOS" ? "" : `<autorizacion><estado>${sri.authorization}</estado><numeroAutorizacion>${key}</numeroAutorizacion><fechaAutorizacion>2026-12-22T10:00:00-05:00</fechaAutorizacion><comprobante><![CDATA[${xml}]]></comprobante>${sri.authorization === "NO AUTORIZADO" ? message(39, "FIRMA INVALIDA") : ""}</autorizacion>`;
  return envelope(`<ns2:autorizacionComprobanteResponse xmlns:ns2="http://ec.gob.sri.ws.autorizacion"><RespuestaAutorizacionComprobante><claveAccesoConsultada>${key}</claveAccesoConsultada><autorizaciones>${list}</autorizaciones></RespuestaAutorizacionComprobante></ns2:autorizacionComprobanteResponse>`);
}

function makeP12(days, password = P12_PASSWORD) {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "01";
  cert.validity.notBefore = new Date(Date.now() - 400 * 86400000);
  cert.validity.notAfter = new Date(Date.now() + days * 86400000);
  const name = [{ name: "commonName", value: "FIRMA DE PRUEBA" }, { name: "organizationName", value: "SOLO PRUEBAS" }, { name: "countryName", value: "EC" }];
  cert.setSubject(name);
  cert.setIssuer(name);
  cert.setExtensions([{ name: "keyUsage", digitalSignature: true, nonRepudiation: true }]);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], password, { algorithm: "3des" });
  return Buffer.from(forge.asn1.toDer(asn1).getBytes(), "binary").toString("base64");
}

// ---- helpers
const ok = (res, status = 200) => {
  assert.equal(res.status, status, res.text.slice(0, 300));
  return res.json;
};
const mine = (method, path, body) => api(method, `/api${path}`, { token: owner.token, body });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const getSale = async (id) => ok(await mine("GET", `/sales/${id}`)).sale;
const invoice = (id, body = {}) => mine("POST", `/sales/${id}/invoice`, body);

async function waitFor(saleId, state) {
  for (let i = 0; i < 60; i++) {
    const { invoice } = await getSale(saleId);
    if (invoice?.estado === state) return invoice;
    await sleep(250);
  }
  assert.fail(`La factura de la venta ${saleId} no llegó a ${state}: ${(await getSale(saleId)).invoice?.estado}`);
}

async function charge(items, extra = {}) {
  const { order } = ok(await mine("POST", "/orders", { type: "TAKEOUT", customerName: `Factura ${++names}`, items }), 201);
  ok(await mine("PUT", `/orders/${order.id}/status`, { status: "READY" }));
  const total = Math.round((order.total - (extra.discount || 0)) * 100) / 100;
  return mine("POST", "/sales", { orderId: order.id, docTypeId: 1, paymentCash: total, ...extra });
}
const sell = async (quantity = 1, extra) => ok(await charge([{ variantId, quantity }], extra), 201).sale;

const issuerBody = () => ({
  ruc,
  razonSocial: "Local de Prueba S.A.",
  nombreEmpresa: "Sabor & Más",
  direccion: "Calle de prueba 123",
  email: "facturas@example.test",
  celular: "0991112233",
  establecimiento: "001",
  puntoEmision: "001",
  regimen: "REGIMEN GENERAL",
  obligadoContabilidad: false,
  startSecuencial: "50",
});

before(async () => {
  if (opts.skip) return;
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      const xml = answer(req.url, body);
      if (xml === null) return req.socket.destroy();
      res.end(xml);
    });
  });
  await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve));
  [owner, customer] = await Promise.all([ownerSession(), newCustomer("factura")]);
  const [category] = ok(await mine("GET", "/menu/categories")).categories;
  const { menuItem } = ok(await mine("POST", "/menu/items", { name: "Seco & arroz", categoryId: category.id }), 201);
  variantId = ok(await mine("POST", "/menu/variants", { name: "Plato", price: 15.8, menuItemId: menuItem.id }), 201).variant.id;
  freeVariantId = ok(await mine("POST", "/menu/variants", { name: "Porción", price: 3.33, menuItemId: menuItem.id }), 201).variant.id;
  if (!ok(await mine("GET", "/cash/sessions/active")).session) {
    const { register } = ok(await mine("POST", "/cash/registers", { name: "Caja de facturas" }), 201);
    ok(await mine("POST", "/cash/sessions/open", { cashRegisterId: register.id, openAmount: 0 }), 201);
  }
  ruc = ok(await mine("GET", "/billing/issuer")).issuer?.ruc ?? `${testCedula()}001`;
});
after(() => server?.close());

test("solo el dueño ve y cambia los datos de facturación, y se validan", opts, async () => {
  assert.equal((await api("GET", "/api/billing/issuer", { token: customer.token })).status, 403);
  assert.equal((await mine("PUT", "/billing/issuer", { ...issuerBody(), ruc: "1234567890123" })).status, 400);
  assert.equal((await mine("PUT", "/billing/issuer", { ...issuerBody(), establecimiento: "1" })).status, 400);
  const { issuer } = ok(await mine("PUT", "/billing/issuer", issuerBody()));
  assert.equal(issuer.ruc, ruc);
  assert.equal(issuer.ambiente, 1);
  ok(await mine("DELETE", "/billing/issuer/signature"));
});

test("sin firma la factura espera, y sale sola al subirla", opts, async () => {
  const sale = await sell(1, { fiscalEmit: true });
  const waiting = await waitFor(sale.id, "SIN_FIRMA");
  assert.equal((await mine("PUT", "/billing/issuer/signature", { file: makeP12(100), password: "otra" })).status, 400);
  assert.equal((await mine("PUT", "/billing/issuer/signature", { file: makeP12(-1), password: P12_PASSWORD })).status, 400);
  assert.equal((await mine("PUT", "/billing/issuer/signature", { file: Buffer.from("no es una firma").toString("base64"), password: "x" })).status, 400);

  const saved = await mine("PUT", "/billing/issuer/signature", { file: makeP12(100), password: P12_PASSWORD });
  const { issuer } = ok(saved);
  assert.equal(issuer.hasSignature, true);
  assert.ok(new Date(issuer.firmaVence) > new Date());
  for (const res of [saved, await mine("GET", "/billing/issuer"), await mine("GET", `/restaurants/${owner.user.restaurantId}`)]) {
    assert.ok(!/firmaElectronica|codigoSri|solo-pruebas/.test(res.text));
  }
  const done = await waitFor(sale.id, "AUTORIZADA");
  assert.deepEqual([done.id, done.secuencial, done.claveAcceso], [waiting.id, waiting.secuencial, waiting.claveAcceso]);
});

test("15,80 cobrados generan un XML de 15,80 con su PDF", opts, async () => {
  const sale = await sell(1, { fiscalEmit: true });
  assert.equal(sale.total, 15.8);
  const done = await waitFor(sale.id, "AUTORIZADA");
  const xml = received.get(done.claveAcceso);
  assert.deepEqual(["totalSinImpuestos", "importeTotal", "totalDescuento", "secuencial", "ambiente"].map((t) => tag(xml, t)), ["13.74", "15.80", "0.00", done.secuencial, "1"]);
  assert.ok(xml.includes("Seco &amp; arroz"));
  assert.ok(xml.includes("<ds:Signature"));
  assert.notEqual(done.claveAcceso.slice(39, 47), "12345678");
  assert.ok(Number(done.secuencial) >= 50);
  const pdf = await api("GET", `/api/sales/invoices/${done.id}/pdf`, { token: owner.token });
  assert.ok(pdf.status === 200 && pdf.text.startsWith("%PDF"));
});

test("con descuento, varias líneas y pago dividido también suma lo cobrado", opts, async () => {
  const total = 15.8 * 2 + 3.33 * 3 - 1.25;
  const res = await charge([{ variantId, quantity: 2 }, { variantId: freeVariantId, quantity: 3 }], { fiscalEmit: true, discount: 1.25, discountReason: "Prueba de descuento", paymentCash: 10, paymentCard: Math.round((total - 10) * 100) / 100 });
  const { sale } = ok(res, 201);
  const xml = received.get((await waitFor(sale.id, "AUTORIZADA")).claveAcceso);
  const cents = (value) => Math.round(Number(value) * 100);
  assert.equal(cents(tag(xml, "importeTotal")), cents(total));
  assert.equal(tags(xml, "precioTotalSinImpuesto").reduce((s, v) => s + cents(v), 0), cents(tag(xml, "totalSinImpuestos")));
  assert.ok(cents(tag(xml, "totalDescuento")) > 0);
  const payments = [...xml.matchAll(/<pago>\s*<formaPago>(\d+)<\/formaPago>\s*<total>([\d.]+)<\/total>/g)].map((m) => [m[1], cents(m[2])]);
  assert.deepEqual(payments, [["01", 1000], ["20", cents(total) - 1000]]);
});

test("con el SRI caído se cobra igual, y al volver sale con el mismo número y clave", opts, async () => {
  sri.reception = "CAIDO";
  const sale = await sell(1, { fiscalEmit: true });
  let pending;
  for (let i = 0; i < 40 && !pending?.intentos; i++) {
    await sleep(250);
    pending = (await getSale(sale.id)).invoice;
  }
  assert.deepEqual([pending.estado, pending.intentos], ["PENDIENTE", 1]);
  const wait = new Date(pending.proximoIntento) - Date.now();
  assert.ok(wait > 30000 && wait <= 60000, `espera ${wait}`);
  sri.reception = "RECIBIDA";
  ok(await invoice(sale.id));
  const done = await waitFor(sale.id, "AUTORIZADA");
  assert.deepEqual([done.id, done.secuencial, done.claveAcceso], [pending.id, pending.secuencial, pending.claveAcceso]);
  assert.equal((await invoice(sale.id)).status, 409);
});

test("si el SRI la recibió y no llegó la respuesta, solo se consulta", opts, async () => {
  sri.reception = "RECIBIDA_SIN_RESPUESTA";
  sri.authorization = "SIN_DATOS";
  const sale = await sell(1, { fiscalEmit: true });
  for (let i = 0; i < 40 && !(await getSale(sale.id)).invoice?.intentos; i++) await sleep(250);
  sri.reception = "RECIBIDA";
  ok(await invoice(sale.id));
  const waiting = await waitFor(sale.id, "EN_PROCESO");
  const sent = sri.receptions;
  sri.authorization = "AUTORIZADO";
  ok(await invoice(sale.id));
  const done = await waitFor(sale.id, "AUTORIZADA");
  assert.equal(done.claveAcceso, waiting.claveAcceso);
  assert.equal(sri.receptions, sent);
});

test("devuelta y rechazada muestran el motivo y se reintentan con el mismo número", opts, async () => {
  sri.reception = "DEVUELTA";
  const sale = await sell(1, { fiscalEmit: true });
  const returned = await waitFor(sale.id, "DEVUELTA");
  assert.match(returned.observaciones, /ESTRUCTURA XML/);
  assert.equal(returned.proximoIntento, null);
  sri.reception = "RECIBIDA";
  sri.authorization = "NO AUTORIZADO";
  ok(await invoice(sale.id));
  const rejected = await waitFor(sale.id, "RECHAZADA");
  assert.match(rejected.observaciones, /FIRMA INVALIDA/);
  received.delete(rejected.claveAcceso);
  sri.authorization = "AUTORIZADO";
  ok(await invoice(sale.id));
  const done = await waitFor(sale.id, "AUTORIZADA");
  assert.deepEqual([done.id, done.claveAcceso, done.observaciones], [returned.id, returned.claveAcceso, null]);
});

test("facturas pedidas a la vez reciben números seguidos y distintos", opts, async () => {
  const sales = [];
  for (let i = 0; i < 6; i++) sales.push(await sell(1));
  // Each one is asked for several times at the same time
  const answers = await Promise.all(sales.flatMap((s) => [s, s, s]).map((s) => invoice(s.id)));
  answers.forEach((res) => assert.ok(res.status === 200 || res.status === 409, res.text));
  const done = await Promise.all(sales.map((s) => waitFor(s.id, "AUTORIZADA")));
  const numbers = done.map((i) => Number(i.secuencial)).sort((a, b) => a - b);
  assert.deepEqual(numbers, [0, 1, 2, 3, 4, 5].map((i) => numbers[0] + i));
  // Only these: the queue may be sending an older one at the same time
  for (const { claveAcceso } of done) assert.equal(sri.keys.filter((key) => key === claveAcceso).length, 1, "cada factura se envía una sola vez");
});

test("una venta de la app se factura a nombre del cliente", opts, async () => {
  const body = { type: "TAKEOUT", customerName: "App", paymentMethod: "TRANSFER", deliveryPhone: "0991112233", paymentReceipt: PHOTO, items: [{ variantId, quantity: 1 }] };
  const { order } = ok(await api("POST", `/api/restaurants/public/catalog/${SLUG}/order`, { token: customer.token, body }), 201);
  ok(await mine("PUT", `/orders/${order.id}/status`, { status: "PREPARING", paymentStatus: "APPROVED" }));
  for (const status of ["READY", "DELIVERED"]) ok(await mine("PUT", `/orders/${order.id}/status`, { status }));
  const row = ok(await mine("GET", "/sales/history")).sales.find((s) => s.orderId === order.id);
  assert.equal(row.invoice, null);
  ok(await invoice(row.id));
  const done = await waitFor(row.id, "AUTORIZADA");
  assert.equal(tag(received.get(done.claveAcceso), "tipoIdentificacionComprador"), "05");
  assert.equal((await getSale(row.id)).docType.code, "01");
});

test("más de 50 dólares a consumidor final pide el cliente antes de cobrar", opts, async () => {
  const res = await charge([{ variantId, quantity: 4 }], { fiscalEmit: true });
  assert.equal(res.status, 400);
  assert.match(res.json.message, /consumidor final/i);
  const sale = await sell(4);
  assert.equal((await invoice(sale.id)).status, 400);
  const cedula = testCedula();
  assert.equal((await invoice(sale.id, { identification: cedula })).status, 404);
  ok(await mine("POST", "/clients", { name: "Comprador de Prueba", typeId: "05", identification: cedula, address: "S/N", phone: "0991112233", email: "comprador@example.test" }), 201);
  ok(await invoice(sale.id, { identification: cedula }));
  const done = await waitFor(sale.id, "AUTORIZADA");
  assert.equal(tag(received.get(done.claveAcceso), "identificacionComprador"), cedula);
});

test("el RUC no cambia cuando ya hay facturas autorizadas", opts, async () => {
  assert.equal((await mine("PUT", "/billing/issuer", { ...issuerBody(), ruc: `${testCedula()}001` })).status, 409);
});
