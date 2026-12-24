// When a kitchen ticket may still come out on its own (24 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { jobState } from "../../src/modules/printing/printQueue";

const now = new Date("2026-12-24T20:00:00Z");
const ago = (s: number) => new Date(now.getTime() - s * 1000);

test("una comanda reciente espera su turno", () => assert.equal(jobState({ status: "WAITING", createdAt: ago(20), sentAt: null }, now), "WAITING"));
test("tras 30 minutos no sale sola: la impresora pudo estar apagada toda la noche", () => {
  assert.equal(jobState({ status: "WAITING", createdAt: ago(29 * 60), sentAt: null }, now), "WAITING");
  assert.equal(jobState({ status: "WAITING", createdAt: ago(31 * 60), sentAt: null }, now), "OLD");
});
test("si se mandó y nadie confirmó en un minuto, se repite marcada", () => {
  assert.equal(jobState({ status: "SENT", createdAt: ago(50), sentAt: ago(30) }, now), "SENDING");
  assert.equal(jobState({ status: "SENT", createdAt: ago(90), sentAt: ago(61) }, now), "UNANSWERED");
});
