# Manual de marca GoEats adaptado al frontend

Base: `Manual de marca - GOEATS.pdf` (entregado por la empresa).
Archivo en el código: `frontend/src/styles/brand.css`. Es la única fuente de colores, fuentes y logos; las pantallas usan sus variables y no escriben colores a mano.

## 1. Colores oficiales

| Color | Código | Variable | Uso en la interfaz |
|---|---|---|---|
| Rojo | `#d42518` | `--brand-red` | Acción principal: pedir, confirmar, guardar, enlaces importantes |
| Naranja | `#f86015` | `--brand-orange` | En proceso, en camino, avisos |
| Amarillo | `#ffca26` | `--brand-yellow` | Resaltar: contadores, etiquetas, selección sobre negro |
| Crema | `#f3e8cc` | `--brand-cream` | Fondos cálidos y bordes |
| Negro | `#000000` | `--brand-black` | Texto, menú activo, elementos fuertes |
| Blanco | `#ffffff` | `--brand-white` | Tarjetas, texto sobre rojo o negro |

Los tonos suaves (`--brand-cream-soft`, `--brand-red-tint`, etc.) son los mismos colores mezclados con blanco o negro, no colores nuevos.

Combinaciones legibles: blanco sobre rojo, negro sobre amarillo, amarillo sobre negro, negro sobre crema. No usar amarillo ni crema como texto sobre blanco.

Fuera del manual: el verde `#2ed573` se mantiene solo para "entregado / correcto", porque el manual no trae un color de éxito. Confirmar con la empresa.

### Estados de pedido

| Estado | Fondo | Texto |
|---|---|---|
| Pendiente (nuevo) | Amarillo suave | Negro |
| Preparando | Naranja suave | Naranja |
| Listo | Rojo suave | Rojo |
| En camino | Negro | Amarillo |
| Entregado | Verde suave | Verde |
| Cancelado | Gris suave | Gris |

Tipo de pedido: Mesa en negro sobre crema, Recoger en local en naranja, Domicilio en rojo.
Avisos informativos (antes azules o morados): negro sobre crema.

## 2. Tipografías

| Fuente | Pesos | Variable | Uso |
|---|---|---|---|
| TAN St. Canard | Display | `--brand-font-logo` | Palabra GOEATS y títulos grandes |
| More Sugar | Ultradelgada, Regular | `--brand-font-accent` | Frases con carácter: saludos, "gracias", pantallas vacías |
| Cocomat Pro | Ultradelgada, Regular, Negrita, Muy gruesa | `--brand-font-text` | Todo el texto del sistema |

Los archivos `.woff2` van en `frontend/public/fonts/` con estos nombres: `tan-st-canard`, `more-sugar-thin`, `more-sugar-regular`, `cocomat-pro-thin`, `cocomat-pro-regular`, `cocomat-pro-bold`, `cocomat-pro-heavy`. Son fuentes comerciales: se necesita la licencia para web. Mientras no estén, se usa la letra del sistema (San Francisco en iPhone y Mac).

## 3. Logo

Símbolo: boca abierta dibujada a mano, en cinco variantes (`frontend/public/brand/`):

| Archivo | Fondo recomendado |
|---|---|
| `boca-negra.png` | Blanco, crema, amarillo |
| `boca-amarilla.png` | Negro, rojo |
| `boca-roja.png` | Blanco, crema |
| `boca-naranja.png` | Blanco, crema, negro |
| `boca-crema.png` | Negro, rojo, naranja |

Falta: el logo con la palabra GOEATS en SVG y los íconos de la app (192 y 512 px) hechos con la boca.

## 4. Estilo de la interfaz

Limpio y fijo, tipo iOS, sin librerías de componentes genéricas (no Material UI ni Bootstrap):

- Tarjetas blancas sin borde, sombra suave, esquinas de 14 a 20 px.
- Botones en forma de pastilla, mínimo 44 px de alto.
- Campos con fondo crema, letra de 16 px (evita el zoom del iPhone).
- Ventanas con fondo de vidrio difuminado; en celular, hojas que suben desde abajo (`vaul`).
- Animaciones cortas con `motion`; se desactivan si el usuario pide reducir movimiento.

## 5. Pendiente con la empresa

1. Archivos de las fuentes y su licencia web.
2. Logo con la palabra GOEATS en SVG.
3. Confirmar el verde para estados correctos.

## Color en superficies (16/11)

La marca no va solo en letras y logos:

- Menu lateral y barra del celular: negro, con el enlace activo en amarillo y texto negro.
- Titulos de pantalla: letra del logo con marcador amarillo debajo (clase `brand-marker` para titulos de seccion).
- Tarjetas de resumen (`StatTile`): bloques amarillo, negro, rojo, naranja o crema con la boca del logo de fondo.
- Boton principal: rojo solido. Boton destacado: `yellow-btn` (amarillo con texto negro), por ejemplo los precios del catalogo.
- Banner de bienvenida del cliente (`brand-hero-band`): amarillo con toque naranja.
- Login con fondo amarillo; aviso de cocina en amarillo.
- Grises azulados genericos reemplazados por tonos crema y negro de la paleta. Un solo verde para "listo/entregado": #1e8f4e (pendiente de aprobar con la empresa).

## Pagina de inicio y app del cliente (16/11)

- Inicio (`components/LandingExperience.tsx` + `styles/landing.css`): estructura centrada inspirada en landings limpias. Titular "La comida de Loja, a tu puerta." con la boca del logo en lugar de la "o"; restaurantes reales (de la base) flotando alrededor; boton amarillo en pastilla.
- Cada seccion muestra una pantalla de GoEats con avisos de estados reales (recibido, en cocina, en camino). Banda amarilla de beneficios, banda negra de repartidores y cierre rojo.
- Se quitaron las resenas de ejemplo y la ventana emergente de promociones (no mostrar opiniones inventadas).
- Celular: barra inferior negra con pestanas (Inicio, Pedidos, Plus, Perfil) para el cliente (`components/CustomerTabBar.tsx`), pestana activa en amarillo. Categorias compactas tipo chip.
- Skills instaladas solo en este equipo (`.claude/skills`, fuera de git): ui-ux-pro-max y design-taste-frontend. Los scripts y el hook de design-taste-frontend no se usan sin permiso.

## Regla de uso del color (16/11, pedido del usuario)

No cargar la pantalla de negro ni de amarillo. Base blanca y crema; rojo para la accion principal; amarillo y negro solo como acentos (pestana activa, un boton, una tarjeta destacada, iconos). Fondos suaves: `--brand-yellow-soft`, `--brand-red-soft`, `--brand-orange-soft`.

- Menu lateral y barra del celular: blancos. Activo en amarillo suave con icono rojo.
- Tarjetas de resumen: fondo suave del color y el icono en color solido.
- Barra inferior del cliente: blanca con sombra.
- Catalogo en celular: cabecera con la foto arriba y los datos del local en tarjeta blanca; chips de categorias fijos arriba; platos con foto cuadrada; boton de precio crema con "+" rojo; barra roja "Ver mi pedido" con contador.
- Inicio: carrusel de restaurantes reales (foto, logo, nombre, categoria, abierto/cerrado y promocion). Avanza solo cada 3,5 s, se detiene al tocarlo, tiene flechas y lleva al catalogo. Secciones con fondos suaves: inicio calido, como funciona en durazno, beneficios en rojo suave, restaurantes en verde fresco (#1e8f4e al 8%), repartidores en crema, cierre en rojo.
- Inicio (cambio): el carrusel se reemplazo por un muro de 4 filas de restaurantes reales detras del titular. Cada fila se mueve despacio hacia un lado (la siguiente al reves) y se detiene al pasar el mouse. Un velo crema en el centro deja leer el texto. Cada tarjeta lleva al catalogo. Con "reducir movimiento" el muro queda quieto.
- Inicio (ajuste): sin difuminado. Las tarjetas del muro se ven nitidas y el titular va sobre un panel crema solido con sombra.
- Inicio (rediseno): sin panel ni difuminado. Titular a la izquierda sobre crema y a la derecha 3 columnas de restaurantes reales que suben y bajan despacio (se detienen al pasar el mouse). En el celular el texto va arriba y debajo 2 filas que se deslizan.
- Inicio (ajuste): "Crear mi cuenta gratis" centrado bajo "Ver restaurantes". Cabecera con logo a la izquierda, enlaces al centro y "Pedir ahora" a la derecha; el logo queda alineado con el titular.
- Como funciona (rediseno): dos columnas. Izquierda: titulo, los 3 pasos como tarjetas blancas con numero en amarillo, naranja y rojo, y boton rojo "Empezar a pedir". Derecha: bloque rojo con la boca crema del logo, la foto de un plato real y la pantalla del pedido con avisos. En celular va todo en una columna.
- Beneficios (rediseno): mosaico de 3 tarjetas. Plus en amarillo (alto, con los beneficios reales del plan: envio gratis ilimitado, prioridad en cocina, bono de $0.50 al repartidor y soporte preferencial, mas un ticket "Envio a domicilio $0.00"). Promociones en naranja con las ofertas reales de los locales (si no hay, un texto) y fotos de restaurantes. Cuenta en blanco con 3 ventajas con icono y foto de un plato. En celular van una debajo de otra.
- Restaurantes y Repartidores (rediseno): dos columnas con ilustraciones propias animadas en SVG (`components/LandingIllustrations.tsx`), con colores de marca y trazo negro como el logo. Chef salteando (comida que salta, vapor, gorro que se mueve) y repartidor en scooter con la caja de GoEats (ruedas que giran, calle y lineas de velocidad). La pantalla de la app va encima de la ilustracion y al lado una lista de funciones con icono. Sin fotos reales para no romper el estilo. Con "reducir movimiento" quedan quietas.
- Pie de pagina (rediseno): tarjeta crema con esquinas redondeadas que sube sobre el cierre rojo. Logo, frase corta y chip "Loja, Ecuador"; tres columnas de enlaces reales (Para clientes, Para negocios, GoEats); firma grande "G(boca)EATS" en amarillo con borde negro y la boca que se mueve; abajo el copyright "Hecho en Loja" y boton "Volver arriba". Sin redes ni paginas legales porque aun no existen.
- Cierre unido al pie: se quito la banda roja "¿Que se te antoja hoy?". Ahora la pregunta (con "hoy?" en rojo) y el boton rojo "Ver restaurantes" son la parte de arriba del pie, que es un solo bloque amarillo suave con esquinas redondeadas.
- Pie (ajuste): fondo crema mas intenso (amarillo 38% sobre crema) para separarse del resto; "¿Que se te antoja hoy?" todo en negro; la firma grande "G(boca)EATS" en blanco con borde negro.
- Pie (ajuste): la firma grande "G(boca)EATS" ahora es solo contorno rojo, sin relleno, con el mismo estilo de linea de la boca del logo.
- Pie (ajuste): el contorno de la firma grande paso a negro (sin relleno) para no cargar de rojo; la boca roja queda como unico acento.
- Beneficios (ajuste): el ticket "Envio a domicilio $0.00" ya no va inclinado.
- Pie (ajuste): en el celular el copyright y el boton "Volver arriba" van centrados.

## Landing con el estilo de la plantilla (22/11)

Referencia: la plantilla de los jefes (Good Pair Days). Regla del usuario: nada de bloques grandes de un solo color.

- Fondos suaves por sección, todos mezclados desde la paleta (`styles/landing.css`):
  - `--gl-peach`: naranja 26% con crema;
  - `--gl-sun`: amarillo 30% con blanco;
  - `--gl-blush`: rojo 13% con blanco.
- Rojo, naranja, amarillo y negro solo como acentos: números, iconos, botones, sellos y la cinta negra.
- Inicio (cambio del 22/11, igual que la plantilla):
  - un solo campo coral, `--gl-coral` (naranja 55% con crema), que también usan la cabecera y el pie;
  - la escena dibujada de la caja de GoEats abierta, en la esquina de abajo a la izquierda;
  - el titular negro a la derecha y un botón negro rectangular.
- Títulos de sección en mayúsculas gruesas. Cinta blanca con frases en mayúsculas.
- Botones de la landing (22/11): rectangulares, con 3 px de esquina y texto en mayúsculas, como los de la plantilla. Los colores son los del manual: negro como principal, y amarillo o rojo según el fondo. Las demás pantallas siguen con botones en pastilla.
- Celular: el menú es de pantalla completa en coral, con enlaces grandes y "Ver restaurantes" abajo.
- Movimiento: la cabecera se achica al bajar y las secciones aparecen al llegar a ellas. El celular de "Sigue tu pedido" pasa por los 4 estados con sus colores. Todo queda quieto con "reducir movimiento".
- El mismo estilo se usa en restaurantes, la carta, el ingreso, Plus y el panel del cliente.
  - Las variables compartidas están en `styles/motion.css`: `--ge-peach`, `--ge-sun`, `--ge-blush` y `.ge-mark`.
  - Para que algo aparezca al bajar: `data-reveal` y el hook `utils/useReveal.ts`.
  - Regla: ningún bloque grande de rojo, naranja, amarillo o negro entero.

## Fotografía en lugar de ilustraciones (1/12)

Pedido del usuario: nada de "dibujitos". Se sigue a la plantilla de los jefes, que usa solo fotografía real.

- Fotos reales de comida, cocina y reparto (Pexels, en `frontend/public/fotos/`, con su fuente en `CREDITOS.md`). Ninguna muestra logos de otras marcas.
- Formato WebP a 1200 px (la del inicio a 1600 px); se usa el componente `Photo`.
- Video solo donde suma, como el chef en la carta: corto, sin sonido, con `LoopVideo`. Se reproduce solo en pantalla.
- Movimiento discreto: la foto del inicio se acerca muy despacio y las secciones aparecen al bajar. Sin personajes que se muevan.
- Pantallas vacías y de carga: la boca del logo y texto; nada de escenas dibujadas.

## Paneles con sesión (30/11)

Hoja `frontend/src/styles/panel.css`, cargada al final:

- **Título de pantalla:** grueso (800), negro y con la pastilla amarilla a la izquierda. Es el mismo distintivo que la carta y la landing, sin subrayado ni iconos sueltos.
- **Etiquetas de sección:** clase `panel-eyebrow`, en mayúsculas pequeñas y gris oscuro.
- **Filtros:** clase `panel-chips` / `panel-chip` con `aria-pressed`. El elegido va negro con letra amarilla.
- **Mesas:** `data-state` = `free`, `occupied`, `almost`, `ready` o `selected`. Ocupada en rojo suave, nunca en gris.
- **Desactivado:** crema con letra gris.
- **Campanita:** dentro de la barra lateral en computadora y en la barra de arriba en celular. Nunca encima del contenido.

## Movimiento (1/12)

Hoja `frontend/src/styles/anim.css`, cargada después de `panel.css`. Efectos con JavaScript en `utils/motionFx.ts`. Sin librerías nuevas.

- **Idea:** "sabroso y rápido". Respuestas cortas con un poco de rebote, como algo que se sirve en la mesa.
- **Momento llamativo, uno solo:** el "+1" amarillo que vuela del botón al carrito (`flyToCart`). Lo demás, quieto y preciso.
- **Tiempos:** `--dur-fast` 140 ms (tocar), `--dur` 240 ms (cambios), `--dur-slow` 420 ms (entradas).
- **Curvas:** `--ease-soft` para entrar y `--ease-spring` para lo que salta.
- **Botones:** se hunden un poco al tocarlos (`scale(0.96)`). Con mouse, el principal sube 2 px.
- **Pantallas del personal:** entran suaves al cambiar de ruta (`.route-enter`).
- **Listas:** mesas, platos y comandas de cocina llegan una tras otra, máximo 240 ms de espera.
- **Lo que cambia, salta (`.anim-pop`):** contadores, estado de cada plato, número de avisos.
- **Avisos:** la campana se mueve con cada aviso nuevo (`.anim-ring`).
- **Marcar servido:** brilla tres veces para que el mesero lo vea.
- **Cocina:** el pedido atrasado late.
- **Éxito:** el check entra girando y deja una onda (`.anim-success`).
- **Números de reportes y caja:** cuentan hasta su valor (`components/CountUp.tsx`).
- **Regla:** todo va dentro de `@media (prefers-reduced-motion: no-preference)`, y los efectos de JavaScript revisan `prefersReducedMotion()`. Si el celular pide reducir movimiento, nada se mueve.

## Ingreso y registro (16/11)

- Una sola pantalla para todos los roles. Web: panel amarillo con "Pide, cocina y reparte en un solo lugar" y la ilustracion del repartidor en tarjeta blanca; a la derecha la tarjeta blanca del formulario. Celular: sin panel, formulario a pantalla completa sobre blanco con el logo arriba.
- Campos crema suave de 52 px y radio 16; al enfocarlos se ponen blancos con borde negro y halo amarillo. Boton principal rojo en pastilla; "Corregir" en crema.
- Registro por pasos con barra de progreso roja y cuadro de confirmacion de datos en cada paso. Tipo de cuenta con tarjetas: Cliente (rojo), Repartidor (naranja), Restaurante (amarillo con icono negro).
- Ajuste responsive: encabezado movil con logo y frase de marca, controles tactiles de al menos 48 px, espacios seguros para dispositivos con recorte de pantalla y botones principales pegajosos al desplazar formularios con el teclado abierto. Se conserva el acceso de prueba solo en desarrollo.
- La tipografia del formulario usa `--brand-font-text`; los roles usan rojo, naranja y amarillo de marca. El movimiento de entrada respeta `prefers-reduced-motion`.

## Configuracion, mapas y paneles de operacion (17/11)

- Los controles de ubicacion, guardado, inventario, mapas, POS de mesero, pantalla GoEats Plus para clientes y paneles motorizado/superadministrador usan iconos SVG de `lucide-react` en lugar de emojis. Los iconos son decorativos y no cambian el comportamiento de estas pantallas.
- GoEats Plus usa fondo blanco y crema suave, tarjetas claras con sombras discretas, titulos con la fuente de marca y acciones principales rojas en pastilla. Los planes y modales se adaptan a movil, con controles tactiles y foco visible; los flujos de autenticacion y pago se mantienen sin cambios.
- Restaurantes y GoEats Plus reutilizan el estilo `.gl-footer-bottom` solo para el copyright. Sus pies no agregan la firma G(boca)EATS ni el boton "Volver arriba"; el pie de inicio conserva su diseno original.

## Página de inicio nueva (22/12)

Reemplaza las secciones anteriores sobre la landing. Código: `components/LandingExperience.tsx` y `styles/home.css` (clases `.hm-*`). Se borraron `landing.css`, `landing-sections.css`, `landing-template.css` y `landing-photos.css`.

- Se mantiene: campo coral en el inicio y el pie, titular "La comida de Loja, a tu puerta." con la boca como "o", fotos reales, fondos suaves y ningún bloque grande de negro, rojo o amarillo puro.
- Letra: Manrope 800 en los títulos, sin mayúsculas sostenidas. Las letras anteriores solo existían en Windows y en otros equipos se veían distintas.
- Botones: negros, esquina de 8 px. Rojo solo en "Buscar".
- Portada comercial: oferta real de un local sobre la foto, con botón; si nadie tiene, sale GoEats Plus. Nunca se inventan ofertas ni se muestra la de un local cerrado.
- Orden: buscador, antojos, ofertas, restaurantes (abiertos primero), tres pasos, seguimiento, Plus, para tu local, repartir y pie.
- El buscador y los antojos abren `/restaurants?q=...`. Los antojos salen de las categorías reales de los locales.
- Las imágenes de `public/pantallas/` son capturas reales de cocina y caja con datos de prueba. Si esas pantallas cambian, hay que tomarlas de nuevo.
- La página siempre se ve clara, también con el equipo en modo oscuro.

## Fondo blanco en todas las pantallas (22/12, pedido del usuario)

- Todas las pantallas van con fondo blanco, también con el equipo en modo oscuro. Se quitó el modo oscuro y su selector del menú.
- Las tarjetas se separan del fondo con una línea fina, no con un fondo gris o crema.
