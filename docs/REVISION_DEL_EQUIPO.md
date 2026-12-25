# Revisión del equipo antes de producción

Escrita el 25 de diciembre de 2026, sobre la rama `feature/diseno-visual`. **Empiecen por aquí.**

Este documento dice qué cambió, cómo levantarlo sin riesgo, qué revisar en cada pantalla y qué falta. Cuando la revisión termine, se sigue con [PASO_A_PRODUCCION.md](PASO_A_PRODUCCION.md).

Marquen una casilla cuando la hayan **comprobado**, no cuando la hayan leído.

## 1. En qué estado está

**El código está listo para que lo revisen. Todavía no está listo para operar con dinero real.** Faltan la revisión de ustedes, pruebas en teléfonos y cuentas que solo puede abrir el dueño.

| Comprobación del 25 de diciembre | Resultado |
|---|---|
| Pruebas de la API (`test:api`) | 255 de 255 |
| Pruebas unitarias del servidor | 135 de 135 |
| Pruebas unitarias de la web | 57 de 57 |
| Tipos del servidor y de la web (`tsc`) | Sin errores |
| Compilación de la web (Vite) | Correcta |
| Migraciones contra `schema.prisma` | Coinciden |
| Librerías de producción con fallos conocidos (`npm audit`) | 0 en el servidor y 0 en la web |
| Reglas de estilo de la web (ESLint) | 276 avisos, casi todos anteriores. No debe subir |

Todo se probó en una base desechable y en un navegador que imita teléfonos. **No se ha probado:**

- En un teléfono real, ni las apps de Android, que nunca se han compilado.
- Con el SRI, PayPhone, Firebase ni Google reales: las pruebas usan imitaciones locales.
- Con muchos usuarios a la vez.
- En un servidor publicado.
- En la base compartida: estas migraciones no se le aplicaron desde este trabajo.

## 2. Levantarlo en su computadora

Se necesitan Node 24 y MySQL Server 8.4. **Usen la base local, no la compartida:** hay migraciones nuevas y las pruebas crean y borran datos.

```bash
git fetch
git checkout feature/diseno-visual
git pull --ff-only

cd backend
npm ci
# Si no existe backend/.env: copien .env.example como .env y pongan un JWT_SECRET propio.
# DATABASE_URL debe ser la local: mysql://root:@127.0.0.1:3309/goeats
npx prisma generate
npm run db:local      # levanta la base, aplica migraciones y carga datos de muestra
npm run dev           # http://localhost:5000

cd ../frontend        # en otra ventana
npm ci
npm run dev           # http://localhost:5173
```

- Las cuentas de muestra las crea `backend/prisma/seeds/seed.ts`; Deyvi les pasa las claves. No se escriben en documentos.
- Los restaurantes de muestra están en Quito, salvo El Artesanal, en Loja. **Si eligen una ubicación, solo verán los que están a 10 km o menos.** Sin ubicación se ven todos.
- El detalle de las bases está en [BASE_DE_DATOS_EQUIPO.md](BASE_DE_DATOS_EQUIPO.md).

### Correr las pruebas

```bash
cd backend  && npx tsc --noEmit && npm run test:unit
cd frontend && npm run build && npm run test:unit && npm run lint
```

`npm run test:api` necesita el servidor encendido contra una base **desechable**. Las variables están explicadas en `backend/tests/api/helpers.mjs`. Sin las imitaciones de SRI, PayPhone, correo y Firebase, esas pruebas se saltan o fallan. Al arrancar el servidor se indican así:

| Imitación | Variable en el servidor | Variable en la prueba |
|---|---|---|
| SRI | `SRI_TEST_URL=http://127.0.0.1:5999` | `TEST_SRI_PORT=5999` |
| Correo | `SMTP_HOST=127.0.0.1`, `SMTP_PORT=5998`, `SMTP_SECURE=false` | `TEST_SMTP_PORT=5998` |
| PayPhone | `PAYPHONE_API_URL=http://127.0.0.1:5997`, y token y tienda inventados | `TEST_PAYPHONE_PORT=5997` |
| Firebase | `FCM_API_URL=http://127.0.0.1:5996`, y una cuenta de servicio inventada | `TEST_FCM_PORT=5996` |

## 3. Reglas del negocio que no se cambian

Las decidió el dueño. Si algo del código no las cumple, es un error.

1. **El cliente paga el envío al motorizado al recibir.** El restaurante recibe el 100 % de la comida, no paga comisión por pedido y no responde por el envío.
2. **No hay propinas.**
3. **El restaurante paga una suscripción**, mensual o anual, después de una etapa gratis. El super administrador cambia precios, promociones y plazos. Si no paga, se suspende.
4. **Una persona, una cuenta:** cédula, o pasaporte si es de otro país. El personal del local no la necesita.
5. **El dueño y el motorizado también piden** con su misma cuenta. Caja, mesero, cocina y encargado no.
6. **GoEats no es de una ciudad.** Es para todo el Ecuador y después para otros países: ningún texto ni mapa fijo en una.
7. **Lo de un restaurante de sushi es un adicional** ("Cajas y combos"). Apagado, el resto trabaja igual que siempre.
8. **Imagen:** fondo blanco siempre, sin modo oscuro; rojo solo para el botón principal; sin ícono de destellos; Plus lleva el logo de GoEats; mapas de código abierto con el logo como pin.

## 4. Qué se hizo

El detalle de cada punto está en [SISTEMA_GOEATS_DOCUMENTACION.md](SISTEMA_GOEATS_DOCUMENTACION.md), en la sección con el nombre indicado.

| Área | Qué hay ahora | Sección |
|---|---|---|
| Dinero del domicilio | Envío para el motorizado, sin comisión ni propinas; billetera que cuadra con sus movimientos | v0.9.37 y [repartidores/01](repartidores/01_logica_financiera.md) |
| Ventas | Una venta por cada pedido, con su caja y su inventario | v0.9.38 |
| Facturas | Datos y firma del local, IVA y descuentos correctos, cola de envío al SRI | v0.9.39 |
| Pedido del cliente | Pasos: pedido, entrega, pago y revisar. Hasta 5 ubicaciones | Pedido por pasos |
| Platos | Grupos para elegir, máximos y precio extra; límite diario | Opciones de los platos |
| Mesas | QR con clave, pedir o solo ver el menú, unir mesas, cuentas separadas | QR de la mesa; Mesas unidas; Cuentas separadas |
| Cocina | Con pantalla o solo con comandas impresas | Cocina con pantalla o solo con comandas |
| Administrador y Ajustes | Rediseñados: lo pendiente primero | Administrador rediseñado; Ajustes |
| Cuentas | Recuperar contraseña, sesiones por aparato, entrar con correo o cédula, identidad única | Recuperar la contraseña; Una persona, una cuenta |
| Tiempo real y avisos | Las pantallas se actualizan solas; avisos al teléfono | Todo en tiempo real; Sesiones por aparato |
| Web pública | Portada para pedir, y páginas de restaurantes, motorizados y Plus | La web en cuatro páginas |
| Plus y promociones | Precio Plus por plato y compra con PayPhone | Promociones y GoEats Plus |
| Suscripción | Precio, etapa gratis, pago y suspensión automática | Suscripción de los restaurantes |
| Sucursales | Menú heredado, encargado, local más cercano, un solo pago y reportes juntos | Sucursales (tres secciones) |
| Mapas y ubicación | OpenStreetMap con estilo propio; solo se ven locales que llegan | Mapas de código abierto; Restaurantes según la ubicación |
| Cajas y combos | Listas, caja para armar por categorías, combos, horarios de venta, mayores de 18, cumpleaños, recetas por variedad | Desde "Listas de variedades" hasta "Inventario por variedad" |
| Apps de Android | GoEats y GoEats Socios, escritas y sin compilar | [GUIA_APPS_PARA_EL_EQUIPO.md](GUIA_APPS_PARA_EL_EQUIPO.md) |

### Migraciones nuevas

Todas agregan; ninguna borra datos. Se revisan leyendo cada `migration.sql`, en `backend/prisma/migrations/`.

> **Cuidado con las fechas.** La última se llama `20270106090000_extras_del_menu`, con fecha adelantada. Prisma las aplica por nombre: una creada hoy quedaría **antes** que las existentes. Mientras la fecha real sea menor, cambien el nombre de la carpeta nueva por una fecha posterior, **antes** de aplicarla en ningún lado.

## 5. Quién revisa qué

Es una propuesta según el papel de cada uno; Deyvi la ajusta.

| Persona | Le toca | Secciones |
|---|---|---|
| **Janneth** (pantallas) | Cliente, web pública, mapas y todo en celular | 6.1, 6.2 y 6.7 |
| **Jhosept** (servidor) | Dinero, facturas, inventario, permisos y migraciones | 6.4, 6.5 y 6.6 |
| **Deyvi** (revisión) | Restaurante completo, administrador, apps y publicación | 6.3, [apps](GUIA_APPS_PARA_EL_EQUIPO.md) y [producción](PASO_A_PRODUCCION.md) |

Son muchos cambios para leerlos de una vez. Conviene revisar por área, siguiendo la tabla de la sección 4, y no archivo por archivo. Para ver los cambios de una parte sin el ruido de lo que se quitó del repositorio:

```bash
git log --oneline origin/desarrollo..HEAD
git diff origin/desarrollo..HEAD -- backend/src/modules/billing
```

## 6. Lista de revisión

### 6.1 Cliente
- [ ] Crear una cuenta con cédula y otra con pasaporte. Repetir la cédula: avisa que ya existe y no muestra datos de esa cuenta.
- [ ] Entrar con el correo, con la cédula y con el usuario.
- [ ] Recuperar la contraseña con un correo real.
- [ ] Con ubicación en Loja sale El Artesanal; en Quito, los demás. Donde no llega nadie se explica y se puede cambiar.
- [ ] "Estoy aquí" en una computadora sin GPS: avisa que es una zona aproximada y no marca el punto. En un teléfono marca la calle correcta.
- [ ] Pedido completo a domicilio en efectivo, y otro por transferencia con foto del comprobante.
- [ ] Botón atrás del teléfono en cada paso: no se pierde el carrito.
- [ ] Seguir el pedido sin recargar la página, desde la cocina hasta la entrega.
- [ ] Un plato agotado o un local cerrado no se pueden pedir.
- [ ] El precio Plus se ve igual en la carta, el carrito y el total.

### 6.2 Web pública
- [ ] Portada, restaurantes, motorizados y Plus: sin textos cortados, a 320, 390, 768 y 1440 de ancho.
- [ ] Los precios coinciden con los que puso el administrador.
- [ ] Privacidad y eliminar cuenta: que un abogado lea los textos.

### 6.3 Restaurante
- [ ] Mesa de principio a fin: el mesero toma el pedido, cocina lo prepara, caja lo cobra.
- [ ] QR de la mesa: pedir, y también el modo de solo ver el menú.
- [ ] Unir mesas, cambiar de mesa y separar la cuenta. La suma de las partes es igual al total.
- [ ] Cocina solo con comandas: imprimir de verdad, en 58 y 80 mm.
- [ ] Abrir y cerrar caja con ventas, un ingreso y un gasto. El cierre cuadra.
- [ ] Cada puesto entra solo a lo suyo: caja, mesero, cocina y encargado.
- [ ] Crear una sucursal, aprobarla, cambiarle un precio y ocultarle un plato. La central no cambia.
- [ ] **Restaurante normal, con "Cajas y combos" apagado:** en Menú no aparece nada de sushi, y pedido, caja y cocina funcionan como siempre.
- [ ] **Con "Cajas y combos":** una caja de 15 pide 3 rollos; una de 20 pide 3 y completa los 5 bocados que sobran repitiendo uno. El extra se cobra una vez por rollo especial. Cocina lee bien el pedido.
- [ ] Un combo con una parte agotada no se vende. Un plato con horario no se vende fuera de él.
- [ ] Regalo de cumpleaños: se da una vez al año y un pedido cancelado lo devuelve.

### 6.4 Dinero
Háganlo con papel y calculadora, y comparen en Pedidos, Caja, Ventas, Reportes y Billetera.

- [ ] Domicilio en efectivo, por transferencia y Plus: los valores salen como en [la tabla de ejemplo](repartidores/01_logica_financiera.md).
- [ ] La billetera del motorizado es igual a la suma de sus movimientos.
- [ ] Venta con descuento, y venta pagada una parte en efectivo y otra con tarjeta.
- [ ] Cancelar antes y después de cocinar: qué pasa con la venta, el inventario y el saldo.
- [ ] Doble toque en cobrar, en aceptar y en entregar: nada se duplica.
- [ ] 100 pedidos variados cuadran al centavo.
- [ ] Suscripción: cambiar el precio, terminar la etapa gratis, vencer, suspender, pagar y volver a abrir.

### 6.5 Facturas e inventario
- [ ] Con una firma de pruebas, el SRI **autoriza** en su ambiente de pruebas: factura normal, con descuento, consumidor final y de una sucursal.
- [ ] Sin internet o con el SRI caído, la factura queda en cola y sale una sola vez.
- [ ] El contador revisa un XML y un PDF: IVA, descuento, total y número.
- [ ] Vender descuenta la receta del plato, la de cada rollo elegido y la de cada parte del combo.
- [ ] Una compra suma al inventario.

### 6.6 Seguridad y permisos
- [ ] Con la sesión de un local, pedir datos de otro responde 403.
- [ ] Mesero, cocina y cliente no pueden cobrar, ver reportes ni cambiar el menú aunque llamen directo a la API.
- [ ] Precios, envío, Plus y regalos cambiados desde el navegador se rechazan.
- [ ] Muchos intentos de contraseña se bloquean, también cambiando entre correo y cédula.
- [ ] Ninguna respuesta incluye contraseñas, llaves ni datos de otra persona.
- [ ] No hay claves en el repositorio: es **público**.

### 6.7 Celular y accesibilidad
- [ ] Android e iPhone reales, y una tableta para caja y cocina.
- [ ] Letra grande del teléfono activada: nada se corta.
- [ ] Todo se puede usar con teclado y el contraste se lee bien.
- [ ] Una persona de 40 años o más, que no conozca GoEats, hace un pedido en menos de 5 minutos sin ayuda.

## 7. Qué pulir

Ya se conoce. "Antes" quiere decir antes de abrir al público.

| # | Qué | Cuándo |
|---|---|---|
| 1 | Cifrar la cédula en la base, conservando la búsqueda y la regla de una cuenta por persona. Hoy se cifran la firma, las llaves y los teléfonos de reserva; la cédula no | Antes |
| 2 | Pruebas automáticas en cada pull request: hoy se corren a mano | Antes |
| 3 | Registro de errores del servidor y de la web, con aviso al equipo | Antes |
| 4 | Límites de intentos, pedidos repetidos y lista pública viven en la memoria del servidor: **solo puede haber uno encendido** | Antes de usar dos servidores |
| 5 | El dinero se guarda como `Float`. Se calcula en centavos, pero conviene pasarlo a decimal exacto antes de juntar mucho historial | Pronto |
| 6 | Fotos y comprobantes se guardan dentro de la base: la agrandan y encarecen | Pronto |
| 7 | La web baja un archivo principal de 1,7 MB sin comprimir. Separarlo por pantallas | Pronto |
| 8 | La lista pública descarga los locales de todo el país | Con cientos de locales |
| 9 | Archivos grandes: `PublicCatalog.tsx`, `POS.tsx`, `restaurants.controller.ts`, `SuperAdmin.tsx`. Dividirlos cuando toque cambiarlos | De a poco |
| 10 | 276 avisos de ESLint, en su mayoría por `any` | De a poco |

**Funciones que faltan** y no impiden empezar con pocos locales: impresión directa sin la ventana del navegador, caja sin internet, comanda por área, exportar a Excel, informes por forma de pago e impuestos, kardex con costos, anular compras, turnos y versión de iPhone.

## 8. Cómo entregar los arreglos

1. Una rama por tema, desde `feature/diseno-visual`: `fix/nombre-corto`.
2. Si es un error, primero una prueba que falle, y después el arreglo.
3. Antes de pedir revisión pasan `tsc`, la compilación y las pruebas. ESLint no sube de 276.
4. Si cambia una regla o una pantalla, se actualiza su sección en `SISTEMA_GOEATS_DOCUMENTACION.md` en el mismo cambio.
5. Pull request con captura en celular y computadora si es visual. Lo aprueba otra persona.
6. `feature/diseno-visual` entra a `desarrollo` cuando la sección 6 esté completa. `main` se actualiza solo al publicar.

**Para reportar un problema**, anoten: pantalla, cuenta usada (el puesto, no la clave), pasos, qué pasó, qué debía pasar, teléfono o navegador, y una captura sin datos de personas.

| Nivel | Significa | Ejemplo |
|---|---|---|
| Bloquea | No se publica así | Un cobro mal calculado; ver datos de otro local |
| Importante | Se arregla antes de abrir a todos | Un paso confuso; un texto cortado en celular |
| Menor | Se anota y se programa | Un espacio desigual |

## 9. Cuándo está aprobado

- [ ] La sección 6 está completa, con nombre y fecha de quien la hizo.
- [ ] No queda nada en nivel "Bloquea" ni "Importante".
- [ ] Los puntos 1 a 3 de la sección 7 están hechos, o el dueño aceptó por escrito esperar.
- [ ] Está completo [PASO_A_PRODUCCION.md](PASO_A_PRODUCCION.md).
