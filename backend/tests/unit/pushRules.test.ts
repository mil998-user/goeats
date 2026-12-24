import assert from "node:assert/strict";
import { test } from "node:test";
import { fitsApp, nextAttempt, readFcmAnswer, toFcm } from "../../src/modules/push/pushRules";

const NOW = new Date("2026-12-24T15:00:00Z");
const wait = (attempts: number) => { const at = nextAttempt(attempts, NOW); return at && (at.getTime() - NOW.getTime()) / 1000; };

test("reintenta a los 5, 15, 45 y 120 segundos, y luego se rinde", () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(wait), [5, 15, 45, 120, null]);
});
test("solo un aparato que ya no existe pierde su registro", () => {
  assert.equal(readFcmAnswer(200, {}), "sent");
  assert.equal(readFcmAnswer(404, { error: { details: [{ errorCode: "UNREGISTERED" }] } }), "dead-token");
  assert.equal(readFcmAnswer(400, { error: { details: [{ errorCode: "INVALID_ARGUMENT" }] } }), "failed");
  assert.equal(readFcmAnswer(429, {}), "retry");
  assert.equal(readFcmAnswer(503, {}), "retry");
  assert.equal(readFcmAnswer(401, {}), "retry");
  assert.equal(readFcmAnswer(403, { error: { details: [{ errorCode: "SENDER_ID_MISMATCH" }] } }), "dead-token");
  assert.equal(readFcmAnswer(403, {}), "failed");
});
const message = { id: 3, kind: "on-the-way", title: "Tu pedido va en camino", body: "Pedido #9", url: "/customer/dashboard?tab=orders", dedupeKey: "order:9:on-the-way:4", expiresAt: new Date(NOW.getTime() + 600000) };
test("cada sistema recibe el aviso a su manera, con prioridad y vencimiento", () => {
  const web = toFcm(message, { platform: "web", pushToken: "t" }, NOW) as any;
  assert.equal(web.notification, undefined, "en la web lo dibuja GoEats, una sola vez");
  assert.equal(web.data.url, message.url);
  assert.equal(web.data.id, "3");
  assert.deepEqual(web.webpush.headers, { TTL: "600", Urgency: "high" });
  const android = toFcm(message, { platform: "android", pushToken: "t" }, NOW) as any;
  assert.equal(android.android.priority, "HIGH");
  assert.equal(android.android.ttl, "600s");
  assert.equal(android.notification.title, message.title);
  const ios = toFcm(message, { platform: "ios", pushToken: "t" }, NOW) as any;
  assert.equal(ios.apns.headers["apns-priority"], "10");
  assert.equal(ios.apns.headers["apns-expiration"], String(message.expiresAt.getTime() / 1000));
});
test("en Android cada aviso va a su canal: urgentes, normales y recordatorios", () => {
  const channel = (kind: string) => (toFcm({ ...message, kind }, { platform: "android", pushToken: "t" }, NOW) as any).android.notification.channel_id;
  assert.deepEqual(["new-order", "cook", "serve", "offer"].map(channel), ["nuevos", "pedidos", "pedidos", "pedidos"]);
  assert.deepEqual(["accepted", "on-the-way", "reservation", "test"].map(channel), ["avisos", "avisos", "avisos", "avisos"]);
  assert.equal(channel("rate"), "recordatorios");
});
test("el pedido ya respondido reemplaza al aviso que sonaba, sin ruido", () => {
  const android = (kind: string, dedupeKey: string) => (toFcm({ ...message, kind, dedupeKey }, { platform: "android", pushToken: "t" }, NOW) as any).android.notification;
  const [ringing, answered] = [android("new-order", "order:9:new-order:1:4"), android("answered", "order:9:new-order:done:4")];
  assert.equal(answered.tag, ringing.tag);
  assert.equal(answered.channel_id, "silencio");
  assert.equal(answered.sound, undefined);
});
test("quien trabaja y también pide recibe cada aviso en la app que lo puede abrir", () => {
  const where = (url: string) => ["web", "goeats", "socios"].filter((app) => fitsApp(url, app));
  assert.deepEqual(where("/customer/dashboard?tab=orders"), ["web", "goeats"]);
  assert.deepEqual(where("/delivery"), ["web", "socios"]);
  assert.deepEqual(where("/orders?type=TAKEOUT"), ["web", "socios"]);
  assert.deepEqual(where("/aparatos"), ["web", "goeats", "socios"]);
});
