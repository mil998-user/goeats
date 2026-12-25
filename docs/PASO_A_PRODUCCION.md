# Paso a producción

> El 25 de diciembre se ensayó en una computadora con una base vacía: migraciones, datos iniciales, administrador, compilación y arranque con `NODE_ENV=production`. Falta hacerlo en un servidor real.

Escrito el 25 de diciembre de 2026. Se usa cuando [REVISION_DEL_EQUIPO.md](REVISION_DEL_EQUIPO.md) esté aprobada. Aquí no se escribe ninguna clave: el repositorio es público.

## 1. Lo que entrega el dueño

Sin esto el equipo no puede terminar.

| Qué | Para qué | ¿Impide abrir? |
|---|---|---|
| Dominio | Web, correos, QR y apps | Sí |
| Servidor siempre encendido y base de datos de producción con copias automáticas | Todo | Sí |
| Correo de GoEats | Recuperar contraseñas y avisos | Sí |
| WhatsApp y horario de soporte | Que alguien responda | Sí |
| Cuenta bancaria de GoEats | Suscripciones, Plus y recargas por transferencia | Sí, para cobrarlas |
| Contador | IVA, facturas de los locales y de la suscripción, establecimientos de las sucursales | Sí, para facturar |
| Firma electrónica vigente de cada local | Facturas reales | Sí, para facturar |
| Abogado: privacidad y términos | Se guardan cédula, ubicación y fecha de nacimiento | Sí |
| PayPhone Business | Tarjeta para Plus y suscripción | No: se puede empezar con transferencia |
| Firebase | Avisos al teléfono | No, pero un local puede perder pedidos |
| Google Play y Apple | Apps | No: la web funciona sola |

## 2. Antes de publicar

- [ ] **Cambiar las claves que alguna vez estuvieron en el repositorio** o se pasaron por chat: correo, base de datos y cuentas de muestra. Borrarlas de un archivo no las quita del historial.
- [ ] Decidir si el repositorio pasa a privado.
- [ ] Verificación en dos pasos en GitHub, la base, el servidor, el dominio y el correo.
- [ ] Usar una base **nueva** para producción, distinta de la compartida, sin restaurantes ni cuentas de muestra.
- [ ] Restaurar una copia de seguridad en otra base y comprobar que abre. Una copia que nunca se restauró no cuenta.
- [ ] Reemplazar `https://goeats.onrender.com` por el dominio real en `frontend/index.html` y `frontend/public/robots.txt`.

## 3. Configurar

### Servidor (`backend`)

Necesita Node 24, HTTPS y **una sola copia encendida todo el tiempo**. Si el servicio se duerme, se detienen los avisos, los vencimientos y la cola de facturas. No activen el aumento automático de copias: ver la sección 7 de la revisión.

Pongan las variables en el panel del servidor **o** en `backend/.env`, no en los dos: si existe el archivo, manda sobre el panel.

| Variable | Valor en producción |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | La base de producción, con conexión cifrada y verificada |
| `JWT_SECRET` | Nuevo, al azar, de 32 letras o más. Si es más corto, no arranca |
| `DATA_ENCRYPTION_KEY` | `openssl rand -base64 32`. **Guardar una copia en otro lugar:** si se pierde, lo cifrado no se recupera |
| `CORS_ORIGINS`, `APP_URL` | La dirección de la web, con `https://` |
| `TRUST_PROXY` | Cantidad de proxys delante del servidor, normalmente `1`. Sin esto, el límite de intentos trata a todos como una sola persona |
| `DELIVERY_MAX_KM` | Distancia máxima de entrega. Vacío: 10 |
| `SMTP_*` y `GMAIL_*` | Correo. `SMTP_*` lo usan soporte y avisos; `GMAIL_*` es opcional y va primero en los avisos. Prueben los dos caminos |
| `ALLOW_DATABASE_RESET`, `ALLOW_SIMULATED_PAYMENTS` | `false` |
| `SRI_TEST_URL`, `FCM_API_URL`, `PAYPHONE_API_URL` | Vacías: son para las pruebas automáticas |
| `SRI_PRODUCTION_ENABLED` | Vacía, hasta que el contador apruebe |
| `PAYPHONE_*`, `FIREBASE_*` | Cuando existan las cuentas |

```bash
npm ci --include=dev && npx prisma generate && npm run build
npm start
```

Sin `--include=dev`, con `NODE_ENV=production` no se instala TypeScript y la compilación falla.

### Web (`frontend`)

| Variable, al compilar | Valor |
|---|---|
| `VITE_API_URL` | `https://SERVIDOR/api` |
| `VITE_SITE_URL` | La dirección de la web, para el mapa del sitio |
| `VITE_PLATFORM_BANK_*` | Cuenta de GoEats |
| `VITE_SUPPORT_WHATSAPP` | Número de soporte |
| `VITE_CARD_PAYMENTS`, `VITE_DELIVERY_SIMULATOR` | `false` |
| `VITE_MAP_TILES`, `VITE_MAP_ROUTES` | Vacías para un piloto. Con muchos pedidos, servidores propios |

```bash
npm ci --include=dev && npm run build      # el resultado queda en dist/
```

Estas variables quedan **a la vista** en la web: nunca pongan ahí una clave. Toda ruta que no sea un archivo debe entregar `index.html` (en Vercel ya lo hace `vercel.json`).

## 4. Publicar

En este orden. Una persona ejecuta y otra comprueba.

1. [ ] Etiquetar la versión en Git y anotar la que está publicada hoy.
2. [ ] Copia de seguridad de la base, y anotar la hora.
3. [ ] `npx prisma migrate status`, para ver qué falta.
4. [ ] `npx prisma migrate deploy`. **Nunca** `migrate dev`, `migrate reset` ni `db push`.
5. [ ] Publicar el servidor. `https://SERVIDOR/health` responde `success: true`.
6. [ ] Publicar la web.
7. [ ] Solo la primera vez, desde `backend`:
   - `npm run prisma:seed:base` crea comprobantes, unidades de medida y categorías de comida. Sin eso no se puede facturar ni crear insumos. No crea cuentas ni restaurantes.
   - `npx ts-node scripts/create-admin.ts` crea el administrador. Exige `ADMIN_USERNAME`, `ADMIN_EMAIL` y `ADMIN_PASSWORD` (12 letras o más).
   - **No correr `prisma:seed`:** carga los restaurantes y cuentas de muestra.
8. [ ] El administrador revisa las tarifas y **crea los planes de Plus**, que empiezan vacíos. También pone el precio y la etapa gratis de los restaurantes, que empiezan con valores de ejemplo, y el mínimo de promociones.
9. [ ] Hacer la prueba de la sección 5.

**Si algo sale mal:** volver a la versión anterior del servidor y de la web. Las migraciones solo agregan, así que la base puede quedarse como está. Restaurar la copia es el último recurso, porque se pierde lo vendido desde entonces.

## 5. Prueba el mismo día

Con un local, un motorizado y un cliente del equipo:

- [ ] Registro, correo de recuperación e ingreso.
- [ ] Domicilio real en efectivo, de la portada a la entrega.
- [ ] Mesa por QR, cocina, caja y cierre.
- [ ] La web se ve desde datos móviles y otro teléfono.
- [ ] Las pantallas cambian sin recargar.
- [ ] Ventas, caja, reportes y billetera cuadran.
- [ ] Soporte recibe un mensaje y lo responde.

## 6. Cargar un restaurante

1. El dueño se registra en la web y el administrador lo aprueba.
2. **Ajustes:** dirección, teléfono, **punto en el mapa**, horario, logo y portada.
3. **Menú:** categorías, platos, precios y fotos.
4. **Al menos un plato en promoción** (o el mínimo que fije el administrador). Hasta entonces el local **no aparece en la portada**, aunque su enlace sí abre.
5. Mesas y QR, personal, áreas de cocina e impresión.
6. Facturación: datos, establecimiento y firma, primero en ambiente de pruebas.
7. Un pedido de prueba de cada tipo que venda, y cancelarlo.

**Si no aparece en la portada**, revisen: aprobado, suscripción al día, punto en el mapa, primera promoción, y que la ubicación elegida esté a menos de 10 km.

**Maku Sushi** será el primero: 1 local principal y 3 Maku Sushi Express, con el mismo menú. Los almuerzos se venden solo en La Llave y Gran Piazza. Falta que el local entregue la dirección, el teléfono y el punto en el mapa de los tres Express, y la lista de gaseosas. Sus datos y fotos no están en el repositorio: los entrega el dueño.

## 7. Abrir de a poco

| Etapa | Con quién | Se pasa a la siguiente cuando |
|---|---|---|
| Interna | El equipo, una semana | Todo cuadra y nada bloquea |
| Piloto | 1 o 2 locales y motorizados conocidos, con alguien del equipo cerca | Dos semanas sin descuadres ni pedidos perdidos |
| Facturas reales | Un local, con el contador | El SRI autoriza y el contador lo confirma |
| Abierta | Los demás locales, por grupos | Soporte responde a tiempo |

## 8. Cuidarlo después

- [ ] Vigilar `/health` cada minuto, con aviso al teléfono de dos personas.
- [ ] Copia diaria de la base y restaurar una cada mes.
- [ ] Revisar cada día: facturas rechazadas o en cola, pagos en revisión y billeteras que no coinciden.
- [ ] `npm audit --omit=dev` cada mes, en los dos proyectos.
- [ ] Anotar cuándo vencen el dominio, las firmas y los certificados.
- [ ] Tener escrito quién responde de noche y en feriados.
