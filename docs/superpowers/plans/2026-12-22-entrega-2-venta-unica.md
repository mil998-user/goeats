# Entrega 2: venta única — plan

**Objetivo:** todo pedido vendido crea una sola venta y descuenta sus insumos, se cobre en caja, por transferencia o al entregar a domicilio.

**Diseño:** `docs/superpowers/specs/2026-12-22-fase-1-dinero-design.md`, sección 5.

## Reglas para todas las tareas
- Migraciones solo aditivas o que aflojan una columna a opcional. Sin dependencias nuevas.
- Pruebas solo en la base local desechable. Nada se sube a GitHub.
- Orden de bloqueos: **Restaurant → User (motorizado) → Order → Supply** (por id ascendente).
- Importes en centavos enteros dentro de los cálculos.

## Piezas

| Archivo | Responsabilidad |
|---|---|
| `backend/src/modules/sales/saleMoney.ts` | Cálculo puro: total, base, IVA y reparto del pago |
| `backend/src/modules/sales/closeOrder.ts` | Venta + insumos dentro de la transacción de quien llama; desperdicio |
| `backend/src/modules/cash/cashSession.ts` | Caja abierta e ingreso de caja por el efectivo del motorizado |
| `backend/prisma/migrations/20261222200000_venta_unica` | Columnas nuevas y tipo `TICKET` |

### `saleMoney.ts`
- `getSaleTotals({ orderTotal, shippingCost, discount, taxRate })` → `{ total, base, tax, subtotal0, subtotalTax }`. Base = total ÷ (1 + IVA), IVA = total − base.
- `splitPayment({ cash, card, transfer }, total)` → las tres partes, o `null` si no suman el total (se admite 1 centavo, que va a la parte mayor).

### `closeOrder.ts`
- `lockRestaurant(tx, restaurantId)`: siempre la primera consulta de la transacción.
- `closeOrder(tx, { orderId, channel, payment, discount?, clientId?, docType?, cashSessionId? })` → la venta nueva, o `null` si ya existía.
- `recordWaste(tx, orderId)`: descuenta como `DESPERDICIO` los platos `READY` o `SERVED` de un pedido cancelado, una sola vez.

## Tareas
1. **Cálculo puro** con pruebas unitarias: $15,80 al 15 % → 13,74 + 2,06; descuento; IVA 0; envío excluido; reparto del pago.
2. **Migración y `closeOrder`**, y la caja pasa a usarlo. Pago dividido y por transferencia. El cierre de caja suma `paymentCash` de todas las ventas y se hace con el restaurante bloqueado.
3. **Domicilio y pedidos ya pagados:** venta al entregar, con o sin código, y al marcar entregado un pedido pagado por transferencia.
4. **Efectivo del motorizado:** ingreso al empezar el traslado; pendiente si no hay caja; se asigna a la siguiente que se abra.
5. **Desperdicio** en toda cancelación y cuando el cliente no sale.
6. **Reportes** por canal, sin recalcular lo anterior.
7. **Pantallas:** pago dividido y transferencia en caja; ventas e ingresos de domicilio en Caja; aviso de ingresos pendientes al abrir.
8. **Comprobación final:** base vacía, 100 pedidos mixtos que cuadran al centavo, navegador y revisión.

## Pruebas que deciden (`backend/tests/api/cierre.test.mjs`)
- Entregar 5 platos baja 5 recetas y crea una venta sin el envío.
- Confirmar la misma entrega dos veces a la vez deja una sola venta.
- Para llevar pagado por transferencia: venta sin sesión de caja.
- Domicilio en efectivo de $20: venta de $20 e ingreso de $20; la caja sube $20 y no $40.
- Sin caja abierta: el ingreso espera y entra en la siguiente.
- $30 con $10 en efectivo y $20 en tarjeta suma $10 al cajón.
- Cancelar un pedido listo descuenta desperdicio; uno sin preparar no descuenta nada.
- 100 pedidos mixtos cuadran entre pedido, venta, caja, billetera e inventario.

## Riesgos que la revisión debe mirar
- Cerrar la caja mientras un motorizado retira: el ingreso no puede quedar en una caja ya cerrada.
- Cobrar y cancelar a la vez el mismo pedido.
- Pedido editado entre la carga y el cobro: los insumos salen de los platos actuales.
- Web antigua en caja: envía `paymentMethod` con todo el importe en una parte y debe seguir funcionando.
