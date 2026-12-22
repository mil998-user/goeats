# Entrega 1: reglas del domicilio. Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que el cliente pague el envío al motorizado al recibir, el local cobre el 100 % de la comida y no existan propinas.

**Architecture:** Las reglas de dinero del domicilio salen de `delivery.controller.ts` a un módulo puro, `deliveryMoney.ts`, probado sin base de datos. Una marca por pedido (`shippingPaidToDriver`) separa los pedidos nuevos de los anteriores, para que estos terminen con las condiciones con que se hicieron. La web solo muestra lo que calcula el servidor.

**Tech Stack:** Node 24, Express 4, TypeScript, Prisma 6, MySQL, `node:test` con `ts-node`; React 19 y Vite 8.

**Spec:** `docs/superpowers/specs/2026-12-22-fase-1-dinero-design.md`, secciones 2, 4, 7 y 8.

## Global Constraints

- Migraciones solo aditivas. En la base compartida las aplica Deyvi con `prisma migrate deploy`.
- Sin dependencias nuevas ni cambios de versión.
- Pruebas solo en una base local desechable, nunca en la compartida.
- Rama `feature/fase-1-dinero`; PR a `desarrollo`; `main` no se toca.
- Commits por ruta: `git add -- <archivos>`. No incluir el borrado de `docs/PLAN_ARREGLOS_Y_DESPLIEGUE.md`.
- Cada commit termina con `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- Textos de pantalla en español simple. Comentarios del código en inglés, como el resto del backend.
- El cargo al motorizado por tomar un pedido normal se mantiene ($0,50 configurable, `costPerOrder`).
- `<propina>0.00</propina>` del XML y la fila del PDF se conservan: son parte del formato de la factura.

## Review Focus

1. **Pedido por transferencia hecho antes de publicar:** el cliente ya transfirió el envío al local. El motorizado no debe cobrarlo otra vez y GoEats le paga por billetera. (Tarea 1)
2. **Plus que vence entre la toma y la entrega:** el motorizado conserva la ganancia fijada al tomar. (Tarea 1)
3. **Motorizado con saldo justo de $0,50:** puede tomar un pedido grande en efectivo; antes necesitaba cubrir también la comisión. (Tarea 2)
4. **Entrega normal sin código:** no hay dinero retenido, así que no se dice "tu pago queda en revisión" ni se exige decidir si se paga. (Tarea 2)
5. **Web antigua abierta que envía propina:** el pedido se acepta y la propina se ignora. (Tarea 3)

## Archivos

| Archivo | Responsabilidad |
|---|---|
| Crear `backend/src/modules/delivery/deliveryMoney.ts` | Reglas de dinero, sin base ni Express |
| Crear `backend/tests/unit/deliveryMoney.test.ts` | Pruebas de esas reglas |
| Crear `backend/tests/api/domicilio.test.mjs` | Recorrido completo contra el servidor |
| Crear `backend/prisma/migrations/20261222120000_envio_al_motorizado/migration.sql` | Dos columnas nuevas |
| Crear `frontend/src/utils/orderMoney.ts` | Reparto que se muestra: local y motorizado |
| Modificar controladores de `delivery`, `restaurants`, `orders`, `sales`, `reports` | Usar las reglas; quitar comisión y propina |
| Modificar `PublicCatalog`, `CustomerDashboard`, `Orders`, `DeliveryDashboard`, `SuperAdmin`, `POS`, `Cash`, `Reports`, `UnassignedDeliveries`, `SupportModal` | Pantallas |

---

### Task 1: Reglas de dinero en un módulo puro

**Files:**
- Create: `backend/src/modules/delivery/deliveryMoney.ts`
- Create: `backend/tests/unit/deliveryMoney.test.ts`
- Modify: `backend/package.json` (script `test:unit`)

**Interfaces:**
- Consumes: `calculateShippingCost`, `getShippingDistanceKm` de `utils/shipping.ts`.
- Produces:

```ts
export interface DeliveryRateRule { basePrice: number; pricePerKm: number; plusDriverBonus: number }
export interface PayoutOrder {
  paymentMethodString?: string | null;
  total: number;
  shippingCost: number | null;
  tipAmount?: number | null;             // only orders placed before this rule
  shippingPaidToDriver?: boolean | null; // false or missing: placed before this rule
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  restaurant?: { mapLatitude?: number | null; mapLongitude?: number | null } | null;
}
export interface SettleOrder extends PayoutOrder {
  id: number;
  providerPayAmount: number | null;
  driverEarnings: number | null;
  customer?: { isPlus?: boolean | null } | null;
}
export interface DeliveryPayout {
  prepaid: boolean; foodSubtotal: number; providerPay: number;
  collectFromCustomer: number; fare: number; bonus: number; driverEarnings: number;
}
export interface Settlement { amount: number; type: "CASH_COLLECTED_DEDUCTION" | "PLUS_BONUS" | "DELIVERY_EARNINGS"; description: string }
export function isPrepaidOrder(order: { paymentMethodString?: string | null }): boolean;
export function isPlusDelivery(order: { shippingCost: number | null; customer?: { isPlus?: boolean | null } | null }): boolean;
export function getDeliveryPayout(order: PayoutOrder, rate: DeliveryRateRule, isPlusOrder: boolean): DeliveryPayout;
export function getSettlement(order: SettleOrder, rate: DeliveryRateRule): Settlement;
```

- [ ] **Step 1: Añadir el script**

```json
"test:unit": "node -r ts-node/register/transpile-only --test \"tests/unit/*.test.ts\""
```

- [ ] **Step 2: Escribir las pruebas que fallan**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { getDeliveryPayout, getSettlement } from "../../src/modules/delivery/deliveryMoney";

const rate = { basePrice: 1, pricePerKm: 0.5, plusDriverBonus: 0.5 };
// $20 of food and $2 of shipping. Without coordinates the distance is 2.5 km: a Plus fare of $2.25
const order = (extra = {}) => ({
  id: 1, total: 22, shippingCost: 2, paymentMethodString: "CASH", shippingPaidToDriver: true,
  providerPayAmount: null, driverEarnings: null, customer: { isPlus: false }, ...extra,
});
const plus = (extra = {}) => order({ total: 20, shippingCost: 0, customer: { isPlus: true }, ...extra });

test("efectivo: paga 20 al local, cobra 22 y gana 2", () => {
  const p = getDeliveryPayout(order(), rate, false);
  assert.deepEqual([p.providerPay, p.collectFromCustomer, p.driverEarnings, p.bonus], [20, 22, 2, 0]);
  assert.equal(getSettlement(order(), rate).amount, 0);
});

test("transferencia: no paga en el local, cobra 2 de envío y gana 2", () => {
  const o = order({ paymentMethodString: "TRANSFER" });
  const p = getDeliveryPayout(o, rate, false);
  assert.deepEqual([p.providerPay, p.collectFromCustomer, p.driverEarnings], [0, 2, 2]);
  assert.equal(getSettlement(o, rate).amount, 0);
});

test("la comisión configurada en el local no cambia lo que recibe", () => {
  const o = order({ restaurant: { deliveryCommissionPercentage: 10 } });
  assert.equal(getDeliveryPayout(o, rate, false).providerPay, 20);
});

test("Plus: GoEats paga tarifa y bono", () => {
  assert.equal(getDeliveryPayout(plus(), rate, true).collectFromCustomer, 20);
  assert.equal(getSettlement(plus(), rate).amount, 2.75);
  const transfer = plus({ paymentMethodString: "TRANSFER" });
  assert.equal(getDeliveryPayout(transfer, rate, true).collectFromCustomer, 0);
  assert.equal(getSettlement(transfer, rate).amount, 2.75);
  assert.equal(getSettlement(transfer, rate).type, "PLUS_BONUS");
});

test("si el Plus vence antes de entregar, se paga lo fijado al tomar", () => {
  const o = plus({ customer: { isPlus: false }, providerPayAmount: 20, driverEarnings: 2.75 });
  assert.equal(getSettlement(o, rate).amount, 2.75);
});

test("pedidos anteriores terminan con sus condiciones", () => {
  // Cash taken with 10 % commission and a $0.10 bonus: he still owes GoEats 1.90
  const cash = order({ shippingPaidToDriver: false, providerPayAmount: 18, driverEarnings: 2.1 });
  assert.equal(getSettlement(cash, rate).amount, -1.9);
  assert.equal(getSettlement(cash, rate).type, "CASH_COLLECTED_DEDUCTION");
  // Transfer that already included the shipping and a $1 tip
  const transfer = order({ paymentMethodString: "TRANSFER", shippingPaidToDriver: false, tipAmount: 1, providerPayAmount: 0, driverEarnings: 2.1 });
  assert.equal(getDeliveryPayout(transfer, rate, false).collectFromCustomer, 0);
  assert.equal(getSettlement(transfer, rate).amount, 3.1);
});

test("los centavos no se desvían", () => {
  const o = order({ total: 4.85, shippingCost: 0.95 });
  assert.equal(getDeliveryPayout(o, rate, false).providerPay, 3.9);
  assert.equal(getSettlement(o, rate).amount, 0);
});
```

- [ ] **Step 3: Comprobar que fallan**

Run (en `backend`): `npm run test:unit`
Expected: FAIL, `Cannot find module '../../src/modules/delivery/deliveryMoney'`

- [ ] **Step 4: Implementar el módulo**

Una sola fórmula para todos los casos, redondeada a centavos:

- `providerPay` = comida en efectivo; 0 si está pagado en línea.
- `collectFromCustomer` = `total` en efectivo; en línea, `shippingCost` si `shippingPaidToDriver`, y si no 0.
- `bonus` = `plusDriverBonus` solo en Plus. `fare` se calcula como hoy.
- `amount` = `driverEarnings` + `providerPay` − `collectFromCustomer`, usando los importes fijados en el pedido cuando existen. Se suma `tipAmount` solo en pedidos en línea con `shippingPaidToDriver` falso.
- `type`: `CASH_COLLECTED_DEDUCTION` si es negativo; `PLUS_BONUS` si es Plus; si no, `DELIVERY_EARNINGS`.
- `description` conserva la terminación `Pedido #<id>` y no menciona comisión del local salvo en el caso negativo.

- [ ] **Step 5: Comprobar que pasan**

Run: `npm run test:unit`
Expected: `pass 7`, `fail 0`

- [ ] **Step 6: Commit**

```bash
git add -- backend/src/modules/delivery/deliveryMoney.ts backend/tests/unit/deliveryMoney.test.ts backend/package.json
git commit -m "feat(domicilio): reglas de dinero sin comision al local"
```

---

### Task 2: Aplicar las reglas al tomar y entregar

**Files:**
- Create: `backend/prisma/migrations/20261222120000_envio_al_motorizado/migration.sql`
- Create: `backend/tests/api/domicilio.test.mjs`
- Modify: `backend/prisma/schema.prisma` (`Order`, `WalletTransaction`)
- Modify: `backend/src/modules/delivery/delivery.controller.ts`, `deliveryIncidents.controller.ts`, `deliveryWallet.ts`
- Modify: `backend/src/modules/restaurants/restaurants.controller.ts` (~línea 951), `backend/src/modules/orders/orders.controller.ts` (~línea 126)
- Modify: `backend/tests/api/helpers.mjs`

**Interfaces:**
- Consumes: todo lo que produce la Tarea 1.
- Produces: `Order.shippingPaidToDriver: boolean`; `WalletTransaction.orderId: number | null`; `financialBreakdown` pasa a ser `DeliveryPayout & { customerTotal: number }`; `adminSession()` y `driverSession()` en `helpers.mjs`.

- [ ] **Step 1: Migración y esquema**

```sql
-- El cliente paga el envio al motorizado al recibir (22 dic). Los pedidos anteriores quedan en false
ALTER TABLE `Order` ADD COLUMN `shippingPaidToDriver` BOOLEAN NOT NULL DEFAULT false;
-- Cada movimiento de la billetera guarda su pedido
ALTER TABLE `WalletTransaction` ADD COLUMN `orderId` INTEGER NULL;
CREATE INDEX `WalletTransaction_orderId_idx` ON `WalletTransaction`(`orderId`);
```

En Prisma: `shippingPaidToDriver Boolean @default(false)`; `orderId Int?` con `@@index([orderId])`, sin relación, para que borrar un pedido no toque la billetera.

Run (con la base local): `npx prisma migrate deploy && npx prisma generate && npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --exit-code`
Expected: `No difference detected.`

- [ ] **Step 2: Escribir el recorrido que falla**

`adminSession()` y `driverSession()` siguen a `ownerSession()` con `TEST_ADMIN_USER`, `TEST_ADMIN_PASSWORD`, `TEST_DRIVER_USER` y `TEST_DRIVER_PASSWORD`; sin ellas, las pruebas se omiten.

En `domicilio.test.mjs`, `deliver({ method, plus, withoutPin })` crea un pedido junto al local, lo acepta y lo pone listo como dueño, y lo toma, retira y entrega como motorizado con su ubicación en el local. Lee el código de entrega con la sesión del cliente. Devuelve `{ order, active, before, after, transactions, complete }`: el pedido en `/delivery/active`, el saldo antes de tomar y después de entregar, los movimientos y la respuesta de la entrega.

```js
const cents = (n) => Math.round(n * 100) / 100;

test("efectivo: el local recibe toda la comida y solo se descuenta tomar el pedido", opts, async () => {
  const r = await deliver({ method: "CASH" });
  const food = cents(r.order.total - r.order.shippingCost);
  assert.equal(r.active.financialBreakdown.providerPay, food);
  assert.equal(r.active.financialBreakdown.collectFromCustomer, r.order.total);
  assert.equal(cents(r.before - r.after), costPerOrder);
  const mine = r.transactions.filter((t) => t.orderId === r.order.id);
  assert.deepEqual(mine.map((t) => t.type), ["COMMISSION_DEDUCTION"]);
});

test("transferencia: el motorizado cobra solo el envío", opts, async () => {
  const r = await deliver({ method: "TRANSFER" });
  assert.equal(r.active.financialBreakdown.providerPay, 0);
  assert.equal(r.active.financialBreakdown.collectFromCustomer, r.order.shippingCost);
  assert.equal(cents(r.before - r.after), costPerOrder);
});

test("Plus: GoEats paga la tarifa y no cobra por tomar", opts, async () => {
  const r = await deliver({ method: "CASH", plus: true });
  assert.equal(r.order.shippingCost, 0);
  assert.equal(cents(r.after - r.before), r.active.financialBreakdown.driverEarnings);
  assert.ok(r.after > r.before);
});

test("con el saldo justo del cargo se puede tomar un pedido grande en efectivo", opts, async () => {
  // New driver approved by the admin and recharged with exactly costPerOrder; order of 20 dishes
  assert.equal(take.status, 200, take.text);
  assert.equal(wallet.json.walletBalance, 0);
});

test("sin código en un pedido normal no hay pago que revisar", opts, async () => {
  const r = await deliver({ method: "CASH", withoutPin: true });
  assert.doesNotMatch(r.complete.json.message, /pago queda en revisión/i);
  const review = await api("POST", `/api/delivery/incidents/${incident.id}/review`, { token: admin.token, body: { note: "Revisado" } });
  assert.equal(review.status, 200, review.text);
});

test("pasar un pedido devuelve el cargo una sola vez", opts, async () => {
  // take, pass, take, pass: the balance ends where it started
  assert.equal(balanceAfter, balanceBefore);
});
```

- [ ] **Step 3: Comprobar que falla**

Run: `node --test tests/api/domicilio.test.mjs` contra el servidor local.
Expected: FAIL en efectivo (`providerPay` no existe) y en transferencia.

- [ ] **Step 4: Conectar el módulo**

- Borrar de `delivery.controller.ts` las funciones movidas e importar las de `deliveryMoney.ts`; igual en `deliveryIncidents.controller.ts`.
- Los dos lugares que crean pedidos guardan `shippingPaidToDriver: type === DELIVERY`.
- Al tomar: `appCommissionFromProvider: 0`. `getCashHoldback` y `getPendingCashHoldback` se conservan para los pedidos anteriores en camino.
- `/delivery/available` y `/delivery/active` devuelven el mismo `financialBreakdown`. En `active` se respetan los importes fijados y se calcula Plus con `isPlusDelivery`, no con `false`.
- Todo `walletTransaction.create` de un pedido guarda `orderId`: toma, devolución, entrega y revisión.
- `refundTakeCommission` busca por `orderId`, y por descripción solo en movimientos con `orderId` nulo.
- `completeDelivery`: el mensaje de pago en revisión solo aparece si `settlement.amount > 0`.
- `reviewIncident`: exige `PAY` o `NO_PAY` solo si `settlement.amount > 0`. `getIncidents` devuelve `heldAmount` por incidencia para que la pantalla sepa si preguntar.

- [ ] **Step 5: Comprobar que pasa todo**

Run: `npm run build && npm run test:unit && npm run test:api`
Expected: todo en verde.

- [ ] **Step 6: Commit**

```bash
git add -- backend/prisma backend/src backend/tests
git commit -m "feat(domicilio): el envio lo cobra el motorizado y el local recibe el total"
```

---

### Task 3: Quitar comisión del local y propinas del servidor

**Files:**
- Modify: `backend/src/modules/restaurants/restaurants.controller.ts` (~183, ~268, ~587, ~678, ~962)
- Modify: `backend/src/modules/sales/sales.controller.ts` (~30, ~47, ~110, ~332)
- Modify: `backend/src/modules/reports/reports.controller.ts` (~289 a ~300)
- Modify: `backend/src/modules/delivery/delivery.controller.ts` (~198, ~644, ~679, ~1250), `delivery.routes.ts`, `deliveryIncidents.controller.ts` (~240)
- Modify: `backend/src/utils/orderRules.ts` (`MAX_TIP`)
- Test: `backend/tests/api/pedidos.test.mjs`, `domicilio.test.mjs`

**Interfaces:**
- Produces: ya no existe `GET /delivery/restaurant-balances`; `waiters[]` del reporte no trae `tipsTotal`; `POST /sales` y el pedido público ignoran `tip` y `tipAmount`.

- [ ] **Step 1: Cambiar la prueba de propina y añadir las nuevas**

La prueba "la propina tiene tope y no entra al total" se reemplaza:

```js
test("la propina de una web antigua se ignora", { skip: configError }, async () => {
  for (const [i, tipAmount] of [500, -1, 1].entries()) {
    const res = await api("POST", ORDER, { token: customer.token, body: { ...delivery, items: [{ variantId: variant.id, quantity: i + 1 }], tipAmount } });
    assert.equal(res.status, 201, res.text.slice(0, 200));
    assert.equal(res.json.order.tipAmount, 0);
    assert.equal(cents(res.json.order.total - res.json.order.shippingCost), cents(variant.price * (i + 1)));
  }
});
```

En `domicilio.test.mjs`:

```js
test("caja: cobra el total exacto e ignora la propina", opts, async () => {
  // Takeout order charged as owner with paymentCash = total and tip = 2
  assert.equal(sale.status, 201, sale.text);
  assert.equal(sale.json.sale.total, order.total);
});

test("nadie puede fijar una comisión al local", opts, async () => {
  await api("PUT", `/api/restaurants/${restaurantId}`, { token: admin.token, body: { deliveryCommissionPercentage: 25 } });
  const r = await deliver({ method: "CASH" });
  assert.equal(r.active.financialBreakdown.providerPay, cents(r.order.total - r.order.shippingCost));
  assert.equal((await api("GET", "/api/delivery/restaurant-balances", { token: admin.token })).status, 404);
});
```

- [ ] **Step 2: Comprobar que fallan**

Run: `npm run test:api`
Expected: FAIL en las tres.

- [ ] **Step 3: Quitar el código**

Eliminar lectura, validación y escritura de propina y comisión, `MAX_TIP` y `getRestaurantBalances` con su ruta. No borrar columnas. Conservar dos lecturas de `tipAmount`: la de `deliveryMoney.ts` y la del cierre de caja, porque una caja abierta antes de publicar todavía puede contener propinas.

- [ ] **Step 4: Comprobar**

Run: `npm run build && npm run test:unit && npm run test:api`
Expected: todo en verde.

Run: `grep -rniE "propina|tipAmount|deliveryCommissionPercentage" src`
Expected: solo `deliveryMoney.ts`, `cash.controller.ts`, `xml-generator.ts` y `ride-generator.ts`.

- [ ] **Step 5: Commit**

```bash
git add -- backend/src backend/tests
git commit -m "feat(domicilio): quitar comision del local y propinas del servidor"
```

---

### Task 4: Diferencias de la billetera

**Files:**
- Modify: `backend/src/modules/delivery/delivery.controller.ts` (`getDriversList`, ~828)
- Test: `backend/tests/api/domicilio.test.mjs`

**Interfaces:**
- Produces: cada motorizado de `GET /delivery/drivers` trae `walletDifference: number` = saldo − suma de sus movimientos, en centavos exactos.

- [ ] **Step 1: Prueba que falla**

```js
test("el saldo de un motorizado nuevo coincide con sus movimientos", opts, async () => {
  // New driver: recharge 5, take and deliver one cash order
  const row = drivers.json.drivers.find((d) => d.id === newDriver.id);
  assert.equal(row.walletDifference, 0);
});
```

- [ ] **Step 2: Comprobar que falla**

Run: `node --test tests/api/domicilio.test.mjs`
Expected: FAIL, `undefined !== 0`

- [ ] **Step 3: Implementar** con un solo `walletTransaction.groupBy` por `userId` para los motorizados listados.

- [ ] **Step 4: Comprobar que pasa**

Run: `npm run test:api`
Expected: todo en verde.

- [ ] **Step 5: Commit**

```bash
git add -- backend/src/modules/delivery/delivery.controller.ts backend/tests/api/domicilio.test.mjs
git commit -m "feat(billetera): mostrar diferencias entre saldo y movimientos"
```

---

### Task 5: Pantallas del cliente y del local

**Files:**
- Create: `frontend/src/utils/orderMoney.ts`
- Modify: `frontend/src/pages/PublicCatalog.tsx`, `CustomerDashboard.tsx`, `Orders.tsx`

**Interfaces:**
- Produces:

```ts
export interface PaymentSplit { toRestaurant: number; toDriver: number }
export function getPaymentSplit(order: { type: string; total: number; shippingCost?: number | null; paymentMethodString?: string | null; shippingPaidToDriver?: boolean | null }): PaymentSplit;
```

Regla: en línea y con `shippingPaidToDriver`, `toRestaurant` = total − envío y `toDriver` = envío. En línea y anterior, todo a `toRestaurant`. En efectivo a domicilio, todo a `toDriver`. En los demás casos, todo a `toRestaurant`.

- [ ] **Step 1: Crear `orderMoney.ts`** con esa regla. En el carrito se llama con `shippingPaidToDriver: true`.

- [ ] **Step 2: Catálogo y seguimiento**

Quitar el selector de propina, su estado y sus líneas. Con transferencia y envío mayor que 0, junto a los datos del banco y en el seguimiento:

> **Transfiere $20.00 al local.** Paga $2.00 de envío en efectivo al motorizado cuando recibas tu pedido.

Con envío 0 se muestra solo la primera frase. El pago simulado con tarjeta usa `toRestaurant`.

- [ ] **Step 3: Mis pedidos**

Quitar la propina. En pedidos por transferencia, las mismas dos cifras bajo el total.

- [ ] **Step 4: Pedidos del local**

- Al verificar el comprobante, "Total a cobrar" pasa a "Debes haber recibido" con `toRestaurant`. Si hay envío: "El envío de $2.00 lo cobra el motorizado."
- La devolución usa `toRestaurant`, no el total.

- [ ] **Step 5: Comprobar en el navegador a 390 y 1366 px**

Run: `npm run build` y servidor local.
Expected: con $20 de comida y $2 de envío, el catálogo pide transferir $20.00, el local ve $20.00 en el comprobante y la devolución propone $20.00. En efectivo el cliente ve $22.00. Sin errores en consola ni desborde horizontal.

- [ ] **Step 6: Commit**

```bash
git add -- frontend/src/utils/orderMoney.ts frontend/src/pages/PublicCatalog.tsx frontend/src/pages/CustomerDashboard.tsx frontend/src/pages/Orders.tsx
git commit -m "feat(web): separar lo que se paga al local y al motorizado"
```

---

### Task 6: Pantallas del motorizado, administrador y caja

**Files:**
- Modify: `frontend/src/pages/DeliveryDashboard.tsx`, `SuperAdmin.tsx`, `POS.tsx`, `Cash.tsx`, `Reports.tsx`
- Modify: `frontend/src/components/UnassignedDeliveries.tsx`, `DeliveryIncidentsPanel.tsx`, `SupportModal.tsx`

**Interfaces:**
- Consumes: `financialBreakdown` (Tarea 2), `heldAmount` (Tarea 2), `walletDifference` (Tarea 4).

- [ ] **Step 1: Motorizado**

Un solo panel para todo pedido, con tres cifras: "Pagas en el local" (`providerPay`), "Cobras al cliente" (`collectFromCustomer`) y "Ganas por esta entrega" (`driverEarnings`). Textos según el caso:

| Caso | Texto |
|---|---|
| Efectivo | "Paga la comida al retirar. El cliente te paga la comida y el envío." |
| En línea con envío | "La comida ya está pagada. Cobra solo el envío al cliente." |
| En línea, nada que cobrar | "Ya está pagado. No cobres nada al cliente; GoEats te suma $X a tu saldo." |

La confirmación de entrega muestra `collectFromCustomer` siempre que sea mayor que 0, no solo en efectivo. Quitar comisión del local, bono en pedidos normales y propina, también en el historial.

- [ ] **Step 2: Administrador**

Quitar el botón de comisión y su función, y el reporte de deudas de locales. En la lista de motorizados, si `walletDifference` no es 0: "No coincide con sus movimientos: $X". En tarifas, el bono se llama "Bono por pedido Plus". En incidencias, pedir Pagar o No pagar solo si `heldAmount > 0`; si no, un botón "Marcar revisado".

- [ ] **Step 3: Caja, reportes y soporte**

Quitar el campo de propina del cobro, la columna del reporte y el motivo de soporte (queda "Dudas sobre cobros"). En `Cash.tsx` se conserva la línea que solo aparece si la caja abierta ya tenía propinas.

- [ ] **Step 4: Comprobar**

Run: `npm run build`
Expected: termina sin errores.

Run: `grep -rniE "propina|deliveryCommission|appCommission|restaurant-balances" src`
Expected: solo `Cash.tsx`.

En el navegador, a 390 y 1366 px: los tres casos de la tabla, cobro en caja, reportes y administrador. Sin errores en consola ni desborde horizontal.

- [ ] **Step 5: Commit**

```bash
git add -- frontend/src
git commit -m "feat(web): motorizado, administrador y caja con las reglas nuevas"
```

---

### Task 7: Documentos y cierre

**Files:**
- Modify: `docs/repartidores/01_logica_financiera.md`, `02_flujo_operativo.md`, `03_liquidacion_cortes.md`
- Modify: `docs/REQUISITOS_GOEATS.md` (HU-08 y la pregunta 5 sobre propinas), `docs/SISTEMA_GOEATS_DOCUMENTACION.md`

- [ ] **Step 1: Reescribir las reglas de dinero** con la tabla "Quién paga a quién" del diseño. HU-08 queda "Retirada el 22 de diciembre: GoEats no maneja propinas". Añadir al historial del sistema los cambios de esta entrega.

- [ ] **Step 2: Comprobación final desde una base vacía**

Run: `npm run db:local`, después `npm run build && npm run test:unit && npm run test:api` en `backend`, y `npm run build` en `frontend`.
Expected: todo en verde. ESLint no debe sumar errores a los 366 que ya existían.

- [ ] **Step 3: Commit**

```bash
git add -- docs/repartidores docs/REQUISITOS_GOEATS.md docs/SISTEMA_GOEATS_DOCUMENTACION.md
git commit -m "docs: reglas de dinero del domicilio sin comision ni propinas"
```

## Publicación

1. Deyvi aplica la migración. 2. Se publica el servidor. 3. Se publica la web. Entre 2 y 3 el servidor acepta la web antigua, pero esta todavía pide transferir el total con envío: conviene publicar ambas seguidas y en un momento sin pedidos.
