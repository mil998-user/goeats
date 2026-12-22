# Diseño de la Fase 1: dinero, factura e inventario

Fecha: 22 de diciembre de 2026. Rama: `feature/fase-1-dinero`. Estado: **aprobado el 22 de diciembre de 2026**.

## 1. Qué se busca y por qué

Hoy solo la caja registra ventas y descuenta inventario. Los domicilios y los pedidos para llevar pagados por transferencia se entregan sin dejar venta ni mover insumos, y la factura suma el IVA dos veces. Un local no puede confiar en sus números.

Al terminar, cada pedido entregado deja **una sola venta**, descuenta el inventario **una sola vez**, y su factura dice **lo mismo que se cobró**.

**Prueba de salida:** 100 pedidos mixtos cuadran al centavo entre pedido, venta, caja, billetera, inventario y factura.

### Fuera de esta fase
- Cobro real con tarjeta y división de pagos (Fase 2).
- Facturación real: solo se usa el ambiente de pruebas del SRI, como fija `REQUISITOS_GOEATS.md`.
- Notas de crédito y anulación de una venta ya cobrada. Hoy el sistema lo impide y seguirá así.
- Factura del envío: debe definirla un contador.
- Las demás funciones que faltan frente al sistema PHP: van en la Fase 1B del diagnóstico.
- Cifrar la cédula. El diagnóstico la ponía en esta fase; se propone como trabajo aparte, antes del piloto, porque no toca el dinero.

### Lo que no puede pasar
- Que una falla del SRI o un insumo en cero impida cobrar o entregar.
- Que un pedido cuente dos veces en los reportes.
- Que el historial anterior cambie.

## 2. Reglas del equipo que se respetan
- Cambios de base solo aditivos. Las aplica Deyvi con `prisma migrate deploy`.
- Sin dependencias nuevas ni cambios de versión.
- Una rama y un PR a `desarrollo` por entrega. `main` no se toca.
- El pago por transferencia va directo al local. En efectivo, el motorizado paga la comida al retirarla y cobra al cliente.

## 3. Formas consideradas

| Opción | Idea | Resultado |
|---|---|---|
| **A. Un solo cierre** | Todos los canales usan la misma operación | **Elegida.** Corrige la causa y aprovecha lo que funciona |
| B. Libro contable completo | Cada centavo es un movimiento que no se borra | Demasiado para hoy; se puede añadir con PayPhone |
| C. Parches por separado | Copiar la lógica de caja en cada canal | Tres copias que volverían a descuadrarse |

## 4. Entrega 1: reglas del domicilio

Regla de negocio del 22 de diciembre de 2026. Reemplaza la comisión al local y las propinas que tiene hoy el sistema:

- **El cliente paga el envío al motorizado, al recibir el pedido.** El restaurante no lo cobra, no lo recibe y no responde por él.
- **El restaurante no paga comisión.** Recibe el 100 % de la comida.
- **No hay propinas**, ni en domicilio ni en mesa.

### Quién paga a quién
Ejemplo con $20 de comida y $2 de envío:

| Pago | Al local | Al motorizado, al entregar |
|---|---|---|
| Efectivo | $20, que paga el motorizado al retirar | $22 del cliente: recupera $20 y gana $2 |
| Transferencia | $20, directo del cliente | $2 en efectivo del cliente |
| Cliente Plus | $20 | Sin envío para el cliente; GoEats paga la tarifa al motorizado, como hoy |

### Qué cambia
- Al pagar por transferencia, el cliente ve dos importes: cuánto transfiere al local y cuánto entrega al motorizado. Hoy se le pide transferir todo.
- El motorizado ve cuánto paga en el local y cuánto cobra al cliente, también en pedidos por transferencia.
- Al entregar un pedido normal ya no hay movimientos en la billetera: el motorizado cobró su envío en mano.
- El bono por pedido queda solo para Plus. Hoy se suma también a los pedidos normales, y sin comisión del local nadie lo financiaría.
- Desaparecen la comisión del local, el reporte de lo que cada local debe y todos los campos de propina: catálogo, caja, reportes, motorizado y administrador.
- El servidor ignora una propina o comisión enviada por una versión antigua de la web. Las columnas se conservan por el historial.
- Los pedidos que ya estén en camino al publicar terminan con los importes que se fijaron al tomarlos.

### Ingreso de GoEats
Se mantiene el cargo actual al **motorizado** por tomar un pedido ($0,50 configurable, desde su saldo) y la suscripción Plus. Confirmado el 22 de diciembre: el cargo se mantiene.

### Billetera
- Cada movimiento nuevo guarda el pedido al que pertenece, en vez de deducirlo del texto.
- El administrador ve si el saldo de cada motorizado coincide con la suma de sus movimientos. Las diferencias se muestran; no se corrigen solas.

### Listo cuando
- Los tres casos de la tabla dan esos importes exactos.
- Un pedido con 10 % de comisión configurada en el local paga $20 al local, no $18.
- No aparece ninguna propina en pantalla y el servidor no la guarda.

## 5. Entrega 2: cierre único

### Cuándo se cierra cada pedido

| Pedido | Momento de la venta | ¿Suma a la caja? |
|---|---|---|
| Mesa o para llevar, cobrado en caja | Al cobrar, como hoy | Sí |
| Para llevar o mesa, ya pagado por transferencia | Al marcarlo entregado | No |
| Domicilio | Al confirmar la entrega, con código o sin él | No como venta (ver "Efectivo del motorizado") |

### La operación
Una función, `closeOrder`, se ejecuta dentro de la transacción de quien la llama y hace todo o nada:

1. Bloquea el restaurante. Siempre es el primer bloqueo, para que la caja y una entrega simultáneas no se traben entre sí.
2. Si el pedido ya tiene venta, no hace nada más.
3. Calcula los importes en centavos.
4. Crea la venta.
5. Descuenta los insumos de las recetas y guarda el costo de cada insumo en ese momento.

En caja se podrá cobrar **una parte en efectivo y otra en tarjeta o transferencia**, como en el sistema PHP. Las partes deben sumar el total y solo el efectivo cuenta en el cierre de caja.

La venta es solo la comida: **no incluye el envío**, igual que en los reportes actuales. Si una receta deja un insumo en negativo, se permite, como hoy. Los avisos al usuario se envían después de guardar.

El cliente de una venta en línea sale de su cuenta: nombre y cédula o RUC. Si no tiene identificación, queda como consumidor final.

La venta en línea se guarda como `TICKET`; la migración crea ese tipo si falta. Si después se factura, pasa a `FACTURA`. El número interno de venta y el número fiscal son distintos.

### Efectivo del motorizado
Cuando el motorizado retira un domicilio en efectivo, paga la comida completa. Ese dinero entra al cajón, pero hoy no se registra y la caja "sobra".

- Al presionar "Empezar traslado" se registra un **ingreso de caja** por ese importe, ligado al pedido y una sola vez.
- Se usa la caja abierta más reciente. Si no hay ninguna, el traslado continúa y el ingreso queda pendiente para la próxima caja que se abra, visible para el cajero.
- Es un ingreso y no una venta, para no contarlo dos veces.
- Ejemplo: $20 de comida dan una venta de $20 y un ingreso de caja de $20. El envío no aparece en las cuentas del local.

### Comida preparada que no se vende
Si se cancela un pedido o el cliente no sale, los platos que cocina ya marcó como listos descuentan insumos como **desperdicio**. Los demás no descuentan nada.

Si el cliente no sale, no se crea venta. En efectivo, el local ya cobró la comida al motorizado: ese ingreso se queda en caja y el administrador decide en la revisión, como hoy.

### Cambios en la base
- `Sale.cashSessionId` pasa a ser opcional: una venta en línea no pertenece a una caja.
- `Sale.channel`: `REGISTER`, `TAKEOUT` o `DELIVERY`. Las existentes quedan en `REGISTER`.
- `Sale.paymentTransfer`: importe pagado por transferencia, que hoy no se distingue de la tarjeta.
- `Income.orderId`, opcional y único. `Income.cashSessionId` pasa a ser opcional para los ingresos pendientes.
- `InventoryMovement.orderId`, opcional, para saber qué pedido movió cada insumo.

### Reportes e historial
Los pedidos anteriores no se recalculan: no hay forma fiable de saber qué inventario tenían. Los reportes ya suman por separado los entregados sin venta, así que el historial se conserva. Lo nuevo se cuenta desde la venta, separado por canal.

### Listo cuando
- Entregar 5 platos baja 5 recetas y crea una venta.
- Confirmar la misma entrega dos veces, o a la vez, deja una sola venta.
- Un para llevar pagado por transferencia deja venta sin sumar a la caja.
- La caja cuadra después de un domicilio en efectivo.
- Una cuenta de $30 pagada con $10 en efectivo y $20 en tarjeta suma $10 al cajón.
- Las pruebas actuales siguen pasando, salvo las de propina, que se cambian por la regla nueva.

## 6. Entrega 3: factura correcta

### Cálculo
Los precios del menú ya incluyen IVA. Se parte de lo cobrado, no se le suma nada:

- Base = total cobrado ÷ (1 + IVA), redondeada al centavo. IVA = total − base.
- El descuento y los centavos de redondeo se reparten entre las líneas, de modo que su suma dé exactamente el total.
- Venta y factura usan **el mismo cálculo**. Si el XML no coincide con la venta, no se envía.

Ejemplo: $15,80 con 15 % da base $13,74 e IVA $2,06. La factura dice $15,80.

### Numeración, fecha y clave
- El número fiscal se asigna al emitir la factura y no al vender, para no dejar huecos. Es único por emisor, establecimiento, punto de emisión y ambiente.
- La fecha usa la hora de Ecuador, sin depender del servidor.
- El código numérico de la clave de acceso es aleatorio y se guarda. Hoy es siempre `12345678`.

### Pantalla "Facturación" del dueño
RUC, razón social, nombre comercial, dirección, establecimiento, punto de emisión, régimen, obligado a llevar contabilidad, número inicial y firma `.p12` con su clave.

- Al subir la firma se comprueba que la clave la abre y que no está vencida.
- Firma y clave se guardan cifradas y nunca vuelven a la pantalla: solo se ve "Firma cargada" y su vencimiento.
- El ambiente queda fijo en **Pruebas**. Producción exige una variable del servidor que se activará cuando los jefes lo aprueben.
- Límite conocido: hoy un RUC pertenece a un solo restaurante. Las sucursales se tratan en la Fase 4.

### Envío y reintentos
Cobrar no espera al SRI. La factura queda pendiente y un proceso del servidor la envía:

| Estado | Significado | Siguiente paso |
|---|---|---|
| `PENDIENTE` | Falta enviarla | Se envía sola |
| `SIN_FIRMA` | El local no cargó su firma | El dueño la sube; luego se envía |
| `EN_PROCESO` | El SRI la recibió y no ha respondido | Solo se consulta; nunca se emite otra |
| `AUTORIZADA` | Aceptada | PDF y correo al cliente |
| `DEVUELTA`, `RECHAZADA` | El SRI encontró un error | El dueño ve el motivo, corrige y reintenta |

Los reintentos se espacian: 1, 5, 15 y 60 minutos, y después cada hora durante 24 horas. Pasado ese plazo se avisa al dueño. Cada envío se reserva en la base, para que dos servidores no procesen la misma factura. Reintentar conserva número y clave, y no borra el registro anterior como ocurre hoy.

En caja se mantiene la casilla actual, desmarcada por defecto. Las ventas en línea se facturan desde el detalle de la venta.

### Cambios en la base
En `Invoice`: establecimiento, punto de emisión, código numérico, intentos, próximo intento y clave única de numeración. En `Issuer`: vencimiento de la firma.

### Listo cuando
- $15,80 cobrados generan un XML de $15,80, también con descuentos, varias líneas e IVA de 0 %.
- Con el SRI caído se puede cobrar, y la factura sale sola cuando vuelve.
- El SRI autoriza una factura en su ambiente de pruebas. **Necesita que un local cargue una firma válida**; sin ella esta comprobación queda pendiente.

## 7. Dinero sin errores de redondeo
Un solo módulo convierte a centavos enteros, calcula y vuelve a dólares. La venta, la factura y la billetera lo usan. Las columnas nuevas de dinero son decimales; las actuales se conservan, porque cambiar su tipo no es un cambio aditivo. Se migrarán aparte.

## 8. Pruebas y puesta en marcha
1. Antes de tocar la caja se escriben pruebas de cómo funciona hoy: efectivo, tarjeta, descuento y pago antes de comer.
2. Cada regla nueva tiene primero su prueba. Se cubren repetición y simultaneidad.
3. Todo se prueba en una base local desechable, nunca en la compartida.
4. Al final se ejecuta la prueba de 100 pedidos mixtos.

Orden de publicación: primero la migración, después el servidor y por último la web. Para volver atrás basta el código anterior mientras no haya ventas sin caja. Si ya las hay, se corrige hacia adelante, porque la versión anterior espera que toda venta tenga caja.

## 9. Decisiones mías para revisar
1. La venta del domicilio se registra al entregar, no al pagar.
2. La venta del local excluye el envío.
3. El efectivo que entrega el motorizado es un ingreso de caja, no una venta.
4. Solo lo que cocina marcó como listo cuenta como desperdicio.
5. El historial no se recalcula.
6. La cédula se cifra en un trabajo aparte.
7. El bono al motorizado queda solo para pedidos Plus.

## 10. Por confirmar fuera del código
- **Contador:** quién factura el envío, y desde qué monto el SRI exige identificar al comprador.
- **SRI:** tolerancia de redondeo y plazo de envío, contra su ficha técnica vigente y su ambiente de pruebas.
- **Jefes:** cuándo se habilita la facturación real. Conviene avisarles también de la regla nueva, porque los documentos del equipo aún describen comisión al local y propinas.

## 11. Orden de trabajo
Entrega 1, después 2 y después 3. Cada una se publica y se prueba sola. Al aprobar este diseño se escribe el plan detallado de la Entrega 1.
