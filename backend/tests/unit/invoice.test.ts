import { test } from "node:test";
import assert from "node:assert/strict";
import { getInvoiceAmounts } from "../../src/services/sri/invoiceLines";
import { generateClaveAcceso, getMod11Dv } from "../../src/services/sri/sri-utils";
import { getAccessKeyBars } from "../../src/services/sri/barcode";
import forge from "node-forge";
import { readSignature, signXml } from "../../src/services/sri/sri-signer";
import { getRetryDelayMinutes } from "../../src/modules/billing/retryDelay";

const cents = (n: number) => Math.round(n * 100);
const sum = (values: number[]) => values.reduce((a, b) => a + cents(b), 0);

// What the SRI checks: every line and the totals agree with each other
function assertConsistent(input: Parameters<typeof getInvoiceAmounts>[0]) {
  const invoice = getInvoiceAmounts(input);
  assert.ok(invoice);
  assert.equal(cents(invoice.base) + cents(invoice.tax), cents(input.total));
  assert.equal(sum(invoice.lines.map((l) => l.base)), cents(invoice.base));
  assert.equal(sum(invoice.lines.map((l) => l.tax)), cents(invoice.tax));
  assert.equal(sum(invoice.lines.map((l) => l.discount)), cents(invoice.discount));
  invoice.lines.forEach((line, i) => {
    assert.ok(line.discount >= 0 && line.base >= 0);
    assert.equal(cents(line.unitPrice * input.items[i].quantity - line.discount), cents(line.base));
    assert.ok(Math.abs(line.base * (input.taxRate / 100) - line.tax) <= 0.011, `IVA de la línea ${i}`);
  });
  return invoice;
}

test("15,80 cobrados son una factura de 15,80", () => {
  const invoice = assertConsistent({ items: [{ price: 15.8, quantity: 1 }], discount: 0, total: 15.8, taxRate: 15 });
  assert.deepEqual([invoice.base, invoice.tax], [13.74, 2.06]);
});

test("varias líneas, descuento e IVA 0 suman siempre el total", () => {
  const items = [{ price: 3.33, quantity: 3 }, { price: 0.99, quantity: 7 }, { price: 12.5, quantity: 1 }, { price: 0.05, quantity: 1 }];
  const gross = 9.99 + 6.93 + 12.5 + 0.05;
  for (const taxRate of [0, 5, 12, 15]) {
    for (const discount of [0, 0.01, 1, 7.77]) {
      assertConsistent({ items, discount, total: Math.round((gross - discount) * 100) / 100, taxRate });
    }
  }
});

test("sin descuento ninguna línea lleva descuento", () => {
  const invoice = assertConsistent({ items: [{ price: 1.11, quantity: 3 }, { price: 2.22, quantity: 3 }], discount: 0, total: 9.99, taxRate: 15 });
  assert.deepEqual(invoice.lines.map((l) => l.discount), [0, 0]);
});

test("si los platos no suman lo cobrado, no hay factura", () => {
  assert.equal(getInvoiceAmounts({ items: [{ price: 10, quantity: 1 }], discount: 0, total: 12, taxRate: 15 }), null);
  assert.equal(getInvoiceAmounts({ items: [{ price: 10, quantity: 1 }], discount: 10, total: 0, taxRate: 15 }), null);
});

test("la clave usa el día de Ecuador, el código dado y su dígito verificador", () => {
  const key = generateClaveAcceso({
    // 22 December at 20:00 in Ecuador, already the 23rd in UTC
    fecha: new Date("2026-12-23T01:00:00Z"),
    tipoComprobante: "01",
    ruc: "1790012345001",
    ambiente: 1,
    establecimiento: "001",
    puntoEmision: "002",
    secuencial: "000000123",
    codigoNumerico: "04030201",
  });
  assert.equal(key.length, 49);
  assert.equal(key.slice(0, 48), "221220260117900123450011" + "001002" + "000000123" + "04030201" + "1");
  assert.equal(key[48], String(getMod11Dv(key.slice(0, 48))));
});

test("los reintentos se espacian y terminan a las 24 horas", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 28].map(getRetryDelayMinutes), [1, 5, 15, 60, 60, 60]);
  assert.equal(getRetryDelayMinutes(29), null);
});

function makeCertificate(name: string, usage: object, signer?: { cert: forge.pki.Certificate; key: forge.pki.rsa.PrivateKey }) {
  const keys = forge.pki.rsa.generateKeyPair(1024);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "01";
  cert.validity.notBefore = new Date(Date.now() - 86400000);
  cert.validity.notAfter = new Date(Date.now() + 86400000 * (signer ? 10 : 100));
  const subject = [{ name: "commonName", value: name }, { name: "organizationName", value: "SOLO PRUEBAS" }];
  cert.setSubject(subject);
  cert.setIssuer(signer ? signer.cert.subject.attributes : subject);
  cert.setExtensions([{ name: "keyUsage", ...usage }]);
  cert.sign(signer?.key ?? keys.privateKey, forge.md.sha256.create());
  return { cert, key: keys.privateKey };
}

test("firma con el certificado del dueño aunque el archivo traiga primero el de la entidad", async () => {
  const entity = makeCertificate("ENTIDAD", { keyCertSign: true });
  const owner = makeCertificate("DUEÑO", { digitalSignature: true, nonRepudiation: true }, entity);
  const asn1 = forge.pkcs12.toPkcs12Asn1(owner.key, [entity.cert, owner.cert], "clave", { algorithm: "3des" });
  const signature = readSignature(forge.util.encode64(forge.asn1.toDer(asn1).getBytes()), "clave");
  // Certificates keep whole seconds
  assert.ok(Math.abs(signature.expiresAt.getTime() - owner.cert.validity.notAfter.getTime()) < 1000);

  const xml = await signXml('<factura id="comprobante" version="1.1.0"><a>1</a></factura>', signature.p12Base64, "clave");
  const der = xml.match(/<ds:X509Certificate>([^<]+)</)?.[1].replace(/\s/g, "") ?? "";
  const used = forge.pki.certificateFromAsn1(forge.asn1.fromDer(forge.util.decode64(der)));
  assert.equal(used.publicKey.n.toString(), owner.cert.publicKey.n.toString());
});

test("el código de barras de la clave es el mismo que hace otro programa", () => {
  // Widths of each bar and space, taken from the Code 128 of MuPDF for the same key
  const expected = "2112322231121122322212313212212221222312122141212122222122222122222122222312122122222213122221222122222122222122221223121411224111132214111412212132121141312232111411222331112";
  assert.equal(getAccessKeyBars("2212202601119000000000110010010000000767976168212").join(""), expected);
  assert.throws(() => getAccessKeyBars("123"));
});

test("un plato compartido entre tres se factura con su cantidad en decimales", () => {
  const quantity = 0.333; // $3.33 of a $10 dish
  const invoice = assertConsistent({ items: [{ price: 10, quantity }, { price: 2.5, quantity: 1 }], discount: 0, total: 5.83, taxRate: 15 });
  // As it is written in the XML
  assert.equal(cents(Number(quantity.toFixed(6)) * Number(invoice.lines[0].unitPrice.toFixed(6))), cents(invoice.lines[0].base));
});
