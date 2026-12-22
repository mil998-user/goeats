# Entrega 3: factura correcta — plan

**Objetivo:** la factura dice exactamente lo cobrado, se envía sola al SRI aunque esté caído al cobrar, y el dueño configura sus datos y su firma.

**Diseño:** `docs/superpowers/specs/2026-12-22-fase-1-dinero-design.md`, sección 6.

## Reglas para todas las tareas
- Migración aditiva, sin dependencias nuevas. Nada se sube a GitHub.
- Las pruebas hablan con un SRI simulado en esta computadora (`SRI_TEST_URL`), nunca con el real. La firma de prueba se genera en cada ejecución.
- La firma y su clave se guardan cifradas y no vuelven a la pantalla ni a los registros.
- Producción solo con `SRI_PRODUCTION_ENABLED=true`.

## Piezas

| Archivo | Responsabilidad |
|---|---|
| `backend/src/services/sri/invoiceLines.ts` | Cálculo puro: líneas, base, IVA y descuento que suman el total |
| `backend/src/services/sri/sri-utils.ts` | Clave de acceso y fecha de Ecuador |
| `backend/src/services/sri/sri-signer.ts` | Firmar y comprobar la firma `.p12` |
| `backend/src/modules/billing/invoiceQueue.ts` | Numerar, enviar, consultar y reintentar |
| `backend/src/modules/billing/billing.controller.ts` | Datos del emisor y firma |
| `backend/prisma/migrations/20261223090000_factura_correcta` | Columnas de `Invoice` e `Issuer` |
| `frontend/src/components/InvoicingSettings.tsx` | Ajustes → Facturación |
| `frontend/src/pages/Sales.tsx` | Ventas: facturar, ver el estado, reintentar y descargar |

## Tareas
1. **Cálculo** con pruebas unitarias: $15,80; varias líneas; descuento; IVA 0; un XML que no coincide no se crea.
2. **Migración, numeración y clave:** el número se asigna al facturar, con el restaurante bloqueado; código numérico aleatorio y guardado.
3. **Cola:** estados `PENDIENTE`, `SIN_FIRMA`, `EN_PROCESO`, `AUTORIZADA`, `DEVUELTA` y `RECHAZADA`. Reintentos a 1, 5, 15 y 60 minutos, y luego cada hora durante 24 horas. Cada envío se reserva moviendo `proximoIntento`.
4. **Emisor y firma:** solo el dueño. Se comprueba la clave y el vencimiento al subirla.
5. **Pantallas:** Facturación y Ventas.
6. **Comprobación final:** base vacía, navegador y revisión.

## Decisiones
- Si el SRI contesta que la clave ya está registrada (43) o en procesamiento (70), la factura pasa a `EN_PROCESO` y solo se consulta.
- Los reintentos automáticos reenvían el mismo XML firmado. Uno manual tras `DEVUELTA` o `RECHAZADA` lo vuelve a armar con los datos corregidos, con el mismo número y código.
- El RUC no se puede cambiar si ya hay facturas autorizadas o en proceso.
- A consumidor final se factura hasta $50; por encima se pide el cliente antes de cobrar. **Confirmar el monto con el contador.**
- La factura lleva la fecha del día en que se emite, no la de la venta.
