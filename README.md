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

| Área | Módulo | Qué hace |
|---|---|---|
| General | Panel principal | Indicadores del mes, ventas vs. compras, cobranza vencida, stock bajo, top productos |
| Comercial | Ventas | Boletas, facturas y notas de venta con IGV; contado o crédito; descuenta stock; impresión/PDF; anulación |
| | Cotizaciones | Proformas imprimibles con validez; aceptar/rechazar; convertir en venta con un clic |
| | Clientes | Directorio con validación de DNI y RUC |
| Abastecimiento | Compras | Órdenes de compra al contado o crédito; suben stock; reposición sugerida; **lectura de facturas por OCR** (foto o PDF) |
| | Proveedores | Directorio de proveedores |
| Logística | Productos | Catálogo, precios, margen, ajuste de stock |
| | Kardex | Historial de entradas, salidas y ajustes con saldo |
| Finanzas | Flujo de caja | Ingresos y egresos, saldo, gastos por categoría |
| | Cobrar y pagar | Saldos de clientes y proveedores, vencimientos, antigüedad de deuda, abonos parciales |
| | Reportes | Ventas y utilidad por producto, categoría, cliente, pago o día; exportación a Excel |
| Personal | Empleados | Personal, cargos, sueldos, AFP/ONP y asignación familiar |
| | Planillas | Planilla mensual, gratificaciones y CTS; boletas de pago; registro del egreso |
| Sistema | Usuarios y roles | Administrador, Vendedor, Almacén, Contador; aprobación de cuentas nuevas |
| | Configuración | Datos de la empresa para los comprobantes |

### Roles

El **primer usuario que se registra es Administrador**. Los siguientes quedan como *Pendiente* hasta que un administrador les asigne un rol en **Usuarios y roles**. La restricción se aplica en la base de datos (políticas RLS), no solo en el menú.

### Lectura de facturas de proveedores

En **Compras → Nueva compra** arrastra el PDF o la foto de la factura. La factura se muestra a la izquierda y el formulario a la derecha, ya lleno:

- Cabecera: RUC y razón social del emisor (si el proveedor no existe, se crea), serie-número, fecha de emisión y vencimiento, forma de pago.
- Detalle: cada línea con cantidad, unidad, descripción y precio. Se empareja con tus productos por nombre; si no existe se crea, o se registra como gasto/servicio sin stock.
- Totales: op. gravada, IGV y total, y se verifica que las líneas cuadren con el total.
- **Detracción (SPOT)**: código del bien o servicio, porcentaje, monto y cuenta del proveedor en el Banco de la Nación. Al pagar se separa el neto al proveedor y el depósito de la detracción.

Los PDF electrónicos se leen directamente (sin internet); las fotos y PDF escaneados usan OCR con Tesseract.js.

### Planillas

Parámetros en `src/lib/planilla.ts`: RMV S/ 1,230 (desde oct. 2026), ONP 13 %, AFP 10 % + prima 1.37 % + comisión sobre flujo, EsSalud 9 %, bonificación extraordinaria 9 %. Cálculo referencial del régimen general (no incluye renta de 5.ª categoría ni horas extra).

## 1. Ejecutarlo en tu PC (modo demo)

Necesitas [Node.js](https://nodejs.org) (versión LTS).

```bash
npm install
npm run dev
```

Abre la dirección que aparece (por ejemplo http://localhost:5173).
Usuarios demo (contraseña `demo123`): `admin@nexoerp.pe`, `ventas@nexoerp.pe`, `almacen@nexoerp.pe`, `contabilidad@nexoerp.pe`. Los datos se guardan en tu navegador.

## 2. Conectarlo a Supabase (gratis, datos en la nube)

1. Crea una cuenta y un proyecto nuevo en https://supabase.com (plan Free).
2. Ve a **SQL Editor → New query**, pega el contenido de `supabase/schema.sql` y pulsa **Run**. Luego haz lo mismo con `supabase/migracion-v2.sql` y `supabase/migracion-v3.sql`.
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

- Renta de 5.ª categoría y horas extra en planillas
- Notas de crédito y devoluciones
- Varios almacenes y transferencias entre ellos
- Facturación electrónica SUNAT (requiere certificado digital y un OSE/PSE)
- Operaciones de stock como funciones SQL (RPC) para mayor seguridad con muchos usuarios simultáneos
