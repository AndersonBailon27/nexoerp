# NexoERP

ERP web para pequeñas y medianas empresas, hecho con herramientas 100 % gratuitas.

**Stack:** React 18 + TypeScript + Vite + Tailwind CSS + Recharts + Supabase (PostgreSQL).

**En línea:** https://andersonbailon27.github.io/nexoerp/ (conectado al proyecto Supabase `nexoerp`).

## Actualizar la versión publicada

```bash
npm install
npm run build
npx gh-pages -d dist    # sube la carpeta dist a la rama gh-pages
```

`.env.production` ya trae la URL y la clave publishable de Supabase. Para trabajar en local con modo demo, ejecuta `npm run dev` sin archivo `.env`.

## Módulos

| Módulo | Qué hace |
|---|---|
| Panel principal | Indicadores del mes, ventas vs. compras, stock bajo, top productos |
| Ventas | Boletas, facturas y notas de venta con IGV; descuenta stock; impresión/PDF; anulación |
| Clientes / Proveedores | Directorio con validación de DNI y RUC |
| Compras | Órdenes de compra; suben stock; sugerencia automática de reposición |
| Productos | Catálogo, precios, margen, ajuste de stock |
| Kardex | Historial de entradas, salidas y ajustes con saldo |
| Finanzas | Flujo de caja, ingresos y egresos, gastos por categoría |
| Recursos humanos | Personal, cargos, sueldos y costo de planilla |
| Reportes | Ventas y utilidad por producto, categoría, cliente, pago o día; exportación a Excel |
| Configuración | Datos de la empresa para los comprobantes |

## 1. Ejecutarlo en tu PC (modo demo)

Necesitas [Node.js](https://nodejs.org) (versión LTS).

```bash
npm install
npm run dev
```

Abre la dirección que aparece (por ejemplo http://localhost:5173).
Usuario demo: `admin@nexoerp.pe` / `demo123`. Los datos se guardan en tu navegador.

## 2. Conectarlo a Supabase (gratis, datos en la nube)

1. Crea una cuenta y un proyecto nuevo en https://supabase.com (plan Free).
2. Ve a **SQL Editor → New query**, pega el contenido de `supabase/schema.sql` y pulsa **Run**.
3. Ve a **Project Settings → API** y copia la **Project URL** y la **anon public key**.
4. Copia `.env.example` como `.env` y pega esos dos valores.
5. Ve a **Authentication → Users → Add user** y crea tu usuario (o regístrate desde la pantalla de login).
6. Reinicia con `npm run dev`. En el menú lateral verás "Conectado a Supabase".

> La anon key es pública por diseño: la seguridad la dan las políticas RLS del script, que solo dejan acceder a usuarios que iniciaron sesión.

## 3. Publicarlo en internet (gratis)

**Opción A: Vercel (recomendado)**
1. Sube el proyecto a un repositorio de GitHub.
2. Entra a https://vercel.com, pulsa *Add New → Project* e importa el repositorio.
3. En *Environment Variables* agrega `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
4. Pulsa *Deploy*.

**Opción B: GitHub Pages**
```bash
npm run build
```
Sube el contenido de la carpeta `dist/` a la rama `gh-pages` (o usa GitHub Actions). El proyecto ya usa rutas con `#`, así que funciona sin configuración extra.

## Estructura

```
src/
  lib/        db.ts (datos local/Supabase), ops.ts (lógica de negocio), auth, tipos
  components/ Layout, tablas, formularios, comprobante imprimible
  pages/      una página por módulo
supabase/schema.sql
```

## Siguientes pasos sugeridos

- Roles y permisos por usuario (vendedor, almacén, contador)
- Cuentas por cobrar y por pagar (ventas al crédito)
- Cálculo de planilla completo (AFP/ONP, gratificaciones, CTS)
- Integrar el módulo de OCR de facturas en Compras
- Facturación electrónica SUNAT (requiere certificado digital y un OSE/PSE)
- Operaciones de stock como funciones SQL (RPC) para mayor seguridad con muchos usuarios simultáneos
