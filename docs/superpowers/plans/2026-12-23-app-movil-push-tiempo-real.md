# App móvil, notificaciones push y tiempo real. Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que nadie tenga que recargar GoEats, ni en la web ni en el celular; que los avisos lleguen con la app cerrada; y que las apps queden listas para Google Play y App Store.

**Architecture:** Primero el tiempo real, que sirve igual a la web y a la app. Después las sesiones por aparato y una fila de avisos en el servidor, que los envía por Firebase. Por último, la web actual se empaqueta con Capacitor en dos apps con funciones propias del teléfono.

**Tech Stack:** Node 24, Express 4, TypeScript, Prisma 6, MySQL, Socket.io 4, `node:test`; React 19, Vite 8; Capacitor 9; Firebase Cloud Messaging (FCM).

**Spec:** la parte 1 de este documento.

---

# Parte 1. Diseño

## 1. Cómo está hoy

| Tema | Lo que hay | Lo que falta |
|---|---|---|
| Tiempo real | Pedidos, cocina, caja, mesas, reservas, reparto y saldos ya se actualizan solos | El menú, los precios, los agotados, abrir o cerrar el local, Ajustes, inventario y personal no avisan a las otras pantallas |
| Cliente sin cuenta (QR de mesa) | Pregunta cada 15 segundos | No puede conectarse al tiempo real: el servidor exige una cuenta |
| Avisos | Suenan con la página abierta | Con la página cerrada no llega nada. El receptor (`sw.js`) existe, pero el servidor nunca envía |
| Sesión | Dura 8 horas; cliente y caja salen tras 1 hora sin uso | En un teléfono habría que entrar varias veces al día y se perderían avisos |
| App | `goeats_customer_app`, en Flutter: solo cliente, 2.306 líneas, sin cambios desde el 5 de noviembre | No tiene push, opciones de platos, ubicaciones guardadas, QR ni pasos del pedido, ni motorizado, ni restaurante |

## 2. Cómo se construye la app

| Camino | A favor | En contra | |
|---|---|---|---|
| **Capacitor**: la web actual dentro de una app, con funciones del teléfono | Una sola programación para web, Android e iPhone. Todo lo ya hecho sirve | Hay que cuidar que se sienta como app y no como página | **Elegido** |
| Terminar la app Flutter | Muy fluida | Rehacer todas las pantallas y mantener cada cambio dos veces | Descartado |
| React Native | Fluida, mismo lenguaje | También hay que rehacer todas las pantallas | Descartado |

La carpeta Flutter no se borra: queda como está y sin uso, hasta que el dueño decida.

**Riesgo principal:** Apple rechaza las apps que son solo una página empaquetada (regla 4.2). Por eso la app lleva sus archivos adentro, no abre la web, e incluye avisos push, ubicación, cámara, compartir, vibración, botón Atrás y pantalla propia sin internet.

## 3. Dos apps con la misma programación

| App | Para quién | Por qué aparte |
|---|---|---|
| **GoEats** | Clientes | Limpia y sin permisos delicados: más fácil de aprobar |
| **GoEats Socios** | Motorizados y restaurantes (dueño, caja, mesero, cocina) | Usa la ubicación con la pantalla apagada y avisos insistentes. Si una tienda la observa, no frena la de clientes |

El Administrador sigue en la web. Si alguien entra en la app equivocada, se le dice cuál es la suya, con el botón para abrirla.

## 4. Tiempo real en todo

Regla única: **el servidor avisa qué cambió y cada pantalla vuelve a pedir solo eso.**

- El aviso lleva el tema, nunca datos privados.
- Al volver la señal, al abrir la app o al regresar a la pestaña, todo se pone al día solo. Así no importa si se perdió un aviso.
- Sin conexión se ve "Sin conexión. Reconectando…" y los últimos datos. Mientras dure, se reintenta cada 20 segundos.
- El cliente sin cuenta también recibe los cambios del menú y de su pedido, pero nada más: su conexión solo escucha.
- Si alguien está escribiendo en un formulario, un cambio de fuera **no** le borra lo escrito.
- Se quitan los botones "Actualizar". Queda solo el reintento cuando algo falla.
- Meta: un cambio se ve en las otras pantallas en menos de 2 segundos con señal normal.

## 5. Notificaciones push

### Quién recibe qué

| Persona | Avisos |
|---|---|
| Cliente | Pedido aceptado, en cocina, listo para retirar, motorizado asignado, en camino, entregado, cancelado; reserva confirmada o rechazada; "califica tu pedido" |
| Restaurante (caja y dueño) | Pedido nuevo, pedido sin aceptar, reserva nueva, listo sin motorizado |
| Mesero | Plato listo, pedido desde una mesa |
| Cocina | Pedido nuevo (solo cocina con pantalla) |
| Motorizado | Pedido disponible cerca, su pedido está listo, pedido cancelado, recarga aprobada o rechazada |

Las promociones nunca van mezcladas con estos avisos. Exigen permiso aparte (regla 4.5.4 de Apple) y quedan fuera de este plan.

### Cómo se hace confiable

1. **Primero se guarda, después se envía.** Si el servidor se reinicia, el aviso sale al volver.
2. **Reintentos** a los 5, 15, 45 y 120 segundos si falla Firebase.
3. **Caducan.** "Pedido nuevo" vence a los 15 minutos, cuando el pedido se cancela solo; "en camino", a la hora. Nadie recibe avisos viejos.
4. **Sin repetidos.** Cada aviso tiene una clave única por aparato.
5. **El pedido nuevo insiste** a los 0, 1, 3 y 5 minutos, hasta que alguien lo acepte o rechace.
6. **Los aparatos muertos se borran** cuando Firebase dice que ya no existen.
7. **Al tocar el aviso** se abre ese pedido, aunque la app estuviera cerrada.
8. **Con la app a la vista** sale el aviso de GoEats, no dos.
9. **"Probar avisos"** en cada aparato: dice si el permiso está dado y si el aviso llegó de verdad.
10. **Nada privado en la pantalla bloqueada:** ni dirección, ni teléfono, ni código de entrega.

**Límite real:** nadie puede garantizar el 100 %. Un teléfono apagado, sin internet, con el permiso negado o con ahorro extremo de batería no recibe a tiempo. Por eso el restaurante mantiene su pantalla y el pedido sin aceptar sigue insistiendo.

**En la web:** los avisos con el navegador cerrado funcionan en Chrome, Edge y Firefox mientras el navegador siga activo en el equipo. En iPhone, solo si el cliente agregó GoEats a su pantalla de inicio; para los demás está la app.

## 6. Sesión en el teléfono

- La app mantiene la sesión 90 días desde el último uso. La llave se guarda cifrada en el teléfono y cambia en cada renovación.
- La web sigue igual: 8 horas y cierre por falta de uso, porque una caja la usan varias personas.
- Cambiar la clave, desactivar la cuenta o tocar "Cerrar sesión" corta el acceso y los avisos de ese aparato.
- En el perfil: "Mis aparatos", con opción de cerrar cualquiera.

## 7. Ubicación del motorizado

- Solo se comparte **con un pedido en curso**, también con la pantalla apagada o con Waze abierto. Android muestra el aviso fijo "GoEats está compartiendo tu ubicación".
- Empieza cuando el motorizado toca el botón con la app abierta, y se corta sola al entregar o cancelar. Según la guía de Android, así no hace falta el permiso de "ubicación todo el tiempo", que tiene una revisión más estricta. Se confirma en un teléfono real.
- Antes de pedir el permiso se explica para qué sirve. Si lo niega, puede trabajar, pero el cliente no ve el mapa en vivo.

## 8. Reglas de las tiendas que cambian el producto

| Regla | Decisión |
|---|---|
| Comida y otros bienes físicos no usan el cobro de Apple | Los pedidos se pagan como hoy |
| Una suscripción digital puede exigir el cobro de Apple o Google; los bienes y servicios físicos, no | **GoEats Plus se vende dentro de la app con PayPhone** (decisión del dueño, 24 dic). Se presenta como lo que es: ahorro en comida y envíos reales. Ver sección 13 |
| Recargar saldo del motorizado | No es una compra del consumidor, pero Apple podría objetarlo. Se explica en la revisión. Si lo rechazan, en iPhone se recarga desde la web |
| Si hay entrada con Google o Facebook, Apple exige otra opción equivalente | La primera versión entra **solo con correo y clave**. Quien se registró con Google crea su clave con "¿Olvidaste tu contraseña?" |
| Borrar la cuenta dentro de la app y también desde una página web | Existe para clientes. Falta en motorizado y personal, y la página pública `/eliminar-cuenta` |
| Cuenta de prueba para los revisores | Un restaurante, un cliente y un motorizado de demostración en el servidor publicado, siempre abiertos |
| Sin funciones simuladas | El pago con tarjeta de mentira y el simulador de reparto no entran en la versión de tienda |

## 9. Lo que solo puede hacer el dueño

| Qué | Costo | Cuándo |
|---|---|---|
| **Publicar GoEats en internet** con dominio, HTTPS y copias de seguridad. La app no puede usar un servidor local | Según el servidor | Antes de la Entrega 3 en teléfonos reales |
| Cuenta Google Play | 25 USD, una vez | Ya: la verificación tarda |
| Cuenta Apple Developer | 99 USD al año | Ya |
| Número D-U-N-S, si la cuenta de Apple va a nombre de la empresa | Consultar | Antes de la cuenta de Apple |
| Proyecto de Firebase | El envío de avisos no tiene costo | Entrega 2 |
| Un Android y un iPhone reales | — | Entrega 3 |
| 12 personas que prueben la app 14 días seguidos | — | Solo si la cuenta de Google es **personal** y nueva |

**Recomendación:** abrir las cuentas a nombre de la empresa. La tienda muestra ese nombre, y la regla de los 12 probadores se dirige solo a cuentas personales.

**iPhone sin Mac:** Capacitor 9 pide Xcode 27, que solo corre en Mac. Como aquí se trabaja en Windows, la versión de iPhone se arma en un servicio con Mac en la nube. Eso exige subir el código a ese servicio y necesitará autorización cuando llegue el momento.

## 10. Entregas

| | Qué queda funcionando | Necesita del dueño |
|---|---|---|
| **1. Todo en tiempo real** | Nadie recarga: menú, precios, agotados, local abierto o cerrado, Ajustes, QR sin cuenta | Nada. Se hace en local |
| **1B. Promociones y Plus con PayPhone** | Platos en promoción en todos los locales, mejor precio para Plus y cobro real de Plus | Cuenta de PayPhone Business y sus credenciales |
| **2. Avisos y sesiones** | Fila de avisos, sesiones por aparato, push en la web y "Probar avisos" | Proyecto de Firebase para el envío real |
| **3. App GoEats (clientes)** | App Android e iPhone con push | Servidor publicado, cuentas y teléfonos |
| **4. App GoEats Socios** | Motorizado con ubicación y restaurante con avisos insistentes | Lo mismo |
| **5. Tiendas** | Fichas, capturas, formularios, prueba cerrada y envío | Aceptar términos y tocar "Enviar" |

La aprobación la deciden Apple y Google. Podemos dejarlo listo y corregir lo que observen, pero no prometer una fecha.

## 11. Librerías nuevas

Aprobar una entrega aprueba las suyas, no las de las siguientes.

| Entrega | Librerías |
|---|---|
| 1 | Ninguna |
| 2 | `firebase-admin` (servidor), `firebase` (web, se descarga solo al activar avisos) |
| 3 | `@capacitor/core`, `cli`, `android`, `ios`, `app`, `browser`, `camera`, `geolocation`, `haptics`, `keyboard`, `network`, `share`, `splash-screen`; `@capacitor-firebase/messaging` 9; un almacén cifrado compatible con Capacitor 9, por elegir y mostrar antes de instalar |
| 4 | Ninguna: se hizo con código propio en lugar de `@capacitor-community/background-geolocation` |

## 12. Fuera de este plan

Promociones por push, widgets, entrada con Google, Apple o Facebook en la app, app del Administrador y pedidos sin internet.

## 13. GoEats Plus con PayPhone, sin salir de la app

- El cliente toca "Pagar" y PayPhone se abre en una **ventana segura encima de la app**. Al terminar se cierra sola y vuelve a su compra. PayPhone prohíbe mostrar su página incrustada (`webview` o `iframe`), por eso se usa la ventana del sistema y no una pantalla nuestra.
- GoEats nunca ve ni guarda los datos de la tarjeta.
- El servidor crea el cobro con el precio del plan y lo confirma con PayPhone. Plus se activa **solo** si PayPhone responde aprobado, con el mismo valor y la misma compra. Lo que diga el teléfono no cuenta.
- PayPhone devuelve el dinero si no se confirma en 5 minutos. Si PayPhone no contesta al confirmar, el servidor vuelve a preguntar cada 30 segundos, aunque el cliente cierre la app. Solo puede preguntar si el cliente alcanzó a volver, porque ahí llega el número del pago; si cierra antes, no hay Plus y PayPhone devuelve el dinero solo.
- Un pago con respuesta dudosa (otro valor, o PayPhone no lo reconoce tras un corte) no activa nada: queda en Pagos para que lo revise el Administrador.
- Confirmar dos veces el mismo pago no suma dos meses.
- Primera versión: se paga por período, sin renovación automática, con recordatorio 3 días antes. Guardar la tarjeta para renovar sola pide una autorización de PayPhone de 3 a 5 días hábiles; va después.
- PayPhone publica un costo de 5 % + IVA por cobro con tarjeta. Hay que contarlo en el precio de Plus.
- El mismo camino sirve luego para la recarga del motorizado y para pagar pedidos con tarjeta.

**En las tiendas.** Google excluye de su cobro los servicios físicos y nombra el reparto de comida. Apple pide otro medio de pago para bienes y servicios que se consumen fuera de la app, y su cobro para funciones digitales. Plus encaja en lo primero **si todos sus beneficios son sobre comida y envíos**: no se le suman beneficios digitales, como quitar anuncios o insignias. La decisión final es de Apple. Se explica en la nota al revisor; si lo rechazara, en iPhone habría que ofrecer además el cobro de Apple.

## 14. Platos en promoción

Hoy un plato puede tener precio de promoción con fecha de fin, igual para todos. Plus solo da envío gratis.

| | Precio de ejemplo |
|---|---|
| Normal | $8,00 |
| Promoción, para todos | $6,50 |
| Promoción Plus | $5,50 |

- Cada local debe tener **al menos una promoción activa para todos** y, en ella, un precio Plus menor. El Administrador puede subir ese mínimo.
- El precio Plus siempre es menor que el de promoción; el servidor lo exige.
- Quien no es Plus ve los dos precios: "Con Plus: $5,50". Es la mejor invitación a suscribirse.
- El precio lo decide el servidor según la cuenta. En la mesa, el cliente Plus lo recibe si pide desde su cuenta; en caja, si el cajero lo busca por su cédula.
- La promoción la asume el restaurante, y se le dice claramente al crearla.
- Si un local se queda sin promoción: aviso al dueño 3 días antes y el día que vence. El Administrador ve la lista. **No se apaga el local ni se inventa un descuento.**
- Un local nuevo elige su plato en promoción antes de poder aparecer en la lista de restaurantes. Los actuales siguen visibles y reciben el aviso.
- Las promociones salen primero en el menú y en "Promociones" del inicio.

---

# Parte 2. Implementación

Las entregas 1 y 2 están detalladas. De la 3 a la 5 se fijan decisiones, archivos y pruebas de aceptación; su paso a paso se escribe al empezar cada una, porque depende de las versiones y cuentas de ese día.

## Global Constraints

- Trabajo solo local: sin push y sin PR.
- Migraciones solo aditivas, probadas en la base desechable (puerto 3319), nunca en la compartida.
- No instalar librerías fuera de la tabla de la sección 11.
- Textos de pantalla en español sencillo; comentarios de código en inglés.
- Fondo blanco siempre; botones, bordes y tipografía actuales; desde 320 px.
- ESLint no pasa de 290 avisos. Pruebas unitarias, de API y `build` en verde antes de cada commit.
- Los eventos no llevan nombres, teléfonos, direcciones ni valores. Los push no llevan dirección, teléfono ni código de entrega.
- Los eventos actuales se conservan: lo nuevo se suma.
- Las llaves de Firebase, Apple y Android nunca entran al repositorio, que es público.
- Commit por ruta, terminado en `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

- **Formulario a medio escribir** cuando llega un cambio de fuera: lo escrito se conserva (Tarea 1.3).
- **Señal que va y viene:** al reconectar se pide todo una sola vez, no una vez por evento (Tarea 1.2).
- **Dos personas en el mismo teléfono:** la segunda no recibe avisos de la primera (Tarea 2.3).
- **Pedido aceptado entre dos insistencias:** la siguiente ya no suena (Tarea 2.4).
- **Dos renovaciones de sesión a la vez**, o una respuesta perdida: nadie queda fuera de su cuenta (Tarea 2.1).

---

## Entrega 1. Todo en tiempo real

> **Hecha el 24/12/2026.** Diferencias con lo escrito: (1) el servidor manda un solo aviso, `live`, con los temas que cambiaron; (2) se guardó en un solo commit; (3) al cambiar de cuenta en otra pestaña se conserva la recarga: es la única forma segura de que no quede en pantalla ningún dato de la cuenta anterior.

### Tarea 1.1: El servidor avisa todo cambio

**Files:**
- Create: `backend/src/config/live.ts`, `backend/tests/api/live.test.mjs`, `backend/tests/unit/live.test.ts`
- Modify: `backend/src/config/socket.ts`; controladores de `menu`, `restaurants`, `tables`, `inventory`, `purchases`, `clients`, `cash`, `support`, `saas`, `saas-categories`

**Interfaces (Produces):**
```ts
export type LiveTopic =
  | "menu" | "restaurant" | "restaurants-list" | "tables" | "staff"
  | "registers" | "inventory" | "customers" | "support" | "categories";
export const publicRoom: (restaurantId: number) => string; // `public-${id}`
export const PUBLIC_LIST_ROOM = "public-list";
// Emits "live" with { topics } to the staff, and to the public rooms when the topic is public
export function publishRestaurant(io: Server | null | undefined, restaurantId: number, ...topics: LiveTopic[]): void;
export function publishAdmin(io: Server | null | undefined, ...topics: LiveTopic[]): void;
```
Públicos: `menu` y `restaurant` van a `publicRoom`; `restaurant` llega también a `PUBLIC_LIST_ROOM` como `restaurants-list`. `staff`, `registers`, `inventory` y `customers` **nunca** salen a salas públicas.

- [x] **Step 1: Pruebas que fallan.** Unitaria con un `io` falso que anota sala y evento:
  - `menu reaches the staff and the public page`
  - `inventory never reaches public rooms`

  De API, con dos conexiones:
  - `changing a price sends "live" with topic menu to the other device in under 2 s`
  - `closing the restaurant reaches the public list`
  - `another restaurant receives nothing`
  - `a failed change (400) sends nothing`
- [x] **Step 2:** `npm run test:unit` y `npm run test:api`. Expected: FAIL, `live.ts` no existe.
- [x] **Step 3: Implementar.** Se llama después de guardar y antes de responder. Revisar las 38 rutas que modifican datos en `menu`, `restaurants`, `tables`, `inventory`, `clients` y `purchases`, y anotar en el commit las que no necesitan aviso y por qué.
- [x] **Step 4:** Pasar las pruebas. Expected: PASS.
- [x] **Step 5: Commit** `feat: avisar en vivo los cambios de menú, local y ajustes`

### Tarea 1.2: Una sola forma de escuchar en las pantallas

**Files:**
- Create: `frontend/src/utils/refreshQueue.ts`, `frontend/src/hooks/useLive.ts`, `frontend/src/components/ConnectionBar.tsx`, `backend/tests/unit/refreshQueue.test.ts`
- Modify: `frontend/src/context/SocketContext.tsx`, `frontend/src/App.tsx`

**Interfaces (Produces):**
```ts
// Pure: joins many requests into one and never overlaps two loads
export function createRefreshQueue(load: () => Promise<void>, waitMs: number): { request(): void; stop(): void };

export function useLive(
  on: { topics?: LiveTopic[]; events?: string[] },
  reload: () => Promise<void> | void,
  options?: { waitMs?: number; enabled?: boolean } // 400 ms, true
): void;
```
`useLive` recarga con sus temas y eventos, con `connect`, con `online` y al volver a la vista. Mientras no hay conexión y la pantalla está a la vista, recarga cada 20 s; conectado, no hace sondeos.

- [x] **Step 1: Pruebas que fallan** de `refreshQueue`, con reloj simulado:
  - `ten requests in 400 ms load once`
  - `a request during a load runs one more load at the end`
  - `a failed load doesn't block the next one`
  - `stop cancels the pending load`
- [x] **Step 2:** Expected: FAIL.
- [x] **Step 3: Implementar.** `ConnectionBar` sale tras 3 s sin conexión, para no parpadear, con el texto "Sin conexión. Reconectando…".
- [x] **Step 4:** Expected: PASS y `build` correcto.
- [x] **Step 5: Commit** `feat: una sola forma de actualizar las pantallas en vivo`

### Tarea 1.3: Pasar todas las pantallas

**Files:** Modify las pantallas de la tabla; `frontend/src/components/settings/parts.tsx` y el archivo donde vive `useLoad`.

| Pantalla | Escucha | Se quita |
|---|---|---|
| Menú | `menu` | — |
| Ajustes (Local, Ubicación, Cobros, Servicio, Mesas, Equipo, Clientes, Inventario) | su tema | — |
| POS, Mesas | `menu`, `tables`, `restaurant` + eventos actuales | Botón "Actualizar" de Mesas |
| Clientes: inicio y Mis pedidos | `restaurants-list` + eventos actuales | Sondeo de 30 s y botón |
| Motorizado | eventos actuales | Sondeo de 15 s y botón |
| Administrador | `support`, `categories`, `restaurants-list` + actuales | Sondeo de 60 s |
| Pedidos sin motorizado | eventos actuales | Sondeo de 60 s |

El envío de ubicación del motorizado y el respaldo de 20 s de impresión se mantienen: no son recargas de pantalla. El contador de minutos del Administrador pasa a un reloj local que no pide datos.

- [x] **Step 1:** Recorrido automático con dos navegadores por pantalla. Anotar cuáles no cambian solas. Expected: Menú, Ajustes e inicio de clientes fallan.
- [x] **Step 2:** Cambiar cada pantalla a `useLive`. Los formularios guardan su propio borrador: `reload` cambia los datos de fondo, no los campos ya tocados. Si otra persona cambió lo mismo, se ve "Otra persona cambió estos datos" con "Ver lo nuevo".
- [x] **Step 3:** Si un plato del carrito se agota o cambia de precio, avisar en el carrito antes de confirmar. El servidor ya decide el precio final.
- [x] **Step 4:** Repetir el recorrido. Expected: todas cambian en menos de 2 s y ningún formulario pierde texto.
- [x] **Step 5: Commit** `feat: todas las pantallas se actualizan solas`

### Tarea 1.4: Tiempo real para clientes sin cuenta

**Files:**
- Modify: `backend/src/config/socket.ts`, `frontend/src/context/SocketContext.tsx`, `frontend/src/pages/PublicCatalog.tsx`, `frontend/src/pages/Aggregator.tsx`
- Test: `backend/tests/api/liveGuest.test.mjs`

**Interfaces (Produces):** conexión sin token con `socket.data.user = null`; eventos del cliente `watch-restaurant` `{ slug }`, `watch-list` y `watch-table-order` `{ slug, orderId, token }`. Este último usa la **misma comprobación** que `/restaurants/public/catalog/:slug/order-status/:id`, extraída a una función compartida.

- [x] **Step 1: Pruebas que fallan:**
  - `a guest hears the menu of the restaurant it watches`
  - `a guest with a wrong token doesn't join the order`
  - `a guest can't use join-order and never receives new-order`
  - `an invalid token is rejected, not treated as a guest`
  - `a guest can watch 5 orders at most`
  - `too many guest connections from one address are rejected`
- [x] **Step 2:** Expected: FAIL (hoy se rechaza la conexión sin token).
- [x] **Step 3: Implementar.** El límite es solo para conexiones sin cuenta. Probarlo pensando en un local: todas sus mesas salen a internet por la misma dirección. Usar 60 por minuto y dejar el valor en `env.ts` como `GUEST_SOCKETS_PER_MINUTE`; quien pase el límite sigue con el respaldo de 20 s. Quitar el sondeo de 15 s.
- [x] **Step 4:** Expected: PASS. En el navegador, el QR muestra "En cocina" sin recargar.
- [x] **Step 5: Commit** `feat: tiempo real en el QR y en la web sin cuenta`

### Tarea 1.5: Cierre de la entrega

- [x] Recorrido completo cortando el servidor 30 s: la barra sale, al volver todo se pone al día y no hay errores en la consola.
- [x] Cambio de cuenta en otra pestaña (`AuthContext`) sin recargar la página: se reemplaza la sesión en memoria. Probar que no quede ningún dato de la cuenta anterior; si queda, se conserva la recarga y se deja escrito.
- [x] Todas las pruebas, `build`, ESLint y `docs/SISTEMA_GOEATS_DOCUMENTACION.md` al día.

---

## Entrega 1B. Promociones y Plus con PayPhone

**Decisiones fijas:** `MenuItemVariant.plusPromoPrice Float?`; `getEffectivePrice(variant, { isPlus, now })` en `utils/promotions.ts`, usado por web, mesa, caja y reportes; el mínimo de promociones en la configuración general. Pagos en `modules/payments/`: modelo `PaymentIntent` (compra, valor en centavos, `clientTransactionId` único, estado, vencimiento), `Prepare` y `V2/Confirm` de PayPhone detrás de una interfaz que las pruebas reemplazan. Credenciales solo en el servidor.

**Pruebas que mandan:** el precio Plus no se cobra a quien no es Plus ni a un Plus vencido; Plus no puede costar igual o más que la promoción; un pago aprobado con otro valor no activa nada; confirmar dos veces activa una vez; si PayPhone no contesta al confirmar, el servidor insiste y activa Plus; un pago cancelado no activa; al vencer Plus a mitad de compra, el cliente ve el precio nuevo antes de confirmar.

**Estado: programada y probada en local (24 dic).**

- [x] Precio Plus por plato, igual en web, mesa, caja y agregados a un pedido
- [x] Mínimo de platos por local, aviso al dueño, correos y lista del Administrador
- [x] Local nuevo oculto hasta tener su primera promoción
- [x] Compra de Plus con PayPhone, y página de demostración mientras no haya cuenta
- [x] "Cliente Plus" en caja, por cédula
- [ ] Cobro real con la cuenta PayPhone Business del dueño, con dominio y HTTPS
- [ ] La ventana de pago dentro de la app (Entrega 3)

---

## Entrega 2. Avisos y sesiones por aparato

> **Hecha el 24 dic 2026, solo en local.** Cambios frente a lo escrito abajo:
> - **Sin `firebase-admin`:** el servidor usa la API de Firebase directamente con las librerías que ya tenía. En la web sí se agregó `firebase`, que se descarga solo al activar los avisos.
> - **Un solo punto mira los pedidos** cada 2 segundos (`notices.service.ts`), en vez de tocar los 20 lugares que los cambian. Guarda hasta dónde avisó en `OrderPushState`.
> - **`cancelPush` no hizo falta:** antes de cada envío se vuelve a mirar el pedido.
> - **Falta:** crear el proyecto de Firebase y probar en teléfonos reales.

### Tarea 2.1: Sesión por aparato

**Files:**
- Create: `backend/src/modules/devices/{devices.service,devices.controller,devices.routes}.ts`, migración `sesiones_y_avisos`, `backend/tests/api/devices.test.mjs`
- Modify: `backend/prisma/schema.prisma`, `backend/src/config/session.ts`, `backend/src/modules/auth/auth.controller.ts`

**Interfaces (Produces):**
```prisma
model Device {
  id            Int       @id @default(autoincrement())
  userId        Int
  app           String    @db.VarChar(20)  // "web" | "goeats" | "socios"
  platform      String    @db.VarChar(20)  // "web" | "android" | "ios"
  label         String    @db.VarChar(80)
  refreshHash   String?   @unique @db.VarChar(64)
  previousHash  String?   @db.VarChar(64)
  rotatedAt     DateTime?
  passwordStamp String    @db.VarChar(16)
  pushToken     String?   @unique @db.VarChar(512)
  pushTokenAt   DateTime?
  pushEnabled   Boolean   @default(true)
  lastSeenAt    DateTime  @default(now())
  revokedAt     DateTime?
  createdAt     DateTime  @default(now())
  user          User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@index([userId, revokedAt])
}
```
`POST /api/auth/refresh` `{ refreshToken }` → `{ token, refreshToken }`; `GET /api/devices`; `DELETE /api/devices/:id`. El login entrega `refreshToken` solo a las apps. El JWT lleva `deviceId`, y un aparato cerrado deja de servir de inmediato.

- [x] **Step 1: Pruebas que fallan:**
  - `refresh gives a new key and the old one stops working after 60 s`
  - `two refreshes at once both keep the session` (la llave anterior vale 60 s)
  - `reusing an old key after 60 s closes that device`
  - `changing the password closes the other devices`
  - `90 days without use expires`
  - `the web login has no refreshToken`
  - `nobody closes another user's device`
- [x] **Step 2:** Expected: FAIL.
- [x] **Step 3: Implementar** con llave aleatoria de 32 bytes; se guarda solo su SHA-256. Si dentro de los 60 s llega la llave anterior, se entrega otra válida.
- [x] **Step 4:** Expected: PASS, y las pruebas de sesión actuales siguen en verde.
- [x] **Step 5: Commit** `feat: sesiones por aparato`

### Tarea 2.2: Fila de avisos

**Files:**
- Create: `backend/src/modules/push/{pushQueue,pushSender,pushRules}.ts`, `backend/tests/unit/pushRules.test.ts`, `backend/tests/api/push.test.mjs`
- Modify: `backend/prisma/schema.prisma`, `backend/src/config/env.ts`, `backend/.env.example`, `backend/src/index.ts`

**Interfaces (Produces):**
```prisma
model PushMessage {
  id          Int       @id @default(autoincrement())
  deviceId    Int
  kind        String    @db.VarChar(40)
  title       String    @db.VarChar(80)
  body        String    @db.VarChar(200)
  url         String    @db.VarChar(200)
  dedupeKey   String    @unique @db.VarChar(120)
  status      String    @default("PENDING") @db.VarChar(12) // PENDING SENT FAILED EXPIRED CANCELLED
  attempts    Int       @default(0)
  sendAt      DateTime  @default(now())
  expiresAt   DateTime
  sentAt      DateTime?
  openedAt    DateTime?
  lastError   String?   @db.VarChar(200)
  createdAt   DateTime  @default(now())
  device      Device    @relation(fields: [deviceId], references: [id], onDelete: Cascade)
  @@index([status, sendAt])
}
```
```ts
export type PushResult = "sent" | "dead-token" | "retry" | "failed";
export interface PushNotice { kind: string; title: string; body: string; url: string; dedupeKey: string; ttlMs: number }
export interface PushSender { send(message: PushMessage & { device: Device }): Promise<PushResult> }
export function nextAttempt(attempts: number, now: Date): Date | null; // 5, 15, 45, 120 s, then null
export async function enqueuePush(userIds: number[], notice: PushNotice, options?: { sendAt?: Date }): Promise<void>;
export async function cancelPush(keyPrefix: string): Promise<void>;
export function startPushQueue(sender: PushSender): NodeJS.Timeout;
```

- [x] **Step 1: Pruebas que fallan**, con un `PushSender` falso:
  - `the same notice twice is stored once per device`
  - `an expired notice is not sent`
  - `retry waits 5, 15, 45 and 120 s and then fails`
  - `a dead token is removed from the device and not tried again`
  - `a restart sends what was pending`
  - `one slow device doesn't hold the rest`
- [x] **Step 2:** Expected: FAIL.
- [x] **Step 3: Implementar.** La fila se revisa cada 2 s y apenas entra un aviso. Cada fila se aparta con `updateMany` por estado, para no enviarla dos veces. `pushSender` usa `firebase-admin` con prioridad alta, canal de Android y vencimiento. `UNREGISTERED` borra el token; `INVALID_ARGUMENT` no, porque también puede ser un mensaje mal formado. Sin las variables de Firebase, la fila no arranca y lo dice al iniciar. Los avisos de más de 30 días se borran.
- [x] **Step 4:** Expected: PASS.
- [x] **Step 5: Commit** `feat: fila de avisos push con reintentos`

### Tarea 2.3: Registrar el aparato y probar

**Files:**
- Create: `frontend/src/push/{push,pushWeb}.ts`, `frontend/src/components/PushSettings.tsx`
- Modify: `frontend/public/sw.js`, `frontend/src/context/AuthContext.tsx`, `frontend/src/components/KitchenNotificationManager.tsx`, `backend/src/modules/devices/*`
- Test: `backend/tests/api/devices.test.mjs`

**Interfaces (Produces):** `PUT /api/devices/push` `{ pushToken }`; `POST /api/devices/push/test`; `POST /api/push/:id/opened`.
```ts
export interface PushAdapter {
  status(): Promise<"granted" | "denied" | "prompt" | "unsupported">;
  enable(): Promise<void>;
  disable(): Promise<void>;
  onOpen(handler: (url: string) => void): () => void;
}
```

- [x] **Step 1: Pruebas que fallan:**
  - `the same push token moves to the new user and leaves the old one`
  - `logout removes the push token`
  - `opened only accepts notices of the caller`
- [x] **Step 2:** Expected: FAIL.
- [x] **Step 3: Implementar.** El permiso se pide después de una acción con sentido, nunca al abrir: al cliente, al enviar su primer pedido; al personal y al motorizado, con el botón "Activar avisos". Si está negado, se explica cómo activarlo en ese aparato. `sw.js` abre solo rutas propias que empiecen con `/`, y ya no manda al cliente a `/pos`.
- [x] **Step 4:** Expected: PASS. **Falta con Firebase real:** en Chrome, con la página cerrada, llega "Enviar prueba".
- [x] **Step 5: Commit** `feat: activar y probar avisos en cada aparato`

### Tarea 2.4: Conectar cada momento del pedido

**Files:**
- Create: `backend/src/modules/push/notices.ts`, `backend/tests/unit/notices.test.ts`
- Modify: los puntos que hoy emiten `new-order`, `order-status-updated`, `order-cancelled`, `kitchen-item-status-updated`, `waiter-order-notification`, `dispatch-alert`, `reservation-updated`, `rate-order` y `saas-order-changed`; `acceptanceWatcher.ts`

**Interfaces (Produces):** `noticesFor(event): { audience, notice, repeatAt?: number[] }[]`, sin base de datos ni envío.

- [x] **Step 1: Pruebas que fallan:** una por cada fila de la tabla de la sección 5, y además:
  - `a new order repeats at 0, 1, 3 and 5 min`
  - `accepting cancels the remaining repeats`
  - `with printed tickets the kitchen gets no push`
  - `only drivers online, near and allowed to take orders are told`
  - `no text includes address, phone or delivery code`
- [x] **Step 2:** Expected: FAIL.
- [x] **Step 3: Implementar.** El aviso se guarda después de confirmar el cambio. Un fallo al guardarlo se registra y no tumba el pedido. Justo antes de cada insistencia se vuelve a mirar el estado del pedido.
- [x] **Step 4:** Expected: PASS; un pedido completo de prueba deja en la fila los avisos esperados y ninguno repetido.
- [x] **Step 5: Commit** `feat: avisos push de pedidos, reservas y reparto`

### Tarea 2.5: Ver si los avisos funcionan

- [x] En el Administrador, "Avisos": enviados, fallidos, vencidos y aparatos activos de los últimos 7 días, con datos reales. "Enviado" significa que Firebase lo aceptó, y así se dice.
- [x] Pruebas, `build`, ESLint y documentación. Commit `feat: estado de los avisos en el Administrador`

---

## Entrega 3. App GoEats para clientes

> **Avance del 24 dic 2026, solo en local.** Programadas las tareas 1 a 6 para Android, y la base de GoEats Socios.
> - **Todavía no se ha armado el instalador:** en esta computadora faltan Java 21 y el Android SDK. Lo probado es la app compilada, en un navegador que imita al teléfono.
> - **iPhone:** no se creó el proyecto. Necesita un Mac y se hace con `npx cap add ios`.
> - **Almacén cifrado:** `capacitor-secure-storage-plugin` 0.15.0, elegido por el dueño. La copia de seguridad de Android queda apagada.
> - **Avisos:** se usa el token de Firebase de siempre (`getToken`), que el servidor ya entiende. El plugin lo marca como antiguo; pasar al identificador nuevo pide enviar `fid` en vez de `token`.
> - **`firebase` pasó de la versión 12 a la 13**, porque el plugin de avisos la exige.
> - La aceptación de abajo sigue pendiente: es en teléfonos reales.

**Archivos:** `frontend/capacitor.config.ts` (según `GOEATS_APP=goeats|socios`), `frontend/apps/goeats/{android,ios}`, `frontend/apps/socios/{android,ios}`, `frontend/src/platform/*` (única entrada a las funciones del teléfono), `frontend/src/push/pushNative.ts`.

**Decisiones fijas:**
- Identificadores propuestos: `ec.goeats.app` y `ec.goeats.socios`. Se confirman con el dominio real, porque **no se pueden cambiar** después de publicar.
- Al 23 de diciembre de 2026, Capacitor 9 trabaja con iPhone desde iOS 16 y Android desde la versión 8. Google exige apuntar a Android 16 (API 36) o superior; Capacitor 9 usa API 37.
- La app usa siempre las direcciones publicadas (`VITE_API_URL`, `VITE_SOCKET_URL`). CORS suma solo `https://localhost` y `capacitor://localhost`.
- Las llaves de sesión van al almacén cifrado, no a `localStorage`. El JWT queda en memoria.
- Entrada con Google o Facebook, pago simulado y simulador de reparto quedan fuera **al compilar**, no solo ocultos.
- `GET /api/app/version` → `{ minimum, latest }`: una versión muy vieja pide actualizar. El servidor sigue atendiendo a la versión anterior.

- `pushToken` guarda el identificador que entregue Firebase. El plugin 9 cambia de "token" a "Firebase Installation ID": al empezar se comprueba que `firebase-admin` lo acepte, antes de escribir el resto.

**Tareas:**
1. Base de la app: arranque, ícono, pantalla blanca de inicio, bordes seguros, teclado, botón Atrás y pantalla sin internet.
2. Sesión cifrada con renovación, y "Mis aparatos".
3. Push nativo: canales `pedidos` (urgente), `avisos` y `recordatorios` en Android; llave APNs en Firebase para iPhone; al tocar, abre el pedido.
4. Enlaces: `/r/*` y los pedidos abren la app con `assetlinks.json` y `apple-app-site-association`. El QR de mesa sigue en la web, para no obligar a instalar nada.
5. Funciones del teléfono: cámara o galería para el comprobante, ubicación, compartir y vibración. Mapas y Waze se abren en su propia app.
6. `/eliminar-cuenta` pública y borrado de cuenta en todos los perfiles, sin perder el registro contable que exige la ley.

**Aceptación, en un Android y un iPhone reales:**
- [ ] El push llega con la app abierta, en segundo plano, cerrada y con el teléfono bloqueado; 20 envíos por caso. Se anota cuántos llegan y en cuánto tiempo. Meta: 95 % en menos de 10 s con señal normal.
- [ ] Pedido completo sin recargar, incluso pasando de wifi a datos y tras 30 minutos en el bolsillo.
- [ ] Tocar el aviso con la app cerrada abre ese pedido.
- [ ] Al día siguiente, la sesión sigue abierta.
- [ ] Buscar en el paquete final confirma que no hay simuladores, llaves ni direcciones locales.

## Entrega 4. App GoEats Socios

> **Avance del 24 dic 2026, solo en local.** Programadas las tareas 1 a 5 para Android. El código Java no se ha compilado todavía, y la aceptación sigue pendiente.
> - **No se usó `@capacitor-community/background-geolocation`.** El dueño pidió no descargar nada, y un servicio propio manda la ubicación al servidor sin depender de la página.
> - **La app sí imprime**, con la ventana de impresión de Android.
> - Lo que falta está en `docs/GUIA_APPS_PARA_EL_EQUIPO.md`.

1. Inicio según el rol, con las pantallas actuales.
2. Motorizado: ubicación con la pantalla apagada solo durante un pedido. Los puntos sin señal se descartan si tienen más de 30 s; el cliente ve "Última ubicación hace X min".
3. Restaurante: sonido propio del pedido nuevo (máximo 30 s), pantalla siempre encendida en caja y cocina, y "Recibir pedidos en este aparato".
4. Guía por marca (Xiaomi, Samsung, Huawei) para que el ahorro de batería no calle los avisos. Los Huawei sin servicios de Google no reciben push por Firebase: se detecta y se avisa.
5. Comandas: desde la app se mandan a la fila; imprime el equipo que ya imprime hoy. La impresión directa es la Entrega 2 del plan de comandas.

**Aceptación:**
- [ ] Una entrega real de 20 minutos con Waze abierto y la pantalla apagada: el cliente ve moverse la moto.
- [ ] Al entregar, la ubicación se apaga en menos de 10 s.
- [ ] Un pedido sin aceptar suena a los 0, 1, 3 y 5 minutos con la tablet bloqueada, y calla al aceptarlo en otro equipo.

## Entrega 5. Tiendas

| Preparo | Hace el dueño |
|---|---|
| Nombre, descripción, capturas reales e ícono | Aprobarlos |
| Respuestas de "Seguridad de los datos" (Google) y privacidad (Apple), según lo que el sistema guarda de verdad | Revisarlas y declararlas |
| Declaración del servicio de ubicación y video corto del motorizado | Subir el video |
| Cuentas de demostración y notas para los revisores | Entregar las claves en las consolas |
| Paquetes firmados | Guardar las llaves de firma con copia: sin ellas no hay actualizaciones |
| Correcciones si observan algo | Tocar "Enviar a revisión" |

Orden: prueba interna → prueba cerrada (12 personas y 14 días si la cuenta es personal) → TestFlight → **GoEats** → **GoEats Socios** → salida gradual en Google.

---

## Fuentes consultadas el 23 de diciembre de 2026

- Capacitor: [requisitos](https://capacitorjs.com/docs/getting-started/environment-setup), [versión 9](https://capacitorjs.com/docs/updating/9-0), [enlaces](https://capacitorjs.com/docs/guides/deep-links)
- PayPhone: [botón de pago](https://docs.payphone.app/boton-de-pago-por-redireccion), [guardar tarjeta](https://docs.payphone.app/tokenizacion), [costo](https://docs.payphone.app/)
- Google: [qué no usa su cobro](https://support.google.com/googleplay/android-developer/answer/10281818)
- Push: [plugin de Firebase](https://capawesome.io/plugins/firebase/cloud-messaging/), [aparatos muertos](https://firebase.google.com/docs/cloud-messaging/manage-tokens), [prioridad](https://firebase.google.com/docs/cloud-messaging/android/message-priority), [precios](https://firebase.google.com/pricing)
- Google: [API exigida](https://support.google.com/googleplay/android-developer/answer/11926878), [prueba cerrada](https://support.google.com/googleplay/android-developer/answer/14151465), [borrar cuenta](https://support.google.com/googleplay/android-developer/answer/13327111), [ubicación](https://support.google.com/googleplay/android-developer/answer/9799150), [cuenta](https://support.google.com/googleplay/android-developer/answer/6112435)
- Android: [servicios en primer plano](https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start), [permisos de ubicación](https://developer.android.com/develop/sensors-and-location/location/permissions)
- Apple: [reglas de revisión](https://developer.apple.com/app-store/review/guidelines/), [requisitos vigentes](https://developer.apple.com/news/upcoming-requirements/), [inscripción](https://developer.apple.com/support/enrollment/)
- Ubicación: [background-geolocation](https://github.com/capacitor-community/background-geolocation)

**Por confirmar al llegar:** el trato exacto de Apple a Plus y a las recargas (las reglas se leyeron en resumen), el precio del servicio con Mac, la ubicación en segundo plano en teléfonos reales y el push web en iPhone.
