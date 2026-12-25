# 🍔 GoEats - Plataforma SaaS de Restaurantes, POS & Delivery

GoEats es una plataforma web completa de gestión para restaurantes y pedidos de comida a domicilio (SaaS). Incluye catálogo público de locales (Marketplace), sistema de punto de venta (POS) para mozos y cajeros, panel de cocina (KDS en tiempo real), panel de repartidores con mapas de ruta (Live GPS Tracking), panel administrativo de propietarios y panel SuperAdmin para gestión de franquicias y locales.

---

## 🛠️ Tecnologías Utilizadas

- **Frontend:** React 19, TypeScript, Vite 8, React Router 7, Lucide Icons, Leaflet (mapas con el estilo de GoEats), Recharts (Reportes gráficos).
- **Backend:** Node.js, Express, TypeScript, Prisma ORM, Socket.io (WebSockets en tiempo real).
- **Base de Datos:** MySQL / MariaDB (con soporte para transacciones y recuperación de integridad).
- **Servicios Cloud Integrados:** Google Gmail OAuth2 API (correos transaccionales), mapas de código abierto: OpenFreeMap, OpenStreetMap, Photon y OSRM.

---

## 📖 Por dónde empezar

| Si vas a... | Lee |
|---|---|
| Revisar el sistema antes de publicarlo | [docs/REVISION_DEL_EQUIPO.md](docs/REVISION_DEL_EQUIPO.md) |
| Publicarlo | [docs/PASO_A_PRODUCCION.md](docs/PASO_A_PRODUCCION.md) |
| Entender cómo funciona una parte | [docs/README.md](docs/README.md) |
| Terminar las apps | [docs/GUIA_APPS_PARA_EL_EQUIPO.md](docs/GUIA_APPS_PARA_EL_EQUIPO.md) |

---

## 📂 Estructura del Proyecto

```text
goeats/
├── backend/                # API y tiempo real (Express, Prisma, Socket.io)
│   ├── prisma/             # Esquema, migraciones y datos de muestra
│   ├── scripts/            # Tareas manuales: base local, crear administrador, revisar la base
│   ├── src/modules/        # Un módulo por tema: pedidos, caja, domicilio, facturas...
│   └── tests/              # Pruebas unitarias y de la API
├── frontend/               # Web en React y Vite
│   ├── src/pages/          # Pantallas
│   ├── src/components/     # Piezas de las pantallas
│   ├── src/platform/       # Lo que cambia dentro de las apps
│   ├── apps/               # Proyectos de Android: GoEats y GoEats Socios
│   └── tests/              # Pruebas unitarias
├── goeats_customer_app/    # App anterior en Flutter. Sin uso
└── docs/                   # Documentación
```

---

## 🚀 Inicio rápido en tu computadora

Necesitas Node 24 y MySQL Server 8.4.

```bash
cd backend
npm ci
# Si no existe backend/.env, copia .env.example como .env y pon un JWT_SECRET propio
npx prisma generate
npm run db:local     # base local con migraciones y datos de muestra
npm run dev          # http://localhost:5000
```

```bash
cd frontend
npm ci
npm run dev          # http://localhost:5173
```

> **Nunca** uses `prisma db push`, `migrate dev` ni `migrate reset` en la base compartida ni en producción. Ver [docs/BASE_DE_DATOS_EQUIPO.md](docs/BASE_DE_DATOS_EQUIPO.md).

El repositorio es público: ninguna clave, certificado ni dato de personas o restaurantes se sube aquí.
