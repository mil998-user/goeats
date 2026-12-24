# Cocina con pantalla o solo con comandas. Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que el dueño elija si su cocina trabaja con pantalla o solo con comandas impresas, y que imprimir sea sencillo desde cualquier equipo: Windows, Mac, Android o iPad.

**Architecture:** El servidor decide qué se imprime y guarda cada comanda antes de imprimirla. Compara lo que cocina ya recibió con lo que el pedido tiene ahora, y de ahí salen el pedido nuevo, lo agregado y lo anulado. Las comandas esperan en una fila; una impresora conectada a GoEats o un equipo del local las va tomando.

**Tech Stack:** Node 20+, Express 4, TypeScript, Prisma 6, MySQL, Socket.io, `node:test`; React 19, Vite 8, React Router 7.

**Spec:** la parte 1 de este documento.

---

# Parte 1. Diseño

## 1. Las dos variantes

| | Completa (como hoy) | Solo comandas |
|---|---|---|
| Cocina recibe | Pantalla de cocina | Papel |
| Cobro de la mesa | Cuando cocina termina | En cualquier momento |
| Para llevar y domicilio | Cocina marca "listo" | Caja o dueño toca **"Está listo"** |
| Menú Cocina y rol Cocina | Visibles | Ocultos |
| Tiempos y platos por cocinero | Sí | No se muestran: nadie los registra |

- Todos los locales actuales quedan en **Completa**. Nada cambia hasta que el dueño elija.
- "Listo" nunca se marca solo por tiempo: el motorizado llegaría antes que la comida. A los 20 minutos se le recuerda a la caja (el dueño puede cambiarlo).
- Con "Cobrar antes de preparar", la mesa ya pagada se libera con **"Liberar mesa"** en Pedidos.

## 2. Cómo se imprime desde cualquier equipo

Un navegador no puede imprimir solo en todos los equipos: el iPad abre siempre su ventana de impresión y Android depende de cada aparato. Por eso hay dos formas, y el dueño elige una.

| | **Impresora directa** (recomendada) | **Desde un equipo del local** |
|---|---|---|
| Cómo funciona | La impresora se conecta a internet y pide las comandas a GoEats | Una tablet o computadora del local las imprime |
| Desde dónde se toma el pedido | Cualquier equipo, incluso el celular del cliente | Cualquier equipo |
| Trabajo diario | Ninguno | Un toque por comanda. En Chrome para Windows puede ser automático |
| Sabe si salió el papel | Sí, la impresora lo confirma | No, solo que se mandó a imprimir |
| Si el equipo se apaga | Sigue imprimiendo | Las comandas esperan y se avisa |
| Impresora | Modelo Epson compatible | Cualquiera que ya funcione en ese equipo. Para iPad, una con AirPrint |

**Modelos para la impresora directa** ([lista de Epson, 2023](https://download3.ebz.epson.net/dsc/f/03/00/15/11/94/75040f7a3a4820be9d893653c34470f99b306384/ov_SDP_um_en_revU.pdf)): TM-m30II-H, -NT, -S y -SL; TM-m30III y III-H; TM-m50 y m50II; TM-T88VI y VII, entre otros. La **TM-T20III**, común en Ecuador, no aparece: sirve para la segunda forma, no para la directa. Hay que confirmar el modelo exacto antes de comprar.

**Precios vistos en Mercado Libre Ecuador el 23/12/2026**, como referencia: TM-m30 y m30II entre $300 y $390; TM-T20III entre $190 y $236.

**Lo que exige la impresora directa:** GoEats publicado en internet con HTTPS, e internet en el local. Mientras se trabaja en local se prueba con una impresora simulada.

## 3. Qué comandas salen

| Comanda | Cuándo | Contenido |
|---|---|---|
| **Pedido** | Al enviarlo; al aceptarlo si es en línea; al cobrarlo si se cobra antes | Todos los platos |
| **AGREGADO** | Se suman platos | Solo lo nuevo |
| **ANULADO** | Se quitan platos o se cancela algo que cocina ya recibió | Solo lo que ya no se prepara |
| **CAMBIO** | Cambia un plato o su nota | Lo anulado y lo nuevo, juntos |
| **CAMBIO DE MESA** | Se mueve la cuenta o se unen mesas | Mesa anterior y mesa nueva, sin platos |
| **COPIA** | Alguien reimprime | La misma comanda, marcada |

- Llevan lo mismo que hoy: servicio, mesa, número, hora, platos, opciones y notas. Sin precios, logo ni RUC.
- Cobrar o separar cuentas **no** imprime nada en cocina.

## 4. Si algo falla

- Una comanda se guarda junto con el pedido. Si el pedido se guardó, la comanda existe.
- Si pasa 1 minuto sin imprimirse, caja, mesero y dueño ven **"Hay 2 comandas sin imprimir"**, con: Imprimir otra vez, Imprimir desde este equipo, Ya avisé a cocina.
- Sin papel o con la tapa abierta, la impresora directa lo informa y reintenta sola.
- Si la impresora recibió la comanda y nunca respondió, se manda otra vez con **"POSIBLE COPIA"**. Es mejor un papel repetido que un plato que nadie cocina.
- Tras 30 minutos no sale sola: alguien decide. Así no se imprimen pedidos viejos al encender la impresora.

## 5. Lo que ve el dueño

Ajustes estrena la sección **Cocina** (`/settings?tab=cocina`), en tres pasos:

```
1  ¿Cómo trabaja tu cocina?
   ( ) Con pantalla        Cocina ve los pedidos y marca cuándo están listos.
   (•) Solo con comandas   Los pedidos salen impresos.

2  ¿Quién imprime?
   (•) Impresora directa   No necesita tablet ni computadora.   Recomendada
   ( ) Un equipo del local Una tablet o computadora imprime.

3  Prueba
   [ Imprimir comanda de prueba ]     ● Conectada, hace 3 segundos
```

No se puede activar "Solo con comandas" hasta que el dueño confirme que la comanda de prueba salió.

**Trabajo diario:** igual que hoy, tocar "Enviar a cocina". Lo único nuevo es "Está listo" para llevar y domicilio.

**Al cambiar de variante con pedidos abiertos:** de pantalla a comandas se imprime lo que está pendiente en cocina, y se avisa antes. De comandas a pantalla, lo pendiente aparece en la pantalla y se descarta la fila.

## 6. Formas descartadas

- **Depender de Chrome en Windows:** varios locales usan Android o iPad. Queda como mejora de la segunda forma.
- **Obligar a instalar un programa o app en cada equipo:** no es sencillo y hay que mantener uno por sistema. Si hace falta, una app Android para impresoras económicas sería una entrega aparte.
- **Que el navegador hable directo con la impresora:** no funciona igual en todos los equipos y no en iPad.

## 7. Entregas

| Entrega | Qué deja funcionando | Necesita |
|---|---|---|
| **1. Solo comandas** (tareas 1 a 6) | Las dos variantes, imprimiendo desde un equipo del local | Nada nuevo |
| **2. Impresora directa** (tareas 7 y 8) | Impresión sin tablet ni computadora | Una Epson compatible y GoEats en internet para la prueba real |
| **3. Cocina y bar** (tarea 9) | Cada área con su impresora | La entrega 2 probada |

**Estado al 23/12/2026: entrega 1 terminada** (falta probarla con impresora, Android y iPad reales). Lo que cambió respecto al plan:

- Lo que cocina ya recibió se guarda en el pedido (`Order.kitchenToldJson`), en lugar de sumar las comandas anteriores.
- `KitchenTicket` no lleva número ni relación con el local. `PrinterKind`, `isActive` y el estado `FAILED` se agregan en la entrega 2.
- La copia es del pedido completo como lo tiene cocina, no de una comanda suelta.
- "Imprimir otra vez" e "Imprimir desde este equipo" quedaron en un solo botón: "Imprimir aquí".
- Lo que imprime el equipo vive en `context/PrintingContext.tsx`, y la barra y los avisos en `components/PrintBar.tsx`.
- La comanda se imprime desde la misma página, no desde una ventana ni un marco aparte.

Fuera de este plan: imprimir la cuenta o la factura, apertura del cajón, impresoras Star y la app Android.

---

# Parte 2. Implementación

## Global Constraints

- Trabajo solo local: sin PR ni push. `main` no se toca. Commits por ruta.
- No incluir el borrado de `docs/PLAN_ARREGLOS_Y_DESPLIEGUE.md` ni subir `docs/DIAGNOSTICO_Y_LINEA_DE_TRABAJO.md`.
- Migraciones solo aditivas. Sin dependencias nuevas.
- Pruebas solo en la base local desechable.
- Textos en español simple; comentarios del código en inglés.
- Pantallas en fondo blanco, un solo botón rojo por pantalla, desde 320 px.
- En modo `SCREEN` el comportamiento actual no cambia: las 106 pruebas de API y 42 internas siguen pasando sin editarlas.
- ESLint no supera 290 avisos.

## Review Focus

1. **Cuentas separadas:** pagar una parte mueve platos a otro pedido. No debe salir ANULADO. (Tarea 3)
2. **Mesas unidas:** los platos pasan a otra cuenta. Cocina no debe recibirlos otra vez. (Tarea 3)
3. **Dos equipos abiertos:** la misma comanda no sale dos veces. (Tarea 4)
4. **Impresora apagada una noche:** al encenderla no salen los pedidos de ayer. (Tarea 4)
5. **La impresora imprimió pero su respuesta se perdió:** sale una sola repetición, marcada. (Tarea 7)

## Datos nuevos

```prisma
enum KitchenMode { SCREEN TICKETS }
enum KitchenTicketKind { NEW ADDED VOID CHANGE MOVE TEST }
enum PrintJobStatus { WAITING SENT PRINTED FAILED DISCARDED }
enum PrinterKind { DEVICE EPSON_DIRECT }

// Restaurant
kitchenMode      KitchenMode @default(SCREEN)
readyReminderMin Int         @default(20)

// Printer (already exists, unused by the screens)
kind        PrinterKind @default(DEVICE)
paperWidth  Int         @default(80)   // 80 or 58
isActive    Boolean     @default(true)
stationId   String?     // DEVICE: the browser that prints
keyHash     String?     @unique // EPSON_DIRECT: sha256 of the secret in its address
lastSeenAt  DateTime?
lastError   String?

model KitchenTicket {
  id           Int               @id @default(autoincrement())
  restaurantId Int
  orderId      Int?              // null only for TEST
  number       Int               // 1, 2, 3... inside the order
  kind         KitchenTicketKind
  headerJson   String            @db.Text // service, table, customer, note, hour
  addedJson    String            @db.Text // TicketLine[]
  voidedJson   String            @db.Text // TicketLine[]
  createdAt    DateTime          @default(now())
  jobs         PrintJob[]
  @@unique([orderId, number])
}

model PrintJob {
  id        String         @id @db.VarChar(24) // 24 hex characters: short enough for the printer job ID
  ticketId  Int
  printerId Int
  status    PrintJobStatus @default(WAITING)
  isCopy    Boolean        @default(false)
  maybeCopy Boolean        @default(false)
  attempts  Int            @default(0)
  sentAt    DateTime?
  doneAt    DateTime?
  error     String?        @db.VarChar(191)
  createdAt DateTime       @default(now())
  @@index([printerId, status, createdAt])
}
```

---

### Task 1: Reglas del pedido según la variante

**Files:**
- Create: `backend/prisma/migrations/20261224090000_cocina_solo_comandas/migration.sql`
- Modify: `backend/prisma/schema.prisma`, `backend/src/utils/orderRules.ts`, `backend/src/modules/sales/sales.controller.ts`, `backend/src/modules/orders/orders.controller.ts`, `backend/src/modules/orders/orderCancel.ts`
- Test: `backend/tests/unit/kitchenMode.test.ts`

**Interfaces:**
- Produces:

```ts
getChargeError(order, hasSale, payBeforeEating?: boolean, kitchenMode?: KitchenMode): string | null
getStatusChangeError(order, nextStatus, role, paymentStatus?, payBeforeEating?, kitchenMode?: KitchenMode)
```

Ambos usan `"SCREEN"` si no se indica la variante.

- [ ] **Step 1: Pruebas que fallan** en `kitchenMode.test.ts`:
  - Mesa en `PREPARING`: `SCREEN` devuelve "La cocina todavía no termina este pedido"; `TICKETS` devuelve `null`.
  - Domicilio en `TICKETS`: sigue devolviendo "Los pedidos a domicilio se cobran al entregar".
  - Mesa pagada en `PREPARING` → `DELIVERED`: `null` en `TICKETS`, 409 en `SCREEN`.
  - Mesa sin pagar → `DELIVERED` en `TICKETS`: 409 "Primero hay que cobrar este pedido".
  - Domicilio → `DELIVERED` en `TICKETS`: 409, lo cierra el motorizado con el PIN.
  - `READY` en `TICKETS` con rol `MOZO`: 403 "Solo la caja o el dueño marcan un pedido como listo".
- [ ] **Step 2:** `npm run test:unit`. Esperado: fallan las nuevas, pasan las 42.
- [ ] **Step 3:** Implementar las dos firmas. En `sales.controller.ts`, `readPart` no exige platos listos en `TICKETS`.
- [ ] **Step 4:** Al cancelar en `TICKETS` se acepta `alreadyCooked: boolean`. Si es `true`, los platos pasan a `READY` antes de `recordWaste`, y el inventario registra el desperdicio.
- [ ] **Step 5:** `npm run test:unit` y `npm run test:api`. Esperado: todo pasa.
- [ ] **Step 6:** Commit "Agrega las reglas de la cocina solo con comandas".

### Task 2: Qué cambió para cocina

**Files:**
- Create: `backend/src/modules/kitchen/ticketDiff.ts`
- Test: `backend/tests/unit/ticketDiff.test.ts`

**Interfaces:**
- Produces:

```ts
export interface TicketLine {
  variantId: number; name: string; variant: string | null; quantity: number;
  comments: string | null; choices: string | null; forTable: string | null;
  areaId: number | null;
}
export interface ToldTicket { added: TicketLine[]; voided: TicketLine[] }
export function diffKitchen(told: ToldTicket[], wanted: TicketLine[]): { added: TicketLine[]; voided: TicketLine[] }
export function ticketKind(isFirst: boolean, added: TicketLine[], voided: TicketLine[]): "NEW" | "ADDED" | "VOID" | "CHANGE" | null
```

Dos líneas son iguales si coinciden `variantId`, `comments` y `choices`. `forTable` se imprime, pero no cuenta: cambiarlo no vuelve a cocinar el plato (regla actual de `updateOrder`). Las cantidades se redondean a 3 decimales.

- [ ] **Step 1: Pruebas que fallan:**
  - Sin nada enviado, 2 pizzas → agrega 2; `NEW`.
  - Enviadas 2 y ahora 3 → agrega 1; `ADDED`.
  - Enviadas 2 y ahora 1 → anula 1; `VOID`.
  - Cambia "sin cebolla" → anula 1 y agrega 1; `CHANGE`.
  - 0.667 + 0.333 del mismo plato frente a 1 enviado → nada; `null`.
  - Solo cambia `forTable` → nada; `null`.
  - Agregado y anulado antes, y pedido otra vez → agrega 1.
- [ ] **Step 2:** Correr y ver que fallan porque el módulo no existe.
- [ ] **Step 3:** Implementar sumando por clave lo enviado menos lo anulado, y restando lo que se quiere.
- [ ] **Step 4:** Correr. Esperado: pasan las 7. Commit "Calcula lo que cambia para cocina".

### Task 3: Guardar la comanda junto con el pedido

**Files:**
- Create: `backend/src/modules/kitchen/kitchenTickets.ts`
- Modify: `orders.controller.ts`, `orderCancel.ts`, `restaurants.controller.ts`, `sales.controller.ts`, `tableGroups.controller.ts`
- Test: `backend/tests/api/comandas.test.mjs`

**Interfaces:**
- Consumes: `diffKitchen`, `ticketKind`.
- Produces:

```ts
// Inside the transaction that changed the order. Does nothing in SCREEN mode
export async function syncKitchenTicket(tx: Prisma.TransactionClient, orderId: number): Promise<number | null>
export async function addMoveTicket(tx, orderId: number, from: string, to: string): Promise<number | null>
export function announceTickets(io: Server | undefined, restaurantId: number): void // emits "print-jobs-changed"
```

`syncKitchenTicket` trabaja con la **familia** del pedido: la cuenta, las partes ya pagadas (`splitFromId`) y las cuentas que se juntaron (`mergedIntoId`) con sus partes. Lo que cocina debe tener son los platos de la familia cuyos pedidos no están `PENDING` ni `CANCELLED`. Lo ya enviado son todas las comandas de la familia. Bloquea la cuenta principal para que dos cambios a la vez no creen la misma comanda.

| Momento | Función | Llamada |
|---|---|---|
| Pedido de caja o mesero | `createOrder` | `syncKitchenTicket` |
| Cambios en la cuenta | `updateOrder` | `syncKitchenTicket` |
| Aceptar o aprobar transferencia | `updateOrderStatus` a `PREPARING` | `syncKitchenTicket` |
| Pedido público, y sus dos formas de agregar platos | `createPublicOrder` | `syncKitchenTicket` |
| Cobro antes de preparar | `emitSale` | `syncKitchenTicket` |
| Cancelar un pedido en `PREPARING` | `cancelOrderAndNotify` | `syncKitchenTicket` |
| Cambio de mesa | `changeTable` | `addMoveTicket` |
| Unir mesas con cuenta abierta | `joinTables` | `addMoveTicket`, sin repetir platos |

Un pedido cancelado cuando ya estaba `READY` o en camino no imprime ANULADO: la comida ya se hizo.

- [ ] **Step 1: Pruebas de API que fallan.** Activan `TICKETS` y leen las comandas con Prisma en la base desechable, porque la pantalla llega en la tarea 6. Al terminar devuelven el local a `SCREEN`:
  - Con `SCREEN` no se crea ninguna.
  - Mesa nueva → `NEW` con todos los platos.
  - Agregar un plato desde el QR → `ADDED` solo con ese plato.
  - Quitar un plato → `VOID`.
  - Pedido en línea en efectivo: ninguna mientras espera; `NEW` al aceptarlo.
  - Cobrar antes de preparar: ninguna hasta cobrar.
  - Cobrar una parte de la cuenta: ninguna nueva. Agregar después un plato → `ADDED` solo con ese.
  - Unir dos mesas con cuenta y juntarlas → un `MOVE` y ningún plato repetido.
  - Cancelar en preparación → `VOID`; cancelar ya listo → ninguna.
  - Cambiar solo el nombre del cliente → ninguna.
- [ ] **Step 2:** Correr y ver que fallan. **Step 3:** Implementar. **Step 4:** Suite completa de API.
- [ ] **Step 5:** Commit "Guarda las comandas junto con el pedido".

### Task 4: La fila de impresión

**Files:**
- Create: `backend/src/modules/printing/{printQueue.ts,printing.controller.ts,printing.routes.ts,printWatcher.ts}`
- Modify: `backend/src/index.ts`, `backend/src/modules/orders/staleOrders.ts`
- Test: `backend/tests/unit/printQueue.test.ts`, `backend/tests/api/impresion.test.mjs`

**Interfaces:**
- Produces:

```ts
export const UNPRINTED_ALERT_MS = 60_000;
export const NO_ANSWER_MS = 60_000;
export const EXPIRES_MS = 30 * 60_000;
export function nextState(job, now: Date): "WAITING" | "RETRY_MAYBE_COPY" | "EXPIRED" | "KEEP"
export async function claimNextJob(printerId: number, now?: Date): Promise<ClaimedJob | null>
export async function finishJob(jobId: string, result: { ok: true } | { ok: false; error: string }): Promise<void>
```

| Ruta | Rol | Uso |
|---|---|---|
| `GET /api/printing` | Dueño, caja, mesero | Impresora, estado y comandas sin imprimir |
| `PUT /api/printing/printer` | Dueño | Elegir forma y ancho de papel |
| `POST /api/printing/test` | Dueño | Comanda de prueba |
| `PUT /api/printing/station` | Dueño, caja | "Este equipo imprime"; reemplaza al anterior |
| `POST /api/printing/station/next` | Dueño, caja, mesero | Tomar la siguiente, solo desde el equipo elegido |
| `POST /api/printing/jobs/:id/done` | Dueño, caja, mesero | Enviada a la impresora, o avisada a mano |
| `POST /api/printing/tickets/:id/copy` | Dueño, caja | Reimprimir marcada como COPIA |

- `claimNextJob` toma la más antigua con `updateMany` condicionado a `WAITING`, para que solo un equipo la reciba.
- `printWatcher` revisa cada 15 segundos: avisa las no impresas, vence las de más de 30 minutos y recuerda "¿Ya está listo?" según `readyReminderMin`. El recordatorio se repite cada 10 minutos.
- [ ] **Step 1: Pruebas que fallan:** dos equipos piden a la vez y solo uno recibe; otro local no ve ni toma la comanda (404); una de 31 minutos no sale y queda por decidir; la copia lleva `isCopy`; un equipo no elegido recibe 409.
- [ ] **Step 2:** Ver que fallan, implementar y correr todo.
- [ ] **Step 3:** Commit "Agrega la fila de impresión".

### Task 5: Imprimir desde un equipo del local

**Files:**
- Create: `frontend/src/components/PrintStation.tsx`, `frontend/src/components/UnprintedTickets.tsx`, `frontend/src/utils/printStation.ts`, `frontend/src/styles/printing.css`
- Modify: `frontend/src/utils/comanda.ts`, `frontend/src/App.tsx`, `frontend/src/pages/{Orders,POS,TablesPage}.tsx`

**Interfaces:**
- Consumes: rutas de la tarea 4 y el evento `print-jobs-changed`.
- Produces: `ComandaData` suma `kind`, `number`, `voided: ComandaItem[]`, `isCopy`, `maybeCopy` y `paperWidth`. `printComanda` imprime desde un marco oculto, sin ventana emergente.

- [ ] **Step 1:** El equipo elegido muestra una barra "Comanda nueva · Mesa 4 · **Imprimir**", con sonido. Un toque abre la impresión del equipo y pasa a la siguiente.
- [ ] **Step 2:** Interruptor "Imprimir sin tocar", apagado al inicio, con la guía para Chrome en Windows. Si no hay respuesta del equipo, la comanda queda visible en la barra.
- [ ] **Step 3:** En todas las pantallas del local, aviso "Hay N comandas sin imprimir" con las tres acciones del diseño.
- [ ] **Step 4:** En `TICKETS`, los botones de imprimir de Pedidos, Caja y Mesas mandan una **copia** a la fila. Un carrito sin enviar no imprime.
- [ ] **Step 5:** Revisar en navegador a 320, 390, 768 y 1366, con ancho de papel 58 y 80: nombres largos, 20 platos, opciones, notas y anulados. Los anulados llevan la palabra "ANULADO", no solo una raya.
- [ ] **Step 6:** Commit "Imprime las comandas desde un equipo del local".

### Task 6: Elegir la variante y ajustar las pantallas

**Files:**
- Create: `frontend/src/components/settings/KitchenTab.tsx`
- Modify: `Settings.tsx`, `useLocalSettings.ts`, `App.tsx`, `TeamTabs.tsx`, `Kitchen.tsx`, `Orders.tsx`, `POS.tsx`, `TablesPage.tsx`, `Reports.tsx`, `restaurants.controller.ts`, `reports.controller.ts`
- Test: ampliar `backend/tests/api/impresion.test.mjs`

- [ ] **Step 1:** `PUT /api/printing/mode` con `{ mode }`, solo el dueño. Responde 409 si se pide `TICKETS` sin una prueba impresa. Al activar, crea las comandas de lo que está en cocina y devuelve cuántas. Probarlo antes de implementarlo.
- [ ] **Step 2:** Sección Cocina con los tres pasos del diseño. En la entrega 1 el paso 2 solo ofrece "Un equipo del local"; "Impresora directa" aparece al terminar la tarea 8.
- [ ] **Step 3:** Pedidos: **"Está listo"** para llevar y domicilio, y **"Liberar mesa"** cuando se cobró antes.
- [ ] **Step 4:** Al cancelar, pregunta "¿La comida ya se preparó?".
- [ ] **Step 5:** Ocultar el menú Cocina, el rol Cocina al crear personal, los avisos de "casi listo" y los reportes por cocinero. Quien tenga rol Cocina ve "Este local trabaja con comandas impresas".
- [ ] **Step 6:** Caja: "Ya está en cocina" pasa a "Comanda enviada", con el botón Cobrar disponible.
- [ ] **Step 7:** Recorrido completo en navegador: mesa, QR, para llevar, domicilio, cuentas separadas, mesas unidas y cobro antes. Repetirlo en `SCREEN` para confirmar que nada cambió.
- [ ] **Step 8:** Documentar en `SISTEMA_GOEATS_DOCUMENTACION.md`. Commit "Deja elegir entre pantalla y solo comandas".

**Fin de la entrega 1.** Falta probar en un Android, un iPad y una impresora reales.

### Task 7: Impresora directa Epson, en el servidor

**Files:**
- Create: `backend/src/modules/printing/{epsonXml.ts,epson.controller.ts}`
- Modify: `printing.routes.ts`, `index.ts`
- Test: `backend/tests/unit/epsonXml.test.ts`, `backend/tests/api/epson.test.mjs` (impresora simulada)

**Interfaces:**
- Consumes: `claimNextJob`, `finishJob`.
- Produces:

```ts
export function buildEpsonXml(ticket: TicketView, jobId: string, paperWidth: 58 | 80): string
export function readEpsonResult(responseFile: string): { jobId: string; ok: boolean; error: string | null } | null
```

`POST /api/print/epson/:key`, sin sesión. Según el [manual de Epson](https://files.support.epson.com/pdf/pos/bulk/server_direct_print_um_en_revk.pdf), la impresora envía `application/x-www-form-urlencoded`:

| `ConnectionType` | Respuesta |
|---|---|
| `GetRequest` | Sin comandas: cuerpo vacío. Con comanda: `text/xml; charset=utf-8`, `PrintRequestInfo Version="2.00"`, `devid` `local_printer`, `printjobid` y los datos en ePOS-Print XML |
| `SetResponse` | Leer `ResponseFile`, cerrar la comanda y responder vacío |

- La clave es de 128 bits, se muestra una sola vez y se guarda su hash. "Cambiar clave" anula la anterior. No se escribe en los registros. Clave desconocida: 404.
- Todo texto se escapa para XML: nombres y notas los escribe el cliente.
- `lastSeenAt` se guarda como máximo cada 20 segundos. Sin señal por 1 minuto se muestra "No responde".
- La cola interna de la impresora debe quedar apagada; con ella encendida confirma al recibir, no al imprimir.
- [ ] **Step 1:** Usar como datos de prueba los ejemplos del manual (páginas 48 a 52): `ResponseFile` trae `printjobid` y `<response success="true|false" code="...">`. Los del fallo vienen con etiquetas mal cerradas, así que la lectura no debe depender de un XML perfecto. Confirmar ahí el largo permitido de `printjobid`.
- [ ] **Step 2: Pruebas que fallan:** sin comandas responde vacío; entrega una y la confirma; sin papel la reintenta y avisa; sin respuesta por 1 minuto sale una vez con "POSIBLE COPIA"; confirmar dos veces no cambia nada; una clave no cierra comandas de otro local; una nota con `<`, `&` y emoji produce XML válido.
- [ ] **Step 3:** Implementar, correr todo y commit "Conecta impresoras Epson directas".

### Task 8: Conectar la impresora directa

**Files:** Modify: `KitchenTab.tsx`, `printing.css`, documentación.

- [ ] **Step 1:** Guía de tres pasos: conectar la impresora a la red, abrir su configuración y pegar la dirección que da GoEats, tocar "Imprimir prueba". Botón para copiar la dirección. Intervalo recomendado: 5 segundos.
- [ ] **Step 2:** Estado en vivo: Esperando la primera conexión, Conectada, No responde, Sin papel.
- [ ] **Step 3:** **Prueba con una Epson real** antes de ofrecerla: tildes y ñ, corte, papel de 58 y 80, sin papel, tapa abierta, apagarla a la mitad y cortar internet. Sin esta prueba la opción queda oculta.
- [ ] **Step 4:** Commit "Agrega la guía de la impresora directa".

### Task 9: Cocina y bar por separado

**Files:** Modify: `kitchenTickets.ts`, `KitchenTab.tsx`, `Menu.tsx`, `menu.controller.ts`. Test: ampliar `comandas.test.mjs`.

GoEats ya crea las áreas Cocina y Bar en cada local, y cada plato puede tener la suya.

- [ ] **Step 1: Pruebas que fallan:** una hamburguesa y una cerveza crean dos trabajos, cada uno con sus líneas; un área sin impresora usa la principal; un plato sin área va a la principal; ningún plato queda sin imprimir; anular la cerveza imprime solo en el bar.
- [ ] **Step 2:** `PrintJob` suma `areaId`; al crear la comanda se separa por la impresora de cada área.
- [ ] **Step 3:** Pantalla para agregar impresoras y elegir área por categoría completa, sin ir plato por plato.
- [ ] **Step 4:** Commit "Separa las comandas de cocina y bar".

## Antes de usarlo en un restaurante

1. Copia de respaldo y migración en la base real, con autorización.
2. Prueba con la impresora de ese local.
3. Un turno en un solo restaurante, con la pantalla de cocina como respaldo.
4. Después, ofrecerlo a los demás.
