# 💰 Dinero del domicilio

> **Reglas en el código:** [`deliveryMoney.ts`](../../backend/src/modules/delivery/deliveryMoney.ts), con pruebas en [`deliveryMoney.test.ts`](../../backend/tests/unit/deliveryMoney.test.ts)
> **Vigente desde:** 22 de diciembre de 2026. Reemplaza el modelo anterior, con comisión al local y propinas.

## 1. Reglas

- **El cliente paga el envío al motorizado, al recibir el pedido.** El local no lo cobra ni responde por él.
- **El local recibe el 100 % de la comida.** No paga comisión.
- **No hay propinas.**
- **Tomar un pedido normal cuesta $0,50** al motorizado (configurable en Tarifas). Un pedido Plus no cuesta nada.
- **El saldo nunca queda en negativo.** Para tomar un pedido debe alcanzar para ese cargo.

## 2. Quién paga a quién

Ejemplo con $20 de comida y $2 de envío:

| Pago | Al local | El motorizado cobra al cliente | Gana | Billetera al entregar |
|---|---|---|---|---|
| Efectivo | $20, que paga el motorizado al retirar | $22 | $2 | Sin cambios |
| Transferencia | $20, directo del cliente | $2 | $2 | Sin cambios |
| Plus en efectivo | $20, que paga el motorizado al retirar | $20 | Tarifa + bono | + tarifa + bono |
| Plus por transferencia | $20, directo del cliente | $0 | Tarifa + bono | + tarifa + bono |

En Plus el cliente no paga envío: GoEats paga al motorizado la tarifa por la distancia real y el bono configurado. El pedido guarda si era Plus al hacerse (`isPlusOrder`), así que no cambia si el plan vence después.

Si el personal registra un domicilio sin envío, se usa la tarifa base. Un pedido que no deja ganancia tampoco cuesta tomarlo.

## 3. Cómo se calcula

- **Pagas en el local** = comida, si el pedido es en efectivo; $0 si ya está pagado en línea.
- **Cobras al cliente** = total, en efectivo; solo el envío, si la comida ya está pagada.
- **Ganas** = envío; en Plus, tarifa + bono.
- **Movimiento de billetera al entregar** = lo que gana + lo que pagó en el local − lo que cobró.

Los importes quedan fijos al tomar el pedido. Todo se calcula en centavos.

## 4. Pedidos anteriores al cambio

Cada pedido guarda si su envío se paga al motorizado (`shippingPaidToDriver`). Los pedidos hechos antes de publicar lo tienen en `false` y terminan con sus condiciones: si el cliente ya transfirió el envío al local, el motorizado no se lo cobra y GoEats se lo paga por billetera. Lo mismo pasa con una transferencia hecha desde una página antigua que quedó abierta.

## 5. Control

Cada movimiento de la billetera guarda su pedido (`orderId`). En la lista de motorizados, el administrador ve "No coincide con sus movimientos" cuando el saldo no es igual a la suma. El sistema solo avisa: no corrige el saldo por su cuenta.
