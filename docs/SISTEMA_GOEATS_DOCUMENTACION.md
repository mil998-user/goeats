# 🍽️ SISTEMA GOEATS - Documentación Completa del Sistema

> **Documento Vivo** — Este archivo se actualiza con cada mejora del sistema para mantener el contexto completo.
> 
> **Última actualización:** 2026-12-25
> **Para revisar el sistema:** [REVISION_DEL_EQUIPO.md](REVISION_DEL_EQUIPO.md). **Para publicarlo:** [PASO_A_PRODUCCION.md](PASO_A_PRODUCCION.md)
>
> Las secciones del sistema PHP describen el sistema anterior, solo como referencia. Lo más nuevo está al final, por tema y con su fecha.

---

## 📋 Tabla de Contenidos

1. [Visión General](#visión-general)
2. [Sistema Existente (PHP)](#sistema-existente-php)
3. [Base de Datos MySQL Existente](#base-de-datos-mysql-existente)
4. [Módulos del Sistema Actual](#módulos-del-sistema-actual)
5. [Migración a Node.js](#migración-a-nodejs)
6. [Sistema Multi-Restaurante (SaaS)](#sistema-multi-restaurante-saas)
7. [Integración con Facturación SRI](#integración-con-facturación-sri)
8. [Stack Tecnológico Nuevo](#stack-tecnológico-nuevo)
9. [API Endpoints (Nuevo)](#api-endpoints-nuevo)
10. [Estructura de Archivos (Nuevo)](#estructura-de-archivos-nuevo)
11. [Historial de Cambios](#historial-de-cambios)

---

## 🎯 Visión General

**SISTEMA GOEATS** es un sistema completo de gestión para restaurantes originalmente desarrollado en **PHP + MySQL (MariaDB 10.1)**. El proyecto tiene como objetivo:

1. ✅ **Migrar** el sistema PHP existente a **Node.js (Express.js + React)**
2. ✅ **Hacerlo Multi-Restaurante** (modelo SaaS de alquiler)
3. ✅ **Integrar la base de datos** con el sistema de **Facturación SRI** existente (Prisma)
4. ✅ Crear un sistema **completo y estable** para producción

### Credenciales
No se escriben en ningún documento: el repositorio es público. Se piden a Deyvi por privado.

---

## 🏗️ Sistema Existente (PHP)

### Ubicación de Archivos
```
legacy/sistema-php/
├── CON_IMPRESION/          ← Versión con impresión de tickets (impresora térmica)
│   ├── base_de_datos_03_2023.sql   (108KB - 3,256 líneas)
│   ├── sistema/                     ← Panel Admin (MVC PHP)
│   └── web/                         ← App Web Pública (pedidos online)
│
├── SIN_IMPRESION/          ← Versión sin impresión (misma BD y funcionalidad)
│   ├── base_de_datos_03_2023.sql   (108KB - 3,256 líneas)
│   ├── sistema/                     ← Panel Admin (MVC PHP)
│   └── web/                         ← App Web Pública
│   └── web.zip
```

### Diferencia CON/SIN Impresión
- **CON_IMPRESION**: Incluye soporte para impresoras térmicas (tickets de cocina/bar)
- **SIN_IMPRESION**: Misma funcionalidad pero sin el módulo de impresión directa

### Arquitectura del Sistema PHP

```
┌────────────────────────────────────────────────┐
│           SISTEMA ADMIN (sistema/)              │
│     PHP 5.6 + MVC + jQuery + Bootstrap          │
│                                                  │
│  controller/                                     │
│  ├── areaprod/    → Áreas de producción (Cocina/Bar)
│  ├── caja/        → Apertura/Cierre de caja, ingresos, egresos
│  ├── cliente/     → Gestión de clientes
│  ├── compras/     → Compras a proveedores
│  ├── config/      → Configuración (mesas, productos, usuarios, etc.)
│  ├── creditos/    → Créditos de compras
│  ├── facturacion/ → Facturación electrónica (SRI Ecuador)
│  ├── informes/    → Reportes y estadísticas
│  ├── inicio/      → Punto de Venta (POS)
│  ├── inventario/  → Stock, Kardex, Entradas/Salidas
│  ├── login/       → Autenticación
│  └── tablero/     → Dashboard con gráficos de ventas
│                                                  │
│  model/           → Modelos de datos (PDO MySQL) │
│  view/            → Vistas PHP (Bootstrap 3)     │
│  assets/          → CSS, JS, imágenes, plugins   │
│                                                  │
│  BD: restofe2023 (MariaDB 10.1, PDO)            │
└────────────────────────────────────────────────┘

┌────────────────────────────────────────────────┐
│           WEB PÚBLICA (web/)                     │
│     PHP + jQuery + Bootstrap                     │
│                                                  │
│  Páginas:                                        │
│  ├── index.php          → Página principal       │
│  ├── productos.php      → Catálogo de productos  │
│  ├── productos_mesa.php → Catálogo por mesa (QR) │
│  ├── carrito.php        → Carrito de compras      │
│  ├── carrito_mesa.php   → Carrito desde mesa QR   │
│  ├── order.php          → Proceso de pedido       │
│  ├── crearcuenta.php    → Registro de clientes    │
│  ├── micuenta.php       → Mi cuenta / perfil      │
│  ├── mispedidos.php     → Historial de pedidos    │
│  ├── contacto.php       → Formulario de contacto  │
│  ├── gracias.php        → Confirmación delivery    │
│  ├── gracias1.php       → Confirmación web         │
│  ├── gracias_mesa.php   → Confirmación mesa QR     │
│  └── phpqrcode/         → Generación de códigos QR │
│                                                  │
│  db/model/conexion.php  → Conexión MySQL          │
│  BD: restord (MySQL, mysqli)                     │
└────────────────────────────────────────────────┘
```

### Roles del Sistema (tabla `tm_rol`)
| ID | Rol | Acceso |
|----|-----|--------|
| 1 | **ADMINISTRADOR** | Todo el sistema (POS, Caja, Compras, Inventario, Informes, Ajustes, Tablero) |
| 2 | **CAJERO** | POS, Caja, Clientes, Compras, Créditos, Tablero |
| 3 | **PRODUCCIÓN** | Área de producción (Cocina/Bar - Kitchen Display) |
| 4 | **MOZO** | Punto de Venta (tomar pedidos) |

### Tipos de Pedido (tabla `tm_tipo_pedido`)
| ID | Tipo | Descripción |
|----|------|-------------|
| 1 | **MESA** | Pedido en mesa con asignación de mozo |
| 2 | **LLEVAR** | Pedido para llevar (mostrador) |
| 3 | **DELIVERY** | Pedido con envío a domicilio |

### Formas de Pago (tabla `tm_tipo_pago`)
| ID | Tipo |
|----|------|
| 1 | EFECTIVO |
| 2 | TARJETA |
| 3 | AMBOS (mixto) |

### Tipos de Documento (tabla `tm_tipo_doc`)
| ID | Tipo | Serie |
|----|------|-------|
| 1 | BOLETA | 001 |
| 2 | FACTURA | 001 |
| 3 | TICKET | 001 |
| 4 | NOTA DE VENTA | 002 |

---

## 🗄️ Base de Datos MySQL Existente

> **Base de datos**: `restofe2023` (sistema admin) / `restord` (web pedidos)
> **Motor**: MariaDB 10.1 / MySQL
> **Archivo SQL**: `base_de_datos_03_2023.sql` (108KB, 3,256 líneas)
> **Incluye**: 45 tablas + 22 vistas + 35 stored procedures

### Tablas Principales (45 tablas)

#### 🏢 Empresa y Configuración
| Tabla | Descripción | Campos Clave |
|-------|-------------|--------------|
| `tm_empresa` | Datos de la empresa/restaurante | id_de, ruc, raz_soc, direccion, logo, fac_ele, clave, usuariosol, clavesol, imp_acr(IVA), imp_val(12%), mon_acr(DOLAR) |
| `tm_tienda` | Sucursales/locales | id_tie, nombre, direccion, telefono, estado |
| `tm_turno` | Turnos de trabajo | id_turno, descripcion (MEDIO TURNO, TURNO COMPLETO) |
| `tm_margen_venta` | Metas de venta por día | cod_dia, dia, margen |

#### 👥 Usuarios y Roles
| Tabla | Descripción | Campos Clave |
|-------|-------------|--------------|
| `tm_usuario` | Usuarios del sistema | id_usu, id_tie, id_rol, id_areap, dni, nombres, ape_paterno, ape_materno, email, usuario, contrasena, imagen |
| `tm_rol` | Roles (Admin, Cajero, Producción, Mozo) | id_rol, descripcion |
| `tm_cliente` | Clientes (facturación + web) | id_cliente, dni, ruc, nombres, ape_paterno, ape_materno, razon_social, telefono, correo, direccion, password |

#### 🍽️ Productos y Menú
| Tabla | Descripción | Campos Clave |
|-------|-------------|--------------|
| `tm_producto` | Productos base | id_prod, id_tipo, id_catg, id_areap, nombre, descripcion, estado |
| `tm_producto_catg` | Categorías de productos | id_catg, descripcion (BOLSAS, CARNES, etc.) |
| `tm_producto_pres` | **Presentaciones** (variantes con precio) | id_pres, id_prod, cod_prod, presentacion, precio, receta, stock_min, imagen, **opciones** (texto con opciones), **limite** (límite diario) |
| `tm_producto_ingr` | Receta/ingredientes del producto | id_pres, id_tipo_ins, id_ins, id_med, cant |
| `tm_area_prod` | Áreas de producción | id_areap, id_imp, nombre (COCINA, BAR), estado |

#### 📦 Insumos e Inventario
| Tabla | Descripción | Campos Clave |
|-------|-------------|--------------|
| `tm_insumo` | Insumos/materias primas | id_ins, id_catg, id_med, cod_ins, nomb_ins, stock_min, cos_uni |
| `tm_insumo_catg` | Categorías de insumos | id_catg, descripcion |
| `tm_almacen` | Almacenes (ABARROTES, BEBIDAS, etc.) | id_alm, nombre, estado |
| `tm_inventario` | Movimientos de inventario | id_inv, id_tipo_ope, id_ope, id_tipo_ins, id_ins, cos_uni, cant, fecha_r |
| `tm_inventario_entsal` | Entradas y salidas manuales | id_es, id_usu, id_tipo, motivo, fecha |
| `tm_tipo_medida` | Unidades de medida | id_med, descripcion (UNIDAD, KILOS, GRAMOS, LITRO, etc.) |

#### 🛒 Pedidos
| Tabla | Descripción | Campos Clave |
|-------|-------------|--------------|
| `tm_pedido` | Pedido base | id_pedido, id_tipo_pedido, id_usu, fecha_pedido, estado (a=activo, c=completado, i=inactivo, x=despachado) |
| `tm_pedido_mesa` | Detalles pedido MESA | id_pedido, id_mesa, id_mozo, nomb_cliente, nro_personas, comentario |
| `tm_pedido_llevar` | Detalles pedido LLEVAR | id_pedido, nro_pedido, nomb_cliente, comentario |
| `tm_pedido_delivery` | Detalles pedido DELIVERY | id_pedido, nro_pedido, nomb_cliente, direccion, telefono, comentario, **motorizado** |
| `tm_detalle_pedido` | Ítems del pedido | id_pedido, id_pres, cantidad, cant, precio, comentario, fecha_pedido, fecha_envio, estado, codigo |
| `tm_carrito` | Carrito web (sesión) | id, id_producto, cantidad, precio, sessionn_id, fecha, opciones |

#### 🪑 Mesas y Salones
| Tabla | Descripción | Campos Clave |
|-------|-------------|--------------|
| `tm_mesa` | Mesas del restaurante | id_mesa, id_catg(salón), nro_mesa, estado (a=disponible, i=ocupada) |
| `tm_salon` | Salones/Áreas | id_catg, descripcion (SALA 1), estado |

#### 💰 Ventas y Facturación
| Tabla | Descripción | Campos Clave |
|-------|-------------|--------------|
| `tm_venta` | Ventas realizadas | id_venta, id_pedido, id_tipo_pedido, id_cliente, id_tipo_doc, id_tipo_pago, id_usu, id_apc, serie_doc, nro_doc, pago_efe, pago_tar, descuento, bolsa, igv, total, fecha_venta, id_tiraje, secuencia |
| `tm_detalle_venta` | Detalle de cada venta | id_venta, id_prod, cantidad, precio |
| `tm_tipo_doc` | Tipos de documento (Boleta, Factura, Ticket, Nota de Venta) | id_tipo_doc, descripcion, serie, numero |
| `tm_tipo_pago` | Formas de pago | id_tipo_pago, descripcion |
| `tm_tipo_venta` | Tipos de venta (CONTADO, CREDITO) | id_tipo_venta, descripcion |
| `tm_tiraje` | **Tiraje SRI** (autorizaciones de impresión fiscal) | idtiraje, contribuyente, regimen, ciudad, serie, aut_sri, desde, hasta, id_comprobante, disponibles, imprenta, imp_dueno, imp_ruc |

#### 💵 Caja
| Tabla | Descripción | Campos Clave |
|-------|-------------|--------------|
| `tm_caja` | Cajas registradoras | id_caja, descripcion, estado |
| `tm_aper_cierre` | Apertura y cierre de caja | id_apc, id_tie, id_usu, id_caja, id_turno, fecha_aper, monto_aper, fecha_cierre, monto_cierre, monto_sistema, estado |
| `tm_gastos_adm` | Gastos administrativos | id_ga, id_tipo_gasto, id_tipo_doc, id_usu, id_apc, importe, motivo |
| `tm_ingresos_adm` | Ingresos administrativos | id_ing, id_usu, id_apc, importe, motivo |
| `tm_tipo_gasto` | Tipos de gasto (Compras, Servicios, Remuneración, Crédito) | id_tipo_gasto, descripcion |

#### 🛍️ Compras y Proveedores
| Tabla | Descripción | Campos Clave |
|-------|-------------|--------------|
| `tm_compra` | Compras a proveedores | id_compra, id_prov, id_tipo_compra, id_tipo_doc, id_usu, fecha_c, serie_doc, num_doc, igv, total, descuento |
| `tm_compra_detalle` | Detalle de compras | id_compra, id_tp, id_pres, cant, precio |
| `tm_compra_credito` | Compras a crédito | id_credito, id_compra, total, interes, fecha, estado |
| `tm_credito_detalle` | Pagos de créditos | id_credito, id_usu, importe, fecha |
| `tm_proveedor` | Proveedores | id_prov, ruc, razon_social, direccion, telefono, email, contacto |
| `tm_tipo_compra` | Tipos compra (CONTADO, CREDITO) | id_tipo_compra, descripcion |

#### 🖨️ Impresoras
| Tabla | Descripción | Campos Clave |
|-------|-------------|--------------|
| `tm_impresora` | Impresoras térmicas | id_imp, nombre (NINGUNO, TICKET-COCINA, TICKET-BAR), estado |

### Vistas (22 vistas)
| Vista | Descripción |
|-------|-------------|
| `v_caja_aper` | Caja con datos de usuario/turno |
| `v_clientes` | Clientes con nombre completo concatenado |
| `v_cocina_de` | Pedidos delivery para cocina |
| `v_cocina_me` | Pedidos mesa para cocina |
| `v_cocina_mo` | Pedidos mostrador para cocina |
| `v_compras` | Compras con datos de proveedor |
| `v_det_delivery` | Detalle de pedidos delivery |
| `v_det_llevar` | Detalle de pedidos para llevar |
| `v_gastosadm` | Gastos administrativos detallados |
| `v_insprod` | Insumos de productos |
| `v_insumos` | Insumos con categoría y medida |
| `v_inventario` | Inventario consolidado |
| `v_inventario_ent` | Entradas de inventario |
| `v_inventario_sal` | Salidas de inventario |
| `v_listar_mesas` | Mesas con salón |
| `v_mesas` | Mesas con pedido activo |
| `v_pedido_delivery` | Pedidos delivery con detalles |
| `v_pedido_llevar` | Pedidos para llevar con detalles |
| `v_pedido_mesa` | Pedidos mesa con mozo y mesa |
| `v_productos` | Productos con categoría y área |
| `v_usuarios` | Usuarios con rol y tienda |
| `v_ventas_con` | Ventas consolidadas |

### Stored Procedures (35 procedures)
| Procedimiento | Función |
|--------------|---------|
| `usp_cajaAperturar` | Abrir caja con monto inicial |
| `usp_cajaCerrar` | Cerrar caja con monto de cierre |
| `usp_comprasAnular` | Anular una compra |
| `usp_comprasContado` | Registrar compra al contado |
| `usp_comprasCreditoCuotas` | Pagar cuota de crédito |
| `usp_comprasRegProveedor` | Registrar/Editar proveedor |
| `usp_configAlmacenes` | CRUD almacenes |
| `usp_configAreasProd` | CRUD áreas de producción |
| `usp_configCajas` | CRUD cajas registradoras |
| `usp_configEliminarCategoriaIns` | Eliminar categoría insumos |
| `usp_configEliminarCategoriaProd` | Eliminar categoría productos |
| `usp_configImpresoras` | CRUD impresoras |
| `usp_configInsumo` | CRUD insumos |
| `usp_configInsumoCatgs` | CRUD categorías insumos |
| `usp_configMesas` | CRUD mesas |
| `usp_configProducto` | CRUD productos |
| `usp_configProductoCatgs` | CRUD categorías productos |
| `usp_configProductoIngrs` | CRUD ingredientes/recetas |
| `usp_configProductoPres` | CRUD presentaciones (variantes) |
| `usp_configRol` | CRUD roles |
| `usp_configSalones` | CRUD salones |
| `usp_configTiendas` | CRUD tiendas/sucursales |
| `usp_configUsuario` | CRUD usuarios |
| `usp_invESAnular` | Anular entrada/salida inventario |
| `usp_restCambiarMesa` | Cambiar mesa de pedido |
| `usp_restCancelarPedido` | Cancelar pedido |
| `usp_restDesocuparMesa` | Liberar mesa |
| `usp_restEmitirVenta` | **Emitir venta** (genera doc, descuenta inventario) |
| `usp_restEmitirVentaDet` | Procesar detalle de venta |
| `usp_restRegCliente` | Registrar/Editar cliente |
| `usp_restRegDelivery` | Registrar pedido delivery |
| `usp_restRegMesa` | Registrar pedido en mesa |
| `usp_restRegMostrador` | Registrar pedido mostrador |
| `usp_restRegTiraje` | Registrar tiraje fiscal SRI |
| `usp_tableroControl` | Dashboard datos de ventas semanales |
| `vsp_clientes` | Vista clientes con nombre completo |

---

## 📦 Módulos del Sistema Actual

### 1. 🖥️ Punto de Venta (POS)
- **Tres modos**: Mesa, Llevar (Mostrador), Delivery
- **Pedido Mesa**: Seleccionar mesa → Asignar mozo → Agregar productos → Enviar a cocina → Cobrar
- **Pedido Llevar**: Nombre cliente → Agregar productos → Enviar a cocina → Cobrar
- **Pedido Delivery**: Datos cliente + dirección + motorizado → Agregar productos → Enviar → Cobrar
- Productos con **presentaciones** (variantes), opciones y límite diario
- Comentarios por ítem para cocina
- Búsqueda de productos en tiempo real

### 2. 💰 Caja
- **Apertura de caja**: Monto inicial, turno, usuario
- **Cierre de caja**: Monto final vs monto sistema (cuadre)
- **Ingresos**: Registro de ingresos extra
- **Egresos/Gastos**: Categorizado (Compras, Servicios, Remuneración, Crédito)

### 3. 👨‍🍳 Área de Producción (Kitchen Display)
- **Cocina y Bar** por separado (cada uno con su impresora)
- Vista de pedidos pendientes por tipo (Mesa, Delivery, Mostrador)
- Marcar ítems como preparados
- Impresión de tickets de cocina (versión CON_IMPRESION)
- **Notificación de pedidos preparados** (campana en barra superior)

### 4. 👥 Clientes
- Registro con DNI/RUC, datos personales
- Razón social para facturación
- Historial de pedidos
- Login web para clientes (password en tabla tm_cliente)

### 5. 🛒 Compras y Proveedores
- Registro de compras al contado y a crédito
- Gestión de proveedores (RUC, contacto)
- Compras con tipo de documento y serie
- Sistema de créditos con cuotas

### 6. 📦 Inventario
- **Stock** consolidado por insumo
- **Kardex Valorizado** (movimientos con costo)
- **Entradas y Salidas** manuales
- Descuento automático de inventario al vender (por receta)
- Unidades de medida (kg, g, mg, litro, ml, unidad, libras, onzas)

### 7. 🧾 Facturación
- Boleta, Factura, Ticket, Nota de Venta
- **Tiraje SRI**: Control de autorizaciones fiscales
- Numeración automática de documentos (serie + correlativo)
- Facturación electrónica (módulo config_electronica.php)
- IVA configurable (empresa)

### 8. 📊 Informes
- Ventas por período
- Productos más vendidos
- Clientes frecuentes
- Mozos (rendimiento)
- Compras y proveedores
- Caja (ingresos vs egresos)
- Descuentos aplicados
- Impuestos recaudados
- Remuneraciones

### 9. 📈 Tablero de Control (Dashboard)
- Gráfico de ventas de los últimos 7 días
- Margen de venta esperado vs real por día
- Indicadores de rendimiento

### 10. ⚙️ Ajustes (Solo Admin)
- Gestión de **Tiendas/Sucursales**
- Gestión de **Usuarios** y roles
- Gestión de **Mesas** y salones
- Gestión de **Productos** y categorías
- Gestión de **Presentaciones** (variantes con precio y opciones)
- Gestión de **Insumos** y categorías
- Gestión de **Impresoras** (tickets)
- Gestión de **Cajas** registradoras
- Gestión de **Áreas de producción** (Cocina/Bar)

### 11. 🌐 Web Pública (Pedidos Online)
- **Catálogo de productos** con imágenes
- **Carrito de compras** por sesión
- **Pedidos web**: dirección de entrega, teléfono
- **Pedidos por QR en mesa**: escanear QR → ver menú → pedir desde el celular
- **Registro/Login de clientes**
- **Mi cuenta**: perfil del cliente
- **Mis pedidos**: historial
- **Contacto**: formulario
- **Generación de QR** para mesas (phpqrcode)

---

## 🔌 Integración con Facturación SRI

### Sistema Existente de Facturación SRI (Proyecto Separado)

El proyecto **FACTURACION SRI** en `PROYECTOS 2026/FACTURACION SRI/` contiene un sistema completo de facturación electrónica ya migrado a Next.js + Prisma:

| Componente | Archivo | Descripción |
|-----------|---------|-------------|
| **Schema Prisma** | `prisma/schema.prisma` | 6 modelos: Issuer, Client, Product, Invoice, InvoiceItem, PaymentRequest, SystemConfig |
| **Módulo 11** | `src/lib/sri/sri-utils.ts` | Cálculo de dígito verificador + Clave de Acceso (49 dígitos) |
| **Firma Digital** | `src/lib/sri/sri-signer.ts` | Firma XAdES-BES con certificado .p12 (ec-sri-invoice-signer) |
| **SOAP Client** | `src/lib/sri/sri-client.ts` | Cliente SOAP para WS del SRI (Recepción + Autorización) |
| **XML Generator** | `src/lib/sri/xml-generator.ts` | Generador de XML de factura estándar SRI |
| **PDF RIDE** | `src/lib/sri/ride-generator.ts` | Generador de PDF RIDE con PDFKit |
| **Email** | `src/lib/email.ts` | Envío de facturas por email (Nodemailer) |

### Flujo de Facturación Electrónica SRI
```
1. Generar XML → 2. Firmar con .p12 (XAdES-BES) → 3. Enviar a SRI SOAP Recepción
→ 4. Consultar Autorización → 5. Generar PDF RIDE → 6. Email al cliente
```

### Endpoints SRI
| Ambiente | Recepción | Autorización |
|----------|-----------|-------------|
| Pruebas | `celcer.sri.gob.ec/...RecepcionComprobantesOffline` | `celcer.sri.gob.ec/...AutorizacionComprobantesOffline` |
| Producción | `cel.sri.gob.ec/...RecepcionComprobantesOffline` | `cel.sri.gob.ec/...AutorizacionComprobantesOffline` |

### Códigos de IVA SRI
| Porcentaje | Código |
|-----------|--------|
| 0% | 0 |
| 5% | 5 |
| 12% | 2 |
| 15% | 4 |

---

## 🏢 Sistema Multi-Restaurante (SaaS)

### Estrategia de Migración

```
SISTEMA ACTUAL (Single-Tenant)          SISTEMA NUEVO (Multi-Tenant SaaS)
┌─────────────────────┐                 ┌─────────────────────────────────┐
│  1 restaurante      │                 │  N restaurantes                 │
│  1 base de datos    │     ──────►     │  1 base de datos compartida     │
│  PHP + MySQL        │                 │  Node.js + Prisma + MySQL/PG    │
│  Sin factura elect. │                 │  + Facturación SRI integrada    │
└─────────────────────┘                 └─────────────────────────────────┘
```

### Modelo Multi-Tenant
- **Shared Database** con `restaurantId` en cada tabla
- Cada `Restaurant` vinculado a un `Issuer` (facturación SRI)
- Middleware de aislamiento de datos por tenant
- SuperAdmin gestiona todos los restaurantes

---

## 🛠️ Stack Tecnológico Nuevo

### Backend
| Tecnología | Uso |
|-----------|-----|
| Node.js 20+ | Runtime |
| Express.js 5 | Framework HTTP |
| TypeScript 5 | Lenguaje |
| Prisma 6.19 | ORM (shared con Facturación SRI) |
| Socket.io 4 | Tiempo real (cocina, pedidos) |
| JWT | Autenticación |
| bcrypt | Hash de contraseñas |
| PDFKit | PDF RIDE |
| Nodemailer | Emails |
| ec-sri-invoice-signer | Firma digital SRI |

### Frontend
| Tecnología | Uso |
|-----------|-----|
| React 19 | UI Framework |
| Vite 6 | Build tool |
| TypeScript 5 | Lenguaje |
| CSS Vanilla | Estilos (premium, dark mode) |
| Lucide React | Iconos |
| Recharts | Gráficos |
| Socket.io-client | Tiempo real |

---

## 📝 Historial de Cambios

### v0.9.39 — 2026-12-22 (La factura dice lo cobrado y se envía sola al SRI)
- **Regla nueva:** la factura suma exactamente lo que se cobró, también con descuento, varios platos o IVA 0 %. Si los platos no suman lo cobrado, no se crea.
- **Cobrar no espera al SRI.** La factura queda pendiente y el servidor la envía. Si el SRI está caído, reintenta a 1, 5, 15 y 60 minutos, y luego cada hora durante 24 horas. Después avisa al correo de facturación.
- **Servidor:**
  - `services/sri/invoiceLines.ts` reparte base, IVA y descuento por plato, en centavos.
  - `billing/issueInvoice.ts` da el número al facturar, no al cobrar, con el restaurante bloqueado. El código de la clave de acceso es aleatorio y la fecha es la de Ecuador.
  - `billing/invoiceQueue.ts` envía, consulta y reintenta. Reserva cada factura en la base: dos servidores no envían la misma.
  - Estados: `PENDIENTE`, `SIN_FIRMA`, `EN_PROCESO` (el SRI ya la tiene, solo se consulta), `AUTORIZADA`, `DEVUELTA` y `RECHAZADA`.
  - Reintentar conserva el registro, el número y la clave. Cambian la clave si la factura devuelta se corrige otro día, y el número si cambió la serie o el número inicial.
  - El PDF lleva el código de barras de la clave de acceso (Code 128, `services/sri/barcode.ts`).
  - La firma `.p12` se comprueba al subirla (clave y vencimiento), se guarda cifrada y no se devuelve nunca.
- **Pantallas:** Ajustes → Facturación (solo el dueño) y Ventas (dueño y cajero), donde se factura una venta de la app, se ve el motivo de un rechazo, se reintenta y se descarga el PDF.
- **Consumidor final:** hasta $50. Por encima, la caja pide el cliente antes de cobrar. El monto está por confirmar con el contador.
- **Base de datos:** migración `20261223090000_factura_correcta`. Las facturas anteriores conservan sus datos; al reintentarlas toman un número nuevo.
- **Variables:** `SRI_PRODUCTION_ENABLED` vacía envía todo al ambiente de pruebas. `SRI_TEST_URL` es solo para las pruebas automáticas. `DATA_ENCRYPTION_KEY` hace falta para subir la firma.
- **Se quitó:** `POST /api/sales/:id/retry-billing`, que borraba la factura anterior. Ahora es `POST /api/sales/:id/invoice`.
- **Publicar:** migración, servidor y web, en ese orden.
- **Pruebas:** `tests/api/factura.test.mjs` levanta un SRI simulado. La API se inicia con `SRI_TEST_URL=http://127.0.0.1:PUERTO` y la prueba usa `TEST_SRI_PORT=PUERTO`.
- **Falta:** autorizar una factura en el ambiente de pruebas real del SRI, con la firma válida de un restaurante.

### v0.9.38 — 2026-12-22 (Una venta por cada pedido, con su caja y su inventario)
- **Regla nueva:** todo pedido vendido crea una sola venta y descuenta sus insumos. Lo cobrado en caja, al cobrar; lo pagado por la app, al entregarlo; el domicilio, al confirmar la entrega. La venta es solo la comida, sin el envío.
- **Servidor:**
  - `sales/closeOrder.ts` hace la venta y el descuento dentro de la misma operación, con el restaurante bloqueado: confirmar dos veces deja una sola venta.
  - `sales/saleMoney.ts` calcula total, IVA y reparto del pago en centavos.
  - `cash/cashSession.ts`: al empezar el traslado entra en caja lo que pagó el motorizado, una vez por pedido. Sin caja abierta, espera a la siguiente.
  - Cancelar un pedido, o que el cliente no salga, registra como `DESPERDICIO` los platos que la cocina ya terminó.
  - Cada salida de insumos guarda el pedido y el costo de ese momento. El inventario puede quedar en negativo: no frena la venta.
  - El cierre de caja cuenta solo la parte en efectivo de cada venta.
- **Pantallas:** la caja cobra en efectivo, tarjeta, transferencia o dividido; Caja muestra lo que dejaron los motorizados; Reportes separa local, para llevar y domicilio.
- **Comprobante:** las ventas de la app quedan como `TICKET`, a nombre de la cuenta si tiene cédula o RUC. Si se facturan, toman un número de factura.
- **Base de datos:** migración `20261222200000_venta_unica`. Añade `Sale.channel`, `Sale.paymentTransfer`, `Income.orderId` e `InventoryMovement.orderId`, y la caja pasa a ser opcional en `Sale` e `Income`.
- **Pedidos anteriores:** no se recalculan. Los domicilios entregados antes no tienen venta y los reportes los siguen sumando.
- **Publicar:** migración, servidor y web, en ese orden. La caja nueva no cobra con el servidor antiguo.
- **Pruebas:** `tests/api/cierre.test.mjs` usa un segundo local (`TEST_OTHER_OWNER_USER`, `TEST_OTHER_OWNER_PASSWORD`, `TEST_OTHER_SLUG`) y abre y cierra su caja.

### v0.9.37 — 2026-12-22 (El envío lo cobra el motorizado; sin comisión al local ni propinas)
- **Regla nueva:** el cliente paga el envío al motorizado al recibir, también si pagó la comida por transferencia. El local recibe el 100 % de la comida. No hay propinas.
- **Servidor:**
  - Las reglas están en un solo archivo, `delivery/deliveryMoney.ts`, y calculan en centavos.
  - Entregar un pedido normal ya no mueve la billetera. El bono es solo para pedidos Plus.
  - Se retiró `GET /delivery/restaurant-balances` ("Por cobrar a los locales") y ya no se puede fijar una comisión al local.
  - Si una web antigua envía propina, el pedido se acepta y la propina se ignora.
  - Sin código en un pedido normal no hay pago retenido, así que la revisión no pide decidir.
- **Pantallas:** el cliente ve cuánto transfiere al local y cuánto paga al motorizado; el local ve cuánto debió recibir y cuánto devolver; el motorizado ve qué paga, qué cobra y qué gana; el administrador ve si un saldo no coincide con sus movimientos.
- **Base de datos:** migración `20261222120000_envio_al_motorizado` (`Order.shippingPaidToDriver`, `WalletTransaction.orderId`) y `20261222180000_pedido_plus` (`Order.isPlusOrder`). Solo añaden columnas.
- **Pedidos anteriores:** terminan con las condiciones con que se hicieron.
- **Publicar:** migración, servidor y web, seguidos y en un momento sin pedidos. Si queda abierta una página antigua, su transferencia conserva las condiciones anteriores y el motorizado recibe el aviso de actualizar antes de tomar un pedido por transferencia. La web nueva no funciona con el servidor antiguo.
- **Pruebas:** `npm run test:unit` (reglas de dinero) y `npm run test:api`, que ahora usa también `TEST_ADMIN_USER` y `TEST_ADMIN_PASSWORD`.

### v0.9.36 — 2026-12-18 (Puntos menores de la auditoría)
- **Una sola cuenta aunque dos celulares pidan a la vez** (`createPublicOrder`):
  - Al pedir por QR se bloquea la fila de la mesa (`SELECT … FOR UPDATE`).
  - La cuenta abierta se busca con una lectura con bloqueo, que ve lo último guardado.
  - El segundo pedido espera al primero y se suma a su cuenta.
  - Probado: dos pedidos al mismo tiempo en una mesa libre quedan en una sola cuenta con 2 platos.
- **Cocina suena cuando se suman platos:**
  - Evento nuevo `kitchen-items-added`. Se envía cuando hay platos nuevos en una cuenta que ya está en cocina: QR de la mesa, cliente que suma a su pedido aceptado, o mesero/caja que agregan desde el POS.
  - `Kitchen.tsx` lo escucha igual que un pedido nuevo: alerta y recarga.
  - Si se guarda sin platos nuevos, no suena.
- **Correo:** se revisó y no hacía falta cambiarlo. En el sistema publicado la pantalla ya no escribe nada (responde 403 y pide usar las variables de Render). Solo escribe en el `.env` local de desarrollo.
- **Pruebas en la copia aislada:**
  - Arreglos nuevos: 5 de 5.
  - Mesa: 18 de 18. Domicilio: 15 de 15. Cuenta editada a la vez: 5 de 5. Agregar platos a domicilio: 9 de 9. Aceptar en efectivo: 7 de 7.

### v0.9.35 — 2026-12-18 (El POS ya no borra platos al guardar una cuenta)
- **Fallo 1 (auditoría del 18 dic):** con una cuenta abierta en el POS, si el cliente sumaba un plato por QR (o a su pedido para llevar o a domicilio) y el mesero o la caja guardaban con su pantalla vieja, el servidor reemplazaba todos los platos y el del cliente se borraba sin aviso.
  - **Arreglo en el servidor** (`orders.controller.ts`, `updateOrder`):
    - El POS manda `expectedItemIds`, los platos que tenía al cargar la cuenta.
    - Con el pedido ya reclamado dentro de la operación, el servidor compara esos platos con los actuales.
    - Si no coinciden, responde 409 con `code: "ORDER_CHANGED"` y no toca nada.
    - Sin `expectedItemIds` funciona como antes.
  - **Arreglo en la API de la web** (`utils/api.ts`): los errores llevan `code` y `status` para que la pantalla reaccione.
  - **Arreglo en el POS** (`POS.tsx`):
    - Ante `ORDER_CHANGED` vuelve a pedir la cuenta y suma al carrito los platos nuevos del cliente, sin perder lo que puso el mesero.
    - Avisa "Mientras editabas, el cliente agregó N plato(s)… revísala y vuelve a enviar".
- **Fallo 2 (encontrado al probar el anterior, ya existía):** con una cuenta abierta desde Servicios de Mesa, cualquier aviso en tiempo real del restaurante volvía a cargar la cuenta y borraba los platos que el mesero tenía sin enviar.
  - **Arreglo:** si hay cambios sin enviar en esa misma cuenta, ya no se recarga encima. Sin cambios, se sigue actualizando sola.
- **Pruebas en la copia aislada:**
  - API: 5 de 5 (rechaza la pantalla vieja, el plato del QR se conserva, con la cuenta al día sí guarda, y las pantallas sin versión siguen funcionando).
  - En pantalla:
    1. el mesero agregó un plato;
    2. el cliente sumó otro por QR y el POS no borró lo del mesero;
    3. al enviar salió el aviso;
    4. al reenviar quedaron los 3 platos.
  - Domicilio: 15 de 15. Mesa: bien.

### v0.9.34 — 2026-12-17 (Aceptar solos los pedidos en efectivo, opcional por local)
- **Nueva opción** en Ajustes → Atención en el local: "Aceptar solos los pedidos en línea en efectivo". Viene apagada.
- **Encendida** (`createPublicOrder`): los pedidos a domicilio y para llevar en efectivo nacen en `PREPARING`, van directo a cocina y se cobran al entregar o retirar. La transferencia sigue en `PENDING` hasta que alguien revise el comprobante. La tarjeta ya iba directo.
- **Apagada:** todo igual que antes. Cada pedido espera a que el local lo acepte (15 min).
- Con la opción encendida, "Agregar platos" a un domicilio ya no aparece, porque el pedido nace aceptado.
- **Base de datos:** columna nueva `Restaurant.autoAcceptCash BOOLEAN NOT NULL DEFAULT false`, migración `20261217120000_aceptar_efectivo_solo`. Solo agrega la columna; no cambia datos.
- **Validación:** la API solo acepta `true` o `false`.
- **Pruebas en la copia aislada:**
  - Opción: 7 de 7 (apagada espera; encendida, domicilio y para llevar van a cocina; transferencia espera; valor inválido rechazado).
  - Domicilio: 15 de 15. Sumar platos: 9 de 9. Mesa: sin fallas.

### v0.9.33 — 2026-12-17 (Agregar platos a un pedido a domicilio)
- **Antes:** "Agregar platos a este pedido" solo existía para llevar. En domicilio, el cliente que olvidaba algo tenía que hacer otro pedido y pagar otro envío.
- **Ahora** (`restaurants.controller.ts`, `createPublicOrder` con `addToOrderId`): también se suma a un pedido **a domicilio**, solo si se cumple todo esto:
  - el local todavía no lo acepta (`PENDING`);
  - no tiene motorizado;
  - se paga en efectivo y no está pagado.
  - El envío y la propina no cambian; solo sube el total de platos.
  - Si el local acepta en ese mismo momento, no se toca (se reclama el pedido dentro de la transacción) y responde `ORDER_LOCKED`. La app pregunta si crear un pedido aparte.
- **Cliente** (`PublicCatalog.tsx`):
  - En el seguimiento del domicilio sale "Agregar platos a este pedido" mientras se cumplan esas condiciones.
  - El carrito muestra "Estos platos se suman a tu pedido #N. Llegan juntos y pagas todo en efectivo al recibir; el envío no cambia". No vuelve a pedir dirección, mapa, envío ni propina.
  - Cambiar entre "Llevar a Domicilio" y "Recoger en Local" cancela la suma.
- **Pruebas en la copia aislada:**
  - Suma antes de aceptar: total sube y envío igual. Después de aceptar: bloqueado. Otra cuenta y otro tipo de pedido: rechazados. Total 9 de 9.
  - Pantalla en celular bien.
  - Domicilio completo: 15 de 15.

### v0.9.32 — 2026-12-17 (Una sola cuenta por mesa)
- **Antes:** si en la mesa pedían otro plato por QR, se creaba un pedido aparte. La pantalla de mesas, el POS y "Cobrar mesa" solo veían el primero, así que el segundo quedaba sin cobrar y la mesa no se liberaba.
- **Ahora** (`restaurants.controller.ts`, `createPublicOrder`): el plato pedido por QR se suma a la cuenta abierta de esa mesa (o de su mesa principal si está unida).
  - Si la cuenta estaba "Listo", vuelve a "En preparación" para que cocina haga lo nuevo.
  - La nota del cliente se agrega a la que ya había.
  - Cocina, caja y mesas se actualizan solas.
  - Si la cuenta ya está cobrada (local que cobra antes de comer), lo nuevo va en una cuenta aparte, para cobrarlo.
- **Pantalla de mesas** (`TablesPage.tsx`): si una mesa tiene más de una cuenta abierta, la tarjeta muestra el total y "· N cuentas". El panel muestra un botón por cuenta para revisarla y cobrarla; primero sale la que falta cobrar. Una cuenta pagada dice "Total (ya pagada)".
- **POS** (`POS.tsx`): al tocar una mesa ocupada, carga la cuenta que falta cobrar.
- **Cliente** (`PublicCatalog.tsx`): su lista de pedidos de la mesa no repite el mismo pedido.
- **Pruebas en la copia aislada:**
  - QR, otro plato (mismo pedido, cocina lo ve), mesero, cocina, servido, un solo cobro y mesa libre: todo bien.
  - Cuenta ya pagada: el plato nuevo va en otra cuenta y se ven las dos.
  - Domicilio en efectivo: 15 de 15.

### v0.9.31 — 2026-12-16 (Revisión de la lógica entre todos los roles)
- Se revisó en la copia aislada cómo se conectan los roles, con pruebas directas a la API: **60 comprobaciones, todas bien** tras el arreglo.
  - **Recarga del motorizado:** pide, no deja una segunda en revisión, el admin aprueba, el saldo sube $10 y no se aprueba dos veces.
  - **Domicilio por transferencia:** el local no acepta sin verificar el pago, el motorizado lo ve "ya pagado" y solo le descuentan la comisión. El admin ve lo que el local debe a GoEats.
  - **Rechazos:** el local rechaza con motivo de 5 letras o más y queda la devolución pendiente, que se marca una sola vez. Un comprobante falso se rechaza sin devolución. El cliente ve el motivo.
  - **Cancelaciones:** el cliente cancela antes de que el local acepte, no después. Un pedido cancelado no se puede aceptar.
  - **Motorizado:** toma 2 sin preguntar; el 3.º y el 4.º con confirmación; el 5.º no (tope 4). Si entrega sin código, el dinero queda retenido, el admin revisa y paga una sola vez. El saldo nunca queda negativo.
  - **Admin:** asigna, libera con motivo y cancela con motivo.
  - **Calificaciones:** se califica una sola vez.
  - **Caja:** no abre un turno doble. El cajero descuenta hasta 20 % y con motivo. No se cobra dos veces. Cerrar con pedidos sin cobrar avisa.
  - **Mesa:** QR, otro plato, mesero, cocina, servido, cobro y mesa libre (ya probado).
  - **Domicilio en efectivo completo:** 15 de 15.
  - **Tiempos límite:** un pedido sin aceptar a los 16 min se cancela solo. Uno listo sin motorizado a los 61 min se cancela solo. A los 6 min solo se avisa.
- **Arreglado** (`reports.controller.ts`): "Lo más vendido hoy" y el reporte de productos contaban también pedidos pendientes (sin aceptar) y mesas sin cobrar. El dinero del día solo cuenta lo cobrado o entregado, así que no cuadraban (12 platos contra 11 vendidos). Ahora cuentan solo los pedidos terminados (`DELIVERED`) y coinciden con el panel y el reporte de ventas.
- Sin cambio, a propósito: el reporte en línea no incluye el envío, porque es del motorizado.

### v0.9.30 — 2026-12-15 (SEO y cabeceras de seguridad, lineamientos de la empresa)
- Pedido del jefe: seguridad, SEO de primer nivel y Google Analytics en todos los proyectos. Esta versión cubre el SEO y parte de la seguridad; Analytics espera el ID de medición.
- **Tarjeta al compartir (Open Graph y Twitter):** `index.html` trae título, descripción, imagen `public/og/goeats-og.jpg` (1200×630, hecha con una foto de Pexels de la portada), idioma `es_EC` y dirección canónica. También lleva datos estructurados `WebSite` y `Organization` (JSON-LD).
- **`public/robots.txt`:** deja ver la portada, los restaurantes y las páginas públicas. Bloquea los paneles, las cuentas, el ingreso y las mesas por QR. Indica dónde está el sitemap.
- **`sitemap.xml`:** lo genera `frontend/scripts/sitemap.mjs` al compilar (`npm run build`), con las páginas públicas y la carta de cada restaurante leída de la API. Si la API no responde, deja solo las páginas públicas y la compilación sigue.
- **Título, descripción y canónico por página** (`src/utils/seo.ts` y `RouteMeta` en `App.tsx`):
  - Portada, restaurantes, Plus, soporte y privacidad tienen su texto.
  - La carta de cada restaurante pone su nombre, descripción e imagen, y datos `Restaurant` (dirección, teléfono, ubicación, calificación).
  - Las mesas por QR, el ingreso y todos los paneles llevan `noindex`.
  - Restaurantes tiene un `h1` oculto para buscadores y lectores de pantalla.
- **Cabeceras de seguridad de la API** (`backend/src/index.ts`): `Content-Security-Policy` (no se puede meter en marcos), `Permissions-Policy` (sin cámara, micrófono ni ubicación), `Cross-Origin-Opener-Policy`, y `Strict-Transport-Security` en producción.
- Probado en la copia aislada:
  - las 8 páginas tienen el título, el canónico, el robots y los datos correctos, sin errores;
  - el flujo de domicilio (15 de 15) y el de mesa pasan igual.
- **Límite:** WhatsApp y Facebook no ejecutan JavaScript, así que al compartir siempre muestran la tarjeta general de GoEats, incluso para la carta de un restaurante. Google sí lee el título de cada página.

### v0.9.29 — 2026-12-15 (Historial de cocina vacío, con explicación)
- La compañera reportó que el Historial de cocina "no muestra datos". Revisado: funciona bien. Muestra los platos que cocina marcó como **Listo** en el periodo elegido (4, 12, 24 o 72 h). En la página publicada no se marcó ningún plato como listo en las últimas 72 h, por eso salía vacío.
- Comprobado en la copia aislada: con platos marcados listos esa mañana, "Últimas 24 h" muestra cada plato, el pedido, la mesa, quién lo preparó y cuánto tardó.
- `KitchenHistory.tsx`: el mensaje vacío ahora dice el periodo ("No hay platos terminados en las últimas 12 h") y explica cuándo aparece un plato, para que no parezca un error.

### v0.9.28 — 2026-12-15 (POS del mesero y gustos en celular)
- **POS del mesero:** ya no ve "Imprimir Comanda"; solo "Enviar a Cocina", que ocupa todo el ancho. Caja y dueño siguen igual (`POS.tsx`).
- **POS al abrir un pedido desde Servicios de Mesa:** a veces salía "Pedido Externo" en vez de la mesa. Al entrar con `?orderId=` sin `view`, la regla del mesero "primero elige la mesa" se adelantaba, quitaba el pedido del enlace y la mesa no se cargaba. Ahora esa regla espera si el enlace trae un pedido o una mesa. Probado: abre "Mesa 1 · Servicio en Mesa", y entrar al POS sin pedido sigue pidiendo elegir mesa.
- **Ventana "Tus Preferencias Gastronómicas" en celular y modo oscuro** (`preferences.css`):
  - el encabezado amarillo se encogía y cortaba el texto;
  - las tarjetas se aplastaban y el nombre largo ("Cocina Internacional y Latinoamericana") quedaba tapado;
  - el título y la X salían blancos sobre el amarillo.
  - Ahora el encabezado no se encoge, las tarjetas miden lo que su texto necesita (la lista se desplaza) y el título y la X van en negro. Probado a 390 y 320 px.

### v0.9.27 — 2026-12-15 (Mesero sin imprimir ni QR en Servicios de Mesa)
- En Servicios de Mesa el mesero veía "Imprimir comanda", "Ver / Imprimir QR de Mesa" y "Códigos QR de Mesas". Imprimir y manejar los QR es tarea de caja y del dueño.
- `TablesPage.tsx`: con rol MOZO se ocultan esos botones y el botón QR de cada tarjeta de mesa. El mesero sigue viendo los consumos y el total, y puede unir mesas, cambiar el pedido a otra mesa y agregar productos. El subtítulo le dice que el cobro lo hace caja.
- Caja y dueño no cambian.
- Probado en la copia aislada con una mesa ocupada: el mesero ve Unir, Cambiar y Agregar más productos; la caja ve además Cobrar mesa, Imprimir comanda y los QR.

### v0.9.26 — 2026-12-14 (Revisión de todo el sistema en celulares angostos)
- Se revisaron 33 pantallas (público, dueño, cajero, mesero, cocina, admin, motorizado y cliente) en 320, 360, 390 y 440 px, midiendo lo que se sale de la pantalla y lo que queda cortado dentro de su caja.
- Ninguna pantalla se desbordaba de lado. Se arreglaron cuatro cortes con el cambio mínimo:
  - Carta del restaurante (`catalog.css`): hasta 360 px la barra muestra solo la boca del logo; "Pedidos" y "Salir" entran completos.
  - Portada (`landing-template.css`): hasta 360 px las flechas del ejemplo de pedido son más angostas y no se salen.
  - Pie de la portada (`landing.css`): hasta 420 px el logo grande "GOEATS" se achica y entra completo.
  - Panel del motorizado (`DeliveryDashboard.tsx`, `index.css`): el saldo no se parte ("$49.21" en una línea), los botones de arriba bajan de línea si no caben, y hasta 420 px las pestañas van en 2 columnas sin partir palabras ("Mis Entregas", "Recargar").
- Quedan como están, a propósito: las filas de categorías y chips que se deslizan de lado, y los campos de texto largos (se desplazan dentro del campo).
- No se revisaron ventanas emergentes ni pasos internos de cada flujo; solo la vista inicial de cada pantalla.

### v0.9.25 — 2026-12-14 (Botón de Google en cualquier ancho)
- El botón oficial de Google se dibuja con un ancho fijo en píxeles. Si la pantalla cambiaba de ancho (girar el celular, cambiar de equipo en el modo celular del navegador), quedaba cortado.
- `Auth.tsx` vigila el ancho del espacio del botón (`ResizeObserver`) y lo vuelve a dibujar con el ancho nuevo (máximo 400 px, que es el límite de Google).
- Probado en la copia aislada: de 440 px (iPhone 16 Pro Max) a 340 px el botón pasa de 420 a 320 px de ancho, sin desborde lateral.

### v0.9.24 — 2026-12-14 (Contador de pedidos del cliente)
- En el panel del cliente, "Pedidos hechos" no cuenta los cancelados, pero la lista de abajo sí los muestra. Una cuenta con 4 pedidos cancelados mostraba "0" con 4 pedidos en la lista, y parecía un error.
- `GET /orders/customer/stats` devuelve también `cancelledOrders`. `CustomerDashboard.tsx` muestra debajo del número "N cancelados, no se cuentan" cuando hay alguno.
- Probado en la copia aislada (celular 390 px). El pedido de prueba se borró.
- Revisado sin cambios: en Render, `ALLOW_DATABASE_RESET` y `ALLOW_SIMULATED_PAYMENTS` están en `false`.

### v0.9.23 — 2026-12-14 (Preparar el ingreso con Google y Facebook)
- Página pública `/privacidad` (`Privacy.tsx`, `legal.css`): qué datos se guardan, para qué, con quién se comparten y cómo borrar la cuenta (sección `#eliminar-datos`). Google y Meta piden este enlace. Está enlazada en el ingreso ("Al continuar aceptas la política de privacidad") y en el pie de la portada.
- Una sola cuenta por correo: el ingreso social busca al usuario por correo. Facebook solo pedía `public_profile` y no devolvía el correo, así que creaba una cuenta aparte (`fb_<id>@facebook.goeats.app`). Ahora pide `public_profile,email`.
- Seguridad (`services/oauth.ts`):
  - Google: sin `GOOGLE_CLIENT_ID` en el servidor se rechaza el ingreso, y el token debe ser emitido para ese ID (`aud`).
  - Facebook: sin `FACEBOOK_APP_ID` y `FACEBOOK_APP_SECRET` se rechaza. Meta debe confirmar que el token es válido y de nuestra app; si Meta no responde, no se deja entrar.
- Borrar cuenta (`user-cleanup.service.ts`): sus pedidos quedan como "Cliente eliminado", sin dirección, teléfono, ubicación ni observación. Se conservan los montos para la contabilidad.
- Probado en la copia aislada: página en celular y web, enlaces y borrado de cuenta con un pedido.
- Falta: crear el ID de Google y la app de Meta, y ponerlos en Render.

### v0.9.22 — 2026-12-14 (Ingreso en celular centrado)
- En celular, el ingreso y la elección de cuenta quedaban pegados arriba, con mucho espacio blanco debajo de "Crear cuenta".
- `auth.css` (max-width 560px): la frase "Lo mejor de Loja..." y el formulario van juntos al centro, y el espacio sobrante se reparte arriba y abajo. "Inicio" y el logo siguen arriba.
- En celulares pequeños, si el formulario no cabe, se ve igual que antes y se desliza.
- Probado en la copia aislada a 390×844 y 360×640.

### v0.9.21 — 2026-12-14 (Sesión al cambiar de cuenta en otra pestaña)
- El error "Forbidden: Restaurant access required" del mesero salía porque en el mismo navegador se entró como cliente en otra pestaña. Las pestañas comparten la sesión, así que la del mesero seguía abierta pero mandaba el token del cliente y el servidor la rechazaba.
- `AuthContext.tsx`: si en otra pestaña se entra con otra cuenta o se cierra sesión, esta pestaña se recarga y muestra la cuenta activa.
- Para probar varios roles a la vez se usa otro navegador o una ventana de incógnito.
- Probado en la copia aislada: el mesero solo no da errores. Al entrar como cliente en otra pestaña, la del mesero se recarga sola en la vista del cliente.

### v0.9.20 — 2026-12-10 (Servido en caja, avisos del mesero y botones del cliente)
- Pedidos (caja y dueño): una mesa con todos los platos servidos dice "Servido · por cobrar" (azul) y no "Listo para servir". El botón Cobrar sigue igual. La lista se actualiza sola cuando el mesero marca servido (`kitchen-item-status-updated`).
- Mesero en celular: el panel "Avisos de Cocina" se salía por la izquierda de la pantalla. En celular ahora va fijo, debajo de la barra Carta/Mesas/Pedido y a lo ancho (`.pos-notif-drawer` en `modern.css`).
- Carta del cliente:
  - "Pedidos" y "Salir" (y los enlaces de otros roles) tienen el mismo alto, letra y forma (`.pc-head-btn`).
  - En la confirmación a domicilio, "Ver en Mis pedidos", "Ver más restaurantes" y "Hacer otro pedido" van uno debajo de otro y con el mismo ancho, como en para llevar.
- Probado en la copia aislada (celular 390 px y web). Los pedidos de prueba se borraron.

### v0.9.19 — 2026-12-10 (Para llevar: avisos al cliente y textos de caja)
- El cliente no se enteraba de que su pedido pasó a cocina ni de que estaba listo:
  - La pantalla de confirmación solo leía `orderId`, pero el cambio de estado llega con `id`. Ahora acepta los dos y vuelve a consultar al reconectar o al regresar a la página.
  - Cuando cocina marca los platos uno por uno, o cuando la caja cobra, ahora también se emite `order-status-updated` a la sala del pedido (`kitchen.controller.ts`, `sales.controller.ts`).
  - `CustomerOrderAlerts.tsx`: aviso con sonido en cualquier página del cliente (en cocina, listo, en camino, entregado o retirado, cancelado). Solo funciona con la página abierta.
- La línea de avance (Recibido, Preparando, Listo, Retirado) sale en la confirmación de para llevar y arriba en Restaurantes, si hay un pedido abierto de las últimas 24 horas (`OpenOrderStrip`).
- Caja:
  - El aviso de pedido nuevo dice "Pedido para llevar · El cliente retira en el local" o "Pedido a domicilio" con la dirección. Se quitó "¡Alerta PedidosYa!".
  - El aviso de cocina dice "Listo para retirar" (para llevar), "Listo para enviar" (domicilio) o "Listo para servir" (mesa). En los dos primeros el botón lleva a Pedidos. La lista de Pedidos usa los mismos textos.
- Sin cambios en la base de datos. Probado en la copia aislada con cliente, caja y cocina a la vez: aceptar, plato por plato, listo, cobrar y cancelar. Los pedidos de prueba se borraron. El domicilio no se recorrió.

### v0.9.18 — 2026-12-09 (Fallos de la compañera: emojis, botones y para llevar)
- Emojis: `utils/systemIcons.tsx` ya no muestra emojis. Cada uno se cambia por un ícono de línea de lucide, el mismo de toda la app, que toma el color y el tamaño del texto. Un emoji que no está en la lista no se muestra. Se quitaron los emojis decorativos del final de los textos: "Hola, Ana 👋", "Pedir de Nuevo 🔁", "Seguimiento 📍", "Hazte Plus ✨", "Mis Pedidos 🍔", "Mesero avisado 🛎️" y otros.
- Botones del mismo tamaño:
  - Admin → Restaurantes y Saldo de Motorizados: la clase `.admin-actions` pone los botones en una grilla de 2 columnas, todos de 38 px de alto, con la misma letra y en una sola línea.
  - Lista de pedidos (caja y dueño): todos los botones de `.ord-actions` miden 38 px. El de imprimir es cuadrado (`.ord-icon-btn`).
- Para llevar desde la carta:
  - Al confirmar sale una pantalla propia: número de pedido, estado (esperando al local / en cocina / listo para retirar / retirado), total y forma de pago. Ya no aparecen "Llamar al mesero" ni "Pedir la cuenta", que pedían una mesa.
  - "Agregar platos a este pedido": los platos nuevos se suman al mismo pedido (`addToOrderId` en `POST /restaurants/public/catalog/:slug/order`). Solo funciona si el pedido es del mismo cliente, es para llevar, se paga en efectivo, no está pagado y sigue abierto (por aceptar, en cocina o listo; si estaba listo, vuelve a cocina). El total se recalcula en el servidor, la cocina y la caja reciben `order-status-updated`, y un doble toque se descarta.
  - Si el pedido ya no se puede modificar, la API responde 409 `ORDER_LOCKED`. La app avisa y pregunta antes de crear un pedido aparte.
  - Mientras se agregan platos, el carrito muestra "Estos platos se suman a tu pedido #N. Pagas todo junto al retirar" con la opción "Hacer pedido aparte", y oculta la forma de pago.
- Probado en la copia aislada:
  - API: agregar, agregar a un pedido listo, pedido pagado (409), pedido de otro cliente (404).
  - Pantalla: un solo pedido de $10.00 que pasa a $16.50 con 2 platos.
  - Capturas del admin, la lista de pedidos y el panel del cliente.
  - Los datos de prueba se borraron.

### v0.9.17 — 2026-12-08 (Carta en celular, idea del video del ingeniero)
- Carta del restaurante (`/r/:slug`) en celular: los platos se ven desde la primera pantalla (el primer plato pasó de ~1460 px a ~545 px desde arriba).
  - Portada más baja. Logo y nombre más compactos. La descripción va en 2 líneas como máximo.
  - Calificación, abierto/cerrado, teléfono y "Reservar mesa" van en una sola fila que se desliza. La dirección completa sigue en "Información del local".
  - Los atajos de categorías quedan fijos arriba y marcan en amarillo la categoría que se está viendo; la fila se desliza sola hasta ella.
  - Un plato sin foto ya no muestra el cuadro grande de cubiertos: el texto usa todo el ancho.
  - La barra superior y los atajos son casi opacos, para que los platos no se transparenten.
- Modo oscuro: la descripción de los platos usa el color de texto secundario del tema (antes casi no se leía). En Restaurantes, el texto "Elige tus comidas favoritas..." ya no sale negro sobre fondo oscuro.
- Archivos: `PublicCatalog.tsx`, `catalog.css`, `theme.css`, `restaurants.css`.
- Probado en la copia aislada, en celular (390 px) y web (1366 px), en claro y oscuro, sin desborde lateral.

### v0.9.16 — 2026-12-08 (Fallos reportados por la compañera)
- Billetera del motorizado (celular): en el Historial de Transacciones los montos se partían en varias líneas ("-$ 3. 43"). Ahora el texto se ajusta a la izquierda y el monto queda siempre en una sola línea (`DeliveryDashboard.tsx`).
- Landing: se quitaron los botones de pausa y reanudación de la franja de frases y locales y del bloque del teléfono ("Sigue tu pedido paso a paso"). El movimiento sigue solo, se detiene al pasar el mouse o el dedo y respeta "reducir movimiento" del sistema (`LandingExperience.tsx`).
- Probado en la copia aislada: billetera en 390 y 320 px; la landing sin botones y con los pasos avanzando solos.

### v0.9.15 — 2026-12-07 (Auditoría parte 6: superadmin)
- Revisado:
  - aprobación de recargas y Plus: una sola vez, con aviso de pago doble;
  - vencimiento de Plus cada hora;
  - firma electrónica, clave y token de pagos nunca viajan a la pantalla;
  - la configuración de correo no muestra contraseñas y está bloqueada en el sistema publicado;
  - 9 pestañas en celular y web, en claro y oscuro, sin errores.
- Correcciones:
  - **Listas con límite**: como máximo 200 clientes, pagos de recargas y Plus, y motorizados (`ADMIN_LIST_LIMIT`).
    - Clientes & Plus tiene buscador en el servidor (`GET /saas/customers?q=`) por nombre, usuario, correo o cédula, y avisa cuando hay más de 200.
  - **Tablas del admin en web** (`.admin-page` en `modern.css`): celdas más compactas, así la columna de acciones se ve sin desplazar en pantallas de 1366 px.
  - **Celular**: se quitó el botón "Salir" repetido en la cabecera del admin, porque ya está en el menú. La campana se mantiene porque es el único acceso a los avisos del admin.
  - **Configuración de correo** (solo local): rechaza valores con saltos de línea o de más de 500 letras, y un `$` en el valor ya no se interpreta al escribir el `.env`.
- Probado en la copia aislada:
  - búsqueda de clientes, con y sin resultados;
  - límites en las listas;
  - un valor con salto de línea da 400 y el `.env` no cambia;
  - capturas de Saldo de motorizados, Pagos y Clientes en web y celular.
- Pendiente conocido: el correo (SMTP) sigue sin configurar; en la copia de prueba hay 385 correos fallidos por eso.

### v0.9.14 — 2026-12-07 (Auditoría parte 5: pantallas del restaurante)
- Revisado con capturas de las 12 pantallas de dueño, cajero, mesero y cocina, en celular y web, en claro y oscuro: sin errores de consola ni desbordes.
- Cocina, reglas de pedidos de mesa olvidados (se marcan, no se cancelan solos) y acceso al POS estaban bien.
- Correcciones:
  - **Mesas** (`getTableDeleteBlock` en `utils/tables.ts`): no se puede borrar una mesa ni un salón si hay pedidos abiertos o mesas ocupadas o unidas. Antes los pedidos quedaban sin mesa.
  - **Imágenes**: el logo, la portada y la foto del plato se validan con `getPictureError`. Se acepta:
    - un enlace https;
    - una ruta propia como `/logos/x.svg`;
    - una imagen PNG, JPG, WebP o GIF de hasta 1 MB.
    
    Se rechazan `javascript:`, `http:` y SVG incrustado.
  - **Imágenes desde el navegador**: Ajustes achica el logo (512 px) y la portada (1600 px) antes de subirlos (`utils/image.ts`, WebP).
  - **Reportes**: sin fecha de inicio muestran los últimos 31 días; nunca más de 366 días de una vez. Antes cargaban todo el historial.
  - **Insumos**: stock, stock mínimo y costo deben ser números de 0 en adelante, con mensaje claro. Antes, un texto daba "Error interno" y se aceptaban negativos.
  - **Celular**:
    - en Ajustes, la dirección y el teléfono van uno debajo del otro;
    - la fila para agregar insumos a una compra va en columna;
    - "Nueva Categoría" en una línea.
- Probado en la copia aislada:
  - borrar la Mesa 1 con un pedido abierto, o su salón, da 409;
  - logos inválidos dan 400 y el logo actual se guarda bien sin tocar otros datos;
  - plato con foto inválida da 400;
  - reporte sin fechas da 200;
  - insumos inválidos dan 400 y no se creó ninguno.

### v0.9.13 — 2026-12-07 (Auditoría parte 3: motorizado y billetera)
- Revisado:
  - tomar pedido: bloqueo de fila, saldo y límite de pedidos;
  - radio de cercanía, PIN con límite de intentos y entrega sin código en revisión;
  - pasar y cancelar antes de retirar;
  - liquidaciones solo del saldo libre;
  - ubicación en vivo solo para quien está ligado al pedido.
- Correcciones:
  - **Privacidad**: el motorizado ya no recibe el comprobante de transferencia (datos bancarios del cliente) ni el id del pago con tarjeta (`DRIVER_HIDDEN`). En la lista de disponibles tampoco ve el teléfono del cliente (`OFFER_HIDDEN`); lo ve al tomar el pedido. La pantalla muestra solo el nombre en las ofertas.
  - **Cancelar / cliente no salió**: el texto guardado en el pedido se recorta a 191 letras y el motivo completo queda en la incidencia. Antes, un motivo de más de unas 160 letras daba "Error interno".
  - **Observación del motorizado**: hasta 120 letras y solo mientras lleva el pedido. Se agrega después de la referencia del cliente ("Casa verde | Motorizado: …") y una nueva reemplaza solo la suya anterior. Antes borraba la referencia.
  - **GPS**: la pantalla envía la ubicación de cada pedido como máximo cada 15 s, o antes si se movió 30 m. El servidor responde corto, sin el pedido completo.
  - **Recarga y liquidación**: la nota se recorta a 191 letras.
- Probado en la copia aislada con un pedido de prueba completo (crear, ofrecer, tomar, observar, ubicar, cancelar con 377 letras); todo pasó y se limpió.
  - Nota: en la copia aislada, el saldo del motorizado de prueba quedó igual a la suma de sus movimientos (49,21), porque una corrida se cortó antes de limpiar.

### v0.9.12 — 2026-12-07 (Auditoría parte 4: pantallas del cliente)
- Revisado:
  - escape de textos en mapas, comandas y ventanas;
  - Plus no se activa sin pagar;
  - direcciones, calificaciones y pedidos limitados a cada cliente;
  - sesión vencida;
  - capturas del panel, restaurantes, catálogo y perfil en celular y web, en claro y oscuro: sin errores de consola ni desbordes.
- **Mis pedidos**:
  - el servidor envía solo los últimos 50 (`MY_ORDERS_LIMIT` en `customer.controller.ts`);
  - con un pedido en curso, la pantalla consulta cada 30 s como respaldo del tiempo real (antes, todo el historial cada 8 s);
  - la pestaña muestra "50+" si hay más.
- **Pestañas del cliente en celular**: 4 columnas con icono y nombre corto (Pedidos, Reservas, Perfil, Ayuda). Antes "Mi Perfil" salía cortado.
  - No se ocultaron porque Reservas y Ayuda no están en la barra de abajo.
- **Plus al final**: en la pestaña Pedidos, la tarjeta de Plus pasa después del historial (`.cd-orders-tab`, `.cd-plus-slot`).
- **Cabecera**: en celular, los usuarios sin local (cliente, motorizado, admin) ven la palabra GOEATS con la letra del logo, igual que en restaurantes y catálogo. El personal sigue viendo el nombre de su local.
- Pendiente: los 5 puntos de la parte 3 (motorizado), que quedaron sin arreglar por decisión del usuario.

### v0.9.11 — 2026-12-07 (Auditoría parte 2: pedidos, pagos y caja)
- Se revisaron la creación de pedidos (catálogo, QR y POS), los estados, el cobro en caja, los descuentos, las cancelaciones y las devoluciones. Precios, estados y cobro estaban bien.
- Correcciones:
  - **Facturas sin correo de relleno.** "Consumidor final" y los clientes sin correo usaban `cf@gmail.com` o `consumidorfinal@gmail.com`. Son cuentas reales de otras personas: la factura les habría llegado.
    - Ahora queda sin correo y la factura no se envía por correo. El XML omite el campo Email.
    - `hasRealEmail` en `utils/validation.ts` también bloquea esas dos direcciones en los clientes que ya estaban guardados.
    - Si la caja escribe un correo mal formado, se rechaza.
  - **Correo del pedido** (`createPublicOrder`): solo se envía al correo de la cuenta del cliente. Ya no acepta `customerEmail` del navegador, que permitía enviar correos de GoEats a cualquier dirección.
  - **Comprobante**: solo se guarda en transferencias en línea, ya validado. El id de tarjeta solo se guarda en pagos con tarjeta.
  - **Nombre**: texto de 1 a 100 letras, en el catálogo, el POS y la edición del pedido.
  - **Domicilio**: la dirección hasta 190 letras y el teléfono validado, también desde el catálogo (`buildDeliveryText`, `isValidPhone`).
  - **Referencia**: se pega a la dirección solo si cabe; siempre queda en la observación.
    - Antes, una dirección guardada larga más su referencia pasaba de 191 caracteres y el pedido fallaba con "Error interno".
  - **Totales** de pedido redondeados a centavos (`roundMoney`, ahora compartido en `utils/validation.ts`).
- Pendiente para los jefes: si un cajero no abrió su caja, sus cobros y gastos van a la caja abierta de otro.
- Pendiente con permiso (migración): pasar a texto largo `Order.deliveryAddress` y `deliveryObservation`, que hoy admiten 191 caracteres; una dirección guardada admite 300.
- Probado en la copia aislada:
  - dirección de 300 letras, teléfono "abc" y nombre de 300 letras dan 400 con mensaje claro;
  - dirección de 150 letras más referencia de 86 se guarda bien;
  - un pedido de mesa con correo y comprobante falsos no guarda el comprobante;
  - total 31.28 exacto;
  - los pedidos de prueba se borraron.

### v0.9.10 — 2026-12-07 (Auditoría parte 1: ingreso, sesiones y permisos)
- Se revisó el login, las sesiones, los permisos por rol, el aislamiento entre locales, el personal, el tiempo real y las rutas públicas. Lo principal estaba bien; se corrigieron 4 puntos:
- **Tiempo real cortado al quitar acceso** (`config/realtime.ts`: `disconnectUser`, `disconnectRestaurant`). Se corta la conexión en estos casos:
  - el dueño desactiva, borra o cambia la clave o el rol de alguien de su personal;
  - el admin pausa a un motorizado o borra a un cliente;
  - un local queda rechazado, suspendido o apagado.
  
  Antes seguían recibiendo avisos hasta recargar la página.
- **Límite de tamaño de los envíos** (`index.ts`): 1 MB por defecto. Se permiten 25 MB solo en `/api/restaurants`, `/api/menu` y `/api/saas/purchase`, que llevan imágenes. Antes eran 50 MB en todo. Si algo se pasa, el servidor responde en español (`errorHandler.ts`, 413); también cuando el JSON no es válido (400).
- **Preferencias de comida** (`POST /auth/preferences`): solo acepta una lista de hasta 30 textos cortos. Quita los repetidos y rechaza cualquier otra cosa.
- **Se quitó `POST /auth/complete-profile`**: no pedía sesión, nadie la usaba y respondía "guardado" sin guardar.
- Probado en la copia aislada: el tiempo real del cajero se corta al desactivarlo; las preferencias inválidas dan 400; 2 MB en una ruta sin imágenes da 413; la ruta quitada da 404.
- Visto para la parte 5: el logo y la portada del local se suben sin comprimir.

### v0.9.9 — 2026-12-06 (Ventanas emergentes, tarea 8.4.8)
- **8.3.4 ya estaba hecha** (commit `f3c3a62`): "Pedir de nuevo" trae el tipo de entrega, la dirección con su ubicación, el teléfono y la forma de pago del pedido anterior, y el cliente puede cambiarlos antes de pedir.
- **Avisos y confirmaciones** (`.app-dialog`): en modo oscuro la letra salía negra sobre fondo oscuro. Ahora usan los colores del tema. En oscuro, el botón principal va en claro para que destaque.
- Los botones del aviso quedan fijos abajo si el mensaje es largo; el aviso nunca pasa del alto de la pantalla y se desplaza.
- Con altura máxima y desplazamiento: borrar cuenta (perfil del cliente), calificar cliente (motorizado), nuevo pedido de delivery (POS) y la ventana de la landing. Soporte usa el alto real del celular (`100dvh`).
- En pantallas bajas (celular acostado), las ventanas generales tienen menos relleno.
- El aviso verde de Configuración ya no se sale por el borde en el celular.
- Revisado con capturas a 390×844 y 740×360, en claro y oscuro. Las demás ventanas ya tenían altura máxima.

### v0.9.8 — 2026-12-02 (Letra Manrope en la app)
- Se descargó, con permiso del usuario, **Manrope** de Google Fonts: archivo `frontend/public/fonts/manrope.woff2` (24.532 bytes, peso variable de 300 a 800, letras latinas con tildes y ñ, licencia SIL OFL). Es la letra de la plantilla RestroPOS.
- El archivo queda en el proyecto, así la app y la futura APK no dependen de Google para la letra. No se agregó ninguna dependencia.
- `utils/theme.ts` marca `<html data-surface="app">` en las pantallas de la app y `data-surface="public"` en la landing, `/login` y `/plus`.
- `styles/theme.css` define el `@font-face` y usa Manrope como letra de texto y de títulos solo en las pantallas de la app. La cara pública sigue con las letras de la marca.
- Montos con cifras de ancho fijo para que queden alineados.
- Sigue pendiente: los archivos de la fuente de la marca (Cocomat Pro, TAN St Canard, More Sugar) para la landing.

### v0.9.7 — 2026-12-02 (Pantallas más finas)
- **Letra:** en todas las pantallas de la app se bajó un paso el peso de la letra (800–900 a 700, 700 y "bold" a 600, 600 a 500). Así lo importante destaca y lo demás queda liviano. La landing, el ingreso y Plus no cambian.
- **Pedidos** (`Orders.tsx`):
  - Filas dentro de una sola tarjeta, como la tabla de RestroPOS, con columnas fijas: datos del pedido, platos, y estado con acciones. En el celular se apilan.
  - Se quitó la franja de color de la izquierda.
  - Estado con etiqueta y punto de color (`.ord-status--*`), igual para todos. "Listo para servir" queda más corto.
  - El tipo de pedido (Mesa / Llevar / Domicilio) va en una etiqueta discreta con su icono.
- **Caja** (`Cash.tsx`): el resumen es un estado de cuenta con celdas de línea fina, y el saldo estimado es una fila con tinte amarillo suave en lugar del bloque negro.
- **Celular:**
  - Las pestañas del motorizado van en una sola fila, con el icono arriba y el texto abajo.
  - La pestaña elegida de la barra de abajo del cliente va en rojo suave, como el menú.
- **Pendiente:** los archivos de la fuente de la marca (Cocomat Pro) no están en `public/fonts/`, así que todo se ve con la letra del sistema.

### v0.9.6 — 2026-12-02 (Modo claro y oscuro; movimiento liviano en celular)
- **Tema:** `utils/theme.ts` pone `<html data-theme>` y la preferencia queda en el equipo (`goeats_theme`).
  - Por defecto, "Sistema" sigue al celular o la computadora.
  - Se aplica antes de pintar (`main.tsx`), así no hay destello blanco.
  - En el celular, la barra del navegador cambia de color con el tema.
  - La landing, `/login` y `/plus` se ven siempre en claro.
- **Selector:** `components/ThemeToggle.tsx` (Sistema / Claro / Oscuro), en el menú lateral, encima del perfil. En el celular se ve al abrir el menú.
- **Colores con nombre** (`styles/theme.css`): `--canvas`, `--surface`, `--surface-2`, `--surface-warm`, `--ink-block`, `--tint-red/green/yellow/orange` y las variables de siempre (`--bg-*`, `--text-*`, `--border-*`).
  - En oscuro los tonos son cálidos, no negro puro. Los colores de la marca no cambian.
  - En oscuro, el rojo usado como texto se aclara un poco para que se lea.
- **Barrido:** unos 500 colores escritos a mano en estilos y pantallas pasaron a esos nombres. Quedaron fuera la landing, el ingreso y los QR para imprimir, que siguen en claro para poder escanearlos.
- **Red de seguridad en oscuro:** el texto negro escrito a mano en las pantallas pasa al color de texto del tema, salvo sobre amarillo, donde sigue negro.
- **Celular y pantallas táctiles** (y la futura APK), en `styles/anim.css` sección 6:
  - Duraciones más cortas.
  - Sin entradas en cascada, brillos repetidos ni rebotes.
  - Se mantiene la respuesta al tocar y el aviso de pedido atrasado.
  - Con "reducir movimiento" sigue sin moverse nada.

### v0.9.5 — 2026-12-02 (Estilo RestroPOS en todos los roles)
- Referencia elegida por el usuario: plantilla **RestroPOS** (shadcn/studio), revisada en su demo en vivo. No se copió código ni imágenes, solo el diseño, adaptado al manual de marca.
- **Menú lateral blanco en todos los roles** (se quitó el negro): lo elegido va en rojo suave de la marca con texto rojo, el logo va en un círculo amarillo con la boca negra y el perfil en una tarjeta clara.
- **Barra de arriba en computadora** (`App.tsx`, `.app-topbar`): muestra dónde estás (local / pantalla), la fecha y el avatar. La campanita queda a la derecha de esa barra, cuadrada y blanca.
- **Cocina** (`Kitchen.tsx`): tablero en 3 columnas de color, Atrasados (rojo), En preparación (naranja) y Listos (verde), cada una con su contador y un aviso cuando está vacía. En pantallas angostas las columnas se apilan.
- **Mesas**: nuevo `components/TableGlyph.tsx`, una mesa vista desde arriba con sus sillas según la capacidad y coloreada por estado (libre verde, ocupada roja, reservada amarilla). Se usa en el POS del mesero y en Servicios de Mesa; la pestaña del salón ya no es negra.
- **Reportes**: las ventas de la semana se muestran en barras rojas y la meta como línea verde punteada.
- **Admin**: el aviso de lista vacía ahora dice qué filtro está puesto (por ejemplo, "No hay restaurantes rechazados ni suspendidos").

### v0.9.4 — 2026-12-02 (Paneles modernos para todos los roles)
- Nueva capa `frontend/src/styles/modern.css`, importada en `App.tsx` después de `polish.css`. Solo cambia el estilo; ninguna pantalla cambia lo que hace.
- **Personal** (dueño, caja, mesero, cocina, motorizado y admin):
  - Menú lateral oscuro; lo elegido lleva una barra amarilla y el icono amarillo.
  - El perfil va en una tarjeta oscura y la campanita también es oscura (verde solo cuando hay avisos).
  - En celular, la barra de arriba también es oscura.
- **Todos los roles:**
  - Lienzo gris cálido claro y tarjetas blancas con línea fina y radio de 16 px.
  - Cifras con el icono en un cuadro de color suave (amarillo, rojo o negro).
  - Pestañas tipo segmento: riel gris y la elegida en blanco. Aplica a filtros de Pedidos, pestañas del motorizado y pestañas del cliente.
  - Campos con anillo amarillo al escribir, tablas con cabecera fina y fila resaltada al pasar el mouse, mesas que se levantan.
- **Cliente:** menú blanco; los planes Plus son tarjetas que se eligen, con borde negro en la elegida.
- `CustomerDashboard.tsx` y `DeliveryDashboard.tsx`: las pestañas usan clases (`is-on`, `seg-btn`) en vez de colores escritos a mano.
- **Formas** (se veían muy redondas): escala única en `modern.css`.
  - Tokens: `--r-tag` 6 px (etiquetas), `--r-ctl` 8 px (botones, campos y pestañas), `--r-card` 12 px (tarjetas) y `--r-sheet` 16 px (ventanas y hojas).
  - Las pastillas (30, 50 y 999 px) y las tarjetas de 20 a 28 px se cambiaron a estos tokens en los estilos y en las pantallas. Avatares, puntos y la landing no se tocaron.
  - Todos los botones tienen la misma altura (42 px), letra de 14 px y peso 650. Se hunden 1 px al tocarlos y, cuando están desactivados, se ven apagados.

### v0.9.3 — 2026-12-02 (Pulido de todos los roles: nada "de cartón")
El usuario pidió el mismo nivel de la landing para todos los roles, en web y celular. Referencia: un sistema POS profesional de Behance ("Zillo"). Sus claves: fondo claro, el rojo solo para la acción principal, letra de peso medio, números limpios y nada de personajes. Dribbble pidió captcha y no se usó.
- **Nuevo** `styles/polish.css`, que se carga al final desde `App.tsx`, después de los estilos de cada página:
  - Títulos de pantalla de 22 a 28 px con peso 700, sin la pastilla amarilla.
  - Tarjetas de números blancas, con icono neutro y sin la boca de marca de agua.
  - Saludo del cliente en una tarjeta blanca, sin el bloque durazno ni el círculo naranja.
  - Banner de restaurantes con foto real oscurecida en lugar del sello amarillo.
  - "Recomendados" en tarjeta blanca, sin la boca de fondo.
  - Categorías con borde fino; la elegida en negro con el icono amarillo.
  - Plan Plus en tarjeta blanca.
  - Menú lateral del cliente y barra de abajo del celular con lo elegido en negro y el icono amarillo.
- **Pantallas vacías** (`EmptyState`): icono neutro en un cuadro suave, sin la boca dibujada. **Carga** (`BrandLoader`): un anillo fino con el rojo de la marca.
- **Dinero en negro** (el rojo queda para acciones):
  - Totales en Pedidos y Mesas.
  - Precios del plan Plus.
- **Selecciones en negro, no en rosado ni amarillo suave:** pestaña del salón en Mesas y pestañas del motorizado.
- Probado en la copia aislada: 7 roles en 1366 y 390 px, sin desbordes. Errores del editor iguales que antes.

### v0.9.2 — 2026-12-01 noche (Landing con fotos reales, como la plantilla)
El usuario pidió dejar las ilustraciones porque "se nota que es IA" y que la landing sea como la plantilla de los jefes (Good Pair Days), con el manual de marca. La plantilla no abría; se revisó la copia del Internet Archive de agosto de 2025. Su clave es la fotografía real: producto en el inicio, gente comiendo, comida desde arriba y la app en el celular, con titulares enormes y fondos suaves.
- **Fotos y video reales de Pexels:**
  - Uso gratis y comercial, sin atribución. Aprobadas por el usuario, sin logos de otras marcas.
  - Están en `frontend/public/fotos/`, con la fuente de cada una en `CREDITOS.md`.
  - 10 fotos en WebP, de 1 MB en total (antes 3 MB), y 1 video de 640x360 (2.1 MB).
- **Componentes nuevos:**
  - `Photo.tsx`: foto que llena su caja; la del inicio carga primero y las demás al acercarse.
- **Landing**, sección por sección como la plantilla:
  - Inicio: foto de producto a la izquierda, fundida con el coral, y se acerca muy despacio.
  - "Cómo funciona": 3 fotos en zigzag (pedir en el celular, sartén con llamas, caja para llevar).
  - Locales: sin el dibujo del sofá.
  - Beneficios: solo título y texto, sin iconos.
  - Collage: fotos propias, que ya no dependen de que los locales tengan portada.
  - "Sigue tu pedido": foto de gente comiendo.
  - Repartidores: foto de un motorizado en vez de la moto sobre la pizza.
  - Restaurantes: foto de un chef.
  - Estilos en `styles/landing-photos.css`.
- **Ingreso:** foto del motorizado en movimiento.
- **Pantalla vacía:** solo la boca del logo y el texto, sin plato dibujado.
- **Se quitaron:**
  - `LandingIllustrations.tsx`, `LandingScenes.tsx`, `anim/sceneMotion.ts` y `utils/useAnimeScene.ts`.
  - Las dependencias `animejs` y `@lottiefiles/dotlottie-react`, que ya no se usan.
  - `motion` sigue instalada hasta que el usuario diga.
- **Ajuste el mismo día**, porque al usuario el collage le pareció vacío y raro:
  - Ahora es un mosaico apretado de 3 fotos con el titular grande al lado, sin contorno blanco, con un texto y "Ver restaurantes".
  - La foto de "Sigue tu pedido" ya muestra a las personas y no la pared.
  - El celular de los pasos también cambia deslizando: con el dedo o el mouse, o de lado con el panel táctil.
  - Inicio, versión final: al usuario no le gustaron ni el difuminado básico ni el corte limpio. La foto entra bajo la cabecera y detrás del titular. Se desvanece con un degradado de muchos pasos con curva, así no queda raya aunque el fondo coral sea un degradado, y lleva un tinte coral suave en la unión. En celular se funde desde arriba.
- Probado en la copia aislada:
  - Landing en 1366 y 390 px, ingreso y carta: sin imágenes rotas, sin desbordes y sin errores.
  - El video se reproduce en pantalla; con "reducir movimiento" no se descarga.
  - Errores del editor iguales que antes.

### v0.9.1 — 2026-12-01 noche (Escenas con anime.js)
Al usuario no le gustaron las animaciones hechas solo con CSS, y pidió usar **anime.js** (animejs.com). Es una dependencia nueva aprobada por el usuario: `animejs` **4.5.0** exacta, licencia MIT. No se usó la 5.0.0 porque salió ese mismo día.
- **Cómo se usa:**
  - `utils/useAnimeScene.ts` crea un `createScope` por escena (los selectores solo buscan dentro de ella) y lo revierte al desmontar.
  - Pausa los bucles cuando la escena sale de la pantalla.
  - Con "reducir movimiento" no arranca.
  - Pone la clase `anime-on` para apagar las animaciones viejas de CSS de esa escena.
- **Coreografías** en `anim/sceneMotion.ts`, con líneas de tiempo, resortes (`outElastic`), `stagger`, formas que se transforman (`morphTo`), trazos que se dibujan (`createDrawable`), scroll (`onScroll`) y seguimiento suave del mouse (`createAnimatable`):
  - **Moto:**
    - Entra desde la izquierda y frena con rebote.
    - Baches con ritmo irregular; el repartidor y la caja siguen con retraso.
    - La bufanda cambia de forma de verdad (morph entre dos dibujos).
    - Humo que crece y sube, faro, brillo en la visera, y vapor que se dibuja.
  - **Loja por capas:** cerros, ciudad, postes, calle, sol, nubes y ventanas que se prenden al azar.
  - **Chef:**
    - La sartén baja (anticipación), lanza y recibe con resorte.
    - Cada ingrediente vuela con su altura y giro, y se aplasta al caer.
    - Los ojos siguen la comida.
    - Fuego con altura y velocidad distinta por llama, y parpadeo doble.
  - **Cliente:** muerde, migas al azar, mastica, cachetes inflados y corazones.
  - **Caja del inicio:**
    - Se arma al entrar: bolsa, tapa que se abre con resorte, comida que salta y tickets que vuelan.
    - Después queda viva.
    - En computadora, las capas siguen al mouse con profundidad.
  - **Al bajar:**
    - Los personajes de "Cómo funciona" y los iconos de beneficios entran con resorte.
    - Cada icono hace su gesto por turno.
    - En la idea de la chica, las burbujas aparecen una tras otra.
  - **Sofá:** muerde la pizza con anticipación, y saltan migas y un corazón.
  - **Pizza de Loja:** gira, los árboles se mecen y las bocas flotan.
- `styles/scenes.css` queda solo con los puntos de giro de cada pieza, el apagado de lo viejo y la pantalla de carga y vacía, que siguen en CSS.
- Se corrigió que anime.js no mueva grupos que traen un giro en el dibujo: los tickets se mueven por el grupo de afuera, y un ingrediente del chef de pie va en su propio grupo.
- Probado en la copia aislada:
  - Ruedas que giran y bufanda que cambia de forma.
  - Lo que entra al bajar termina visible y sin errores.
  - Celular sin desborde.
  - Con "reducir movimiento" no arranca.
  - Errores del editor: 0 en los archivos nuevos y en las escenas.

### v0.9.0 — 2026-12-01 noche (Ilustraciones animadas por capas)
El usuario aclaró que pedía mejorar las **ilustraciones animadas**, que se veían muy simples. Se revisaron en el navegador LottieFiles (animaciones de reparto de comida), el Marketplace de Rive y la galería de GSAP. De ahí se tomaron cuatro reglas: volumen con sombra y brillo, movimiento secundario, profundidad por capas, y anticipación y aplaste. Se dibujó todo de nuevo con SVG propio, sin copiar archivos ni agregar librerías.
- **Nuevo:** `styles/scenes.css`, con todas las animaciones de las escenas. Se apagan con "reducir movimiento".
- **Moto de reparto** (`RiderScooter`, usada en el ingreso, "Cómo funciona" y la escena de Loja):
  - Las ruedas giran con rayos en el piso; la carrocería sube y baja con la suspensión.
  - El repartidor y la caja siguen el movimiento con retraso; la cabeza cabecea y la bufanda roja flamea en dos puntas.
  - Sale vapor de la caja de comida y humo del escape (crece y se apaga).
  - El faro alumbra con un haz de luz y un brillo cruza la visera del casco.
  - La sombra en el piso se achica cuando la moto sube.
- **Escena del ingreso** (`RiderIllustration`): cruza Loja con capas que pasan a distintas velocidades:
  - Atrás, cielo, sol con rayos que giran y nubes.
  - Luego, cerros, y en medio la catedral con dos torres, casas de teja y ventanas que se apagan y prenden.
  - Adelante, postes y árboles, y la calle con líneas que corren.
- **Chef** (carta y landing):
  - La sartén baja, lanza y recibe; cada ingrediente vuela con su altura y su giro, y al caer se aplasta un poco.
  - Los ojos suben a mirar la comida; el fuego tiene dos capas con brillo que respira.
  - El vapor se dibuja al subir, las estrellas titilan, el parpadeo es doble y el gorro sigue a la cabeza.
- **Cliente comiendo:** la hamburguesa, que antes no se movía, va a la boca; muerde, mastica, saltan migas, se inflan los cachetes, suben corazones y la bolsa se mece.
- **Caja del inicio:** vapor saliendo de la comida.
- **Cómo funciona:**
  - Los personajes respiran y tienen sombra en el piso.
  - Brilla la pantalla del celular y echa vapor la hamburguesa pensada.
  - El chef lanza la comida con la sartén y sale vapor.
- Probado en la copia aislada:
  - Ingreso en computadora y celular, landing y carta, sin desbordes ni errores.
  - Con "reducir movimiento" no se anima nada.
  - Errores del editor: 0, igual que antes.
- **Segunda parte, el mismo día:**
  - **Sofá:** sombra en el piso, brillo y sombra en la tela, la persona respira, y al morder la pizza saltan migas y sube un corazón.
  - **Pizza de Loja:** las copas de los árboles se mecen y las ventanas se prenden y apagan.
  - **Iconos de beneficios:** cada uno tiene su gesto cada pocos segundos, uno tras otro:
    - el camión de Plus avanza y gira las ruedas;
    - el billete se levanta;
    - la bolsa salta y se aplasta;
    - el pin rebota con su sombra;
    - el corazón de la casa late;
    - la flecha de repetir empuja.
  - **Pantalla vacía** (`EmptyState`): un plato con la boca del logo masticando, cubiertos que golpean la mesa, vapor y destellos. Ya no usa la librería Motion, solo CSS.
  - **Pantalla de carga** (`components/BrandLoader.tsx`, nueva): la boca mastica y tres bolitas amarillo, naranja y rojo saltan. Se usa al abrir la carta, la cocina y el perfil del cliente.
  - Probado: landing, carga de la carta con la red lenta y cocina vacía. Errores del editor iguales que antes.

### v0.8.9 — 2026-12-01 noche (Movimiento en toda la app)
El usuario pidió mejorar las animaciones en web y celular, con el manual de marca como base y referencias como Codrops, GSAP, Awwwards, Mobbin y LottieFiles. Se tomaron los patrones (entradas escalonadas, rebote al tocar, plato que vuela al carrito, números que cuentan), sin copiar ninguna página. Sin librerías nuevas: CSS y la Web Animations API del navegador.
- **Nuevo:** `styles/anim.css` (tiempos, curvas y animaciones), `utils/motionFx.ts` (`flyToCart`, `bump`, `prefersReducedMotion`) y `components/CountUp.tsx`.
- **Carta del cliente:**
  - Al agregar un plato, un "+1" amarillo vuela al carrito y el carrito salta.
  - El número del carrito salta al cambiar.
  - Con mouse, los platos se levantan.
  - Las líneas del carrito entran deslizando.
  - El estado de cada plato salta al cambiar.
  - La campana de "Llamar al mesero" se mueve al avisar.
  - El check de "Comanda enviada" entra girando con una onda.
- **Personal:**
  - Cada pantalla entra suave.
  - Mesas, platos y comandas llegan una tras otra.
  - Todos los botones se hunden al tocarlos.
  - El estado de cada plato salta al cambiar.
  - "Marcar servido" brilla tres veces.
  - En cocina, el pedido atrasado late.
  - La campana de avisos se mueve y su número salta.
  - Los números de Reportes y el saldo de Caja cuentan hasta su valor.
- **Accesibilidad:** con "reducir movimiento" del celular o la computadora no se mueve nada; se comprobó que no vuela nada y que no hay animaciones.
- Probado en la copia aislada:
  - 7 roles en 1366 y 390 px, con movimiento: sin desbordes ni errores.
  - El "+1" llega al carrito y se borra.
  - Errores del editor iguales que antes.

### v0.8.8 — 2026-12-01 tarde (Mesa: el mesero sirve y el cliente ve su pedido)
Fallos y pedidos del usuario al seguir el Flujo 4 del guion. Sin migraciones ni dependencias.
- **"Pedir más platos" dejaba la carta invisible:** la animación que hace aparecer las secciones solo vigilaba las que había al cargar. Ahora `useReveal` vigila también las que se crean después, y una sección más alta que la pantalla aparece apenas asoma.
- **Cocina con un solo paso:** se quita el botón "Preparar". Cada plato pasa directo a **Listo** y el estado se lee "En cocina" o "Listo".
- **El mesero marca lo servido:**
  - Nueva ruta `POST /api/kitchen/orders/:orderId/served`, para mesero, caja y dueño. Pasa a SERVED los platos listos de un pedido en mesa; lo que sigue en cocina no se toca.
  - En el POS, con la mesa abierta, sale **Marcar servido (N platos)** cuando cocina termina.
  - Cada plato muestra su estado: En cocina, Listo para servir o Servido. Se actualiza solo cuando cocina avanza.
  - **Enviar a Cocina** queda apagado si no se agregó ni cambió nada.
  - Cocina conserva su botón "Entregar".
- **El cliente ve cómo va su pedido en la mesa:**
  - Al pedir por QR, el servidor entrega una clave firmada solo para ese pedido (`utils/tableOrderToken.ts`, HMAC con el secreto del servidor).
  - La página de la mesa consulta `GET /api/restaurants/public/catalog/:slug/order-status/:orderId?token=` cada 15 s, solo con la página a la vista y con límite de consultas.
  - Responde solo platos, cantidades y estado: sin nombres, precios ni otras mesas.
  - Una clave falsa, o la de otro local, da 404.
  - El recuadro "Tu pedido" sale en la barra de la mesa y deja de seguirse cuando el pedido se cobra o se cancela, o a las 8 horas.
- **Mis pedidos:** un pedido en mesa abierto tiene **Volver a mi mesa**, que abre la carta de esa mesa para pedir más, llamar o pedir la cuenta.
- **Carrito en iPhone:** al escribir el nombre o una nota, la hoja se quedaba cortada al cerrar el teclado. Se apagó el reacomodo de la hoja (`repositionInputs={false}`).
- **POS:** las categorías ya no se encogen ni quedan cortadas con la ventana baja.
- Probado en la copia aislada:
  - El pedido QR llega a cocina, y cocina solo muestra Listo.
  - Al mesero le sale "Marcar servido (2 platos)" y los platos pasan a Servido.
  - El cliente ve "Servido".
  - "Pedir más platos" se ve.
  - Errores del editor iguales o menos que antes.

### v0.8.7 — 2026-12-01 (Pedido por QR en el celular)
Fallos que vio el usuario al probar el QR de la mesa con su celular (Flujo 4 del guion). Solo pantallas, sin migraciones ni dependencias.
- **Carrito cortado:** en la hoja del celular no se podía bajar hasta "Confirmar Pedido". La tarjeta se encogía y cortaba lo de abajo. Ahora la hoja baja entera, y la lista de platos ya no tiene un scroll aparte.
- **El carrito ya no se pierde:** antes vivía solo en la pestaña. Al salir a "Pedidos" o volver a escanear el QR (el celular abre otra pestaña), quedaba vacío. Ahora se guarda en el equipo por 4 horas para ese local. Al cerrar sesión se borra.
- **Mesa repetida:** con el QR, la mesa salía dos veces en el carrito ("Pedido para Mesa" y "Selecciona tu Mesa"). Ahora sale una sola vez; el selector queda solo si no se entró por QR.
- **Barra de la mesa:**
  - Recuadro blanco con el número de mesa en negro y amarillo.
  - Dos botones grandes: "Llamar al mesero" (negro) y "Pedir la cuenta" (blanco con borde).
  - Respuesta dentro de la misma barra: verde si avisó, amarilla si toca esperar.
  - Los mismos botones salen después de enviar el pedido.
- **QR del Wi-Fi:** ya no se sale por la derecha en el celular.
- **Avisos del personal:** el llamado de la mesa decía "¡Listo para Servir!". Ahora dice "Llamado", y la cuenta "Pide la cuenta", en amarillo.
- **Espera entre llamados:** en Ajustes se suma la opción **3 minutos**. El dueño la elige; la base guarda 10 por defecto para locales nuevos.
- Probado en la copia aislada con pantalla de celular (390 px) y de computadora: sin desbordes ni errores. Errores del editor iguales que antes.

### v0.8.6 — 2026-11-30 (Base limpia para el personal)
El usuario no notaba el cambio de la v0.8.5 y pidió algo más limpio y fácil de entender, con plantillas "simple" de Figma y kits de apps de delivery como referencia. Solo pantallas, sin migraciones ni dependencias.
- **Paneles del personal** (dueño, caja, mesero, cocina, motorizado y admin) marcados con `data-panel="staff"` en `App.tsx`. El cliente sigue con el estilo de la landing.
- **Base nueva** (`styles/panel.css`, sección 13): se cambian solo las variables, y todas las pantallas las heredan.
  - Fondo casi blanco en vez de crema.
  - Líneas grises finas en vez de bordes crema.
  - Tarjetas blancas con línea fina y casi sin sombra.
  - El crema queda solo como acento.
- **Menú lateral:**
  - El elegido va en negro con el icono amarillo.
  - Se ve el nombre completo del local, en dos líneas, sin "...".
  - Inicial en negro y amarillo.
- **Botones:** rectángulos con esquina suave (10 px), como la landing, en vez de pastillas. El secundario va blanco con borde.
- **Campos:** blancos con borde gris, en vez de rellenos de crema.
- **Reportes:** tarjetas de resumen blancas con número grueso. Precios en negro.
- **Cocina:** cabecera de la comanda en gris claro.
- **Admin:** el botón "Liquidar" pasa de azul a negro.
- Probado en la copia aislada: 7 roles en 1366 y 390 px. Errores del editor iguales que antes.

### v0.8.5 — 2026-11-30 (Paneles con más presencia de marca)
Solo pantallas. Sin migraciones ni dependencias nuevas. Nueva hoja `frontend/src/styles/panel.css`, cargada al final en `main.tsx`.
- **Títulos:** `index.css` forzaba todos los títulos a letra delgada (`font-weight: 400 !important`). En los paneles ahora van gruesos, y el título de cada pantalla lleva la pastilla amarilla de la marca (la misma de la carta). Ya no van subrayados como un enlace, el admin ya no tiene el título en degradado y se quitaron los iconos sueltos junto al título.
- **Barra lateral:** debajo del nombre sale el rol en español ("Dueño del local", "Caja", "Mesero", "Cocina", "Motorizado", "Administrador GoEats", "Cliente") en vez de `RESTAURANT_OWNER`.
- **Campanita del local:** en la computadora va dentro de la barra lateral, junto a "Salir"; en el celular, en la barra de arriba junto a la inicial. Antes tapaba pedidos, "Cobrar" y "Confirmar y Cerrar Caja".
- **Mesas (caja y mesero):** los colores pasan a la hoja de estilos con un estado por mesa (`data-state`).
  - Libre: blanca con "Libre" en verde.
  - Ocupada: rojo suave con "Ocupada" en rojo. Antes era gris y parecía desactivada.
  - Casi lista: naranja. Lista: verde.
  - Elegida: negra con el número en amarillo.
- **Botones:**
  - Un botón desactivado ahora es crema con letra gris, no un rojo desteñido que parecía un error.
  - El "Enviar a Cocina" de caja va en blanco con borde negro.
  - Mesa / Llevar: la opción elegida va en blanco.
  - Los campos activos llevan borde negro con halo amarillo, como en el ingreso.
- **Pedidos:** los filtros (Todos, Mesas, Recoger en local, Domicilio) son pastillas, y la elegida va en negro con letra amarilla. En celular se deslizan en una fila.
- **Caja:** "Saldo estimado en caja" en negro con el monto en amarillo, en vez del degradado rojo.
- **Menú:** los precios en negro. El verde queda solo para "listo o entregado".
- **Cliente:**
  - La tarjeta de Mi Perfil pasa de negra a blanca con un borde amarillo arriba.
  - "Hazte Plus" en amarillo con letra negra. Antes era blanco sobre naranja y se leía mal.
  - Las pestañas van en una sola fila que se desliza.
- Probado en la copia aislada con capturas de los 7 roles en 1366 y 390 px: 38 pantallas, sin desbordes ni errores. Errores del editor iguales que antes (119).
- Pendiente: las fuentes del manual (TAN St Canard, More Sugar, Cocomat Pro) siguen sin archivos `.woff2`; mientras tanto se usa la letra del sistema.

### v0.8.4 — 2026-11-30 (Domicilio: lo que se quita del plato, pedidos olvidados y cobro en efectivo)
Sin migraciones. Salió de probar el flujo a domicilio en la página publicada.
- **Quitar ingredientes:** en Menú, cada plato tiene "Lo que el cliente puede quitar" (con "Sacar de la descripción") y "El cliente puede escribir una nota". Se guarda en las opciones de todas sus porciones (`utils/dishOptions.ts`; hasta 12 ingredientes). En el carrito el cliente ve botones "Sin cebolla"; la bebida sin nota no muestra el campo. A cocina llega "Sin cebolla, bien cocido".
- **Pedidos olvidados** (`orders/staleOrders.ts`, revisión cada 5 min y una a los 20 s de arrancar):
  - Domicilio o para llevar aceptado que no está listo en **3 h** se cancela solo: "El local no terminó el pedido a tiempo" (devolución pendiente si estaba pagado). Un pedido para llevar ya cobrado en caja no se cancela: queda como entregado.
  - Mesa abierta más de **4 h**: no se cancela sola (puede ser comida sin cobrar); el local recibe cada hora "Mesa 3 abierta hace 13 días: cóbralo o cancélalo en Pedidos".
  - Cocina solo muestra los pedidos de las últimas **12 h** y avisa cuántos viejos quedan para la caja. Los atrasos largos se leen en horas.
  - En Pedidos, un pedido abierto hace más de 4 h lleva la etiqueta roja "Abierto hace 13 días".
- **Aviso del local:** el pedido que espera la caja y la mesa olvidada ya no salen como "LISTO PARA SERVIR / Ir a Ana": dicen "REVISAR PEDIDO" con "Ir a Pedidos", y no le llegan al mesero.
- **Motorizado:** con efectivo, al entregar primero le dice "Primero cobra $X en efectivo al cliente" y luego pide el código.
- **Transferencia (revisado, sin cambio):** el cliente transfiere a la cuenta del local que ve al pagar y sube el comprobante; la caja lo revisa antes de aceptar; el motorizado no cobra nada; GoEats cobra al local comisión, envío y propina en "Por cobrar a los locales".
- Pruebas en la copia aislada: 29 de 29 (opciones del plato, carta, pedidos olvidados con el vigilante real, aviso por socket y pantallas a 390 y 1366 px) y pedidos del repositorio 7 de 7.

### v0.8.3 — 2026-11-26 (Recargas: no pagar dos veces y campanita con lista)
Sin migraciones. En producción se aprobó una solicitud de $10 del 11 nov que ya se había pagado ese mismo día con una recarga manual, así que el motorizado recibió $10 de más.
- **Freno al aprobar** (`getApprovalWarning` en `saas.controller.ts`): si después de la solicitud ya se le acreditó el mismo monto, o si la solicitud tiene 3 días o más, aprobar devuelve 409 con el motivo. Solo se aprueba si el admin lo confirma a propósito (`confirmWarning: true`).
- La lista de pagos trae ese aviso (`warning`) y se muestra en rojo dentro del comprobante. Al pulsar "Aprobar y Acreditar" se pide confirmar.
- **Recarga manual:** si el motorizado tiene una transferencia esperando, el formulario avisa que, si es por ese dinero, se apruebe en Pagos para no pagarle dos veces.
- **Campanita:** ahora abre la lista "Notificaciones" con cada pago por revisar (usuario, monto, fecha y "Revisa antes de aprobar" si tiene aviso). Al tocar uno abre su comprobante; abajo está "Ver todos los pagos". Se abre hacia el lado con espacio.
- Pruebas en la copia aislada: 14 de 14 (doble pago, solicitud vieja, aprobar una sola vez y pantallas a 390 y 1366 px).

### v0.8.2 — 2026-11-26 (Recargas: aviso al admin y cancelar la solicitud)
Sin migraciones. En producción una recarga de $10 del 11 nov seguía pendiente; como solo se admite una a la vez, la nueva de $50 se rechazaba y el admin no tenía ningún aviso.
- **Admin:** campanita con el número de pagos por revisar (lleva a la lista de pagos), aviso rojo "Hay N recargas esperando" en Saldo de Motorizados y etiqueta "Recarga por revisar · $X" en la fila del motorizado. Se actualiza en vivo (`saas-order-changed`).
- El menú "Todos los Pedidos" pasa a llamarse **"Pagos de recargas y Plus"**, que es lo que muestra.
- **Motorizado:** en Recargar ve su solicitud en revisión con la fecha y puede **cancelarla** (`POST /saas/my/:id/cancel`, solo la suya y solo si sigue pendiente; queda CANCELLED y el admin ya no la puede aprobar). Mientras haya una pendiente, el botón de transferencia dice "Ya tienes una recarga en revisión".
- `/saas/my` ya no envía la foto del comprobante.
- Pruebas en la copia aislada: 23 de 25 (las 2 restantes no son fallos: el menú del celular está dentro del ☰ y el admin recibe 409 en vez de 403 al intentar cancelar la ajena). Pantallas a 390 y 1366 px sin errores ni scroll de lado.

### v0.8.1 — 2026-11-26 (Pedidos viejos vencen)
Sin migraciones. Al probar se vio que un pedido listo de la revisión anterior seguía ofreciéndose al motorizado.
- Un domicilio **listo que nadie toma en 60 min** se cancela solo con el motivo "Ningún motorizado lo tomó a tiempo" (`NO_DRIVER_LIMIT_MIN` en `delivery/dispatch.ts`, revisión cada 30 s). Si estaba pagado queda "devolución pendiente". Avisa al cliente y al local.
- El motorizado ya no ve esos pedidos aunque el vigilante todavía no los cancele (`freshReadyWhere`). Los viejos sin hora de listo usan su último cambio.
- Los pedidos que esperan que la caja acepte ya no se ignoran por tener más de 6 h: también se cancelan.
- **Al publicar:** los pedidos viejos que sigan abiertos en la base se cancelarán solos en el primer minuto.
- Pruebas en la copia aislada: vencimiento 7 de 7 (revisado a mano el texto con tildes), pedidos del repositorio 7 de 7.

### v0.8.0 — 2026-11-25 noche (Lógica para la revisión del 27: respuestas de los ingenieros)
Sin migraciones ni librerías nuevas. Plan en `practicas/PLAN_UNICO_GOEATS.md` (privado).

**Reglas de los ingenieros (25 nov)**
- **Caja acepta:** efectivo y transferencia quedan "Por aceptar" hasta que la caja (o el dueño) acepta o rechaza con motivo. Con tarjeta va directo a cocina. Cocina no ve ni mueve lo que no está aceptado. Aviso a los 5 min; a los 15 se cancela solo (`orders/acceptanceWatcher.ts`; ignora pedidos de más de 6 h).
- **El dinero va al local:** en transferencia o tarjeta el motorizado paga $0 en el local y no cobra al cliente. Al entregar recibe envío, bono y propina. Los pedidos tomados antes del cambio terminan con la regla vieja.
- **Más de 2 pedidos:** hasta 2 sin preguntar; desde el 3.º confirma; tope 4. Se cuenta con el motorizado bloqueado en la base.
- **Cliente que no sale:** el caso queda con su valor y el admin lo marca "resuelto entre motorizados".
- **Pedir sin mesero:** interruptor por local, también para el admin.

**Cancelar** (`orders/orderCancel.ts`)
- Siempre con motivo, guardado en el pedido y enviado al cliente.
- El cliente cancela mientras la caja no acepte (`POST /orders/customer/:id/cancel`).
- El mesero solo cancela mesas. Nadie del local cancela lo que el motorizado ya retiró; GoEats sí.
- Transferencia cancelada queda "devolución pendiente" y la caja la marca como devuelta (`POST /orders/:id/refund-done`).

**Motorizado y admin** (`delivery.controller.ts`)
- No se entrega sin "Empezar traslado".
- Sin código, lo que se le debe queda retenido hasta que el admin elija **Pagar** o **No pagar**. La cartera lo muestra.
- Admin: **Asignar** un pedido listo, **Liberar** (antes de retirar) y **Cancelar**; nueva lista "En camino".
- No se pausa a un motorizado con pedidos.
- Liquidar paga solo lo libre, sin lo apartado ni lo retenido.
- "Por cobrar a los locales": comisión, envío y propina de lo pagado al local.
- Comisión por local (0 a 50 %) que solo cambia el admin.
- A los 10 min sin motorizado se avisa al local, al cliente y al admin.

**Accesos y datos**
- Personal solo cajero, cocina y mesero.
- Cambiar la clave pide la actual y cierra las demás sesiones (huella de la clave en el token). **Al publicar, todos deberán volver a entrar una vez.**
- Domicilio y para llevar exigen sesión de cliente. Domicilio exige ubicación y hasta 10 km (`DELIVERY_MAX_KM`).
- Comprobantes: solo foto y hasta 5 MB; ya no viajan en el aviso de pedido nuevo.
- Caja: cantidades enteras de 1 a 99; domicilio con dirección y teléfono; envío de $0 a $20.
- Editar: no pisa el estado; el mesero solo edita mesas; un domicilio listo no se edita.
- No se borra una cuenta con pedido en curso o con saldo.
- Inventario con cantidad mayor a 0.
- Descuento con motivo, tope de 20 % para el cajero e IVA sobre lo cobrado.
- Caja: una sesión por caja aunque se abra dos veces a la vez; gastos e ingresos a la sesión de quien los registra; cerrar avisa los pedidos sin cobrar.
- Mensajes distintos para cuenta pendiente, rechazada y suspendida.
- Correo único al registrarse; usuario de hasta 30 letras.
- Local rechazado, suspendido o apagado: su gente no entra.
- Rechazar un local exige motivo.

**Reportes y Plus**
- Los reportes ya filtran por fecha (la expresión no tenía `\d`) y usan el día de Ecuador.
- El reporte suma caja y pedidos en línea, separados, igual que el panel.
- Plus vence según el plan comprado (`utils/plus.ts`, revisión cada hora); el dado a mano no vence.
- Recargas y Plus: una solicitud pendiente a la vez; aprobar y rechazar no chocan.

**Pruebas (copia aislada, MySQL 9.4):** reglas nuevas 61 de 61, pantallas 18 de 18 (390 y 1366 px), repositorio 19 de 19 (reservas por separado por el límite de registros), reservas dobles 30 de 30, mesas 48 de 48.

**Pendiente:**
- Recuperar la clave por correo.
- Confirmación del total si cambia el precio (el servidor ya lo admite; la pantalla no lo envía).
- Admin que se actualiza solo.
- Pestañas del cliente.
- Sin probar en celular real ni contra TiDB.

### v0.7.41 — 2026-11-25 (Landing con las medidas de la plantilla)
Se midieron tamaños y espacios de la plantilla y se ajustó la landing. Solo diseño de la página de inicio.
- **Letra de los títulos:** la del manual (TAN St Canard) va primero. Como faltan sus archivos, se usa una negra y angosta que ya trae cada equipo (Impact en Windows; otra parecida en iPhone y Android), sin descargar nada. Los títulos anchos usan More Sugar primero. Al llegar las fuentes hay que revisar los tamaños.
- **Color:** coral más vivo, mezcla de naranja, rojo y blanco del manual, con luz suave en el inicio.
- **Cabecera:** transparente arriba, logo más grande, menú a la derecha con una raya antes de "Iniciar sesión".
- **Inicio:** un solo botón. "Crear mi cuenta" sigue en el menú del celular y en el pie.
- **Cómo funciona:** personajes nuevos de cuerpo entero (`ChooseArt`, `CookArt`, `RideArt`), más aire y botón debajo del paso 3.
- **Beneficios:** seis iconos rellenos propios, a todo lo ancho.
- **Títulos gigantes** en el collage y en restaurantes; botones de 313 x 60; pie con el logo grande y cuatro columnas.
- Probado en la copia aislada: 69 de 69, de 320 a 1920 px. El scroll sigue fluido (147 a 149 cuadros por segundo en computadora y 128 en tamaño de celular, con el equipo frenado). No se probó en celular real.

### v0.7.40 — 2026-11-25 (Scroll fluido en la landing)
El scroll se trababa. Se midió con el procesador 4 veces más lento, alternando la versión publicada y la nueva en el mismo equipo: en computadora de 45–50 a 95–142 cuadros por segundo; en tamaño de celular (6 veces más lento) de 46–76 a 72–112.
- **Dibujos animados:** el navegador los redibujaba enteros en cada cuadro. Ahora se congelan mientras se baja y cuando no se ven (`utils/useCalmScroll.ts`, reemplaza a `useParallax.ts`).
- **Escena del inicio y pizza:** cada parte que se mueve es su propio svg, así la mueve la tarjeta gráfica.
- **Fotos y hojas que se mueven al bajar:** ahora con CSS (`animation-timeline: view()`), sin JavaScript. Donde el navegador no lo tiene, quedan quietas.
- **Cabecera:** es fija y está en su propio componente; antes empujaba la página y volvía a dibujarla entera.
- **Se quitó el efecto de aparecer al bajar** en la landing. La plantilla tampoco lo tiene.
- Probado en la copia aislada: 63 de 63. No se probó en celular real.

### v0.7.39 — 2026-11-25 (Landing con la estructura y el movimiento de la plantilla)
Solo la página de inicio. Sin dependencias nuevas, sin cambios en el servidor. Textos, dibujos y fotos propios.
- **Cabecera:** se esconde al bajar y vuelve al subir o con el teclado. Debajo sale una barra amarilla de promo (Envío $0 con Plus) que se puede cerrar (`sessionStorage`).
- **Franja debajo del inicio** (reemplaza la cinta): una frase grande que cambia sola y los locales reales pasando de a uno. La plantilla pone citas de prensa; aquí no, porque no hay reales y no se inventan. Tiene botón de pausa y se detiene con el mouse encima.
- **Cómo funciona:** tres pasos escalonados, sin círculos detrás.
- **Locales:** cuántos hay, un dibujo nuevo en el sofá y el carrusel.
- **Beneficios:** 6 iconos negros y un solo botón.
- **Collage:** tres fotos reales sueltas que se mueven distinto al bajar, con el título montado y un plato que gira.
- **Seguimiento:** foto y celular sobre coral, con flechas a los lados.
- **Repartidores:** la moto sobre una pizza que gira, con casas y la iglesia de dos torres.
- **Restaurantes:** foto, título montado y tres hojas inclinadas (cocina, carta con QR y caja).
- **Cierre y pie:** franja con un solo botón y pie con el logo grande. Se quitó la palabra GOEATS gigante del pie.
- Archivos: `LandingExperience.tsx`, `LandingScenes.tsx` (nuevo), `LandingIllustrations.tsx`, `styles/landing-template.css` (nuevo), `utils/useParallax.ts` (nuevo). Se quitaron unas 950 líneas de estilos que ya no se usaban.
- Con "reducir movimiento" todo queda quieto. Sin restaurantes o sin fotos, las demás secciones salen igual.
- Las fuentes del manual no están en `frontend/public/fonts`, así que se ve la letra de reemplazo del sistema.
- Probado en la copia aislada: 62 de 62 en 320, 375, 768, 861, 1024, 1440 y 1920 px. No se probó en celular real.

### v0.7.38 — 2026-11-24 (Mesas reservadas al mover pedidos y cocina al día)
Solo pantallas. Sin migraciones ni cambios en el servidor.
- `TableGroupActions.tsx`: al unir una mesa o cambiar un pedido a una mesa reservada en las próximas 2 horas, pregunta antes (nombre, hora y personas). Las listas marcan "(reservada)".
- `Reservations.tsx`: al elegir mesa se ve cuántas personas caben y si está "(ya reservada)" a esa hora o "(queda pequeña)". Es una guía: quien decide sigue siendo el servidor. La lista se actualiza al volver la conexión.
- `Kitchen.tsx`, `POS.tsx`, `Orders.tsx` y `TablesPage.tsx`: cuando un pedido cambia de mesa, se enteran al instante. Antes el servidor avisaba y ninguna pantalla escuchaba, y cocina seguía mostrando la mesa anterior. Cocina, POS y Pedidos también se enteran al unir o separar mesas.
- Probado en la copia aislada: 48 de 48 en 390 y 1366 px, y reservas dobles 30 de 30. No se probó en celular real ni en la página publicada.

### v0.7.37 — 2026-11-24 (Errores falsos del editor)
- `backend/scripts/tsconfig.json` y `backend/prisma/tsconfig.json`: VS Code marcaba errores en `db-local.ts` y otros porque `backend/tsconfig.json` solo incluye `src`. El código no tenía errores y no se cambió.
- Comprobado con el TypeScript de VS Code (6.0.3): `db-local.ts` pasa de 11 errores a 0. `npm run db:check` y la compilación del servidor siguen igual.

### v0.7.36 — 2026-11-24 (Sin reservas dobles)
`reservations.controller.ts` y `Reservations.tsx`. Sin migraciones.
- Una mesa no se da dos veces con menos de 2 horas entre reservas (`TABLE_HOLD_MS`). Cuentan las que están por confirmar, confirmadas y "Ya llegaron".
- Se revisa al registrar con mesa, asignar o cambiar mesa, confirmar y reactivar. Marcar la llegada o cancelar nunca se bloquea.
- Si dos personas asignan la misma mesa a la vez, solo entra una: la mesa se bloquea dentro de una transacción.
- El servidor responde 409 y la pantalla dice quién tiene la mesa y a qué hora, en hora de Ecuador y sin teléfono.
- El cliente sigue reservando sin elegir mesa; el choque se revisa cuando el local la asigna.
- Las reservas dobles que ya existan no se tocan. Una mesa unida a otra se revisa por su propio número.
- Probado en la copia aislada (MySQL 9.4): 30 de 30, con choques simultáneos, y se repitieron 81 de 81 y 15 de 15. No se probó contra TiDB, en un celular real ni en la página publicada.

### v0.7.35 — 2026-11-23 (Mesa reservada, aviso para calificar y velocidad)
Plan 5.4, 5.6, 5.8, 5.9 y parte de la fase 7. Sin migraciones ni dependencias nuevas.
- **Mesa reservada:**
  - cada mesa muestra su próxima reserva de los siguientes 7 días, con día, hora, nombre y personas;
  - si está confirmada y faltan 2 horas o menos, la mesa dice "Reservada" en amarillo y abrirla pide confirmación;
  - las que faltan por confirmar dicen "Por confirmar" y no bloquean; se quita sola 1 hora después o al marcar "Ya llegaron";
  - sale en Servicios de Mesa y en la pantalla del mesero, en tiempo real (`reservation-updated`);
  - `/tables/dining-areas` no manda el teléfono del cliente.
- **Aviso para calificar:** `RateReminder.tsx` y `ratings/ratingReminder.ts`.
  - El servidor avisa entre 15 y 20 minutos después de la entrega (`rate-order`).
  - Si la app estaba cerrada, sale al volver dentro de 3 días (`GET /api/ratings/pending`). "Ahora no" con la X se recuerda en ese equipo.
  - Usa `updatedAt` del pedido como hora de entrega, porque no hay un campo propio.
- **Tiempo de entrega:** una sola regla en `utils/rideTime.ts` (3,2 min por km más 1, y nunca menos que la ruta). 5 km dan 17 minutos. El margen es uno solo; todavía no hay uno por ciudad.
- **Recargas:** la bandeja del administrador ya existía. Ahora van primero las pendientes, dice cuántas faltan y el comprobante solo viaja en las que faltan revisar.
- **Velocidad:** `GET /api/orders?active=1` trae solo pedidos abiertos. Lo usan el contador del menú, Mesas y el mesero, que antes bajaban todo el historial. Medido en la copia local con 500 pedidos viejos: de 676 KB y 49 ms a 1 KB y 5 ms. Mesas pide sus dos consultas a la vez.
- **Pruebas del repositorio:** cuatro estaban viejas desde `ddb0af8` (teléfono obligatorio en para llevar y bloqueo de pedidos repetidos). Se actualizaron.
- **Segunda revisión (lectura de código, unitarias y mutaciones).** Encontró y se corrigió:
  - en una pantalla de mesas abierta sin actividad, "Reservada" no aparecía al llegar la hora ni se quitaba después (`utils/useNow.ts`);
  - una ubicación tardía del motorizado cambiaba un pedido ya terminado y atrasaba el aviso para calificar;
  - calificar en la lista no cerraba el aviso, ni al revés, y un segundo aviso podía borrar lo que se estaba escribiendo;
  - una reserva por confirmar podía tapar la confirmada de la misma mesa;
  - si fallaban los pedidos, tampoco salían las mesas;
  - el servidor consultaba la base cada minuto aunque no hubiera nadie conectado.
- Pendiente: `Order` no tiene índice por estado y fecha (pide migración) y todavía se puede reservar la misma mesa a la misma hora (resuelto en v0.7.36).
- Probado en la copia aislada: 81 de 81 de punta a punta, 15 de 15 del repositorio, y 16 de 16 errores plantados detectados por las unitarias. No se probó en el celular real ni en la página publicada.

### v0.7.34 — 2026-11-22 (Landing pulida para celular)
Revisión pantalla por pantalla a 390 y 320 px, comparada con la versión de celular de la plantilla.
- **Cabecera:** el botón "Pedir ahora" también se ve en celular, en una línea; en pantallas de 360 px o menos dice "Pedir".
- **Menú del celular:**
  - abre a pantalla completa en coral, con los enlaces grandes en mayúsculas separados por líneas negras;
  - abajo van "Ver restaurantes" y "o crea tu cuenta gratis";
  - tocar un enlace cierra el menú.
- **Cómo funciona:** el número va al lado del dibujo y el texto debajo. Cada paso ocupa la mitad del alto.
- **Seguimiento en vivo:**
  - los puntos se veían enormes, porque la regla general de botones táctiles los llevaba a 40 px;
  - ahora el botón conserva la zona de toque y el punto se dibuja adentro, chico;
  - la foto de arriba es más baja.
- **Collage:** el título y el botón van arriba de las fotos, en lugar de taparlas.
- **Restaurantes y repartidores:** primero el texto y después el dibujo, más chico. En el panel de muestra cada fila entra en una línea.
- **Botones de la landing:** rectangulares y en mayúsculas, como los de la plantilla, con los colores de la marca.
- **Pie:** los títulos de las columnas pasan a negro, porque el rojo sobre coral casi no se leía. El botón final es negro, como el del inicio.
- Margen lateral de 20 px en celular. El carrusel de locales y los beneficios corren de borde a borde sin pasarse.
- Probado: 74 de 74 en la landing, 14 de ellas nuevas para celular (puntos, pasos, collage, bloques de negocio, botón de la cabecera y menú a 390 y 320 px).

### v0.7.33 — 2026-11-22 (Inicio de la landing igual que la plantilla)
El usuario revisó en su pantalla (1920 px) y el inicio no se parecía a la plantilla. Además, el titular se partía palabra por palabra y el texto se salía por arriba.
- **Inicio como la plantilla:**
  - un solo campo coral de borde a borde, hecho con el naranja 55% y el crema del manual, sin la pantalla partida;
  - la cabecera es del mismo coral arriba del todo;
  - el titular va grande y negro a la derecha, con un solo botón negro y rectangular "Ver restaurantes" y el enlace "o crea tu cuenta gratis".
- **Escena propia** en lugar de la foto de producto de la plantilla (`HeroScene` en `LandingIllustrations.tsx`). Es la caja de GoEats abierta, con "La comida de Loja" en la tapa, hamburguesa, papas y bebida, más la bolsa de papel con la boca y dos tickets ("Tu pedido" y "En camino").
  - Usa las sombras planas y el trazo negro de nuestras ilustraciones.
  - Sale por la esquina de abajo a la izquierda, como la caja de la plantilla.
  - La comida sube y baja y la tapa se mece.
- **Arreglos:**
  - el titular se mide con el ancho de su columna (`container-type` y `cqi`) y sus líneas no se parten, así que siempre son 3 líneas enteras;
  - el inicio tiene alto mínimo de la pantalla, pero crece si hace falta, así que nada se sale.
- **Más como la plantilla:**
  - títulos de sección en mayúsculas gruesas;
  - la cinta va en blanco con frases grandes en mayúsculas, como las citas de prensa, con la boca roja, naranja o negra;
  - el botón "Pedir ahora" de la cabecera es negro y rectangular, y el pie va en coral.
- Se quitaron del inicio la foto del plato, el sello que giraba y la etiqueta del local.
- La landing no muestra la barra de desplazamiento del navegador. Su fondo crema se veía como una raya junto al coral. Se sigue bajando con la rueda, el teclado o el dedo, y las demás pantallas conservan su barra.
- Probado: 60 de 60 en la landing, con el titular revisado en 7 anchos (de 320 a 1920 px).

### v0.7.32 — 2026-11-22 (Estilo de la plantilla en las pantallas del cliente)
El estilo de la landing (v0.7.31) pasa a las pantallas que ve el cliente. Ningún bloque grande queda de un solo color fuerte: se usan fondos suaves de la paleta y los colores fuertes solo como acentos.
- **Compartido:**
  - `utils/useReveal.ts` y `styles/motion.css`: las secciones aparecen al bajar, ahora también en la landing.
  - Fondos suaves `--ge-peach`, `--ge-sun` y `--ge-blush`, más la clase `ge-mark`: palabra en rojo con trazo amarillo debajo.
  - Con "reducir movimiento" o sin JavaScript, todo se ve quieto.
- **Restaurantes (`Aggregator.tsx`, `restaurants.css`):**
  - la banda de bienvenida pasa de roja a durazno, con "hoy?" subrayado en amarillo y un sello amarillo con la boca;
  - "Hecho para ti" pasa de amarillo entero a amarillo suave, con el botón "Elegir mis gustos" en rojo;
  - las bandas cambian de color: nuevos en blanco, lo más pedido en rosa (antes negra), mismo precio en durazno, ofertas en naranja suave y todos en blanco.
- **Carta del restaurante (`PublicCatalog.tsx`, `catalog.css`):**
  - cada categoría lleva un fondo suave distinto: amarillo suave, blanco, durazno o rosa, en vez de amarillo, crema, naranja y rojo;
  - el chef pasa de rojo a rosa;
  - "Información del local" pasa de negro a durazno, con texto negro y acentos rojos.
- **Ingreso (`Auth.tsx`, `auth.css`):** el panel de marca pasa de amarillo a durazno, con "un solo lugar." subrayado y un sello amarillo sobre el dibujo.
- **Plus (`PlusPromo.tsx`, `plus.css`):**
  - inicio en durazno con un ticket "Envío a domicilio $0.00", un sello que se mueve y el botón "Ver los planes";
  - beneficios en tarjetas con iconos en círculos de color;
  - títulos con la letra gruesa del logo;
  - se quitó "SaaS Platform" del pie y "Planes Flexibles para Todos" pasa a "Elige tu plan".
- **Panel del cliente (`CustomerDashboard.tsx`, `customer.css`):**
  - saludo "Hola, (nombre)" sobre durazno;
  - títulos gruesos;
  - las cifras con iconos en círculos rojo, amarillo y negro;
  - textos más simples.
- Probado en la copia aislada: 46 de 46 en las pantallas del cliente (web, celular, reducir movimiento y 4 anchos) y 55 de 55 en la landing. Además se repitieron las pruebas anteriores de todo el sistema.

### v0.7.31 — 2026-11-22 (Landing con el estilo y las animaciones de la plantilla)
Se tomó como referencia la plantilla de los jefes (Good Pair Days): fondos suaves que cambian en cada sección, titulares grandes, fotos de borde a borde y movimiento al bajar. Pedido del usuario: nada de bloques grandes de un solo color, todo con la paleta del manual.
- **Colores:** ya no hay secciones enteras en rojo, naranja o amarillo. Cada sección tiene un fondo suave distinto hecho con los colores del manual: durazno (naranja con crema), sol (amarillo con blanco), rosa (rojo con blanco), crema y blanco. Los colores fuertes quedan como acentos: números, iconos, botones, sellos y la cinta.
- **Cabecera:** arriba es alta, del color del inicio y con el logo un poco más grande; al bajar se achica a 64 px, queda blanca y lleva sombra.
- **Inicio:**
  - fondo durazno con la foto real de un plato a la derecha, de borde a borde, que entra como una cortina y se acerca despacio;
  - el titular sube línea por línea y "a tu puerta." se pinta con un trazo amarillo debajo;
  - un sello redondo amarillo que gira ("Hecho en Loja • A tu puerta") con la boca del logo al centro;
  - el botón principal pasa a rojo. En celular, el titular va arriba y la foto asoma abajo, de borde a borde.
- **Cinta:** negra, con frases en crema y la boca de un color distinto en cada frase.
- **Locales:** como el bloque de reseñas de la plantilla. A la izquierda el número real de restaurantes, grande y en rojo, con la boca al lado; a la derecha el carrusel, que corre hasta el borde de la pantalla.
- **Beneficios:** sobre blanco, cada icono en un círculo de distinto color con borde negro. En celular se deslizan de lado, uno por vez, con una barra que muestra el avance.
- **Nueva sección "Sigue tu pedido paso a paso":** foto real de un local a un lado y, al otro, un celular que muestra los 4 pasos reales del pedido (Recibido, Preparando, En camino, Entregado), cada uno con su color.
  - Pasa solo cada 3,2 segundos, solo mientras se ve en pantalla; se detiene al pasar el mouse o al enfocarlo.
  - Tiene flechas, puntos y botón de pausa.
  - Sin fotos de los locales sale el dibujo del motorizado.
- **Para restaurantes:** texto sobre rosa suave con iconos en círculos rojos y botón rojo. **Para repartidores:** texto en negro con iconos amarillos y el dibujo sobre durazno.
- **Aparecer al bajar:** títulos, pasos, tarjetas y fotos aparecen al llegar a ellos. El dibujo de cada paso entra por su lado y el número salta. Los botones mueven su flecha al pasar el mouse.
- **Reducir movimiento:** si el usuario lo pide en su equipo, todo se ve quieto desde el inicio: el sello no gira, la cinta queda fija, el celular no avanza solo y no sale su botón de pausa. Sin JavaScript también se ve todo.
- Sin dependencias nuevas: solo CSS y React. Archivos: `components/LandingExperience.tsx`, `styles/landing.css`, `styles/landing-sections.css`.
- Probado en la copia aislada: 55 de 55. Se revisaron la página en web y celular, el movimiento, las secciones, la página sin locales y 6 anchos, de 320 a 1600 px, sin scroll de lado ni errores.

### v0.7.30 — 2026-11-20 (Textos simples para el público de 40 años o más)
Mejoras B1 a B4 del análisis de punta a punta. El jefe pidió "todo muy simple".
- **Admin (`SuperAdmin.tsx`):**
  - "Panel de SuperAdministrador" pasa a "Administración de GoEats".
  - Se quitó "SaaS GoEats — Gestión Centralizada…".
  - "slug" pasa a "enlace", "Planes SaaS" a "Pagos de recargas y de Plus" y "Wallet" a "saldo".
- **Motorizado (`DeliveryDashboard.tsx`):**
  - "Saldo Wallet" pasa a "Tu saldo" y "SOS / Soporte en Ruta" a "Necesito ayuda".
  - Las pestañas quedan cortas: Pedidos, Mis Entregas, Billetera y Recargar.
- **Caja (`POS.tsx`):**
  - "Apertura de Caja Obligatoria… sesión de caja registradora… menú POS" pasa a "Abre la caja para empezar. Escribe con cuánto dinero en efectivo empiezas. Al cerrar, la caja te dirá si cuadra."
  - El campo dice "¿Con cuánto dinero empiezas?" y el botón "Abrir caja".
- **Ajustes (`Settings.tsx`):**
  - El logo se ve como imagen y ya no como la ruta del archivo. El cuadro de texto queda solo para pegar un enlace https.
  - En celular la barra de guardar muestra solo el botón "Guardar cambios", así que tapa menos el formulario.
  - "CONTADO (Aplica egreso directo de Caja POS)" pasa a "Contado (sale de la caja)".
- "Sistema POS" en la lista de restaurantes pasa a "Caja y comandas". "Restaurante / POS" en soporte pasa a "Restaurante".
- Probado en la copia aislada: se repitieron todas las pruebas, 345 de 345, y se revisaron las capturas de celular.

### v0.7.29 — 2026-11-20 (Prueba de punta a punta y pedidos duplicados del cliente)
- **Prueba de punta a punta de todo el sistema**, por rol, en la copia aislada. Cubrió registros, restaurante nuevo, cliente a domicilio, cocina, motorizado, mesa, caja, para llevar, QR, reservas, inventario, Plus, admin, reportes y seguridad entre restaurantes.
  - Funciones: 91 de 91.
  - Pantallas: 26 pantallas de los 8 roles, en celular y en web (52 de 52), sin errores, sin textos rotos y sin scroll de lado.
  - El análisis y las mejoras propuestas están en el registro de prácticas del día (`analisis-e2e-y-mejoras.md`).
- **Arreglo: pedidos duplicados desde la carta del cliente.** Si el cliente pulsaba dos veces o la red reintentaba, se guardaban dos pedidos iguales. Ahora la carta pública rechaza el mismo pedido enviado otra vez en menos de 8 segundos: mismo cliente (o misma conexión si no inició sesión), mismo tipo, misma mesa, mismo nombre y mismos platos.
  - El control quedó en `backend/src/utils/orderDedup.ts` y lo usan la caja (`POST /orders`) y la carta pública (`createPublicOrder`).
  - Si el pedido falla al guardarse, se puede reenviar de inmediato.
- **Encontrado y sin cambiar**, porque necesita decisión o migración:
  - los tickets de soporte no se guardan en la base;
  - los correos de soporte están fijos en el código;
  - la pantalla de notificaciones del admin escribe claves en el `.env`.

### v0.7.28 — 2026-11-20 (Landing completa con la plantilla de los jefes)
Partes 9.2 a 9.10 del plan. Archivos:
- `LandingExperience.tsx`;
- `LandingIllustrations.tsx`, con el dibujo nuevo `CustomerIllustration`;
- `styles/landing-sections.css`, nuevo;
- `styles/landing.css`.

Son bloques de color de borde a borde, uno tras otro: rojo, amarillo, crema, naranja, amarillo, negro, rojo y crema, negro y crema, y el pie.
- **9.2 Cinta:** una franja amarilla con frases propias:
  - "Paga en efectivo o con transferencia";
  - "Sigue tu pedido en vivo";
  - "Retira en el local";
  - "Restaurantes de Loja".

  Lleva la boca de la marca entre frases. Se mueve sola y se detiene al pasar el mouse o con su botón de pausa.

  Con "reducir movimiento" queda quieta y centrada. El lector de pantalla lee cada frase una sola vez.
- **9.3 Cómo funciona:** Elige, Pide y Recibe en zigzag. Cada paso tiene un número grande en amarillo, naranja y rojo, con borde negro como los dibujos.
  - Elige lleva el dibujo nuevo de una persona comiendo, Pide el del chef y Recibe el del motorizado.
  - En celular cada paso queda en una columna: número, dibujo y texto.
- **9.4 Restaurantes de Loja:** franja naranja con todos los locales reales en un carrusel.
  - Se mueve con flechas o deslizando, no solo.
  - Cada tarjeta abre la carta del local.
  - Lleva el botón "Ver todos".
  - Sin locales, la franja no sale.

  Ocupa el lugar de las columnas que estaban en el inicio.
- **9.5 Beneficios:** grid de 6 con íconos y sin cajas, sobre amarillo: envío $0 con Plus, pago en efectivo, retiro en el local, seguimiento en vivo, direcciones guardadas y repetir un pedido.
  - 3 columnas en web, 2 en tablet y 1 en celular.
  - Botón "Ver el plan Plus".
  - Se quitó el mosaico anterior, con las promociones y la cuenta.
- **9.6 Collage:** hasta 6 fotos de portada de los locales, sin repetir la del inicio, con "Un antojo para cada momento." encima. El título va sobre bloques rojos, así que se lee sobre cualquier foto.
  - Con menos de 3 fotos no sale.
- **9.7 Para restaurantes:** bloque partido. A un lado, el chef con el panel "Pedidos de hoy" sobre crema; al otro, un bloque rojo con el texto y "Registrar mi restaurante" (`/login?role=restaurant&mode=register`).
  - Se cambió "Comanda impresa con tu logo" por "Pantalla de cocina con tiempos", porque la comanda ya no lleva logo (v0.7.24).
- **9.8 Para repartidores:** igual pero al revés, con el texto en negro y el motorizado. El botón es "Quiero repartir" (`/login?role=driver&mode=register`).
- **9.9 Pie:**
  - Se quitaron las esquinas redondeadas, que dejaban ver blanco.
  - Se agregaron enlaces a "Locales" y "Para repartidores".
  - La cabecera ahora es blanca opaca, porque los bloques de color se veían a través.
- **Menú:** Cómo funciona, Locales, Beneficios y Para negocios.
- **9.10 Revisión final** en 320, 375, 768, 1024, 1440 y 1600 px:
  - no hay scroll de lado y nada se sale;
  - todos los enlaces y botones muestran el foco con teclado;
  - con "reducir movimiento" nada se mueve sin parar.
- Del CSS viejo se quitaron las reglas de las secciones reemplazadas: columnas, mosaico, burbujas, pasos y bandas anteriores.
- Probado en la copia aislada: 44 comprobaciones de la landing y 25 del inicio. Se repitieron todas las anteriores: 133 de 133.
- Al probar salió que, con "reducir movimiento", las frases quietas de la cinta se salían por el costado en celular. Ahora bajan de línea.

### v0.7.27 — 2026-11-20 (Landing: nuevo inicio)
Primera parte de la landing nueva, con la plantilla de los jefes (plan 9.1). `LandingExperience.tsx` y `styles/landing.css`.
- **Bloque rojo de borde a borde** con el titular en blanco: "La comida de Loja, a tu puerta.", con "a tu puerta." en amarillo y la "o" con la boca crema de la marca.
- Debajo van el botón amarillo "Ver restaurantes" y el enlace "Crear mi cuenta".
- **Un plato real al otro lado.** Es la foto de portada de un local, recortada en círculo con borde crema como un plato. En web sale un poco por el borde derecho.
- Encima lleva una etiqueta con el logo y el nombre del local que abre su carta.
- **Sin fotos de los locales**, el plato muestra la boca de la marca.
- **En celular**, el plato va arriba y el texto debajo, y todo entra sin bajar. Se oculta la etiqueta "Loja, Ecuador".
- **Teclado:** el foco se ve en amarillo sobre el rojo.
- **Movimiento:** el plato entra girando un poco al cargar, y queda quieto con "reducir movimiento".
- Las columnas de restaurantes que se movían en el inicio se quitaron. Los locales vuelven en su propia franja en 9.4; sus estilos `.gl-cols` y `.gl-rcard` siguen en el CSS para eso.
- Probado en la copia aislada: 25 comprobaciones.
  - Completo sin bajar en 1440×900 y 390×844.
  - Sin scroll de lado en 320, 375, 768, 1024 y 1600 px.
  - El foco se ve, la etiqueta abre la carta y sin fotos sale la boca.
  - Se repitieron todas las anteriores: 133 de 133.

### v0.7.26 — 2026-11-20 (Seguimiento visual del cliente)
Pedido de los jefes del 17 de noviembre (plan 9.11.7). Nuevo `frontend/src/components/OrderTracker.tsx` y estilos en `frontend/src/styles/tracking.css`.
- **Menos texto, más visual.** Arriba va un ícono grande del paso actual, una frase corta ("Están preparando tu pedido") y el tiempo en una etiqueta negra y amarilla ("Llega en ~18 min").
- **Cuatro pasos con íconos sobre una barra que se llena:**
  - a domicilio: Recibido, Preparando, En camino, Entregado;
  - para llevar: Recibido, Preparando, Listo, Retirado;
  - en mesa: Recibido, Preparando, Listo, Servido.
- **El tiempo se calcula así:**
  - en cocina, con la misma regla de la pantalla de cocina, que se movió a `utils/kitchenTime.ts`;
  - a domicilio se suma el viaje, a unos 3,2 minutos por km;
  - en camino, con la distancia que le falta al motorizado.
- **En camino:** la barra avanza con el motorizado y el tiempo baja solo. Dice quién lo lleva ("Carlos lo lleva").
- **Pedido listo a domicilio:** marca "En camino" con "Buscando motorizado".
- **El mapa solo sale cuando el motorizado va en camino.** Antes salía desde que se hacía el pedido.
- **La tarjeta de cada pedido activo** en "Mis Pedidos" lleva la versión pequeña, en lugar de la etiqueta de estado. Los pedidos entregados o cancelados siguen con su etiqueta.
- Todo cambia en tiempo real con los avisos que ya existían, sin recargar.
- **Se quitó texto:**
  - las descripciones de cada paso;
  - el título "Ruta y Ubicación en Tiempo Real" y su etiqueta;
  - "Instrucciones: Acércate al local", que repetía lo de para llevar.
  - El botón ahora dice "Cerrar".
- **Mapa:** la etiqueta flotante (km, minutos y GPS) va en una sola línea y ya no tapa el botón de centrar en celular.
- Probado en la copia aislada: 17 comprobaciones.
  - Estados en tiempo real, barra y tiempo que cambian cuando avanza el motorizado, mapa solo en camino y entregado con la barra llena.
  - Celular de 320 y 390 px y web.
  - Se repitieron todas las anteriores: 116 de 116.

### v0.7.25 — 2026-11-20 (Simulador de entregas)
Para probar el reparto sin salir a la calle (plan 9.12). `frontend/src/components/RouteMap.tsx`.
- **Botón "Simular recorrido"** en el mapa del pedido en camino del motorizado. El motorizado recorre solo la ruta por calles, del local a la casa del cliente, en unos 60 segundos (40 puntos, uno cada 1,5 s).
- Cada punto se manda al servidor por la ruta normal de ubicación (`POST /api/delivery/location`). Por eso el cliente ve moverse al motorizado en su seguimiento, igual que con el GPS real. No hay rutas nuevas en el servidor.
- Mientras simula:
  - dice "Prueba: en camino al cliente (N%)";
  - el botón pasa a "Detener simulación";
  - el GPS real del equipo no mueve al motorizado.
- Al llegar dice que pida el PIN. La entrega sigue necesitando el PIN, como en la vida real.
- **Solo para pruebas:** aparece con `npm run dev`, o en una versión publicada si se arma con `VITE_DELIVERY_SIMULATOR=true` (anotado en `frontend/.env.example`). En la versión final normal no existe; se revisó que el botón no queda en el código armado.
- Reemplaza al botón anterior "Probar Avance GPS (+20%)", que avanzaba en línea recta y a mano.
- De paso, en celular los botones Google Maps y Waze del mapa ya no se cortan por la derecha.
- Probado en la copia aislada: 17 comprobaciones (motorizado en celular, cliente en web, detener, llegada a 6 m de la casa, entrega con PIN). Se repitieron todas las anteriores: 99 de 99.

### v0.7.24 — 2026-11-20 (Comanda solo con lo necesario)
Pedido de los jefes del 17 de noviembre (plan 9.11.2).
- **Una sola comanda** para Pedidos, Caja y Mesas, en `frontend/src/utils/comanda.ts` (`buildComandaHtml`, `comandaFromOrder`, `printComanda`). Antes cada pantalla tenía su propio formato.
- **Lleva solo:**
  - el tipo de servicio en grande ("MESA 3", "PARA LLEVAR · nombre" o "DOMICILIO · nombre");
  - el número de pedido;
  - la fecha y la hora;
  - los platos en letra grande (cantidad a 24 px, nombre a 20 px), con su nota y "PARA LLEVAR" si va dentro de una mesa;
  - la observación del pedido.
- **Se quitó:** el logo, el RUC, la dirección, el teléfono, los precios, el total, "No válido como factura" y "Gracias por su preferencia".
- **Mesas:** el botón "Imprimir Comanda / Pre-cuenta" pasa a "Imprimir comanda" y ya no lleva precios ni total. El cobro sigue saliendo de Caja.
- Entra en papel de 80 mm y de 58 mm sin cortarse. Tiene fondo blanco aunque el navegador esté en modo oscuro.
- `utils/comandaHeader.ts` quedó sin uso; no se borró.
- Probado en la copia aislada: 9 comprobaciones (las tres pantallas imprimen el mismo formato, sin precios ni RUC, en 80 y 58 mm). Se repitieron todas las anteriores: 90 de 90.

### v0.7.23 — 2026-11-20 (Cocina: una sola pantalla simple)
Pedido de los jefes del 17 de noviembre (plan 9.11.6). `frontend/src/pages/Kitchen.tsx` y estilos `.kds-*` en `index.css`.
- **Una sola pantalla con una tarjeta por pedido.** Primero van los que faltan preparar, del más antiguo al más nuevo; los ya listos pasan al final hasta entregarse.
- **Cada tarjeta muestra:**
  - el tipo grande: PARA SERVIR (negro), PARA LLEVAR (naranja) o DOMICILIO (rojo);
  - la mesa o el nombre, y el número de pedido;
  - la observación en amarillo;
  - los platos con su cantidad grande, la nota y PARA LLEVAR si es un plato para llevar dentro de una mesa.
- **Tiempo aproximado:** 10 min por pedido más 2 por cada plato extra, hasta 30 (`estimateMinutes`). Se cuenta desde el plato más antiguo que falta, así lo agregado después a una mesa tiene su propio tiempo.
  - Muestra "Listo en ~X min" y se actualiza cada 15 s.
  - La tarjeta va en verde; en naranja cuando faltan 3 min o menos; en rojo con "Atrasado N min" cuando se pasa.
  - La regla está escrita en la pantalla. Cuando el menú tenga tiempo por plato, se cambia solo ahí.
- **Se quitaron:**
  - las pestañas "Todos / Cocina / Bar", que estaban escritas fijas en el código y no salían de la base;
  - la barra de porcentaje.

  El historial queda en un botón. "Llamar al mesero" solo sale en pedidos de mesa, y para llevar dice "Entregado al cliente".
- Probado en la copia aislada: 18 comprobaciones (orden, tipo, tiempo, colores, listo, historial, celular sin desborde). Se repitieron todas las anteriores: 72 de 72.

### v0.7.22 — 2026-11-20 (Mesero: primero la mesa)
Pedido de los jefes del 17 de noviembre (plan 9.11.3).
- **Mesero:**
  - al entrar ve "¿Qué mesa vas a atender?" con sus mesas en botones grandes;
  - toca una y se abre la carta de esa mesa, con su cuenta si ya estaba ocupada;
  - sin mesa no puede abrir la carta;
  - al enviar a cocina vuelve a las mesas.
- **Botones de mesa** (también en caja): rejilla de botones de al menos 104 px de alto, con el número grande, las personas y "Libre" u "Ocupada". En celular van en 2 columnas. Clases `.pos-table-grid` y `.pos-table-btn`.
- **El mesero ya no ve Mesa / Llevar.** El servidor también le rechaza los pedidos para llevar, a domicilio o de mesa sin mesa (403, `orders.controller.ts`). Caja y dueño siguen igual.
- Probado en la copia aislada: 14 comprobaciones (API, mesero en celular de punta a punta y mesas de caja en web). Se repitieron las pruebas de 9.11.1, 9.11.4 y 9.11.5: 58 de 58.

### v0.7.21 — 2026-11-20 (Observaciones y datos según el tipo de pedido)
Pedido de los jefes del 17 de noviembre (plan 9.11.5).
- **Carrito del cliente:**
  - cada plato tiene "Nota para cocina" (hasta 150 letras);
  - hay un cuadro "Observaciones del pedido" (hasta 180 letras), con ejemplos que cambian según el tipo.
- **Datos según el tipo:**
  - mesa: elige la mesa;
  - para llevar: "¿Quién retira el pedido?" y "Teléfono para avisarte" (obligatorio; el servidor lo valida);
  - domicilio: "¿Quién lo recibe?", dirección y teléfono, como antes.
- **Caja:** cuadro "Observaciones del pedido". Para llevar pide quién retira (no deja "Varios") y un teléfono opcional. Domicilio no se envía sin dirección y teléfono. La nota por plato tiene límite.
- **La observación del pedido ahora es solo lo que escribe la persona.** Antes el sistema guardaba ahí "Pedido público web, distancia, forma de pago…" y cocina lo mostraba como "Obs". La forma de pago y el tipo ya tienen su propio campo. El teléfono de para llevar se guarda en `deliveryPhone`.
- **Arreglos que salieron al probar:**
  - la columna de observaciones admite 191 letras: una nota más larga hacía fallar el pedido, y ahora se corta (`ORDER_NOTE_MAX`, `ITEM_NOTE_MAX` en `backend/src/utils/takeAway.ts`);
  - ese fallo devolvía al cliente el error interno de la base, con la ruta del archivo; ahora el pedido público responde con un mensaje simple y el detalle va solo al registro del servidor;
  - en cocina, una nota larga sin espacios se salía de la tarjeta; ahora baja de línea.
- Probado en la copia aislada: 15 comprobaciones por API y en pantalla. El cliente arma en el celular un pedido para llevar con nota por plato y observación, lo envía y cocina lo muestra.

**Entorno de prueba aislado (para no tocar la base compartida):** MySQL 9.4 en el puerto 3310 con la base `goeats_t20`, servidor en el 5001 con su propio `.env` (sin correo y sin la base compartida) y web compilada en el 5174. Se rearma desde cero antes de cada prueba. Está en la carpeta temporal de Claude, fuera del repositorio.

### v0.7.20 — 2026-11-20 (Caja: platos para llevar en un pedido de mesa)
Pedido de los jefes del 17 de noviembre (plan 9.11.4).
- **Caja:** con una mesa elegida aparece el selector "Para la mesa / Para llevar". En "Para llevar", los platos que se agregan van marcados así. Cada plato del carrito tiene un botón para pasarlo de la mesa a para llevar y al revés. Un mismo plato puede estar dos veces: una para comer ahí y otra para llevar.
- **Cocina:** los platos ya enviados conservan su estado. Lo nuevo entra como pendiente, así que a cocina solo llega lo agregado, con la etiqueta naranja "PARA LLEVAR". La cuenta de la mesa suma todo.
- **Cómo se guarda:** sin columna nueva en la base. La marca va al inicio de la observación del plato (`PARA LLEVAR` o `PARA LLEVAR · nota`). La regla está en `backend/src/utils/takeAway.ts` y en `frontend/src/utils/takeAway.ts`. Así sale también en la comanda, en el historial y en los reportes, sin migración.
- **Quién puede:**
  - solo caja y dueño, y solo en pedidos de mesa;
  - el mesero no ve la opción y el servidor no le deja marcar platos nuevos, pero si edita la mesa se respetan los que marcó caja;
  - en los pedidos del cliente por QR o por la web, la marca se quita.
- Probado en la copia aislada: por API (pedido de mesa, plato listo que no vuelve a cocina, mesero, cliente por QR) y en pantalla (caja, cocina, mesero en celular). Al probarlo se vio que el cajero no tenía la carta en caja: ahora "Para llevar" le abre la carta con la misma mesa y "Para la mesa" lo devuelve a las mesas.

### v0.7.19 — 2026-11-20 (Motorizado: 1 minuto de espera y cartera sin negativos)
Pedido de los jefes del 17 de noviembre (plan 9.11.1).
- **Espera fija de 1 minuto:** un pedido listo se ofrece 1 minuto solo a los motorizados cercanos y después a todos. La alerta al admin sale al mismo minuto. Antes la espera la elegía el admin (3 min por defecto); el campo se quitó del panel y el valor está en `DISPATCH_WAIT_MIN` (`backend/src/modules/delivery/dispatch.ts`). La columna `dispatchWaitMin` sigue en la base pero ya no se usa.
- **La cartera nunca baja de $0:** se quitó la regla "con límite de deuda" (`DEBT_LIMIT`, hasta -$50). Al tomar un pedido, el saldo debe cubrir:
  - la comisión por tomarlo (no en Plus);
  - la parte de GoEats del efectivo de ese pedido, que se descuenta al entregarlo;
  - la de los pedidos en efectivo que ya lleva en camino.

  La revisión se hace con el motorizado bloqueado en la transacción, así dos tomas a la vez no pueden dejarlo en negativo. Al guardar una tarifa se graba siempre `PREPAID`. Archivos: `deliveryWallet.ts`, `delivery.controller.ts`.
- **Billetera del motorizado:** muestra "Tu saldo" sin signo menos. Avisa cuánto está apartado para el efectivo en camino y, sin saldo, dice cuánto necesita. Si un motorizado quedó en negativo con la regla anterior, ve "$0.00" y cuánto tiene pendiente con GoEats; no puede tomar pedidos hasta recargar. Los saldos que ya estaban en negativo no se tocaron en la base.
- Probado en la copia aislada: 30 comprobaciones por API (espera de 1 minuto, cartera justa, dos pedidos a la vez, entrega, tarifa) y en pantalla (billetera del motorizado, saldo negativo de antes, tarifa del admin). El aviso de saldo dice cuánto recargar.

### v0.7.18 — 2026-11-17 (Pantalla de pedir /restaurants)
- Titulos de seccion (`.brand-marker`): se quito la raya amarilla de subrayado; ahora van en peso 800 con una pastilla amarilla a la izquierda, como la landing.
- Caja "Recomendados segun tus gustos": fondo crema sin borde gris, eyebrow rojo, gustos en pastillas blancas, boton "Cambiar gustos" negro (rojo al pasar), tarjetas blancas con sombra de la landing, sello "Recomendado" amarillo, favorito rojo y deslizamiento por tarjeta en celular. Estilos en clases `.rec-*` de `index.css`. El fondo crema sale 20px a cada lado para que el contenido quede alineado con "Nuevos restaurantes" (en celular va de borde a borde).
- Una sola tarjeta de restaurante (`renderCard`) para todas las secciones: blanca, radio 24px, sombra de la landing, foto con zoom suave, sello de color (amarillo nuevo/recomendado, rojo oferta, negro top 3 de la semana), favorito rojo, logo, calificacion en pastilla amarilla y estado abierto/cerrado.
- Encabezados de seccion con flechas redondas (`renderSectionHead`); se quito el texto "Ver todos" porque no hacia nada.
- Categorias en cuadros redondeados crema con icono rojo; la elegida pasa a amarillo. Subcategorias en pastillas (negra la elegida).
- Banner, estados de carga, vacio y error con la marca.
- Modal "Tus gustos" (`FoodPreferencesModal`): cabecera amarilla con la boca del logo, tarjetas blancas (amarillo suave al elegir), boton rojo "Guardar mis gustos", se cierra con Escape o tocando fuera; en celular sube como hoja desde abajo.
- Celular: secciones cortas y carruseles se deslizan por tarjeta, sin flechas; categorias mas compactas.
- Pie nuevo igual al de la landing: crema amarillento con esquinas redondeadas, logo, "Loja, Ecuador", columnas Para clientes / Para negocios / GoEats (con "Cambiar mis gustos" y "Ayuda y soporte" que abren sus ventanas), y boton negro "Volver arriba". En celular las columnas van de a dos y el pie llega hasta la barra inferior sin franja blanca.
- Menos blanco (inspirado en Buy Me a Coffee y el kit de delivery): fondo de la pagina crema suave, barra superior crema translucida con buscador blanco, banner rojo con circulo naranja y boca crema, iconos de categoria blancos sobre crema, caja de recomendados amarilla con la boca del logo de fondo y seccion de ofertas en banda naranja suave. Lo blanco queda solo para tarjetas.
- Sin gustos elegidos (o sin sesion) ahora sale la caja amarilla "Cuéntanos qué se te antoja": pastillas de categorias y boton "Elegir mis gustos" que abren el modal, y debajo un carrusel con los 8 mejor calificados. Antes ese espacio quedaba vacio.
- Gustos sin sesion: se guardan en el navegador (`goeats_food_preferences`). Al iniciar sesion un cliente cuya cuenta no tiene gustos, se guardan solos en su cuenta (`POST /auth/preferences`, en `AuthContext`). Si la cuenta ya tiene gustos, se respetan. Al cerrar sesion se borran del navegador para que la siguiente persona del equipo no herede los gustos de otra.
- Cada seccion va en su banda de color: "Nuevos restaurantes" y "Todos los restaurantes" en crema, "Lo más pedido esta semana" en negro (titulo blanco, flechas que se ponen amarillas), "Mismo precio que en el local" en rojo suave y ofertas en naranja suave. En celular las bandas van de borde a borde y pegadas, como bloques de color.
- Si aun no hay top de la semana, sale el mensaje "Muy pronto · Aquí verás lo que Loja más pide" con la boca amarilla, en vez de "Aún no hay pedidos registrados".
- Barra superior: ya no ocupa todo el ancho de pantallas grandes; usa el mismo ancho que el contenido (1200px), asi el logo y "Iniciar Sesión" quedan alineados con el banner. Buscador mas grande (46px, crece hasta 480px) con aro amarillo al escribir. En celular la barra tambien es crema.
- Categorias en web: se reparten todo el ancho (sin hueco despues de "Postres, Heladerías y Cafeterías") y los nombres largos ya se leen completos. En celular siguen deslizandose.
- Estilos en `src/styles/restaurants.css` y `src/styles/preferences.css`.

### Carta de un restaurante (/r/:slug) — 2026-11-17
- Fondo crema y barra superior crema translucida al ancho del contenido; boton "Volver" en pastilla blanca.
- Portada redondeada (32px) con degradado; logo grande en cuadro blanco, nombre en 800, descripcion y pastillas: calificacion, abierto/cerrado (nuevo), direccion, telefono (se puede llamar) y "Reservar mesa" en amarillo. En celular la foto va arriba y los datos debajo en negro sobre crema, con el logo montado sobre la foto.
- Cada categoria del menu va en su banda de color (amarillo, crema, naranja suave, rojo suave, y se repite). Platos en tarjetas blancas con sombra de la landing, nombre en 800 y foto de 132px (96px en celular).
- Carrito "Tu pedido" con cabecera amarilla y contador negro de productos.
- Informacion del local en tarjeta negra: etiquetas amarillas, mapa con marco amarillo, boton amarillo "Abrir en Google Maps" y boton de soporte con borde.
- El mapa salio de la tarjeta negra: ahora tiene su propia tarjeta blanca, mapa de borde a borde y pie con "Cómo llegar", la direccion y boton negro "Abrir mapa".
- Informacion del local y mapa ya no van en la columna del carrito: ahora son una banda negra debajo del menu (`localInfo`, clase `pc-visit`), con los datos a la izquierda y el mapa grande a la derecha. En celular esa banda se ve en la pagina (antes solo se veia dentro de la hoja del carrito). La columna derecha queda con el carrito y el chef.
- Se adapta a todos los anchos: hasta 1024px va en una sola columna (carrito debajo del menu, sin chef) y la pagina tiene `overflow-x: clip` para que nada la empuje hacia los lados. Revisado sin desbordes en 320, 360, 820 y 1500px.
- Carrito mas claro: cada producto en su recuadro con nombre, presentacion y precio por unidad, boton rojo de basurero para quitarlo de una vez (`removeFromCart`), contador redondo (− cantidad +; con 1 el "−" se vuelve basurero) y subtotal del producto.
- Portada en celular: foto y datos son una sola pieza; la foto se funde en negro hacia abajo y los datos siguen debajo sin cortes (logo que sube sobre la parte oscura, nombre y descripcion). Todo se ve sin deslizar: calificacion, abierto/cerrado y telefono en pastillas que bajan de linea si no caben, la direccion completa en su propia linea con icono amarillo y "Reservar mesa" como boton amarillo a todo lo ancho.
- Chef redibujado con mas detalle (`ChefIllustration` en `LandingIllustrations.tsx`, se usa en la carta y en la landing): cejas, ojos con brillo, bigote, sonrisa, pañuelo rojo, filipina cruzada con sombra y botones, gorro con pliegues, hornilla con fuego bajo la sarten, comida variada saltando (camaron, tomate, hoja, pimiento) y tabla con tomate y cuchillo en el meson. Animaciones nuevas: el fuego titila (`gl-ill-flame`) y el chef parpadea (`gl-ill-blink`); se apagan con "reducir movimiento".
- Estilos en `src/styles/catalog.css`. Clases nuevas `pc-*` en `PublicCatalog.tsx`.

### v0.7.17 — 2026-11-16 (Sesión, marca, landing e ingreso)
- ✅ **Límite de sesión.** Todas las sesiones duran 8 horas; al cerrar sesión el token queda anulado en el servidor; en el navegador la sesión se cierra tras 1 hora sin uso, menos en cocina y motorizado (23/12).
- ✅ **Colores de marca** en las pantallas internas y nueva landing (detalle en `docs/MANUAL_DE_MARCA_FRONTEND.md`).
- ✅ **Un solo inicio de sesión para todos.** Clientes, dueños, personal del restaurante, motorizados y administrador entran por la misma pantalla; cada uno va a su panel según su rol. Ya no hay que elegir el perfil antes.
- ✅ **Registro por pasos.** Primero el tipo de cuenta (si no viene del enlace), luego nombre y correo, contacto (celular y cédula o RUC), vehículo o datos del local según el rol, y al final usuario y contraseña. Después de cada paso sale un cuadro "¿Tus datos están bien?" con lo escrito y los botones "Corregir" y "Sí, continuar". Cada paso valida con las mismas reglas del servidor (`utils/accountValidation.ts`: cédula, RUC, correo, teléfono, usuario y contraseña de 8 caracteres con letras y números).
- ✅ **Pantalla de ingreso nueva** (`pages/Auth.tsx`, `styles/auth.css`). Web: panel amarillo de marca con la ilustración del repartidor y el formulario a la derecha. Celular: solo el formulario a pantalla completa, campos de 52 px y letra de 16 px para que el iPhone no haga zoom. Repartidor y restaurante terminan en "Solicitud enviada" en lugar de un `alert`. Mensajes del servidor en inglés traducidos.
- 📝 Los accesos de prueba (solo en desarrollo) usan usuarios `owner`, `cajero`, etc. con contraseña igual al usuario; en la base compartida esas cuentas no existen, así que dicen "Usuario o contraseña incorrectos". Las cuentas demo reales están en `practicas/credenciales-demo.txt`.

### v0.7.16 — 2026-11-10 (Arreglos del recorrido de demo)
- ✅ **Pedido duplicado.** Si el envío tardaba y se pulsaba dos veces "Enviar a Cocina", el pedido se guardaba dos veces. El botón ahora se bloquea y muestra "Enviando..." hasta que el servidor responde. Falta el rechazo del duplicado en el servidor.
- ✅ **Campana de avisos.** En computadora tapaba "Enviar a Cocina" y "Cobrar". Ahora va junto al menú lateral.
- ✅ **Recarga con tarjeta del motorizado.** Mostraba "Pago Exitoso" y luego decía que no estaba disponible. La opción queda apagada como "Tarjeta (pronto)" y la recarga abre en Transferencia. Se enciende con `VITE_CARD_PAYMENTS=true` cuando exista la cuenta del proveedor de pagos.
- ✅ **Saldo del motorizado.** Sin saldo, la pantalla explica el motivo y ofrece el botón "Recargar saldo". La billetera explica la regla que está activa (recarga previa o límite de deuda) en lugar de mostrar siempre el límite de deuda.
- ✅ **Factura del SRI.** La casilla de factura electrónica viene desmarcada, porque la conexión con el SRI todavía no existe.
- ✅ **Etiqueta de los platos.** En la pantalla del mesero todos los platos decían "Carnes". Ahora muestran su categoría real.
- ✅ **Botón "Iniciar sesión" en la landing**, para cualquier tipo de cuenta.
- ✅ **Contador de pedidos en el menú.** Junto a "Pedidos" y "Cocina KDS" sale un número en rojo con los pedidos por atender (pendientes o en preparación). Se actualiza solo al entrar un pedido o cambiar su estado.
- ✅ **Cuadros propios.** Los avisos, confirmaciones y el código de entrega ya no usan los cuadros del navegador ("localhost dice"); salen en un cuadro de la app en blanco y negro (`components/AppDialogs.tsx`).
- ✅ **Pedidos del motorizado.** El panel revisa solo los pedidos disponibles cada 15 segundos.
- ✅ **Pedido entregado.** El seguimiento del cliente dice "Pedido entregado con éxito" cuando ya se entregó, en lugar de "en curso".
- ✅ **Motorizado en celular.** La tarjeta de la entrega con el mapa ya no se corta en pantallas angostas y las pestañas van en dos columnas.
- ✅ **Responsivo a 320 px.** Revisadas 33 pantallas (dueño, administrador, cliente y motorizado). Corregidos los cortes en lista de restaurantes, menú del dueño, ajustes generales, correos del administrador y billetera del motorizado. Las rejillas con ancho mínimo fijo ahora usan `minmax(min(Npx, 100%), 1fr)`.
- ✅ **Comprobante del pedido.** Muestra subtotal de platos, envío, total y propina, para que el total cuadre.
- ✅ **Cliente.** Acceso "Restaurantes" en su menú y botón "Ver más restaurantes" en el seguimiento.
- ✅ **Ventas del Día.** El reporte suma también los pedidos en línea entregados (solo la comida, sin el envío); antes contaba solo lo cobrado en caja.
- ✅ **Clientes del restaurante.** El listado incluye a los clientes facturados en caja, no solo a los que tienen cuenta en la app.
- ✅ **Errores cortos del plan (fase 1).** Referencia de entrega sin repetir; forma de pago visible en el seguimiento; tarjeta apagada como "Tarjeta (pronto)" en el pago del cliente y en Plus; recarga del administrador sin "(null)"; botón de prueba de GPS solo en desarrollo; "+ Abrir" solo para el mesero; cocina muestra "Esperando al motorizado" en pedidos a domicilio.
- ✅ **Resto de la fase 1.** El servidor rechaza el mismo pedido enviado dos veces en 8 segundos; detalle del cobro del motorizado con textos correctos; buscador de cliente por cédula, RUC o nombre; mapa del local según las coordenadas guardadas; "Total gastado" aclara que no incluye propinas; el catálogo público no muestra platos sin precio.
- ✅ **Preparación para publicar (fase 2).** Variable `CORS_ORIGINS` para la dirección del frontend publicado; el tiempo real usa el servidor de `VITE_API_URL` si no hay `VITE_SOCKET_URL`; en producción el servidor no escribe su `.env`.
- ✅ **Velocidad.** Medido contra la base compartida: cada consulta tarda unos 150 ms de ida y vuelta. La lista de restaurantes se guarda 30 segundos en memoria (de 1,1 s a menos de 0,01 s en visitas repetidas; se apaga con `PUBLIC_LIST_CACHE_SECONDS=0`). El catálogo lanza sus consultas en paralelo (de 1,7 s a 1,1 s aproximadamente).
- ✅ **Textos más claros.** El código de entrega explica que se le muestra al motorizado, y el bloque de cobro del motorizado dice "Pagas en el local", "Ganas por esta entrega" y "Cobras al cliente", con letra oscura sobre fondo claro.
- 📝 **Recorrido completo de demo** con 88 observaciones en `practicas/2026-11-10/observaciones-recorrido.md` y 12 preguntas para los jefes.
- 🔜 **Pendiente:** el pago con tarjeta del cliente y de Plus muestra el mismo "Pago Exitoso"; clientes de caja que no aparecen en "Clientes"; referencia repetida en el destino; forma de pago "no especificado" en el seguimiento.

### v0.7.15 — 2026-11-10 (Mapa de entrega, regreso al restaurante y requisitos)
- ✅ **Mapa de entrega en blanco y negro.** La búsqueda ahora es blanca con borde y texto oscuro (antes parecía apagada), el botón Buscar, los pines y la ruta pasaron de rojo a negro, y "Mi GPS actual" quedó con un solo ícono. El pin del restaurante es blanco con borde negro para distinguirlo del punto de entrega.
- ✅ **Mapa en celular.** El mapa ocupa al menos la mitad de la pantalla, los botones miden 44 px de alto y la búsqueda usa letra de 16 px para que el iPhone no haga zoom al escribir.
- ✅ **El cliente sin dirección ya no pierde el restaurante.** Si iniciaba sesión desde un restaurante y todavía no tenía dirección, al guardarla terminaba en la lista de restaurantes. Ahora vuelve al mismo restaurante con su carrito. Solo se acepta como regreso una página de restaurante (`/r/…`).
- ✅ **Pruebas:** mapa y regreso al restaurante en web y celular (16/16), motorizado con pausas (22/22; la prueba ahora espera el cambio real en vez de un tiempo fijo).
- 📝 **Documentos nuevos:** [REQUISITOS_GOEATS.md](REQUISITOS_GOEATS.md) con historias de usuario, requisitos no funcionales medibles, prioridades y guion de entrevista; reparto del equipo en [PLAN_EQUIPO_MVP.md](PLAN_EQUIPO_MVP.md).

### v0.7.14 — 2026-11-09 (Cierre de la regresión)
- ✅ **Cédula en caja desde el enlace directo.** Al entrar a cobrar desde Pedidos o Mesas (`/pos?orderId=…&checkout=true`), la ventana de cobro no traía la cédula del cliente de la app, porque se abría antes de saber cuál era el pedido. Ahora recibe el pedido directamente.
- ✅ **Regresión completa sin fallas** con el código de hoy: servidor, celular, pantallas de los bloques 1 a 10, `npm run test:api` (15/15) y las 3 correcciones del 2026-11-08 (9/9).
- 📝 **Problemas comunes de la base:** en Mac, el Receptor AirPlay ocupa el puerto 5000; `DATABASE_URL es obligatoria` cuando falta `backend/.env`.
- ✅ **Mapa de entrega:** hecho en la v0.7.15.

### v0.7.13 — 2026-11-09 (Base de datos del equipo)
- ✅ **Base compartida en la nube (TiDB Cloud Starter, gratis y sin tarjeta) y base local con un comando.** Ya no se copia `backend/db-data` entre compañeros. Guía completa en `docs/BASE_DE_DATOS_EQUIPO.md`.
- ✅ **Conexión validada al arrancar** (`backend/src/config/databaseUrl.ts`):
  - `DATABASE_URL` es obligatoria. Antes, si faltaba, se conectaba a `localhost:3306`.
  - Contra una base remota exige `sslaccept=strict` con el certificado `certs/ca.pem`. Sin eso, Prisma acepta cualquier certificado.
- ✅ **Protección de la base compartida:**
  - `scripts/reset.ts`, el botón "Vaciar Sistema", `seed_maku.ts` y `db:local` solo corren contra una base local.
  - El seed pide las contraseñas demo del `.env` en una base remota y lo revisa antes de escribir nada.
- ✅ **Comandos nuevos:**
  - `npm run db:check`: muestra a qué base apunta, si va cifrada y si faltan migraciones. No escribe nada.
  - `npm run db:local`: crea la carpeta de datos, levanta MySQL solo para la propia PC, aplica migraciones y siembra si está vacía. Se puede repetir.
- ✅ **Probado** en una base aparte (puerto 3311):
  - instalación desde cero (37 s) y segunda corrida sin volver a sembrar;
  - `db:check` local;
  - rechazo de URL remota sin SSL, del reseteo, del seed sin contraseñas y de `db:local` remoto;
  - conexión cifrada con certificado relativo; `strict` rechaza un certificado que no es del servidor.
- ✅ **Base compartida creada y cargada** en TiDB Cloud (`goeats-db`, AWS N. Virginia, límite de gasto $0):
  - las 5 migraciones pasaron sin cambios y `prisma migrate diff` no encuentra diferencias con el esquema;
  - 45 tablas, 71 llaves foráneas, 15 restaurantes, 78 platos y 17 cuentas;
  - las cuentas demo usan contraseñas aleatorias del `.env`; ninguna usa las conocidas del código;
  - backend levantado contra TiDB: el inicio de sesión responde 200 y el catálogo público trae los 15 restaurantes, en unos 2 s por la distancia al servidor.

### v0.7.12 — 2026-11-08 (Testing)
- ✅ **Pruebas automáticas en el repo** (`backend/tests/api/`, con `node:test` y sin dependencias nuevas):
  - **Seguridad:** sesiones, roles, aislamiento entre restaurantes y datos públicos del catálogo.
  - **Dinero:** el precio lo pone el servidor; propina con tope y fuera del total; calificar solo pedidos entregados y propios.
  - **Reservas:** validaciones, privacidad del teléfono y que nadie cancele reservas ajenas.
- ✅ **Cómo correrlas:** `API_URL=http://127.0.0.1:5001 TEST_OWNER_USER=... TEST_OWNER_PASSWORD=... npm run test:api`.
  - Opcionales: `TEST_OTHER_OWNER_USER` y `TEST_OTHER_OWNER_PASSWORD`.
  - Requieren Node 22 o más y solo funcionan contra una base de prueba local; se niegan a correr contra otra máquina salvo con `TEST_ALLOW_REMOTE=1`.
  - Resultado: 15/15.
- ✅ **Corrección en las pruebas:** `configError` vale `false` en lugar de `null`, porque `node:test` toma `skip: null` como prueba omitida.
- ⏳ **Celular real**: pasos en `practicas/2026-11-08/prueba-celular-real.md`. En la red local el GPS del navegador no funciona sin HTTPS.
- ✅ **Recorrido manual en la base local (2026-11-09)**: con las 4 migraciones aplicadas, un pedido a domicilio completo pasó por cliente, cocina, administrador y motorizado. Salieron y se corrigieron 2 errores:
  - **Confirmación del pedido** (`PublicCatalog.tsx`): el total no incluía la propina. Ahora muestra la propina y el "Total a pagar", igual que Mis pedidos.
  - **Calificar el pedido** (`OrderRatingBox.tsx`): si el motorizado calificaba al cliente primero, el cliente ya no podía calificar, porque ambas notas van en el mismo registro. Ahora se toma como calificado solo si tiene estrellas para el local.
  - **Nota del pedido en mesa** (`PublicCatalog.tsx`): un pedido hecho con el QR de la mesa llegaba a cocina con la distancia, "Efectivo/Contraentrega" y la referencia del domicilio. Ahora dice "En Mesa. Pago en caja."
- ✅ **Segundo recorrido (salón):** reserva confirmada con mesa asignada, pedido desde el QR de la mesa, llamado al mesero con espera de 10 min, alta de mesero y cajero desde Ajustes, unir, separar y cambiar de mesa, apertura de caja, bloqueo de cobro mientras la cocina no termina y cobro con descuento y propina.
- ✅ **Corregidos después del segundo recorrido:**
  - **Carrito al iniciar sesión.**
    - El carrito se guarda en `sessionStorage` (`goeats_cart_<slug>`), así que sobrevive al inicio de sesión o al registro.
    - Al cargar el catálogo se quitan los platos que ya no existen y se actualizan los precios.
    - El login vuelve al restaurante (o a la mesa del QR) con `returnTo`. `Auth.tsx` solo acepta rutas `/r/<slug>` o `/r/<slug>/mesa/<n>`, para que nadie use el enlace para mandar al cliente a otro sitio.
    - Al cerrar sesión se borran los carritos guardados, porque en un equipo compartido la siguiente persona no debe ver el carrito anterior.
  - **Cédula en caja.**
    - Nueva ruta `GET /api/orders/:id/billing-customer`, solo para el dueño y el cajero del local que recibió el pedido.
    - Devuelve nombre, cédula o RUC, correo, teléfono y dirección del cliente de la app. A otro local le responde 404 y al cliente 403.
    - En el POS, al abrir el cobro se llena la cédula. Si el cliente aún no está en la lista de clientes del local, el alta de cliente nuevo sale ya llena.
    - `seguridad.test.mjs` prueba estos permisos.
  - **Propina en efectivo en la caja.**
    - La propina cobrada en efectivo ya suma en el efectivo esperado, tanto en la pantalla de caja como en el cierre (`closeCashSession`, campo `cashTips` del resumen).
    - La pantalla avisa que son propinas para los meseros: no son ventas ni van en la factura. Al entregarlas se registran como egreso.
- ⚠️ **Regla de saldo para la demo:** con "Con recarga", ningún motorizado puede conseguir saldo, porque la tarjeta está bloqueada en el servidor y falta la cuenta bancaria para transferencias. En la base local se dejó "Con límite de deuda" desde Configuración de Tarifas hasta que los jefes decidan.

### v0.7.11 — 2026-11-08 (Pedidos de los jefes)
- ✅ **Migración** `20261108120000_bloque10_calificaciones_reservas_mesas`. Agrega:
  - **Restaurant:** `waiterCallEnabled`, `waiterCallWaitMin`, `payBeforeEating` y `reservationsEnabled`.
  - **User:** `lastLat`, `lastLng` y `lastLocationAt`.
  - **Table:** `joinedToId`.
  - **Order:** `tipAmount`, `readyAt` y `dispatchAlertAt`.
  - **OrderItem:** `readyAt`.
  - **DeliveryRate:** `dispatchRadiusKm` (5) y `dispatchWaitMin` (3).
  - **Modelos nuevos:** `OrderRating` y `Reservation`. El teléfono de la reserva se guarda cifrado con `encryptSecret`.
  - Cada quien debe aplicarla en su base.
- ✅ **Pago Plus del motorizado**: `getDeliveryPayout` e `isPlusDelivery` en `delivery.controller.ts` hacen la cuenta en un solo lugar.
  - Plus usa la distancia real, ya no 2,5 km fijos.
  - En efectivo descuenta la comisión retenida.
  - En línea devuelve lo pagado en el local.
- ✅ **Cupones**: se quitan los códigos de ejemplo HOLA30 y LOJALOVE de `LandingExperience.tsx`. La página muestra las promociones reales de los locales y la oferta Plus.
- ✅ **Calificaciones** (`modules/ratings`):
  - El cliente califica un pedido entregado: local, motorizado y comentario. Solo una vez; de 1 a 5 estrellas; comentario de hasta 500 caracteres sin caracteres de control.
  - El motorizado califica al cliente, y el cliente no ve esa nota.
  - El promedio se muestra en el catálogo, la lista pública, Mis pedidos, el panel del motorizado, la lista de motorizados del administrador y Reportes.
  - Componentes: `Stars.tsx`, `OrderRatingBox.tsx`, `RateCustomerModal.tsx` y `RestaurantRatings.tsx`.
- ✅ **Propina**:
  - **Domicilio:** montos fijos en el catálogo; se guarda en `tipAmount`. En línea se acredita a la billetera del motorizado; en efectivo la cobra él.
  - **Caja:** campo en el cobro del POS (`tip` en `POST /api/sales`, máximo $100). No entra en la venta ni en la factura.
  - Propinas por mesero en Reportes.
- ✅ **Mesas**: `POST /api/tables/:id/join` (desde el 23/12/2026 es `POST /api/tables/join`) y `/:id/separate`, y `changeTable` reescrito.
  - `utils/tables.ts` con `releaseTable` y `resolveOrderTable`: un pedido por QR a una mesa unida va a la principal.
  - En `TablesPage.tsx` (`TableGroupActions.tsx`) el mesero y la caja pueden unir, separar y cambiar de mesa.
- ✅ **Reservas** (`modules/reservations`):
  - El cliente reserva desde el catálogo (`ReserveTable.tsx`), con al menos 30 minutos de anticipación y hasta 60 días, de 1 a 30 personas y un máximo de 3 abiertas por local. Las ve y cancela en "Mis reservas".
  - El local las gestiona en `/reservations`, con el aviso `reservation-updated` por socket.
- ✅ **Cocina**: `GET /api/kitchen/history?hours=` (máximo 72 h) y pestaña Historial (`KitchenHistory.tsx`) con los minutos de cada plato y el promedio.
- ✅ **Llamar al mesero**: cada local lo activa o desactiva y fija la espera entre llamados, de 0 a 30 min. Si se repite antes, responde 429 con el tiempo que falta. Pedir la cuenta espera 2 min como máximo.
- ✅ **Motorizado cercano** (`delivery/dispatch.ts`):
  - Mientras dura la espera, el pedido listo solo lo ven los motorizados dentro del radio; después lo ven todos.
  - Si nadie lo toma, el vigilante (cada 30 s) avisa al administrador por el socket `dispatch-alert` (sala `admins`).
  - La pantalla del motorizado envía su ubicación cada 60 s, aunque no tenga pedido, y muestra la distancia, "Pedido cercano" y la propina.
  - El administrador configura el radio y la espera en la tarifa, y ve los pedidos listos sin motorizado (`UnassignedDeliveries.tsx`, `GET /api/delivery/unassigned`).
- ✅ **Pagar antes de comer** (`payBeforeEating`): el pedido de mesa queda pendiente y pasa a cocina al cobrarlo, sin liberar la mesa. El catálogo lo avisa en la mesa.
- ✅ **Errores encontrados y corregidos**:
  - Una actualización parcial del restaurante borraba `mapLatitude` y `mapLongitude`.
  - Los reportes de "hoy" dejaban fuera ventas por la zona horaria; ahora `getReportRange` usa días de Ecuador (UTC-5).
  - `POST /delivery/location` aceptaba coordenadas fuera de rango.
  - `RouteMap.tsx`: si el mapa se cerraba mientras se acercaba a la ruta, Leaflet fallaba (`_leaflet_pos`). Ese `fitBounds` ya no usa animación.
  - El seed tenía contraseñas fijas. Ahora lee `SEED_ADMIN_PASSWORD`, `SEED_DRIVER_PASSWORD` y `SEED_OWNER_PASSWORD`; en producción son obligatorias.
- ✅ **POS**: el descuento tiene `id="pos-discount"` y su etiqueta asociada, para no confundirlo con la propina.
- ✅ **Pruebas**:
  - API del bloque 10: 129/129.
  - Navegador y celular del bloque 10: 44/44.
  - Regresión completa (servidor, navegador, celular y pedido completo), bloques 0 a 10: 24/24 grupos sin fallas.
  - `backend/tests/api/` (`npm run test:api`): pruebas automáticas del repo. Seguridad, dinero y reservas.
  - Informe en `practicas/2026-11-08/`.
- ⚠️ **Por decidir con los jefes**: valores finales de radio y espera, si la espera del mesero de 10 a 20 min es entre llamados (así quedó), IVA, regla de saldo y billetera del cliente.

### v0.7.10 — 2026-11-07 (Prueba completa)
- ✅ **Prueba de punta a punta de los bloques 0 a 8**: API 640/640, navegador 147/147, pedido completo 14/14, rutas por rol 114 pantallas y responsividad 147 pantallas (Android 360, iPhone 390, tablet 768). Cada grupo arranca con datos limpios. Informe en `practicas/2026-11-07/prueba-completa.md`.
- ✅ **Celular**: `Reports.tsx` (filtro de fechas que baja de línea; clase `reports-grid`, una columna en 900 px o menos), `TablesPage.tsx` (encabezado y pestañas del salón), `Settings.tsx` (encabezados de salones; tablas de personal, cajas e inventario con `mobile-cards`), `Orders.tsx` (pestañas con `scrollable-tabs`), `.customer-dashboard-tabs` que baja de línea.
- ✅ **Tablas como tarjetas en todas las páginas**: nuevo `components/MobileTableLabels.tsx`, montado en `AppLayout`, pone `data-label` a las celdas de `table.mobile-cards` (reemplaza el efecto que había en `SuperAdmin.tsx`; ignora celdas con `colSpan`).
- ✅ **Tamaño táctil**: en `index.css`, con `(max-width: 1024px) and (pointer: coarse)`, botones, `select` y `.glow-btn` de al menos 40 px. Campos con `max-width: 100%` en celular. Etiquetas de mapas a 12 px.
- ✅ **Plus**: `PlusPromo.tsx` pide `/saas/plans` solo con sesión (antes dejaba un 401 en la consola).
- ⚠️ **Observado**: en una vuelta el backend de prueba dejó de responder a mitad del recorrido; no se repitió.

### v0.7.9 — 2026-11-07 (Demo presentable)
- ✅ **A14**: `PUBLIC_RESTAURANT` en `restaurants.controller.ts`: lista pública, catálogo, pedido público y llamar al mesero exigen `isActive` y estado `APPROVED` o `ACTIVE`. Aprobar activa al dueño aunque no tenga correo.
- ✅ **A15**: `utils/api.ts` ya no devuelve restaurantes ni sesiones inventadas sin servidor; lanza `OFFLINE_MESSAGE`. Los errores 502 a 504 del proxy también.
- ✅ **Cuentas bancarias**: `PublicCatalog.tsx` ofrece transferencia solo con `bankAccountsJson` del local. Nuevo `components/PlatformBankInfo.tsx`, que lee `VITE_PLATFORM_BANK_*`, para recargas, billetera y Plus.
- ✅ **A16 y M4**: Sandbox y "Vaciar Sistema" solo con `import.meta.env.DEV`. Tablas del admin con clase `mobile-cards` (tarjetas en celular).
- ✅ **M3**: aviso de notificaciones en `#layout-notices` (`App.tsx`), dentro del flujo y no flotante; cierre recordado en `localStorage` (`goeats_push_notice_closed`).
- ✅ **M18 y M19**: `public/manifest.webmanifest`, íconos en `public/icons/` y viewport sin bloqueo de zoom.
- ✅ **B8**: seeds y `Aggregator.tsx` con locales inventados (`pollo-dorado`, `brasa-burger`, `la-granja`, `burger-costena`, `la-nonna`) y logos nuevos.
- ✅ **Blanco y negro**: `--accent-primary` #111111; los tonos verdes fijos pasan a negro translúcido. Letra mínima de 12 px y campos de 16 px en celular. Menú del dueño y pestañas adaptados al celular.
- ⚠️ **Pendiente**: cuenta bancaria real de GoEats e ícono definitivo.

### v0.7.8 — 2026-11-07 (Restaurante)
- ✅ **A17**: `DELETE /auth/account` y `/auth/profile` responden 409 si el dueño es el único activo de su local.
- ✅ **A20**: `Restaurant.taxRate` (0, 5, 12 o 15; 15 por defecto), editable en Ajustes. `sales.controller.ts` lo usa con todos los platos y la venta guarda su tasa.
- ✅ **Mesero**: `POST /orders/:id/attend` (solo MOZO) toma un pedido sin mesero; editar o cambiar el estado también lo asigna si estaba vacío.
- ✅ **Cocinero**: `OrderItem.preparedById`, puesto al pasar un plato a preparación o listo, o al marcar todo el pedido listo. `GET /reports/waiters` devuelve también `cooks`. Componente `OrderStaffLine`.
- ✅ **Personal**: `DELETE /auth/staff/:id` desactiva a quien tiene historial y elimina a quien no.
- ✅ **Promociones**: `MenuItemVariant.promoPrice` y `promoEndsAt`, validados en `utils/promotions.ts`. El catálogo público y `/menu/categories` (POS) devuelven el precio vigente y `regularPrice`; el editor (`?includeHidden=true`) ve los campos crudos. Los pedidos se cobran con `getEffectivePrice`.
- ⚠️ **Migración**: `20261107230000_restaurante_iva_promos_personal`, aplicada solo en la copia de prueba.
- ⚠️ **Por confirmar**: tasa de IVA.

### v0.7.7 — 2026-11-07 (Motorizado)
- ✅ **Regla de saldo**: `DeliveryRate.balanceRule` es `PREPAID` (recarga) o `DEBT_LIMIT` (negativo hasta `maxDebtLimit`). La aplica `deliveryWallet.ts` al tomar, y `/delivery/wallet` devuelve `canTakeOrders`.
- ✅ **Traslado**: `Order.pickedUpAt` y `POST /delivery/start/:id`.
- ✅ **Pasar y cancelar**: `POST /delivery/pass/:id` y `/delivery/cancel/:id`, antes de retirar y con motivo. Devuelven la comisión.
- ✅ **Entregas con problema**: `POST /delivery/complete/:id` con `withoutPin` y motivo; `POST /delivery/no-show/:id` después de retirar, sin mover dinero.
- ✅ **Incidencias**: modelo `DeliveryIncident`; `GET /delivery/incidents` y `POST /delivery/incidents/:id/review` para el administrador. Pantallas `DriverOrderActions` y `DeliveryIncidentsPanel`.
- ✅ **Devolución de comisión**: `refundTakeCommission` devuelve lo cobrado menos lo ya devuelto, también al cancelar desde el local.
- ⚠️ **Migración**: `20261107200000_motorizado_incidencias`, aplicada solo en la copia de prueba.
- ⚠️ **Por confirmar**: regla de saldo y tiempo de espera cuando el cliente no sale.

### v0.7.6 — 2026-11-07 (Cliente)
- ✅ **Código de entrega**: se ve en Mis pedidos, en el seguimiento y al recargar el catálogo.
- ✅ **Registro**: `/login` ofrece "Registrarse" al cliente. Acepta cédula o RUC (`isValidRuc`, `getSameIdentityValues` en `utils/validation.ts`) y una persona tiene una sola cuenta.
- ✅ **Sesión vencida**: `apiRequest` avisa con `goeats:session-expired` y `AuthContext` lleva al login. La sesión se lee antes del primer dibujo.
- ✅ **Platos**: `MenuItem.isActive` oculta un plato del catálogo y la caja. Los platos con pedidos no se borran y `OrderItem` usa `onDelete: Restrict`.
- ✅ **Direcciones**: modelo `CustomerAddress` y rutas `/api/orders/customer/addresses`. La principal se copia a los campos de entrega del usuario. Pantallas `SavedAddresses`, `CustomerLocationSetup?new=1` y selector en `PublicCatalog`.
- ✅ **Datos**: Mis pedidos ya no envía ganancias del motorizado ni comisiones. `errorHandler` responde 409 a datos repetidos.
- ⚠️ **Migración**: `20261107120000_direcciones_y_platos_ocultos`, aplicada solo en la copia de prueba.
- ⚠️ **Por confirmar**: si una misma cédula puede tener cuenta de cliente y de motorizado.

### v0.7.5 — 2026-11-07 (Pedido Correcto y Caja que Cobra)
- ✅ **Estados**: `backend/src/utils/orderRules.ts` define los cambios permitidos, quién verifica pagos y cuándo se cobra o se cancela.
- ✅ **Cobro**: `emitSale` funciona sin emisor, calcula el monto en el servidor y no repite ventas ni números. La factura electrónica sigue necesitando emisor.
- ✅ **Caja**: el cierre y la pantalla cuentan solo efectivo, con descuentos aplicados una vez.
- ✅ **Motorizado**: solo ve pedidos `READY`. Tomar y entregar son atómicos, y solo se toman domicilios.
- ✅ **Cancelación**: devuelve la comisión del motorizado (`COMMISSION_REFUND`) y marca `REFUND_PENDING` si el pedido estaba pagado.
- ✅ **PIN**: `hideDeliveryPin` lo retira de las respuestas y eventos al personal y al motorizado.
- ✅ **Edición**: valida cantidades, bloquea pedidos cerrados y conserva el avance de los platos sin cambios.
- ✅ **Pantallas**: `POS` usa los comprobantes de la base y avisa si la factura no se emitió. `Orders` agrega "Marcar entregado" y "Reembolso pendiente". `RouteMap` ignora rutas que llegan tarde.
- ⚠️ **Reglas por confirmar**: mesa solo se cobra cuando cocina terminó, domicilios fuera de caja y pedidos cobrados sin cancelación.
- ⚠️ **Falta**: pantalla de datos de facturación, inventario de pedidos pagados en línea y devolución real de dinero.

### v0.7.4 — 2026-11-06 (Protección de Cuentas y Datos)
- ✅ **Mapa**: `backend/src/utils/maps.ts` solo guarda enlaces o iframes de Google Maps. `PublicCatalog` ya no usa `dangerouslySetInnerHTML`.
- ✅ **Límite de intentos**: `backend/src/utils/rateLimit.ts` cubre login, PIN de entrega, registros, ingreso social, tickets, pedidos públicos, llamadas al mesero y búsqueda de mapas.
- ✅ **Sesiones**: `getSessionUser` en `middlewares/auth.ts` revisa la cuenta en cada petición y en cada conexión de tiempo real.
- ✅ **Registros**: `validation.ts` valida clave, cédula, correo, teléfono y usuario.
- ✅ **Cifrado**: `backend/src/utils/secrets.ts` guarda `payphoneToken` con AES-256-GCM usando `DATA_ENCRYPTION_KEY`. La firma del SRI se descifra al usarla si llega cifrada.
- ✅ **Fugas**: `hideRestaurantSecrets` retira token y firma de las respuestas. Cambiar el estado de un pedido ya no envía el hash de la clave del cliente.
- ✅ **Soporte**: 5 tickets por hora, campos validados y texto escapado.
- ✅ **Pantallas**: `frontend/src/utils/html.ts` escapa datos en comandas y mapas. Los accesos rápidos solo aparecen en desarrollo.
- ✅ **Servidor**: cabeceras de seguridad, cuerpos pequeños en rutas públicas y errores 500 sin detalles.
- ⚠️ **Variables nuevas**: `DATA_ENCRYPTION_KEY`, obligatoria en producción, y `TRUST_PROXY` al publicar detrás de un proxy.
- ⚠️ **Por definir**: cifrar la cédula, cerrar sesiones al cambiar la clave, CSP y registro de extranjeros.

### v0.7.3 — 2026-11-06 (Dinero Validado en el Servidor)
- ✅ **Envío**: `createPublicOrder` calcula el costo con `backend/src/utils/shipping.ts`. La web usa la misma fórmula en `frontend/src/utils/shipping.ts`, y el catálogo público entrega `deliveryRate`.
- ✅ **Tarjeta**: solo con `ALLOW_SIMULATED_PAYMENTS=true` y siempre como simulación.
- ✅ **Plus**: `toggle-plus` solo cancela; activarlo exige comprar un plan.
- ✅ **Recargas**: `/saas/purchase` toma el monto de `SaaSPlan`, valida rol y tipo, y la aprobación no acredita dos veces.
- ✅ **Validaciones**: `backend/src/utils/validation.ts` se usa en precios, caja, tarifas, recargas, planes y compras. El pedido público valida tipo, pago, dirección, teléfono, coordenadas y cantidad.
- ⚠️ **Por definir**: la distancia es en línea recta, y sin ubicación se cobran 2,5 km.

### v0.7.2 — 2026-11-06 (Bloque 1 de Seguridad)
- ✅ **Claves fuera del código**: se quitaron la contraseña SMTP y las claves JWT por defecto. `JWT_SECRET` es obligatorio y en producción debe tener al menos 32 caracteres.
- ✅ **Configuración de correo**: ya no reemplaza `JWT_SECRET` ni `DATABASE_URL` del `.env`.
- ✅ **Tiempo real con sesión**: la lógica está en `backend/src/config/socket.ts`. Socket.io exige token, el servidor asigna la sala del restaurante y `join-order` valida quién puede entrar. Se quitaron los envíos a todos los conectados.
- ✅ **Ubicación del motorizado**: solo el motorizado asignado puede actualizarla.
- ✅ **`/reset-database`**: solo `SUPER_ADMIN`, con `ALLOW_DATABASE_RESET=true` y confirmación VACIAR.
- ✅ **Catálogo público**: no entrega `payphoneToken`. `wifiPassword` solo sale con un `tableId` válido del restaurante.
- ⚠️ **Pendiente**: cambiar la contraseña SMTP en el proveedor, porque sigue en el historial de Git. Las cuentas bancarias siguen visibles en el catálogo para pagos por transferencia.

### v0.7.1 — 2026-11-06 (Aislamiento entre Restaurantes)
- ✅ **Restaurante desde el token**: `tenantMiddleware` usa siempre el `restaurantId` del token. Si `x-restaurant-id` dice otro, responde 403. Solo `SUPER_ADMIN` puede elegir restaurante con esa cabecera.
- ✅ **Clientes y motorizados**: ya no entran a las rutas de restaurante.
- ✅ **Roles en rutas de lectura**: pedidos, caja, ventas, clientes, inventario, menú, reportes, compras y mesas. Mozo: pedidos, cajas, sesión activa, clientes, menú y mesas. Cocina: sus rutas de `/kitchen`.
- ✅ **Prueba en copia aislada**: 148 de 148 comprobaciones por API, pedido completo por pantalla y 114 rutas en web y celular emulado, sin errores 500.
- ✅ **Plan de tres semanas**: agregado a `docs/PLAN_EQUIPO_MVP.md`, con prototipo e idea de negocio el 20 de noviembre y MVP con testing el 27.
- ⚠️ **Sigue pendiente**: Socket.io sin login y `/reset-database`.

### v0.7.0 — 2026-11-06 (Orden del Proyecto, Plan del Equipo y Migración Única)
- ✅ **Orden del proyecto**: el sistema PHP pasó a `legacy/sistema-php/`, la documentación suelta a `docs/`, los scripts a `backend/scripts/` y los seeds y SQL a `backend/prisma/seeds/` y `backend/prisma/sql/`. No se borró ningún archivo.
- ✅ **Plan del equipo**: se creó `docs/PLAN_EQUIPO_MVP.md` con fases, reglas de trabajo, supuestos y dudas para los jefes.
- ✅ **Migración única (local, sin subir)**: se creó `20261106120000_estructura_unica`, que crea 40 tablas y coincide con `schema.prisma`. Las 4 migraciones anteriores están en `backend/prisma/migraciones_anteriores/`.
- ✅ **Prueba local**: migración, datos de prueba, backend y web iniciados correctamente en la PC de Deyvi.
- ⚠️ **Pendientes detectados**:
  - `/reset-database` permite entrar a un dueño y borra tablas sin filtrar por restaurante.
  - `backend/src/services/email.ts` contiene credenciales SMTP escritas en el código como valor por defecto.
  - La migración anterior `20260712163449_init` usaba tablas en minúsculas y podría fallar en Linux; falta comprobarlo.
  - Los datos de prueba no crean cliente, mesero, cocina ni caja, e incluyen marcas reales.
  - Una ruta inexistente regresa al inicio, sin página 404.
  - La web genera un archivo JavaScript de 1,5 MB, que puede tardar en cargar en celulares.
- ✅ **Test end to end en web y celular emulado**: realizado en una copia aislada, sin cambiar código. El pedido a domicilio completo funciona.
- ⚠️ **Errores críticos del test** (pendientes de corregir):
  - La caja no puede cobrar: nada crea el `Issuer` de facturación.
  - `x-restaurant-id` manda sobre el token, y clientes y motorizados pueden leer datos de restaurantes. Corregido en v0.7.1.
  - Socket.io entrega pedidos y PIN sin login.
  - `mapIframe` permite ejecutar código en el navegador de los visitantes.
  - El envío, la tarjeta, Plus y las recargas no se validan en el servidor.
  - Credenciales SMTP y clave JWT por defecto en el código, también en `backend/src/config/env.ts`.
  - La regla de saldo negativo hasta -$50 no se cumple, porque tomar un pedido exige $0.50.

---

### v0.6.0 — 2026-08-31 (Lógica Financiera de Repartidores, Sistema Antifraude y Documentación Modular)
- ✅ **Lógica Financiera y Antifraude para Motorizados (Modelo Zaymi)**:
  - **Pagar Proveedor con Descuento**: El motorizado paga en el mostrador del restaurante el precio de la carta menos la comisión acordada con el restaurante (`deliveryCommissionPercentage`), evitando la necesidad de cobros posteriores al local.
  - **Cobrar al Cliente Total**: El motorizado cobra el 100% de la comida + flete en efectivo.
  - **Cálculo de Deuda y Antifraude**: La comisión de la empresa retenida en el bolsillo del motorizado se carga como deuda al balance de su billetera.
  - **Límite de Deuda de $50.00 (`maxDebtLimit`)**: Si el motorizado acumula una deuda de $-\$50.00$ o superior, el sistema pausa automáticamente la recepción de nuevos pedidos en efectivo.
  - **Cruce Automático de Cuentas**: Los pedidos pagados en línea (tarjeta/transferencia) acreditan el reembolso del plato y el flete directamente a favor en la billetera, amortizando automáticamente cualquier deuda previa.
  - **Cortes de 5 Horas y Liquidaciones de 1-Clic**: Endpoint administrativo `/delivery/settle` y botón en `SuperAdmin.tsx` para liquidar con un solo clic los saldos positivos a favor de los motorizados tras verificar transferencias bancarias.
- ✅ **Interfaz Zaymi en Delivery Dashboard (`DeliveryDashboard.tsx`)**:
  - Tarjetas de pedido con panel de desglose: **"💵 Pagar proveedor: $X.XX"**, **"🧾 Cobrar cliente: $X.XX"**, y **"💰 Total que ganará por esta orden: $X.XX"**.
  - Indicador de estado de cuenta ("ACTIVO" vs "⚠️ CUENTA PAUSADA POR DEUDA") y barra de deuda máxima.
- ✅ **Creación de Arquitectura de Documentación Modular (`docs/`)**:
  - `docs/README.md`: Índice maestro y mapa del repositorio para navegación inmediata.
  - `docs/repartidores/01_logica_financiera.md`: Fórmulas matemáticas y antifraude.
  - `docs/repartidores/02_flujo_operativo.md`: Flujo y estados de la pantalla de pedidos.
  - `docs/repartidores/03_liquidacion_cortes.md`: Políticas de cortes de 5h y pagos.
  - `docs/arquitectura/mapa_backend.md`: Rutas directas a controladores y Prisma schema.
  - `docs/arquitectura/mapa_frontend.md`: Rutas directas a componentes y vistas React.
  - `docs/arquitectura/mapa_mobile.md`: Rutas a la app Flutter (`goeats_customer_app`).
- ✅ **Módulo de Pedidos Públicos**: Implementado el endpoint de creación de pedidos públicos (`createPublicOrder`) que permite pedidos de Delivery y Dine-in (QR) anónimos directamente desde el celular si el restaurante tiene habilitado el autoservicio QR (`qrOrderingEnabled`).
- ✅ **Frontend React + Vite**: Construcción completa de la interfaz en React + TypeScript y CSS premium:
  - **Auth**: Pantalla de Login y registro SaaS de restaurante con generación automática del tenant.
  - **POS**: Panel táctil e interactivo de punto de venta (grilla de mesas con estado ocupado/libre, selector de categorías, carro de compras con personalización por plato y modal de facturación SRI).
  - **Kitchen KDS**: Monitor de cocina agrupado por pedidos con soporte WebSockets para actualizaciones automáticas y sonidos de alerta.
  - **Caja**: Gestión de aperturas, cierres de sesión de caja, saldo estimado por sistema y registro de ingresos/egresos.
  - **Menú**: CRUD completo de categorías, productos, variantes y edición interactiva de recetas (insumos por presentación).
  - **Reportes**: Tablero de control con KPI cards, gráfico comparativo de ventas semanales vs metas diarias (Recharts), y reportes de personal.
  - **Web Pública**: Catálogo digital público con validación QR y listado de restaurantes activos (agregador).

### v0.4.0 — 2026-06-16 (Fase 3 del Backend Completada)
- ✅ **Caja y Control Financiero**: Implementado el CRUD de cajas físicas, aperturas y cierres de sesión de caja, control de egresos/gastos y de ingresos administrativos adicionales.
- ✅ **Ventas y SRI**: Desarrollada la lógica de emisión de ventas con cálculo de impuestos en Ecuador (subtotal 0, subtotal 12, IVA y descuentos), integración automática con firma electrónica XAdES-BES, SOAP SRI, y generación de PDF RIDE con envío nodemailer.
- ✅ **Módulo de Clientes**: CRUD para gestionar clientes fiscales y de POS.
- ✅ **Módulo de Inventario**: Gestión de stock y Kardex, con descuento de insumos automatizado por receta al realizar ventas.
- ✅ **Compras y Créditos**: CRUD de proveedores, compras al contado y a crédito con abonos de cuotas e inyección automática en caja chica.
- ✅ **Reportes y Tableros**: Panel administrativo del Dashboard con ventas semanales comparadas con metas por día, indicators de rendimiento, y reportes de productos/mozos.

### v0.3.0 — 2026-06-16 (Fase 1 y 2 del Backend Completadas)
- ✅ **Base de Datos limpia**: Inicializada base de datos MySQL 8.4 limpia local en puerto 3309.
- ✅ **Esquema Prisma Relacional**: Diseñado `schema.prisma` integrando facturación SRI y operaciones multi-tenant.
- ✅ **Servidor Express + WebSockets**: Configurado Express y Socket.io con middlewares de seguridad (`auth`, `tenant`, `rbac`).
- ✅ **Módulos Core del Backend**:
  - **Auth**: Registro de dueños, staff y login con hashing bcrypt y tokens JWT.
  - **Restaurantes**: CRUD administrativo y catalogación pública (agregador).
  - **Mesas y Salones**: CRUD de salones y mesas con soporte para códigos QR de mesa.
  - **Menú**: CRUD de categorías, productos, presentaciones (variantes de precio) e ingredientes (recetas).
  - **Pedidos**: Lógica unificada para Dine-in, Takeout y Delivery con WebSockets en tiempo real.
  - **Cocina**: Kitchen Display System para despachar items por áreas de producción (Cocina/Bar).
- ✅ **Seeding**: Script para poblar unidades de medida, tipos de documentos de Ecuador y SuperAdmin.
- ✅ **Integración SRI**: Copiados módulos SRI de facturación al proyecto backend.

### v0.2.0 — 2026-06-16 (Sistema PHP Encontrado y Analizado)
- ✅ **CORRECCIÓN**: Se descubrió sistema PHP completo en `LIMPIO/SIN_IMPRESION/` y `LIMPIO/CON_IMPRESION/`
- ✅ Análisis de base de datos MySQL: 45 tablas, 22 vistas, 35 stored procedures
- ✅ Análisis del panel admin PHP (MVC): 12 módulos completos
- ✅ Análisis de la web pública PHP: pedidos online + QR para mesas
- ✅ Identificación de versiones CON/SIN impresión térmica
- ✅ Documentación de credenciales y accesos
- ✅ Actualización completa del documento con sistema real

### v0.1.0 — 2026-06-15 (Planificación Inicial)
- ⚠️ Error: Se reportó directorio vacío (los archivos estaban en subcarpeta `LIMPIO/`)
- ✅ Análisis de sistema FACTURACION SRI (base de código a reutilizar)
- ✅ Análisis del sistema COMERCIO (patrones RBAC, pedidos, pagos)
- ✅ Definición de arquitectura multi-restaurante SaaS

---

> **Nota**: Este documento debe ser actualizado cada vez que se implemente una nueva funcionalidad, se corrija un bug, o se modifique la arquitectura del sistema.

### sugerencias
- En la pagian de cliente los filtros de mis pedidos y mi perfil al mmomento de cambiarse no muestran lo correspondiente
- datos incorrectos en lo que es la parte de iniciar sesion en restaurante
- falta de diseño para los mensajes de confirmacion 
- falta alerta de que es obligatorio que se escriba el motivo de rechazo del restaurant
- falta actualizacion automaticamente de las acciones que se hacen en super admin
- al momento de querer editar que se envie a la parte de donde se esta editando para que le sea mas facil al usuario 
- revisar el envio de correos por parte del admin
- iconos un poco mas realistas
- diseñar un pequeño icono correspondiente a la app
- agregar un limite de caracteres al campo de usuario
- agregar un filtro para que la contraseña sea segura
- restriccion de caracteres en los campos

## Pedido por pasos y ubicaciones guardadas (22/12/2026)

- **La página del restaurante** solo muestra la carta y un resumen corto (en celular, la barra "Ver mi pedido"). El pedido se completa en pantallas aparte, dentro de `PublicCatalog.tsx`, con la dirección `?paso=`:
  1. `pedido`: platos, cantidades, ingredientes que se quitan, notas y observaciones.
  2. `entrega`: a domicilio o retirar, ubicación, nombre y teléfono. Aquí se pide entrar con la cuenta; después se vuelve a este paso.
  3. `pago`: efectivo, transferencia (con comprobante) o tarjeta (apagada).
  4. `revisar`: resumen con "Cambiar" en cada parte y "Confirmar pedido".
- En la mesa (QR) y al sumar platos a un pedido ya hecho solo hay dos pasos: `pedido` y `revisar`.
- No se puede saltar a un paso sin completar los anteriores (`utils/checkoutSteps.ts`). El botón "atrás" del celular regresa un paso, y a la carta en el mismo lugar.
- **Ubicaciones guardadas:** máximo 5 por cliente (`MAX_ADDRESSES` en `addresses.controller.ts` y `MAX_SAVED_ADDRESSES` en `utils/addresses.ts`, siempre iguales). Se agregan, cambian y borran en el paso de entrega (`components/checkout/AddressPicker.tsx`); en el perfil se agregan, se borran y se elige la principal.
- Con 5 guardadas todavía se puede usar otra ubicación solo para ese pedido. Quien ya tenía más de 5 las conserva, pero no puede agregar otra hasta bajar del máximo.
- Prueba: `backend/tests/api/ubicaciones.test.mjs`.

## Opciones de los platos y carrito ampliado (22/12/2026)

- **En Menú**, cada plato tiene "Lo que el cliente elige": hasta 8 grupos (Ingredientes, Tipo de fréjol, Bebida u otro) con hasta 20 opciones. Cada grupo es obligatorio o no, tiene un máximo y puede valer solo para algunas porciones (la bebida solo en el combo). Una opción puede sumar un precio. Se pueden copiar las opciones de otro plato.
- **Dónde se guarda:** los grupos en `MenuItemVariant.options` (`groups`); lo elegido en `OrderItem.choices` (migración `20261223120000_opciones_del_plato`). Los pedidos anteriores quedan vacíos.
- **El servidor manda** (`backend/src/utils/dishOptions.ts`): revisa obligatorios, máximos y nombres, y pone el precio; el que envía el navegador se ignora. Un plato que ya está en la cuenta conserva lo elegido y su extra aunque la carta cambie.
- **El cliente y la caja o el mesero** eligen en la misma ventana (`DishOptionsDialog.tsx`). En caja también se elige la porción cuando el plato tiene varias.
- Lo elegido se ve en carrito, resumen, cocina, comanda, mesas, pedidos, seguimiento y motorizado. "Pedir de nuevo" lo conserva; si falta algo obligatorio, el carrito lo pide.
- Lo elegido no descuenta inventario propio: la receta sigue siendo la de la porción.
- **Carrito junto a la carta:** una fila por plato, crece hasta el alto de la pantalla y acompaña al bajar. Se quitó el recuadro "Hecho al momento".
- Pruebas: `backend/tests/unit/dishChoices.test.ts` y `backend/tests/api/opciones.test.mjs`.

## QR de la mesa: pedir o solo ver el menú (23/12/2026)

- **El dueño decide** en Mesas > "Códigos QR de Mesas" (se guarda al tocar) o en Ajustes > Datos generales: el cliente puede "Ver el menú y pedir" o "Solo ver el menú" (`Restaurant.qrOrderingEnabled`). La caja lo ve, pero no lo cambia.
- **Solo menú:** la carta muestra precios y opciones sin botones de agregar ni carrito. Llamar al mesero y pedir la cuenta quedan fijos abajo en el celular. El servidor rechaza un pedido de mesa con 409 y código `QR_ORDERING_OFF`; si el menú ya estaba abierto, la página cambia sola a este modo.
- **En la mesa** (`TableService.tsx`): mesa, mesero, cuenta con precios, estado de cada plato y total, y Wi-Fi con "Copiar clave". No se muestran el botón de volver, el mapa ni Plus. El nombre queda guardado en el celular para el siguiente pedido.
- **Seguimiento:** un corte de señal ya no borra el pedido de la pantalla. Los límites de pedidos, llamados y consultas se cuentan por mesa o por pedido, porque todo el salón sale con la misma dirección del Wi-Fi.
- **Código de una mesa borrada, viejo o sin clave:** pide escanear de nuevo y deja solo el menú.
- **Tarjeta** (`utils/tableCard.ts`): la misma imagen se ve, se descarga y se imprime (cuatro por hoja A4). Lleva el QR del menú y, aparte, el QR del Wi-Fi. Su texto sirve en los dos modos.
- **Clave secreta del QR** (`TableQrKey`, `utils/tableQrKey.ts`, migración `20261223180000_clave_qr_mesa`): el enlace lleva `&k=`. Sin la clave correcta el servidor responde 403 (`TABLE_KEY`) al pedir, llamar al mesero o pedir la cuenta, y no entrega la clave del Wi-Fi; la página queda como menú. Las claves se crean al abrir los códigos QR y no cambian solas. **Los códigos impresos antes del 23/12/2026 deben imprimirse de nuevo.**
- El celular guarda la clave 8 horas y la quita de la dirección (`utils/tableKey.ts`). El dueño puede cambiar el código de una mesa; el anterior deja de servir.
- **Límite conocido:** quien tenga una foto del código impreso puede usarlo desde fuera hasta que el dueño lo cambie.
- Pruebas: `backend/tests/api/mesa.test.mjs`.

## Mesas unidas para un grupo (23/12/2026)

- **Unir al llegar:** botón "Unir mesas" en Mesas y en la pantalla del pedido (`JoinTablesDialog.tsx`), para mesero y caja. Se marcan todas y se unen de una vez con `POST /api/tables/join {tableIds, bills?}` (`tableGroups.controller.ts`). El mesero pasa directo al pedido.
- **Una sola cuenta:** la mesa principal guarda el pedido (`Table.joinedToId`). Tocar cualquiera abre la misma cuenta, y el servidor no deja abrir otra desde el grupo: responde 409 `TABLE_HAS_BILL` y la pantalla suma los platos a la que ya existe.
- **Nombre del grupo:** "Mesas 4 + 5 + 6" en mesas, pedido, cocina, comanda y avisos (`utils/tableName.ts` y `backend/src/utils/tables.ts`).
- **Plato por mesa:** `OrderItem.forTable`. Es opcional; vacío es para todo el grupo. Lo que se pide con el QR se marca solo. Cambiar la marca no reinicia el plato en cocina.
- **Si ya hay cuentas:** el servidor responde 409 `BILLS` con las cuentas y la pantalla pregunta. `merge` pasa los platos a una sola; la vacía queda enlazada con `Order.mergedIntoId`, no sale en las listas y el celular que la seguía ve la cuenta junta. `keep` las deja separadas en la misma mesa. Juntar no se puede deshacer.
- **Al cobrar o cancelar la última cuenta** se liberan y separan todas (`releaseTable`). Si nadie pidió, al separar también quedan libres.
- **Límites conocidos:** después de cobrar, el historial muestra solo la mesa principal.
- Migración aditiva `20261223210000_mesas_unidas`. Pruebas: `backend/tests/api/grupo.test.mjs`.

## Cuentas separadas (23/12/2026)

- **Dónde:** botón "Cuentas separadas" en el pedido de una mesa (`SplitBillDialog.tsx`), para caja y dueño. El mesero no cobra.
- **Por platos:** se marcan los platos de esa persona, cuántas unidades paga y, si uno se comparte, entre cuántos. Con mesas unidas, un toque elige los platos de una mesa.
- **Partes iguales:** se indica cuántas personas faltan por pagar. Baja sola después de cada pago; la última paga lo que queda, así la suma es exacta al centavo.
- **Cada pago es una venta propia:** tiene su forma de pago, vuelto, descuento, cliente y factura. `POST /api/sales` recibe `split: {shares}` o `split: {items: [{id, quantity?, among?}]}` y responde `rest` con lo que falta (`modules/sales/splitBill.ts`).
- **Cómo se guarda:** los platos pagados pasan a un pedido propio ya cerrado, enlazado con `Order.splitFromId`. Caja, inventario, reportes y SRI funcionan igual que con cualquier venta. Un plato compartido se divide por cantidad (0.333333), y la factura lleva esa cantidad con 6 decimales.
- **La mesa** sigue ocupada hasta el último pago, que cierra el pedido original.
- **Quien se va antes** puede pagar lo ya listo aunque cocina siga con otros platos. En partes iguales todo debe estar listo.
- **Cobrar antes de preparar:** cada persona paga platos enteros y solo lo pagado pasa a cocina.
- **Límites conocidos:** hasta 30 personas. Un pago hecho no se puede deshacer desde esta ventana.
- Migración aditiva `20261223220000_cuentas_separadas`. Pruebas: `tests/unit/splitBill.test.ts` y el final de `tests/api/cierre.test.mjs`.

## Correcciones de la revisión general (23/12/2026)

- **Límite por día de un plato** (`MenuItemVariant.stockLimit`): ahora se cumple en caja, mesero, QR y pedidos en línea (`backend/src/utils/dailyLimit.ts`). Cuenta lo pedido desde la medianoche de Ecuador; un pedido cancelado devuelve lo suyo y al editar solo cuenta lo que aumenta. Si dos personas piden el último a la vez, solo una lo consigue. La carta y la caja muestran "Agotado por hoy" (`leftToday`). **Los límites que ya estaban escritos empiezan a aplicarse.**
- **Pedidos:** `GET /api/orders?closed=50` trae todo lo abierto, las devoluciones pendientes y los últimos 50 terminados; "Ver pedidos anteriores" suma 50 más, hasta 500. El servidor filtra por estado, tipo y texto (`q`: número o cliente), así que la búsqueda alcanza todo el historial. Las listas ya no llevan la foto del comprobante, solo `hasReceipt`; se pide al abrirla.
- **Sesión:** cocina y motorizado ya no salen por 1 hora sin tocar la pantalla. El límite de 8 horas del servidor sigue para todos.
- **Motorizados:** activar o pausar responde solo `id`, `name` e `isActive`; antes incluía la contraseña cifrada.
- **Textos:** la caja muestra tipo y estado en español (`utils/orderLabels.ts`). El editor del menú ya no dice que el área cambia el IVA.
- **Soporte:** WhatsApp solo aparece si se configura `VITE_SUPPORT_WHATSAPP`. **Payphone** en Ajustes solo aparece con `VITE_CARD_PAYMENTS=true`.
- **Avisos de cocina:** abajo a la izquierda en computador y en una línea sobre la barra superior en celular.
- Pruebas: `backend/tests/api/limite.test.mjs`.

## Administrador rediseñado (23/12/2026)

- **Inicio** (`tab=home`, la primera pantalla): lista lo pendiente con lo más urgente primero (pedidos listos sin motorizado, pagos, restaurantes, motorizados e incidencias). Se actualiza en vivo y cada minuto. Si una parte no carga, lo dice y ofrece reintentar en lugar de mostrar "Todo al día".
- **Menú:** Inicio, Entregas, Restaurantes, Motorizados, Pagos, Clientes, Tarifas de envío, Planes y recargas, Categorías y Correos. "Aprobación de Locales" ahora es el filtro "Por aprobar" de Restaurantes (el enlace `tab=approvals` sigue sirviendo).
- **Entregas** (`tab=deliveries`): pedidos sin motorizado, pedidos en camino e incidencias; antes estaban en Tarifas y en Saldo de Motorizados. En las demás secciones sale un aviso mientras haya pedidos sin motorizado.
- **Botones:** un solo rojo por pantalla. Crear y editar tarifas, planes y categorías se hace en una ventana. Desactivar, suspender y "pide desde la mesa sin mesero" están en "Opciones" de cada restaurante. Desactivar un local y rechazar un pago ahora piden confirmación.
- **Vaciar el sistema:** está al final de Inicio, dentro de "Herramientas de prueba". Sigue apareciendo solo en desarrollo y el servidor solo lo permite con una base local.
- **Motorizado inactivo:** el servidor no guarda si es nuevo o está en pausa. Sin saldo ni calificaciones se muestra "Por aprobar"; en los demás casos, "En pausa".
- Archivos: `pages/SuperAdmin.tsx`, `components/admin/*`, `UnassignedDeliveries.tsx`, `DeliveryIncidentsPanel.tsx` y `styles/admin.css`.

## Ajustes del restaurante rediseñado (23/12/2026)

- **Secciones** (`/settings?tab=`): Mi local (`general`), Ubicación y horario (`ubicacion`), Atención (`atencion`), Cobros (`payments`), Mesas y QR (`tables`), Personal (`personal`), Cajas (`cajas`), Facturación (`facturacion`), Clientes (`clientes`) e Inventario (`inventario`). Los enlaces anteriores siguen sirviendo.
- **Guardar:** en las primeras cuatro secciones aparece una barra "Tienes cambios sin guardar" solo cuando hay algo que guardar, y se mantiene al cambiar de sección. Se envían únicamente los campos cambiados, así dos personas pueden editar cosas distintas sin borrarse. Si los datos del local no cargan, no se puede editar.
- **Cuentas bancarias:** se guardan al momento. Antes se perdían si no se tocaba otro botón.
- **Mapa:** "Estoy aquí" usa solo el GPS del equipo; antes, si fallaba, adivinaba por la conexión a internet y podía quedar lejos del local.
- **Inventario:** la compra se anota en tres pasos. "Desperdicio o conteo" corrige las cantidades. Las fechas de pago ya no salen un día antes y una deuda se marca vencida desde el día siguiente. Pagar una deuda necesita una caja abierta.
- Archivos: `pages/Settings.tsx`, `components/settings/*`, `utils/useLocalSettings.ts`, `useLoad.ts`, `mapsLink.ts`, `dates.ts` y `styles/settings.css`.

## Ubicación del cliente rediseñada (23/12/2026)

- **Pantalla** `/customer/location-setup`, en dos pasos: Mapa y Detalles. Sin parámetros es la primera ubicación (se puede saltar con "Ahora no"); `?new=1` agrega otra y `?edit=ID` cambia una. Siempre guarda en `/orders/customer/addresses`, con el máximo de 5.
- **Un solo mapa** (`components/MapPicker.tsx`) para el cliente, el paso Entrega del pedido y los Ajustes del restaurante. Reemplaza a `LocationPickerMap` y `RestaurantLocationPicker`.
- **"Estoy aquí"** usa solo el GPS del equipo. Si no puede leerlo, lo dice y no inventa un punto.
- **Búsqueda de calles** (`utils/streetSearch.ts`): Photon no acepta `lang=es` y respondía siempre con error; ahora se consulta sin ese dato y primero salen los lugares cercanos. Si no se conoce el nombre de la calle, el campo queda vacío para escribirlo.
- **Mesa:** quien inicia sesión desde el QR de una mesa vuelve a la mesa, sin pedirle dirección.
- **Mis ubicaciones** (perfil): ahora se pueden cambiar, además de borrar y marcar como principal.

## Recuperar la contraseña (23/12/2026)

- **Pantallas:** "¿Olvidaste tu contraseña?" en el ingreso lleva a `/recuperar` (usuario o correo). El enlace del correo abre `/nueva-contrasena#...`.
- **API:** `POST /auth/forgot-password`, `POST /auth/reset-password/check` y `POST /auth/reset-password`.
- **El enlace** vence en 30 minutos y sirve una sola vez. Va firmado con la contraseña y el correo actuales de la cuenta, así que muere si cualquiera de los dos cambia. No se guarda en la base (`modules/auth/passwordReset.ts`).
- **Al cambiarla** se cierran las demás sesiones y se olvidan los intentos fallidos de ingreso.
- **Privacidad:** se responde lo mismo exista o no la cuenta. El registro de Correos del administrador no guarda el enlace, y esos correos no se reintentan: la persona pide otro.
- **Límites:** 3 correos por cuenta y 30 pedidos por conexión cada hora. Si varias cuentas comparten correo, llega un enlace por cada una (hasta 5), con su usuario.
- **Quiénes no reciben enlace:** cuentas desactivadas o sin correo. Al personal, el dueño le pone una contraseña nueva en Ajustes, Personal.
- **Correo sin conectar:** la pantalla dice que todavía no se pueden enviar correos y manda a Soporte.
- **Al publicar** hace falta `APP_URL` (o la primera dirección de `CORS_ORIGINS`) para armar el enlace.
- **Pruebas:** `tests/api/recuperar-clave.test.mjs` usa un buzón simulado. La API se inicia con `SMTP_HOST=127.0.0.1 SMTP_PORT=PUERTO SMTP_SECURE=false SMTP_USER=buzon@example.test` y la prueba usa `TEST_SMTP_PORT=PUERTO`.

## Librerías con fallos conocidos (23/12/2026)

- `npm audit` pasó de 8 avisos en el servidor y 2 en la web a **0 en ambos**.
- **bcrypt 6** (contraseñas): las claves ya guardadas siguen sirviendo. Trae sus archivos listos y ya no usa `tar`.
- **nodemailer 10** (correos): pide Node 20 o más y trae sus propios tipos, por eso se quitó `@types/nodemailer`. No se pasó a la 11 porque salió el 22/12/2026.
- **react-router-dom 7** (navegación de la web): sin cambios en las rutas.
- **Prisma sigue en la 6.** Sus dos piezas con fallos (`effect` y `deepmerge-ts`) se corrigen con `overrides` en `backend/package.json`. Al cambiar de versión de Prisma hay que revisar si todavía hacen falta.
- Al bajar estos cambios hay que ejecutar `npm ci` en `backend` y en `frontend`.

## Cocina con pantalla o solo con comandas (23/12/2026)

- **Dónde se elige:** Ajustes, Cocina (`/settings?tab=cocina`). "Con pantalla" es lo de siempre. "Solo con comandas" se activa después de confirmar una comanda de prueba impresa (`Restaurant.kitchenMode`: `SCREEN` o `TICKETS`).
- **Quién imprime:** un equipo del local con la impresora instalada (Windows, Mac, Android o iPad), elegido con "Usar este equipo". Al llegar una comanda suena y sale una barra con "Imprimir". "Imprimir sin tocar" abre la impresión sola; para que no salga la ventana hace falta Chrome en Windows con `--kiosk-printing`.
- **Qué se imprime:** pedido nuevo, agregados, anulados, cambios (también de la nota), cambio de mesa y copias. El servidor compara lo que cocina ya recibió (`Order.kitchenToldJson`, que nunca sale en las respuestas) con lo que el pedido tiene ahora (`modules/kitchen/kitchenTickets.ts`, `ticketDiff.ts`), en la misma transacción que guarda el pedido.
- **Fila:** `KitchenTicket` guarda qué dice la comanda y `PrintJob` si ya salió (`modules/printing`). Dos equipos no pueden tomar la misma. Tras 1 minuto sin salir, caja, mesero y dueño ven "Hay N comandas sin imprimir". Tras 30 minutos no sale sola. Si se envió y no hubo respuesta, vuelve como "POSIBLE COPIA".
- **Lo que GoEats no puede saber:** el navegador no avisa si faltó papel o si alguien cerró la ventana de impresión. En ese caso se usa "Imprimir copia".
- **Con comandas cambia:** se cobra en cualquier momento; la caja toca "Está listo" para llevar y domicilio (recordatorio a los 20 minutos, se puede cambiar); al cancelar se pregunta si la comida ya se preparó (si se preparó es desperdicio, si no sale ANULADO); no se muestran el menú Cocina ni "Preparó".
- **Para llevar ya cobrado** que nadie cerró en 3 horas queda como entregado, en las dos variantes. Antes se cancelaba solo.
- **La comanda se imprime desde la misma página** (`utils/comanda.ts`), sin ventana nueva, en las dos variantes.
- **Unir cuentas** ya no bloquea un instante todos los pedidos: antes podía rechazar un pedido nuevo que llegara justo entonces.
- **Al publicar** hay que aplicar la migración `20261224090000_cocina_solo_comandas` (solo agrega columnas y tablas).
- **Pruebas:** `tests/unit/{kitchenMode,ticketDiff,printQueue}.test.ts` y `tests/api/comandas.test.mjs`. Falta probar con una impresora, una tablet Android y un iPad reales.

## Todo en tiempo real (24/12/2026)

- **Nadie recarga.** Las pantallas del restaurante, cliente, motorizado y administrador, y las públicas, se actualizan solas. Se quitaron los botones "Actualizar" de Mesas y del motorizado, y las consultas cada 15, 30 y 60 segundos.
- **Cómo funciona:** al guardarse un cambio, el servidor manda el aviso `live` con los temas que cambiaron (`menu`, `orders`, `tables`...), nunca con datos (`backend/src/config/live.ts`). Cada pantalla pide de nuevo solo lo suyo, con sus permisos (`frontend/src/hooks/useLive.ts`). Un cambio rechazado no avisa.
- **Al crear una ruta que guarda cambios** hay que ponerle `announce("tema")` o `announceAdmin("tema")`; si no, las demás pantallas no se enteran.
- **Sin cuenta también:** la portada, la lista, la carta y el pedido por QR. Quien no tiene cuenta solo sigue lo público y el pedido de su mesa, con la clave de ese pedido.
- **Límite:** 60 conexiones nuevas por minuto sin cuenta y por dirección (`GUEST_SOCKETS_PER_MINUTE`). Quien lo pasa se actualiza cada 20 segundos.
- **Lista pública:** sigue 30 segundos en memoria, pero se borra apenas cambia un local, su menú o una categoría (`backend/src/config/publicList.ts`).
- **Formularios:** lo que se está escribiendo no se pierde. En Ajustes, si otra persona cambió lo mismo, se avisa y se elige "Ver lo nuevo" o guardar lo propio.
- **Pedido del cliente:** si un plato se agota o cambia de precio, se avisa antes de confirmar.
- **Sin conexión:** sale "Sin conexión. Reconectando…" y se conserva lo que estaba en pantalla. Al volver, todo se pone al día.
- **Única recarga que queda:** al entrar con otra cuenta en otra pestaña, para que no quede a la vista ningún dato de la anterior.
- **Pruebas:** `backend/tests/api/live.test.mjs`, `backend/tests/api/mesa.test.mjs` y, en `frontend`, `npm run test:unit`.

## Promociones y GoEats Plus con PayPhone (24/12/2026)

- **Promoción de cada local:** un plato tiene precio normal, de promoción para todos y uno menor para Plus (`MenuItemVariant.plusPromoPrice`), con fecha de fin. El servidor exige que el de Plus sea menor. La promoción la asume el restaurante.
- **Mínimo:** 1 plato por local. El Administrador lo cambia en Promociones (`/admin/restaurants?tab=promotions`), de 1 a 20. Cuenta solo el plato con los dos precios y fecha vigente.
- **Si falta:** el dueño lo ve en Reportes y en Menú, y recibe un correo 3 días antes y otro al terminar. No se apaga el local ni se inventa un descuento. Un local **nuevo** no sale en la lista pública hasta tener su primera promoción (`Restaurant.needsFirstPromo`); los que ya estaban siguen visibles.
- **Quién paga qué:** lo decide el servidor según la cuenta (`utils/promotions.ts`, `getEffectivePrice`). Quien no es Plus ve "Con Plus: $X". En caja, "Cliente Plus" pide la cédula y aplica el precio a **todos** los platos en promoción de esa cuenta (`POST /api/orders/:id/plus`).
- **Compra de Plus:** en Mis pedidos o en `/plus`. PayPhone se abre en otra ventana y la pantalla de GoEats se actualiza sola. Se paga una vez por período, sin renovación automática; renovar antes suma los días.
- **Seguridad del pago** (`backend/src/modules/payments`): Plus se activa solo si PayPhone confirma al servidor el mismo pago y el mismo valor, y una sola vez. GoEats no ve la tarjeta. Si PayPhone no contesta, el servidor insiste cada 30 segundos. Lo dudoso queda en Pagos para el Administrador, que debe compararlo con PayPhone Business.
- **Demostración:** con `ALLOW_SIMULATED_PAYMENTS=true` y sin credenciales sale una página que simula aprobar o cancelar. No cobra nada y no funciona en producción.
- **Para cobrar de verdad:** cuenta PayPhone Business; `PAYPHONE_TOKEN` y `PAYPHONE_STORE_ID` solo en el servidor; registrar en PayPhone el dominio y `https://DOMINIO/pago/payphone`; confirmar `PAYPHONE_TAX_RATE` con el contador. PayPhone publica un costo de 5 % + IVA por cobro.
- **Al publicar** hay que aplicar la migración `20261225090000_promo_plus_payphone` (solo agrega columnas y tablas).
- **Corregido de paso:** dos pedidos de enlace de contraseña en el mismo instante podían enviar un solo correo.
- **Pruebas:** `tests/unit/promotions.test.ts`, `tests/api/{promo,pago}.test.mjs` (PayPhone simulado en `TEST_PAYPHONE_PORT`). La API de prueba se inicia con `TRUST_PROXY=1` y se reinicia antes de cada corrida completa, por los límites por hora. Falta probar con PayPhone real y en teléfonos reales.

## Sesiones por aparato y avisos al teléfono (24/12/2026)

- **Avisos y aparatos** (`/aparatos`, para todos): activar, probar y apagar los avisos de ese aparato, ver dónde está abierta la cuenta y cerrarla en cualquiera. El aparato cerrado sale al momento.
- **Sesión:** cada ingreso es un aparato (`Device`). La web vale 8 horas y se cierra tras 1 hora sin uso, como antes. Las apps recibirán una llave que se renueva sola (`POST /api/auth/refresh`) y vence tras 90 días sin uso. Si una llave vieja vuelve a aparecer, ese aparato se cierra. Cambiar la contraseña cierra los demás.
- **Quién recibe qué** (`backend/src/modules/push/notices.ts`): el cliente, cada paso de su pedido, su reserva y la calificación; la caja y el dueño, pedidos nuevos (a los 0, 1, 3 y 5 minutos si nadie responde), reservas, cancelaciones del cliente y pedidos sin motorizado; el mesero, platos listos y pedidos desde el QR; la cocina con pantalla, pedidos nuevos; el motorizado, pedidos cerca, cancelaciones y recargas. Ningún aviso lleva dirección, teléfono, motivo ni código de entrega.
- **Envío:** primero se guarda (`PushMessage`) y luego se envía, así un reinicio no pierde avisos. Reintenta a los 5, 15, 45 y 120 segundos. Antes de enviar se vuelve a mirar el pedido. Se borran a los 30 días.
- **Administrador, Avisos:** enviados, abiertos, en espera, vencidos, no enviados y aparatos activos.
- **Para que funcione de verdad:** crear el proyecto en Firebase y poner en el servidor `FIREBASE_SERVICE_ACCOUNT`, `FIREBASE_WEB_CONFIG` y `FIREBASE_VAPID_KEY` (ver `.env.example`). El archivo de la clave se guarda fuera del proyecto. La web publicada necesita HTTPS. Sin esos datos los avisos quedan apagados y lo demás funciona igual.
- **Límite de la web:** los avisos llegan mientras la sesión siga abierta. Con las apps la sesión no se cerrará cada día.
- **Migración:** `20261226090000_sesiones_y_avisos` (solo agrega).
- **Pruebas:** `tests/unit/{devices,pushRules,notices}.test.ts`, `tests/api/{devices,push}.test.mjs` con un Firebase simulado (`TEST_FCM_PORT`). Falta probar con Firebase y teléfonos reales.

## Apps de Android: GoEats y GoEats Socios (24/12/2026)

- **No usan Flutter.** Son las mismas pantallas de React, dentro de una app con Capacitor 9. Un cambio en la web sirve para las dos. `goeats_customer_app` (Flutter) queda sin uso.
- **GoEats** (`ec.goeats.app`) es para pedir (clientes, y también dueños y motorizados con su misma cuenta); **GoEats Socios** (`ec.goeats.socios`), para restaurantes y motorizados. Quien entra en la app equivocada ve cuál es la suya. El Administrador sigue en la web. Los identificadores no se pueden cambiar después de publicar.
- **Entrada única a lo del teléfono:** `frontend/src/platform` (sesión, cámara, ubicación, compartir, vibración, botón Atrás, enlaces). Los proyectos de Android están en `frontend/apps/{goeats,socios}/android`.
- **Sesión:** la llave va en el almacén cifrado de Android y el token solo en memoria. Se renueva sola. Sin internet no se pierde: la app espera y entra cuando vuelve.
- **Avisos:** tres canales que la persona puede silenciar por separado: Pedidos, Avisos y Recordatorios. Al tocar uno se abre su pantalla.
- **Pago de Plus:** PayPhone se abre en la ventana segura del sistema, encima de la app, y se cierra al confirmarse.
- **Enlaces:** `/r/...` y Mis pedidos se abren en la app cuando la web publique `/.well-known/assetlinks.json` (se crea al compilar la web con `ANDROID_CERT_SHA256`, que da Google Play).
- **Versión mínima:** `GET /api/app/version`, con `APP_MINIMUM_VERSION` y `APP_LATEST_VERSION` en el servidor. Una app más vieja pide actualizar.
- **Eliminar la cuenta:** `/eliminar-cuenta`, pública y para todos los roles. Los cobros se conservan sin datos de la persona en `ClosedAccountEntry`. No deja borrar con un pago en revisión. Migración `20261226120000_cuentas_cerradas` (solo agrega).

**Armar una app** (desde `frontend`, con Node 24, Java 21, Android SDK 37 y las direcciones publicadas):

```powershell
$env:VITE_API_URL="https://SERVIDOR/api"; $env:VITE_WEB_URL="https://DOMINIO"; $env:GOEATS_WEB_HOST="DOMINIO"
npm run app -- goeats      # o socios
cd apps/goeats/android; ./gradlew bundleRelease
```

- `npm run app` se detiene si la dirección no es pública con https, o si quedó un simulador, la entrada con Google o Facebook, o una llave. `--prueba` permite un servidor local y nunca se usa para una tienda.
- **Versión:** `frontend/apps/version.json`. `build` sube uno en cada envío a la tienda.
- **Fuera del repositorio, siempre:** `google-services.json` (Firebase, en `apps/APP/android/app/`), y la llave de firma. `GOEATS_SIGNING` es la ruta de un archivo con `storeFile`, `storePassword`, `keyAlias` y `keyPassword`.
- **GoEats Socios** agrega código propio de Android, sin librerías nuevas (`PhonePlugin.java` y `TrackingService.java`):
  - **Ubicación del motorizado** con la pantalla apagada, solo con un pedido en curso. El teléfono la manda cada 10 segundos a `POST /api/delivery/track` con una llave que no abre nada más, y se apaga sola al entregar. El cliente ve "Última ubicación hace X min" si se pierde la señal.
  - **Pedido nuevo:** suena al llegar y en los minutos 1, 3 y 5. Al responderlo en cualquier equipo, un aviso silencioso reemplaza al que suena.
  - **Pantalla encendida** en Caja, Pedidos, Mesas y Cocina; se apaga desde "Avisos y aparatos".
  - **Imprimir y guardar archivos.** Una comanda cancelada en la ventana de impresión sigue pendiente.
- **Falta:** armar el instalador, probar en teléfonos reales, publicar y hacer la versión de iPhone. La lista completa está en `docs/GUIA_APPS_PARA_EL_EQUIPO.md`.
- **Pruebas:** `frontend/tests/app.test.mjs`, `backend/tests/api/app.test.mjs`, `backend/tests/api/rastreo.test.mjs`, `backend/tests/unit/cors.test.ts`.

## La web en cuatro páginas: pedir, restaurantes, motorizados y Plus (24/12/2026)

La portada dejó de ser una página de presentación: ahora se pide desde ahí. Lo informativo tiene su propia página.

| Dirección | Archivo | Para qué |
|---|---|---|
| `/` | `pages/Home.tsx` | Buscar, elegir por antojo, ver platos en promoción y entrar a un local |
| `/para-restaurantes` | `pages/ForRestaurants.tsx` | El sistema completo, el dinero, la cocina, los pasos para entrar y preguntas |
| `/para-motorizados` | `pages/ForDrivers.tsx` | Calculadora de ganancia, cómo es una entrega, requisitos y preguntas |
| `/plus` | `pages/PlusPromo.tsx` | Comparación, calculadora de ahorro, planes, compra y preguntas |

- `/restaurants` sigue como la lista completa con categorías. En las apps no cambia el inicio.
- **Piezas comunes:** `components/site/` (encabezado, pie, buscador, preguntas, pasos), estilos en `styles/site.css` (clases `.st-*`) y reglas sin React en `components/site/storeRules.ts`.
- **Servidor:** `GET /api/site/promos` (hasta 12 platos en promoción, máximo 3 por local, sin agotados) y `GET /api/site/terms` (planes, tarifa del motorizado y mínimo de platos en promoción). Son públicas y no muestran datos de personas.
- **Ningún precio está escrito en las páginas:** planes, tarifas y bono salen del servidor. Si no se pueden leer, esa parte no aparece.
- **Costo para el restaurante:** el precio, la promoción y la etapa gratis salen del servidor. Ver "Suscripción de los restaurantes".
- La portada muestra primero los locales abiertos, y no ofrece platos de locales cerrados ni promociones vencidas.
- **Plus:** los planes se ven sin tener cuenta. Se quitaron promesas que el sistema no cumple: prioridad en cocina, motorizado más cercano y atención primero.
- Quien ingresa para comprar un plan vuelve a los planes; antes se le mandaba a agregar su ubicación.
- Las imágenes de `public/pantallas/` son pantallas reales con nombres y montos de ejemplo.
- **Pruebas:** `frontend/tests/site.test.mjs` y `backend/tests/api/sitio.test.mjs`.

## Suscripción de los restaurantes (24/12/2026)

El restaurante paga por usar GoEats, por mes o por año. No hay comisión por pedido.

- **Administrador** (`/admin/restaurants?tab=restaurant_plans`): cambia los dos precios, la promoción (porcentaje y fecha de fin), la etapa gratis y los días de espera. Ve quién está gratis, al día, vencido o suspendido, y puede regalar de 1 a 365 días.
- **Valores iniciales:** $10 al mes, $100 al año, sin promoción, gratis sin fecha de fin y 5 días de espera. Mientras sea gratis sin fecha de fin, nadie paga ni se suspende.
- **Etapa gratis:** sin fecha de fin, hasta una fecha igual para todos, o una cantidad de meses por local desde su aprobación. Al cambiarla, los locales que están gratis tienen por lo menos 7 días. El tiempo ya pagado no se pierde.
- **Dueño** (`/settings?tab=suscripcion`): ve hasta cuándo está al día, paga con PayPhone o transferencia y revisa sus pagos. No se renueva solo ni se guarda la tarjeta. Pagar antes suma tiempo.
- **Avisos** al teléfono y al correo: 7, 3 y 1 día antes, al vencer y al suspenderse.
- **Suspensión automática:** a las 5:00 de Ecuador, después de los días de espera. Espera hasta 24 horas si hay pedidos en curso, y no suspende mientras haya un pago en revisión. El servidor lo revisa al arrancar y cada 10 minutos.
- **Local suspendido:** no sale en la web ni en la app. El servidor responde 402 con `PLAN_PAUSED`; el dueño solo ve la pantalla para pagar y el personal, un aviso. Los datos no se borran. Al aprobarse el pago se abre solo. Es distinto del bloqueo manual del administrador (`SUSPENDED`).
- **Código:** reglas en `backend/src/modules/restaurant-plan/planRules.ts`; rutas en `/api/restaurant-plan`; pantallas en `PlanTab.tsx`, `PlanGate.tsx` y `RestaurantPlansPanel.tsx`.
- **Base de datos:** migración `20261227090000_suscripcion_restaurantes`; solo agrega columnas.
- **Pruebas:** `tests/unit/restaurantPlan.test.ts`, `tests/api/suscripcion.test.mjs` (necesita `DATABASE_URL` de una base de prueba en el mismo equipo) y el pago con tarjeta en `tests/api/pago.test.mjs`.

**Antes de cobrar de verdad:** cuenta de PayPhone Business, cuenta bancaria de GoEats para transferencias y definir con el contador la factura de cada suscripción, que el sistema no emite. Falta confirmar con Google y Apple si aceptan este pago dentro de la app GoEats Socios.

## Crear cuenta: elegir el tipo de usuario (24/12/2026)

- "Crear cuenta" siempre pregunta primero: Cliente, Repartidor o Restaurante. Vale para la cabecera, el pie de página, la lista de restaurantes y la pantalla de ingreso. El enlace es `/login?mode=register`.
- Los botones que ya dicen el tipo ("Registrar mi restaurante", "Quiero repartir" y la compra de Plus) van directo a su formulario con `role`.
- En las apps salen solo los tipos de cada una: GoEats, clientes; GoEats Socios, repartidores y restaurantes.

## Una sola cuenta para trabajar y para pedir (24/12/2026)

El dueño de un local y el motorizado piden comida con su misma cuenta. El cliente solo pide.

| Cuenta | Trabaja | Pide como cliente |
|---|---|---|
| Cliente | No | Sí |
| Dueño del local, motorizado | Sí | Sí |
| Caja, mesero, cocina, administrador | Sí | No: la cuenta es de trabajo |

- **Entrar:** cada uno llega a su panel, como siempre. En el menú está **Pedir comida**; del lado de pedir, **Volver a mi local** o **Volver a mis entregas**. Quien ingresa desde la carta de un restaurante o desde los planes de Plus se queda ahí.
- **Apps:** en GoEats, el dueño y el motorizado son un cliente más, sin sus pantallas de trabajo. GoEats Socios sigue solo para trabajar.
- **Reglas del servidor:** el motorizado no ve ni toma su propio pedido, y el administrador no se lo puede asignar. El dueño puede pedir en su local, pero no calificarlo. Las compras no tocan las ventas de su local ni su saldo.
- **Plus es personal:** aparte de la suscripción del local y de las recargas (`GET /api/saas/my?type=`).
- **Local suspendido por falta de pago:** el dueño no lo puede usar, pero sí pedir (`OPEN_WHILE_PAUSED` en `middlewares/auth.ts`).
- **Avisos al teléfono:** los de compras van a la web y a GoEats; los de trabajo, a la web y a GoEats Socios (`fitsApp` en `push/pushRules.ts`). En la web, el dueño que está pidiendo sigue viendo y oyendo los avisos de cocina.
- **Administrador, Clientes:** muestra a los dueños y motorizados que tienen Plus o que se buscan, con su etiqueta. Desde ahí no se pueden eliminar.
- **Código:** los roles que piden están en `backend/src/utils/shoppers.ts` y `frontend/src/utils/shopper.ts`; deben ser iguales. No hay migración ni cuentas nuevas.
- **Pruebas:** `backend/tests/api/una-cuenta.test.mjs`.

## Una persona, una cuenta: cédula o pasaporte (24/12/2026)

Cliente, motorizado y dueño se identifican con su cédula o, si vienen de otro país, con su pasaporte (país y número). Cada identificación sirve para una sola cuenta. Caja, mesero y cocina no la necesitan: son accesos de trabajo que crea el dueño y no pueden pedir.

- **Registro:** es el primer paso. Si ya tiene cuenta se avisa ahí mismo, con botones para entrar o recuperar la contraseña, sin mostrar datos de esa cuenta. El RUC no sirve para registrarse y no se aceptan pasaportes de Ecuador.
- **Google o Facebook:** la primera vez piden la identificación; sin ella no se crea la cuenta (`IDENTITY_NEEDED`). Dueños y motorizados entran con usuario y contraseña.
- **Perfil:** la identificación no se cambia ni se borra. El RUC es un dato aparte, solo para la factura (`billingRuc`).
- **Cuentas anteriores sin identificación:** desde que entran tienen 15 días. Después el servidor responde 403 con `IDENTITY_REQUIRED` hasta que la escriban; el motorizado termina antes el pedido que lleva. Nada se borra.
- **Identificación repetida:** la persona sigue usando su cuenta y el caso llega a Administrador, Inicio y Clientes. Se puede **juntar** (queda la cuenta que la escribió, recibe el Plus y la otra, que debe ser de cliente, se cierra) o **pedir otra**. No deja juntar si la otra tiene pedidos en curso, pagos en revisión, saldo o una solicitud.
- **Corregir:** Administrador, Clientes, **Identificación**, con motivo. Cada cambio queda en `IdentityChange` con quién, cuándo, antes y después.
- **Cliente que quiere trabajar:** desde Perfil, **Trabaja con GoEats** (`/customer/trabajar`), con su misma cuenta. Sigue pidiendo mientras espera. Al aprobarlo, la cuenta pasa a motorizado o dueño y se le avisa al instante (`account-changed`); si se rechaza, sigue como cliente y ve el motivo. Una cuenta tiene un solo trabajo: motorizado o dueño, no ambos.
- **Cuenta suspendida:** mantiene ocupada su identificación.
- **Límites:** se comprueba que el número sea válido, no que pertenezca a la persona. Si alguien tiene cédula y pasaporte, el sistema no puede saber que es la misma persona.
- **Código:** reglas en `backend/src/utils/identity.ts` y `frontend/src/utils/identity.ts` (la misma lista de países, revisada por una prueba); rutas en `backend/src/modules/identity/`; pantallas en `IdentityFields.tsx`, `AccountGate.tsx`, `WorkWithUs.tsx` e `IdentityModal.tsx`.
- **Base de datos:** migración `20261228090000_identidad_unica`; solo agrega columnas y una tabla.
- **Pruebas:** `backend/tests/api/identidad.test.mjs` (necesita `DATABASE_URL` de una base de prueba en el mismo equipo), `backend/tests/unit/identity.test.ts` y `frontend/tests/identity.test.mjs`.

## Para todas las ciudades (25/12/2026)

GoEats es para todo el Ecuador y después para otros países. Ningún texto, título ni imagen del sistema nombra una ciudad; se habla de "tu ciudad" o "cerca de ti". Los datos que escribe cada local (dirección, platos, logo) son suyos y no se tocan.

- **Mapa para elegir un punto** (`MapPicker.tsx`): sin un punto previo abre en todo el país. De lejos, el primer toque acerca el mapa; el punto se marca solo cuando se ven las calles. Se puede buscar "calle y ciudad".
- **Mapa del pedido** (`RouteMap.tsx`): solo se dibuja con los puntos reales del local y del cliente.
- **Cómo llegar:** sin punto en el mapa busca la dirección escrita, sin agregarle una ciudad.
- **Categoría "Comida típica":** su código interno sigue siendo `lojana` porque está guardado en los gustos de los clientes.

**Todavía depende del Ecuador:** hora (`America/Guayaquil`), dólares, IVA y facturas del SRI, cédula y RUC, celulares, PayPhone y el buscador de calles (`streetSearch.ts`). Hay que resolverlo antes de abrir otro país.

## Restaurantes según la ubicación del cliente (25/12/2026)

La portada, la lista de restaurantes y los platos en promoción muestran solo los locales que entregan donde está el cliente. El límite es el mismo que se revisa al pedir: `DELIVERY_MAX_KM` (10 km en línea recta si no se configura).

- **Con cuenta** se usa la ubicación principal. En la ventana "¿Dónde te entregamos?" se elige otra de las guardadas, que pasa a ser la principal, o se agrega una.
- **Sin cuenta** la persona marca un punto en el mapa. Se guarda solo en su equipo (`goeats_place`) y aparece ya marcado al crear su primera ubicación.
- **Sin ubicación** se ven todos los locales.
- **Privacidad:** la distancia se calcula en el teléfono (`utils/nearby.ts`). `GET /api/restaurants/public/list` entrega el punto de cada local y `maxDeliveryKm`; la lista de GoEats nunca recibe el punto del cliente. Las promociones se piden por número de local: `GET /api/site/promos?locales=1,2` (hasta 200).
- **Local sin punto en el mapa:** no aparece a quien ya eligió ubicación. El dueño ve un aviso en su inicio y en Menú, con el botón para marcarlo.
- El enlace propio y los códigos QR de cada local abren siempre, sin importar la distancia.
- **Más adelante:** la lista descarga los locales de todo el país. Con miles de locales habrá que pedirlos por zona.

## Sucursales: crear y manejar (25/12/2026)

Primera de tres entregas. El plan completo está en `PLAN_SUCURSALES.md`.

- El dueño crea sucursales en **Ajustes, Sucursales** y GoEats las aprueba en **Restaurantes**. Si se rechaza una, el dueño ve el motivo, la corrige y la vuelve a enviar.
- Con dos o más locales, el dueño elige en el menú lateral en cuál trabaja. Todo el panel (pedidos, caja, mesas, menú, reportes) pasa a ese local.
- La sucursal recibe el menú, los precios y las promociones de la central, y sigue sus cambios al instante. Puede poner su propio precio o promoción, ocultar un plato, volver a lo de la central y crear platos solo suyos.
- El logo, la portada y la frase salen de la central mientras la sucursal no ponga los suyos.
- Puesto nuevo, **Encargado** (`ENCARGADO`): maneja una sola sucursal. No ve las otras, no nombra encargados y no ve la suscripción.
- Un pedido de una sucursal avisa a su caja y a su encargado. Si no tiene a nadie, avisa al dueño, y el aviso abre ese local.
- Si la central se suspende o no paga, sus sucursales se cierran con ella.
- Servidor: `modules/branches`, `utils/branches.ts`. Pantallas: `BranchesTab`, `BranchSwitcher`, `utils/workplace.ts`. Migración: `20261229090000_sucursales` (solo agrega).
- Pruebas: `tests/api/sucursales.test.mjs` y `frontend/tests/workplace.test.mjs`.

El cobro, las facturas y los reportes están en la tercera entrega.

## Sucursales: el pedido va al local más cercano (25/12/2026)

Segunda de tres entregas.

- En **Ajustes, Sucursales, Cómo se muestra**, el dueño elige para cada sucursal: **junto a la marca** (una sola tarjeta para todos los locales) o **como local independiente** (su propia tarjeta y nombre). Al crearla sale junto a la marca.
- Junto a la marca, al cliente le atiende el local abierto más cercano que llega a su ubicación. La carta siempre dice "Te atiende" y a cuántos kilómetros está, con un botón para cambiarlo.
- Sin ubicación, la carta la pregunta primero, o deja elegir el local a mano.
- Un local que no llega a la dirección se puede elegir para retirar el pedido.
- Si el cliente cambia la dirección y le toca otro local, el carrito se conserva y un aviso dice qué platos no hay allí y cuáles cambiaron de precio.
- El QR de una mesa siempre pide en su local. Al agregar platos a un pedido ya hecho, el local no cambia.
- Un mismo plato en promoción no se repite por cada sucursal de la marca.
- Si ningún local llega, el paso de entrega lo dice con los kilómetros.
- Migración: `20261230090000_sucursal_junto_a_la_marca` (solo agrega `ownListing`). Ruta: `PATCH /api/branches/:id/listing`.
- Pruebas: `tests/api/sucursales.test.mjs` y `frontend/tests/branches.test.mjs`.

## Sucursales: un solo pago, facturas y reportes (25/12/2026)

Tercera y última entrega.

**Suscripción**

- El dueño hace un solo pago: el precio de la central más el de cada sucursal aprobada y abierta. Una en revisión no se cobra.
- El super administrador cambia el precio por sucursal, al mes y al año, en **Suscripciones**. Empieza en $5 y $50 como ejemplo. Con 0 no se cobra.
- Si se abre o se cierra una sucursal con tiempo ya pagado, ese tiempo se reparte: con más locales la fecha se acerca, con menos se aleja. El dueño ve la fecha nueva antes de crear la sucursal y recibe un aviso cuando cambia.
- En **Ajustes, Sucursales**, el dueño puede **cerrar** una sucursal para dejar de pagarla y abrirla de nuevo. No se cierra con pedidos en curso ni con una caja abierta.

**Facturas**

- Cada sucursal factura con el RUC y la firma de la central, y con su propio número de establecimiento y dirección. Se ponen en **Ajustes, Facturación**, trabajando en esa sucursal.
- Sin ese número la sucursal no factura, pero puede vender con nota de venta.
- **Por confirmar con el contador antes de emitir facturas reales**: que cada sucursal conste en el RUC con ese establecimiento y esa dirección.
- Corregido: pedir dos veces la misma factura en el mismo instante podía enviarla dos veces al SRI, con el mismo número.

**Reportes**

- El dueño con sucursales ve **Todos tus locales** al inicio de Reportes: ventas por local y por canal, el total de la marca y lo más vendido entre todos. El encargado solo ve su local.

Migración: `20261231090000_dinero_de_las_sucursales` (solo agrega columnas). Rutas nuevas: `POST /api/branches/:id/close`, `POST /api/branches/:id/open` y `GET /api/reports/branches`.
Pruebas: `tests/api/sucursales-dinero.test.mjs`, `tests/api/suscripcion.test.mjs` y `tests/unit/restaurantPlan.test.ts`.

## Mapas de código abierto con el estilo de GoEats (25/12/2026)

Ninguna pantalla muestra ya un mapa de Google. Todos usan datos de OpenStreetMap, sin clave ni pago por uso.

| Qué hace | Con qué | Dónde está |
|---|---|---|
| Dibujar el mapa | Datos de OpenFreeMap, pintados por GoEats sobre Leaflet | `frontend/src/map/` |
| Buscar calles | Photon y Nominatim | `utils/streetSearch.ts` |
| Calcular la ruta | OSRM | `map/goeatsMap.ts` |

- **Colores**: están en `map/brandLayer.ts` (terrenos y calles) y `map/labels.ts` (nombres). No se escriben otros sitios de comida, solo referencias útiles como parques, hospitales y colegios.
- **Pin**: el logo de GoEats. Rojo es la entrega, negro es el local y amarillo redondo es el motorizado. Se crea con `createPin` y su estilo está en `styles/map.css`.
- **Un mapa nuevo** se crea con `createMap` de `map/goeatsMap.ts`. Así sale igual a los demás.
- **Cómo llegar** abre la app de mapas que tenga el teléfono (`mapAppLink`). En una computadora abre OpenStreetMap. El motorizado conserva el botón de Waze.
- Si OpenFreeMap no responde, aparece el dibujo normal de OpenStreetMap.
- En **Ajustes, Ubicación** todavía se puede pegar un enlace de Google Maps, solo para leer el punto. También sirve uno de OpenStreetMap.

**"Estoy aquí"** (`MapPicker`): si el aparato da una posición con más de 500 m de error, como una computadora sin GPS, el mapa solo se acerca a esa zona y pide buscar la calle o tocar la puerta. Antes la marcaba como exacta, podía ser otra ciudad y no salía ningún restaurante.

**Antes de tener muchos pedidos**: el servidor público de OSRM es de demostración, y Photon y Nominatim piden un uso moderado. Conviene un servidor propio. El del mapa y el de rutas se cambian con `VITE_MAP_TILES` y `VITE_MAP_ROUTES`, sin tocar el código. OpenFreeMap permite uso comercial, pero no garantiza el servicio.

Hay que conservar los créditos de la esquina del mapa: la licencia de los datos los exige.
Pruebas: `frontend/tests/map.test.mjs`.

## Entrar con correo o cédula, y ubicaciones desde la barra (25/12/2026)

**Registro del cliente**: ya no inventa un nombre de usuario. Son 3 pasos: identificación, datos con contraseña, y dónde recibe. La cuenta nace con esa ubicación como principal (`place` en `POST /api/auth/register-customer`), así que al entrar ya ve los restaurantes que le llegan. Quien se registra desde la mesa de un local no pasa por el paso del mapa. El motorizado y el restaurante conservan su nombre de usuario.

**Ingreso**: todas las cuentas, también las de antes, entran con su correo, su cédula, su pasaporte o su usuario (`modules/auth/account.ts`). Lo mismo sirve para recuperar la contraseña. En `User.username` del cliente nuevo queda su correo. Los intentos fallidos se cuentan por cuenta: cambiar entre correo y cédula no da más intentos.

**Ícono de ubicación** (`PlaceButton`): está en la barra de la portada, la lista de restaurantes, la carta y el panel del cliente. Con cuenta abre "Mis ubicaciones" (`MyPlaces`) para elegir, agregar, cambiar y borrar, hasta 5. Sin cuenta marca un punto que se guarda solo en ese aparato. El punto rojo avisa que falta elegir. El personal del restaurante no lo ve.

Los campos de una ubicación son una sola pieza (`PlaceFields`): registro, ventana y pago del pedido.
Pruebas: `backend/tests/api/registro.test.mjs`.

## Listas de variedades y bebidas, y armador de rollos (25/12/2026)

Primera de cuatro entregas para restaurantes de sushi. El primero es Maku Sushi.

- **Listas del restaurante** (Menú, "Listas para elegir"): se escribe una sola vez lo que varios platos dejan elegir. Cada opción tiene nombre, descripción, tipo, picante, precio extra y foto. Hasta 20 listas de 60 opciones. Tablas `ChoiceList` y `ListChoice`, migración `20270102090000_listas_de_opciones`.
- **Agotado**: lo marca cada local (`ChoiceSoldOut`) y dura hasta que alguien lo quita. La sucursal usa las listas de la central: no las edita, solo marca lo que se le terminó.
- **En el plato**, un grupo puede salir de una lista (`listId`). Si trae bocados, cada porción dice cuántos trae y cuántas opciones distintas acepta (`sizes`), y de cuántos en cuántos se eligen (`step`). Un grupo normal admite menos opciones que el máximo; una caja no (ver abajo).
- **Caja para armar** (`different` en el grupo): la categoría (Tempura, Fríos, Clásicos) se abre y se tocan sus rollos; se pueden elegir varios de la misma o mezclar. Cada rollo entra con sus 5 bocados y hay que elegir todos los que caben. Si la caja trae más bocados que rollos × 5, lo que sobra se completa repitiendo, de 5 en 5, los ya elegidos. Si se agotó casi todo, basta con los que quedan (`differentChoices`).
- **Tamaños de la caja en la carta** (`BoxSizes`): con tres o más tamaños, salen en tarjetas con los bocados, cuántos rollos se eligen, el precio y cuánto sale cada bocado; el más barato por bocado va en amarillo.
- **Es un adicional** (`Restaurant.menuExtras`, Ajustes, Mi local, "Cajas y combos"): apagado, en Menú no salen listas, combos, horarios ni la marca de alcohol, salvo en los platos que ya los usan. Lo decide la central. No cambia lo que se vende. Migración `20270106090000_extras_del_menu`, que lo enciende a quien ya tenía listas.
- **El precio extra se suma una sola vez** por variedad especial, sin importar los bocados.
- **El cliente reparte los bocados** en `DishOptionsDialog`: es el mismo cuadro en la carta, la mesa, la caja y el mesero. En la carta sin pedido se ve con "Ver qué puedes elegir".
- **El servidor revisa** cada pedido: total de bocados, máximo de variedades, de cuántos en cuántos y agotados (`utils/dishOptions.ts` y `utils/choiceLists.ts`). Lo elegido se guarda en `OrderItem.choices` con `units`.
- **Cocina y comanda** muestran una variedad por línea: "10 Dorime", "5 Golden Sake".
- **Corregido**: en las sucursales desaparecían los grupos que valían solo para algunas porciones.

Pruebas: `backend/tests/unit/bites.test.ts`, `backend/tests/api/variedades.test.mjs` y `frontend/tests/bites.test.mjs`.

## Combos, días y horas de venta, y bebidas para mayores (25/12/2026)

Segunda de cuatro entregas para restaurantes de sushi. Migraciones `20270103090000_combos_y_reglas_de_venta` y `20270103100000_foto_del_plato`: solo agregan columnas.

- **Combo** (Menú, "Lo que siempre incluye"): productos u opciones de una lista que el plato trae siempre, con su cantidad, hasta 10. Se guardan en `MenuItem.options.includes` (`utils/combos.ts`). El servidor los agrega al pedido en el grupo reservado "Incluye", y salen en cocina y comanda.
- **Agotado**: si una parte se oculta, se agota o llega a su límite del día, el combo tampoco se vende en ese local. Cada combo gasta el límite de sus partes. No se puede borrar algo que un combo usa.
- **Cuándo y dónde se vende** (`MenuItem.saleRules`, `utils/saleRules.ts`): días, desde, hasta, último día y locales. Fuera de horario el plato se ve con el aviso y el servidor rechaza el pedido. En un local que no lo vende, o pasado el último día, no aparece.
- **Mayores de 18** (`adultsOnly` en platos y opciones): el cliente lo confirma en el último paso (si falta, error 400 `ADULTS_ONLY`). El pedido queda con `Order.needsId`, y caja, Pedidos y motorizado ven que hay que pedir la cédula.
- **Aviso de la carta** (`Restaurant.menuNotice`, Ajustes, Mi local): sale arriba de la carta, por ejemplo para alergias. Las sucursales muestran el de la central.
- **Foto del plato**: se sube en Menú y ya no viaja dentro del catálogo. Cada una tiene su dirección, `GET /api/menu/items/:id/picture?v=…`, que el navegador guarda.
- **Categorías sin platos a la venta**: no salen en la carta ni en la caja.

Pruebas: `backend/tests/unit/combos.test.ts`, `backend/tests/api/combos.test.mjs` y `frontend/tests/combos.test.mjs`.

## Regalo de cumpleaños (25/12/2026)

- **Qué es:** el restaurante regala un plato de su carta una vez al año, junto con un pedido que lleve al menos un plato pagado.
- **Condiciones:** en Ajustes, Mi local, del local principal: encendido, qué se regala, días antes y después (0 a 15), compra mínima, tipos de pedido y si los extras también son gratis. Valen en todos los locales de la marca. Se guardan en `Restaurant.birthdayGift` (JSON). Empieza apagado.
- **Fecha de nacimiento:** opcional (`User.birthDate`). El cliente la escribe en su perfil o al pedir en un local que regala, y la puede cambiar o borrar. No se pide en el registro.
- **Una vez al año por marca:** se cuentan 334 días desde el último regalo (`OrderItem.giftFor`), así cambiar la fecha no da otro. Un pedido cancelado lo devuelve. Dos pedidos a la vez no dan dos regalos.
- **29 de febrero:** en los años que no lo tienen se celebra el 28.
- **El plato del regalo:** no puede llevar alcohol. Respeta agotados, límite del día y días de venta.
- **En el local:** cocina, comanda, caja y pedidos lo muestran como "Regalo: Cumpleaños". La caja no puede cambiarlo ni quitarlo. Si vale $0 no va en la factura.
- **No incluye:** pedir el regalo en caja sin la cuenta del cliente, ni sumarlo a un pedido para llevar o a domicilio que ya se envió.
- **Servidor:** `GET /api/restaurants/public/catalog/:slug/birthday-gift` (con sesión) y `birthdayGift` al crear el pedido. Reglas en `backend/src/utils/birthdayGift.ts`.
- **Migración:** `20270104090000_regalo_de_cumpleanos`, solo agrega columnas.

## Inventario por variedad y por combo (25/12/2026)

Última de cuatro entregas para restaurantes de sushi.

- **Qué descuenta una venta:** la receta del plato, más la de cada variedad o bebida elegida, más la de cada parte que un combo incluye. Reglas en `backend/src/utils/recipes.ts`; se aplican en `closeOrder.ts`, en el mismo momento de siempre: al crear la venta. Un pedido cancelado con platos ya hechos queda como desperdicio, con las mismas recetas.
- **Receta por bocados:** la de una variedad se escribe para una cantidad ("para 10 bocados") y se descuenta en proporción. Si el plato no reparte bocados, la opción gasta su receta completa.
- **Cada local tiene su inventario y sus recetas**, también las de las listas de la central: la receta es la escrita con los insumos de ese local (`ChoiceIngredient`).
- **Copiar las del local principal** (solo en una sucursal): crea en 0 los insumos que falten y copia las recetas que falten. Con el interruptor también cambia las que ya existen. Nunca cambia las cantidades en existencia. Un insumo es el mismo si coinciden su nombre y su unidad.
- **Pantallas:** Ajustes, Inventario, "Recetas" muestra todo lo que se vende y lo que no tiene receta. También se abre desde Menú, en cada plato y en cada variedad. El dueño escribe; la caja solo mira.
- **Movimientos:** llegan por partes (`take`, `before`) y se filtran por insumo (`supplyId`). Las cantidades muestran hasta 4 decimales.
- **La venta nunca se detiene** por falta de insumos: la existencia puede quedar en negativo.
- **No descuenta:** las opciones escritas dentro de un plato, que no salen de una lista, ni los pedidos hechos antes de esta versión en lo que toca a variedades y combos. Quitar un ingrediente ("sin cebolla") no lo resta de la receta.
- **Servidor:** `GET /api/menu/recipes`, `GET|PUT /api/menu/choices/:id/recipe`, `GET|POST /api/menu/variants/:id/recipe`, `POST /api/menu/recipes/copy`.
- **Migración:** `20270105090000_recetas_de_variedades`, solo agrega una tabla.

Pruebas: `backend/tests/unit/recipes.test.ts`, `backend/tests/api/recetas.test.mjs` y `frontend/tests/recipes.test.mjs`.
