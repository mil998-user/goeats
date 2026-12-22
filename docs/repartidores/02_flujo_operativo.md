# 📱 Flujo Operativo del Repartidor (Interfaz Estilo Zaymi)

> **Ubicación de UI en Frontend:** [`frontend/src/pages/DeliveryDashboard.tsx`](../../frontend/src/pages/DeliveryDashboard.tsx)  
> **Controlador Backend:** [`backend/src/modules/delivery/delivery.controller.ts`](../../backend/src/modules/delivery/delivery.controller.ts)

---

## 📸 1. Anatomía de la Pantalla de Pedido Activo

La pantalla muestra tres importes en cada pedido. Ejemplo con $20 de comida y $2 de envío:

| | Efectivo | Transferencia |
|---|---|---|
| **Pagas en el local** | $20.00 | $0.00 |
| **Ganas por esta entrega** | $2.00 | $2.00 |
| **Cobras al cliente** | $22.00 | $2.00 |

Debajo están los botones Empezar traslado, Pasar orden y Cancelar orden. Las reglas están en [Dinero del domicilio](01_logica_financiera.md).

---

## 🔄 2. Ciclo de Vida de una Orden Delivery

```mermaid
stateDiagram-v2
    [*] --> DISPONIBLE: Cocina termina pedido (READY)
    DISPONIBLE --> TOMADO: Motorizado presiona 'Aceptar' (valida que su saldo alcance)
    TOMADO --> EN_CAMINO: Motorizado presiona 'Empezar Traslado' (DELIVERING)
    EN_CAMINO --> ENTREGADO: Motorizado cobra y confirma 'Entregado' (DELIVERED)
    TOMADO --> PASADO: 'Pasar Orden' (se reasigna a otro motorizado)
    TOMADO --> CANCELADO: 'Cancelar Orden' (con justificación obligatoria)
    ENTREGADO --> [*]
```

---

## ⚙️ 3. Acciones Críticas del Repartidor

### A. Empezar Traslado
- Cambia el estado del pedido a `DELIVERING`.
- Notifica al cliente y al restaurante en tiempo real por WebSockets (`order-status-updated`).
- Abre la navegación GPS al hacer clic en el ícono de mapa `[↗]`.

### B. Pasar Orden (Reasignación de Emergencia)
- Si el motorizado tiene un percance antes de retirar la comida del restaurante (ej. pinchazo de llanta).
- Libera la orden (`deliveryDriverId = null`) para que otro repartidor disponible en el radar la tome.
- Se le devuelve el cargo por tomar el pedido.

### C. Cancelar Orden
- Solo disponible si el cliente no responde o el restaurante está cerrado.
- Requiere ingresar una **Observación / Justificación** obligatoria (`deliveryObservation`).
- Queda registrada en auditoría para revisión del Administrador.

### D. Finalizar y Cobrar
- Antes de pedir el código, la pantalla dice cuánto cobrar en efectivo al cliente.
- **Efectivo:** cobra el total, comida y envío.
- **Transferencia o tarjeta:** cobra solo el envío.
- **Plus:** el cliente no paga envío. GoEats suma la tarifa y el bono a la billetera al entregar.
- **Sin código:** el motorizado escribe el motivo y el administrador lo revisa. En Plus, el pago espera esa decisión.
