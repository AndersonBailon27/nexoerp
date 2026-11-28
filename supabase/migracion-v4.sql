-- =====================================================================
--  NexoERP v4 · Órdenes de compra, almacenes y traslados, caja (POS),
--  historial de cambios, archivo digital de comprobantes, categorías de
--  gasto, guías y constancias de detracción. Idempotente.
-- =====================================================================

-- Compras: categoría, archivo original, guías, orden vinculada y constancia de detracción
alter table compras add column if not exists categoria text;
alter table compras add column if not exists archivo text;
alter table compras add column if not exists guias jsonb not null default '[]';
alter table compras add column if not exists orden_id text;
alter table compras add column if not exists detraccion_constancia text;
alter table compras add column if not exists detraccion_fecha date;

-- Productos: stock en almacenes secundarios (el principal tiene el resto)
alter table productos add column if not exists stock_almacenes jsonb not null default '{}';

create table if not exists ordenes_compra (
  id text primary key,
  numero text not null unique,
  fecha date not null,
  fecha_entrega date,
  proveedor_id text,
  proveedor_nombre text not null,
  items jsonb not null default '[]',
  subtotal numeric(12,2) not null default 0,
  igv numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  estado text not null default 'PENDIENTE' check (estado in ('PENDIENTE','APROBADA','RECIBIDA','ANULADA')),
  observaciones text default '',
  compra_numero text,
  created_at timestamptz default now()
);

create table if not exists almacenes (
  id text primary key,
  nombre text not null,
  direccion text default '',
  principal boolean not null default false,
  created_at timestamptz default now()
);

create table if not exists traslados (
  id text primary key,
  numero text not null unique,
  fecha date not null,
  origen_id text not null,
  origen text not null,
  destino_id text not null,
  destino text not null,
  items jsonb not null default '[]',
  motivo text default '',
  created_at timestamptz default now()
);

create table if not exists cajas (
  id text primary key,
  usuario text not null,
  apertura timestamptz not null,
  monto_inicial numeric(12,2) not null default 0,
  cierre timestamptz,
  ventas numeric(12,2) not null default 0,
  otros_medios numeric(12,2) not null default 0,
  esperado numeric(12,2),
  contado numeric(12,2),
  diferencia numeric(12,2),
  estado text not null default 'ABIERTA' check (estado in ('ABIERTA','CERRADA')),
  created_at timestamptz default now()
);

create table if not exists auditoria (
  id text primary key,
  fecha timestamptz not null default now(),
  usuario text not null,
  accion text not null check (accion in ('CREAR','EDITAR','ELIMINAR')),
  tabla text not null,
  registro_id text,
  resumen text default '',
  created_at timestamptz default now()
);
create index if not exists idx_auditoria_fecha on auditoria(fecha desc);

insert into almacenes (id, nombre, direccion, principal)
values ('alm-principal', 'Almacén principal', '', true)
on conflict (id) do nothing;

-- Seguridad: los usuarios activos usan las tablas nuevas
do $$
declare t text;
begin
  foreach t in array array['ordenes_compra','almacenes','traslados','cajas']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "usuarios activos" on %I', t);
    execute format($p$create policy "usuarios activos" on %I for all to authenticated
                    using (coalesce(public.mi_rol(), 'Pendiente') <> 'Pendiente')
                    with check (coalesce(public.mi_rol(), 'Pendiente') <> 'Pendiente')$p$, t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;
end $$;

-- Historial: cualquier usuario activo registra, solo el administrador lo lee; nadie lo edita ni borra
alter table auditoria enable row level security;
drop policy if exists "registrar cambios" on auditoria;
drop policy if exists "admin lee historial" on auditoria;
create policy "registrar cambios" on auditoria for insert to authenticated
  with check (coalesce(public.mi_rol(), 'Pendiente') <> 'Pendiente');
create policy "admin lee historial" on auditoria for select to authenticated
  using (public.mi_rol() = 'Administrador');
grant select, insert on auditoria to authenticated;

-- Archivo digital: bucket privado para los PDF e imágenes de los comprobantes
insert into storage.buckets (id, name, public, file_size_limit)
values ('comprobantes', 'comprobantes', false, 20971520)
on conflict (id) do nothing;

drop policy if exists "comprobantes leer" on storage.objects;
drop policy if exists "comprobantes subir" on storage.objects;
drop policy if exists "comprobantes borrar" on storage.objects;
create policy "comprobantes leer" on storage.objects for select to authenticated
  using (bucket_id = 'comprobantes' and coalesce(public.mi_rol(), 'Pendiente') <> 'Pendiente');
create policy "comprobantes subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'comprobantes' and coalesce(public.mi_rol(), 'Pendiente') <> 'Pendiente');
create policy "comprobantes borrar" on storage.objects for delete to authenticated
  using (bucket_id = 'comprobantes' and public.mi_rol() = 'Administrador');
