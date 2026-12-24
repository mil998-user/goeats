import assert from "node:assert/strict";
import { test } from "node:test";
import { billingIdentity, hasIdentity, readIdentity } from "../../src/utils/identity";

const CEDULA = "1710034065";
const read = (body: Record<string, unknown>) => readIdentity(body);

test("la cuenta se crea con cédula de 10 números; el RUC no sirve", () => {
  assert.deepEqual(read({ cedula: "171003406-5" }), { identity: { cedula: CEDULA, passport: null } });
  assert.match((read({ cedula: `${CEDULA}001` }) as { error: string }).error, /10 números/);
  for (const cedula of ["1710034066", "123", "", undefined]) assert.ok("error" in read({ cedula }));
});

test("el pasaporte lleva su país y se escribe siempre igual", () => {
  const same = { identity: { cedula: null, passport: "CO:AB123456" } };
  assert.deepEqual(read({ passport: "ab 123-456", passportCountry: "co" }), same);
  assert.deepEqual(read({ passport: "AB123456", passportCountry: "CO" }), same);
  assert.match((read({ passport: "AB123456", passportCountry: "EC" }) as { error: string }).error, /cédula/);
  for (const body of [{ passport: "AB123456" }, { passport: "AB123456", passportCountry: "ZZ" }, { passport: "COLOMBIA", passportCountry: "CO" }, { passport: "A1", passportCountry: "CO" }]) assert.ok("error" in read(body));
});

test("una cuenta antigua con RUC o sin nada todavía debe completarse", () => {
  assert.equal(hasIdentity({ cedula: `${CEDULA}001`, passport: null }), false);
  assert.equal(hasIdentity({ cedula: null, passport: null }), false);
  assert.equal(hasIdentity({ cedula: null, passport: "CO:AB123456" }), true);
});

test("la factura usa el RUC, si no la cédula y si no el pasaporte", () => {
  assert.deepEqual(billingIdentity({ cedula: CEDULA, billingRuc: `${CEDULA}001` }), { typeId: "04", identification: `${CEDULA}001` });
  assert.deepEqual(billingIdentity({ cedula: `${CEDULA}001` }), { typeId: "04", identification: `${CEDULA}001` });
  assert.deepEqual(billingIdentity({ cedula: CEDULA }), { typeId: "05", identification: CEDULA });
  assert.deepEqual(billingIdentity({ passport: "CO:AB123456" }), { typeId: "06", identification: "AB123456" });
  assert.equal(billingIdentity({}), null);
});
