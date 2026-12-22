# ⏱️ Liquidación de la billetera del motorizado

> **Servidor:** [`delivery.controller.ts`](../../backend/src/modules/delivery/delivery.controller.ts)
> **Pantalla:** [`SuperAdmin.tsx`](../../frontend/src/pages/SuperAdmin.tsx), pestaña de billeteras

## 1. Qué hay en la billetera

Desde el 22 de diciembre de 2026 el envío normal lo paga el cliente en mano, así que no pasa por la billetera. Solo se mueve por:

| Movimiento | Efecto |
|---|---|
| Recarga | Suma |
| Tomar un pedido normal | Resta el cargo configurado ($0,50) |
| Pasar, cancelar o liberar el pedido antes de retirarlo | Devuelve ese cargo |
| Entregar un pedido Plus | Suma la tarifa y el bono |
| Liquidación | Resta lo transferido al motorizado |

El saldo nunca queda en negativo por un pedido: sin saldo para el cargo, no se puede tomar.

## 2. Liquidar

1. El administrador transfiere el saldo a la cuenta del motorizado.
2. Presiona **Liquidar**.
3. El sistema registra el movimiento (`SETTLEMENT_PAYMENT`) y descuenta el saldo libre.

No se liquida el dinero apartado de pedidos anteriores al cambio que siguen en camino.

## 3. Entregas sin código

- **Pedido normal:** el cliente ya pagó al motorizado. El administrador solo revisa el motivo.
- **Pedido Plus:** la tarifa y el bono esperan a que el administrador elija pagar o no pagar.
