-- =====================================================================
--  NexoERP · Esquema de base de datos para Supabase (PostgreSQL)
--  Cómo usarlo: Supabase > SQL Editor > New query > pega todo > Run
-- =====================================================================

create table if not exists empresa (
  id text primary key,
  razon_social text not null,
  ruc text not null,
  direccion text default '',
  telefono text default '',
  email text default '',
  created_at timestamptz default now()
);

create table if not exists clientes (
  id text primary key,
  tipo_doc text not null check (tipo_doc in ('DNI','RUC','CE')),
  num_doc text not null unique,
  razon_social text not null,
  email text default '',
  telefono text default '',
  direccion text default '',
  created_at timestamptz default now()
);

create table if not exists proveedores (
  id text primary key,
  tipo_doc text not null check (tipo_doc in ('DNI','RUC','CE')),
  num_doc text not null unique,
  razon_social text not null,
  email text default '',
  telefono text default '',
  direccion text default '',
  created_at timestamptz default now()
);

create table if not exists productos (
  id text primary key,
  codigo text not null unique,
  nombre text not null,
  categoria text default 'Otros',
  unidad text default 'UND',
  precio_compra numeric(12,2) not null default 0,
  precio_venta numeric(12,2) not null default 0,
  stock numeric(12,2) not null default 0,
  stock_minimo numeric(12,2) not null default 0,
  created_at timestamptz default now()
);

create table if not exists ventas (
  id text primary key,
  numero text not null unique,
  fecha date not null,
  tipo_comprobante text not null check (tipo_comprobante in ('BOLETA','FACTURA','NOTA DE VENTA')),
  cliente_id text references clientes(id) on delete set null,
  cliente_nombre text not null,
  cliente_doc text default '-',
  metodo_pago text default 'Efectivo',
  items jsonb not null default '[]',
  subtotal numeric(12,2) not null,
  igv numeric(12,2) not null,
  total numeric(12,2) not null,
  estado text not null default 'EMITIDA' check (estado in ('EMITIDA','ANULADA')),
  created_at timestamptz default now()
);

create table if not exists compras (
  id text primary key,
  numero text not null unique,
  fecha date not null,
  proveedor_id text references proveedores(id) on delete set null,
  proveedor_nombre text not null,
  documento text default '',
  items jsonb not null default '[]',
  subtotal numeric(12,2) not null,
  igv numeric(12,2) not null,
  total numeric(12,2) not null,
  estado text not null default 'REGISTRADA' check (estado in ('REGISTRADA','ANULADA')),
  created_at timestamptz default now()
);

create table if not exists kardex (
  id text primary key,
  fecha timestamptz not null default now(),
  producto_id text references productos(id) on delete cascade,
  producto_nombre text not null,
  tipo text not null check (tipo in ('ENTRADA','SALIDA','AJUSTE')),
  cantidad numeric(12,2) not null,
  stock_resultante numeric(12,2) not null,
  referencia text default '',
  created_at timestamptz default now()
);

create table if not exists finanzas (
  id text primary key,
  fecha date not null,
  tipo text not null check (tipo in ('INGRESO','EGRESO')),
  categoria text not null,
  descripcion text default '',
  monto numeric(12,2) not null check (monto >= 0),
  referencia text,
  created_at timestamptz default now()
);

create table if not exists empleados (
  id text primary key,
  dni text not null unique,
  nombres text not null,
  cargo text not null,
  area text default 'Otros',
  sueldo numeric(12,2) not null default 0,
  fecha_ingreso date not null,
  estado text not null default 'ACTIVO' check (estado in ('ACTIVO','CESADO')),
  created_at timestamptz default now()
);

create index if not exists idx_ventas_fecha on ventas(fecha);
create index if not exists idx_compras_fecha on compras(fecha);
create index if not exists idx_kardex_producto on kardex(producto_id);
create index if not exists idx_finanzas_fecha on finanzas(fecha);

-- ---------------------------------------------------------------------
--  Seguridad (Row Level Security): solo usuarios que iniciaron sesión
--  pueden leer y escribir. Nadie anónimo puede ver tus datos.
-- ---------------------------------------------------------------------
grant usage on schema public to anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['empresa','clientes','proveedores','productos','ventas','compras','kardex','finanzas','empleados']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "usuarios autenticados" on %I', t);
    execute format('create policy "usuarios autenticados" on %I for all to authenticated using (true) with check (true)', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;
end $$;

-- Datos iniciales de la empresa (edítalos luego desde Configuración)
insert into empresa (id, razon_social, ruc, direccion, telefono, email)
values ('principal', 'Mi Empresa S.A.C.', '20000000001', 'Lima, Perú', '', '')
on conflict (id) do nothing;
