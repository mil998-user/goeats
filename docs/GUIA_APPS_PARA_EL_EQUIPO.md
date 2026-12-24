# Guía para terminar las apps GoEats y GoEats Socios

Actualizada el 24 de diciembre de 2026. Es la lista de trabajo del equipo: marca cada casilla cuando esté **comprobada**, no cuando esté escrita.

## 1. En qué estado están

- **La programación de Android está escrita.** Son las mismas pantallas de React de la web, dentro de una app con Capacitor 9. El servidor es el mismo, en Node.js. No se usa Flutter: `goeats_customer_app` queda sin uso.
- **Nadie ha armado todavía el instalador ni la ha abierto en un teléfono.** Donde se programó no hay espacio para las herramientas de Android. Se probó en un navegador que imita al teléfono.
- **Lo más delicado es el código Java de Socios**, porque nunca se ha compilado: `PhonePlugin.java` y `TrackingService.java`. Empiecen por ahí (paso 4).
- **iPhone no está empezado.**

| Función | App | Programada | Probada en teléfono |
|---|---|---|---|
| Sesión cifrada que se renueva sola; pantalla sin internet; actualización obligatoria | Las dos | Sí | No |
| Avisos por canales, y abrir la pantalla del aviso | Las dos | Sí | No |
| Botón Atrás, cámara, compartir, enlaces que abren la app | GoEats | Sí | No |
| Pagar Plus con PayPhone encima de la app | GoEats | Sí | No |
| Eliminar la cuenta | Las dos | Sí | No |
| Ubicación con la pantalla apagada, solo con un pedido en curso | Socios | Sí | No |
| Pedido nuevo: suena al llegar y en los minutos 1, 3 y 5, y calla al responderlo en otro equipo | Socios | Sí | No |
| Pantalla siempre encendida en Caja, Pedidos, Mesas y Cocina | Socios | Sí | No |
| Imprimir comandas y códigos QR; guardar la factura en PDF | Socios | Sí | No |
| Pasos por marca para que la batería no calle los avisos | Socios | Sí | No |

## 2. Lo que se necesita antes de empezar

**Computadora de quien arma las apps:** Node 24, Java 21, Android Studio con el SDK de Android 37 y unos 15 GB libres. Un Android real, con cable USB y "Depuración por USB" activada.

**Lo que entrega el dueño:**

- [ ] Servidor y web publicados, con dominio y **https**. La app no funciona con `http://`.
- [ ] Confirmar los identificadores `ec.goeats.app` y `ec.goeats.socios`. **No se pueden cambiar después de publicar.**
- [ ] Proyecto de Firebase, con acceso para quien arma las apps.
- [ ] Cuenta de Google Play (25 USD, una vez) y de Apple Developer (99 USD al año). Conviene que estén a nombre de la empresa: una cuenta personal nueva de Google exige 12 personas probando 14 días.
- [ ] Cuenta de PayPhone Business con el token y el identificador de tienda.

> **El repositorio es público.** Nunca suban `google-services.json`, el archivo de la cuenta de servicio, la llave de firma, el `.env` ni una contraseña.

## 3. Preparar el servidor

- [ ] `npm ci` en `backend` y en `frontend`: hay librerías nuevas.
- [ ] Copia de seguridad de la base de datos y autorización del dueño. Después `npx prisma migrate status` para ver qué falta, y `npx prisma migrate deploy`. Las migraciones de los avisos y las apps son `20261226090000_sesiones_y_avisos` y `20261226120000_cuentas_cerradas`; solo agregan. **Nunca usen `migrate dev` ni `migrate reset` en la base compartida.**
- [ ] Llenar en el `.env` del servidor (cada una está explicada en `backend/.env.example`):

| Variable | De dónde sale |
|---|---|
| `FIREBASE_SERVICE_ACCOUNT` | Firebase, Configuración, Cuentas de servicio. El archivo va fuera del proyecto |
| `FIREBASE_WEB_CONFIG` y `FIREBASE_VAPID_KEY` | Firebase, para los avisos en la web |
| `PAYPHONE_TOKEN` y `PAYPHONE_STORE_ID` | PayPhone Business |
| `APP_URL` | La dirección publicada de la web |
| `APP_MINIMUM_VERSION` y `APP_LATEST_VERSION` | `1.0.0` en la primera entrega |

- [ ] Comprobar que `https://SERVIDOR/api/app/version` responde.

## 4. Armar la primera versión de prueba

1. En Firebase, agregar dos apps de Android: `ec.goeats.app` y `ec.goeats.socios`.
2. Guardar cada `google-services.json` en `frontend/apps/goeats/android/app/` y `frontend/apps/socios/android/app/`. Git ya los ignora.
3. En PowerShell, desde `frontend`:

```powershell
$env:VITE_API_URL="https://SERVIDOR/api"; $env:VITE_WEB_URL="https://DOMINIO"; $env:GOEATS_WEB_HOST="DOMINIO"
npm run app -- socios
cd apps/socios/android
./gradlew installDebug
```

Para la otra app se cambia `socios` por `goeats` en las dos líneas. Si no hay servidor publicado, sirve un túnel con https hacia uno local.

- [ ] Socios compila. Si falla, el error estará casi seguro en `apps/socios/android/app/src/main/java/ec/goeats/socios/`.
- [ ] GoEats compila.
- [ ] Las dos abren, muestran su ícono y permiten entrar.

**Después de cada cambio en `frontend/src` hay que repetir `npm run app`**, porque la app lleva una copia de la web adentro. Ese comando se detiene si encuentra un simulador, una llave o una dirección local: no lo salten.

## 5. Pruebas en teléfonos reales

Con al menos dos marcas; una debería ser Xiaomi o Samsung. Anoten modelo, versión de Android y resultado.

### Las dos apps
- [ ] El aviso llega con la app abierta, en segundo plano, cerrada y con el teléfono bloqueado. 20 envíos por caso; meta: 95 % en menos de 10 segundos.
- [ ] Tocar el aviso con la app cerrada abre esa pantalla.
- [ ] Al día siguiente la sesión sigue abierta.
- [ ] Sin internet aparece "Sin conexión" y entra sola al volver.
- [ ] Sin `google-services.json`, ver si la app abre. Nunca se probó.

### GoEats
- [ ] Un pedido completo sin recargar, pasando de wifi a datos y tras 30 minutos en el bolsillo.
- [ ] Foto del comprobante con la cámara y desde la galería.
- [ ] Plus con PayPhone: al pagar, la ventana se cierra sola y el plan queda activo.
- [ ] GoEats Socios, dueño: Ajustes, Suscripción. Pagar con PayPhone y ver la nueva fecha. Antes de publicar, revisar si las reglas de cada tienda aceptan este pago dentro de la app.
- [ ] El botón Atrás cierra primero la ventana abierta y no saca de la app por error.

### GoEats Socios, motorizado
- [ ] La explicación de la ubicación sale **antes** del permiso de Android.
- [ ] Entrega de 20 minutos con Waze abierto y la pantalla apagada: el cliente ve moverse la moto.
- [ ] Se ve el aviso fijo "GoEats está compartiendo tu ubicación".
- [ ] Al entregar, ese aviso desaparece en menos de 15 segundos, también con la app cerrada.
- [ ] En un sector sin señal, el cliente ve "Última ubicación hace X min" y se recupera al volver.
- [ ] Cerrar la app desde recientes con un pedido en curso: anotar si sigue compartiendo. Cambia según la marca.
- [ ] Medir la batería que gasta en una hora.

### GoEats Socios, restaurante
- [ ] Con la tablet bloqueada, un pedido suena al llegar y en los minutos 1, 3 y 5.
- [ ] Al aceptarlo en otro equipo, **el sonido se corta**. Depende de cómo cada marca reemplaza un aviso por otro: es la prueba con más dudas.
- [ ] La pantalla no se apaga en Pedidos ni en Caja, y sí en Reportes.
- [ ] Imprimir una comanda de 58 mm y otra de 80 mm. Cancelar en la ventana de impresión la deja pendiente.
- [ ] Imprimir los códigos QR de las mesas y guardar una factura en PDF.

Android siempre pide confirmar la impresora. La impresión directa, sin esa ventana, es otra entrega: `superpowers/plans/2026-12-23-cocina-solo-comandas.md`.

## 6. Dejar lista la entrega a Google Play

- [ ] **Llave de firma.** La crea y guarda el dueño, con copia en otro lugar. Un archivo fuera del proyecto lleva `storeFile`, `storePassword`, `keyAlias` y `keyPassword`; su ruta va en la variable `GOEATS_SIGNING`.
- [ ] Subir en uno el campo `build` de `frontend/apps/version.json` en **cada** envío.
- [ ] `npm run app -- goeats`, y después `./gradlew bundleRelease` en su carpeta. Lo mismo con `socios`.
- [ ] Repetir lo principal del paso 5 con la versión firmada: Android quita código que cree sin uso, y puede fallar algo que en la de prueba funcionaba.
- [ ] Copiar de Google Play la huella SHA-256 y compilar la web con `ANDROID_CERT_SHA256`. Sin eso, los enlaces se abren en el navegador.
- [ ] Al publicar, poner los enlaces de las tiendas en `VITE_STORE_GOEATS` y `VITE_STORE_SOCIOS`: los usa el botón de actualizar.
- [ ] Ficha de cada app: nombre, descripción, ícono y capturas reales.
- [ ] Seguridad de los datos y política de privacidad: `https://DOMINIO/privacidad` y `https://DOMINIO/eliminar-cuenta`.
- [ ] **Solo Socios:** declarar el servicio de ubicación en primer plano, con un video corto donde se vea tomar un pedido, el aviso fijo y cómo se apaga al entregar.
- [ ] Cuentas de prueba para quien revisa: cliente, motorizado y restaurante.
- [ ] Prueba interna, prueba cerrada y salida gradual. Primero GoEats, después Socios.

El dueño acepta los términos y toca "Enviar a revisión". La aprobación y la fecha las decide cada tienda.

## 7. iPhone

Necesita una Mac o un servicio con Mac en la nube, con Xcode 27.

- [ ] Instalar `@capacitor/ios` 9 en `frontend`. Agregar en `capacitor.config.ts` `ios: { path: "apps/" + app + "/ios" }` y crear cada proyecto con `npx cap add ios`, con `GOEATS_APP` definida.
- [ ] `scripts/build-app.mjs` hoy copia solo a Android: agregar iOS.
- [ ] Subir a Firebase la llave APNs de Apple y agregar cada `GoogleService-Info.plist`, fuera de git.
- [ ] Textos de permisos: cámara, fotos, ubicación.
- [ ] Enlaces: publicar `apple-app-site-association`.
- [ ] **Socios:** escribir en Swift el plugin `GoEatsPhone`, con los mismos métodos que `PhonePlugin.java`. Lo que espera cada uno está en `frontend/src/platform/socios.ts`.

| Método | Qué hace |
|---|---|
| `startTracking({ url, key })` | Cada 10 segundos, POST a `url` con `Authorization: Bearer key` y `{ latitude, longitude, ageSeconds }`. Se apaga si responde `active: false` o 401 |
| `stopTracking()` | Apaga la ubicación |
| `keepAwake({ on })` | Deja la pantalla encendida |
| `printPage({ name })` | Imprime la página y responde `{ printed }` |
| `saveFile({ name, type, data })` | Guarda un archivo en base64 y responde `{ saved }` |
| `power()` y `openAppSettings()` | Marca y ahorro de batería; abre los ajustes. En iPhone, `unrestricted: true` |

- [ ] En el servidor, `quietNewOrder` (`notices.service.ts`) y el sonido propio (`pushRules.ts`) son solo para Android. Falta su versión de iPhone.

## 8. Dónde está cada cosa

| Qué | Dónde |
|---|---|
| Funciones del teléfono, única entrada | `frontend/src/platform/` |
| Avisos de la app | `frontend/src/push/pushNative.ts` |
| Qué aviso se manda y a quién | `backend/src/modules/push/notices.ts` |
| Ubicación en el servidor | `backend/src/modules/delivery/tracking.controller.ts` |
| Proyectos de Android | `frontend/apps/goeats/android` y `frontend/apps/socios/android` |
| Sonido del pedido nuevo | `frontend/apps/socios/android/app/src/main/res/raw/pedido_nuevo.ogg` |
| Armado y revisión de la app | `frontend/scripts/build-app.mjs` |

**Cómo viaja la ubicación.** Al tomar un pedido, la app pide una llave a `POST /api/delivery/tracking`. El servicio de Android manda los puntos por su cuenta a `POST /api/delivery/track`, porque Android frena la página cuando no está a la vista. Esa llave no abre nada más, dura 8 horas y deja de servir al cerrar la sesión. El servidor descarta los puntos de más de 30 segundos y contesta `active: false` cuando ya no hay pedidos.

**Cambiar el sonido.** Android guarda el sonido con el que nació cada canal. Para cambiarlo hay que crear otro canal: un `id` nuevo en `pushNative.ts` y el mismo en `pushRules.ts`.

## 9. Antes de subir cambios

```powershell
cd backend; npm run test:unit
cd ../frontend; npm run build; npm run test:unit
```

Las pruebas `npm run test:api` crean y borran datos: se corren **solo contra una base desechable**, nunca contra la compartida. Al cerrar esta entrega pasaban 166 de la API, 91 unitarias y 14 de la web.
