# Sucursales

Plan aprobado el 25 de diciembre de 2026. Un restaurante (la **central**) puede tener varias **sucursales**.

## Qué es una sucursal

Una sucursal es un local completo dentro de GoEats, unido a su central. Tiene sus propios pedidos, mesas, códigos QR, cocina, caja, personal e inventario.

| De la central | Propio de la sucursal |
| --- | --- |
| Logo, portada y descripción (se pueden cambiar) | Nombre, dirección, punto en el mapa y horario |
| Categorías, platos, fotos, presentaciones e ingredientes | Mesas, QR, personal y cajas |
| Precios y promociones (se pueden cambiar) | Inventario, recetas y límites por día |
| | Platos creados solo para esa sucursal |

En un plato de la central, la sucursal puede cambiar el precio o la promoción, ocultarlo, y volver a lo de la central. Lo que cambió no se pierde cuando la central actualiza su menú.

## Quién la maneja

- **El dueño**, con su misma cuenta: elige en qué local está trabajando.
- **Un encargado** por sucursal (opcional): ve y maneja solo la suya. Es una cuenta de trabajo, sin cédula, que crea el dueño. No crea sucursales, no crea encargados y no paga la suscripción.

GoEats aprueba cada sucursal nueva, igual que un restaurante.

## Entregas

1. **Crear y manejar sucursales** (hecha): herencia, platos propios, selector, encargado y aprobación. Cada sucursal aprobada tiene su propio enlace.
2. **El pedido del cliente** (hecha): el dueño elige si la sucursal sale "junto a la marca" (una sola tarjeta y GoEats abre la sucursal abierta más cercana que llega al cliente) o "como local independiente". El cliente siempre ve qué sucursal le atiende y puede cambiarla. Si cambia la dirección, el carrito se conserva y se avisa qué platos faltan o cambian de precio. El QR de una mesa siempre pide en su sucursal.
3. **El dinero** (hecha; falta que el contador confirme las facturas): un solo pago del dueño (central más un precio por sucursal, que edita el super administrador), factura con el mismo RUC y un establecimiento por sucursal (por confirmar con el contador) y reportes de cada una y del total.

Quedan fuera por ahora las franquicias (otro dueño u otro RUC).

## Cómo está hecho

- Una sucursal es una fila de `Restaurant` con `parentId`. Un solo nivel: una sucursal no tiene sucursales.
- El menú heredado es un **espejo**: la sucursal tiene sus propias filas de `MenuCategory`, `MenuItem` y `MenuItemVariant` con `sourceId` hacia las de la central. Por eso pedidos, límites y recetas funcionan sin cambios. `syncBranches` (`modules/branches/menuMirror.ts`) lo iguala después de cada cambio de la central.
- Marcas de lo propio: `MenuItem.hiddenHere`, `MenuItemVariant.ownPrice` y `MenuItemVariant.ownPromo`.
- Las fotos de los platos no se copian: se leen de la central.
- El dueño elige el local con la cabecera `x-restaurant-id`; el servidor comprueba que sea una sucursal suya (`utils/branches.ts`).
- Si la central se suspende o no paga, sus sucursales también se cierran.
- `Restaurant.ownListing`: la sucursal sale como local independiente. En `false` (al crearla) sale junto a la marca.
- El local que atiende lo elige el teléfono del cliente (`pickPlace` en `frontend/src/utils/nearby.ts`), para no enviar al servidor la ubicación de quien solo mira. Regla: el abierto más cercano que llega; si todos están cerrados, el más cercano.
- `?local=` en el enlace de la carta es el local que el cliente eligió a mano. Se respeta mientras llegue a su dirección.
- `baseId` en cada presentación de la carta pública es el mismo plato en todos los locales de la marca. Con él `fitCart` pasa el carrito de un local a otro.
- **Suscripción**: la paga la central. Se cobran las sucursales aprobadas y abiertas. `Restaurant.planBranches` dice entre cuántas se reparte el tiempo pagado; cuando el número cambia, `spreadPaidTime` mueve la fecha para que el dinero ya pagado valga lo mismo. Así nunca hay un segundo pago ni una deuda por abrir una sucursal a mitad del mes.
- `SaaSOrder.branches` y `PaymentIntent.branches` guardan con cuántas sucursales se calculó un pago. Si al aprobarlo hay otras, su tiempo también se reparte.
- **Cerrar una sucursal** (`closedByOwner`): el dueño la cierra y la abre cuando quiere. Cerrada no se cobra. Si la cerró GoEats, el dueño no puede abrirla.
- **Facturas**: el RUC, la firma y el ambiente son de la central; la sucursal solo tiene `invoiceEstab`, `invoicePoint`, `invoiceStart` e `invoiceAddress`. `readInvoicer` (`modules/billing/invoicer.ts`) dice con qué datos factura un local. Dos locales de la misma marca no pueden tener el mismo establecimiento.
- **Reportes**: `GET /api/reports/branches`, solo para el dueño. Un plato de la marca es una sola línea aunque se venda en varios locales.
