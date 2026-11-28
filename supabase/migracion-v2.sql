-- =====================================================================
--  NexoERP v2 · Cuentas por cobrar/pagar, cotizaciones, planillas,
--  usuarios y roles. Ejecútalo DESPUÉS de schema.sql (es idempotente).
-- =====================================================================

-- Ventas y compras al crédito
alter table ventas  add column if not exists condicion text not null default 'CONTADO' check (condicion in ('CONTADO','CREDITO'));
alter table ventas  add column if not exists vencimiento date;
alter table ventas  add column if not exists pagado numeric(12,2);
alter table ventas  add column if not exists cotizacion_numero text;
alter table compras add column if not exists condicion text not null default 'CONTADO' check (condicion in ('CONTADO','CREDITO'));
alter table compras add column if not exists vencimiento date;
alter table compras add column if not exists pagado numeric(12,2);
update ventas  set pagado = total where pagado is null and condicion = 'CONTADO';
update compras set pagado = total where pagado is null and condicion = 'CONTADO';

-- Empleados: régimen de pensiones y asignación familiar
alter table empleados add column if not exists sistema_pension text not null default 'ONP'
  check (sistema_pension in ('ONP','AFP Habitat','AFP Integra','AFP Prima','AFP Profuturo'));
alter table empleados add column if not exists asignacion_familiar text not null default 'NO' check (asignacion_familiar in ('SI','NO'));

create table if not exists pagos (
  id text primary key,
  fecha date not null,
  tipo text not null check (tipo in ('COBRO','PAGO')),
  documento_id text not null,
  documento_numero text not null,
  tercero text not null,
  monto numeric(12,2) not null check (monto > 0),
  metodo text default 'Transferencia',
  created_at timestamptz default now()
);

create table if not exists cotizaciones (
  id text primary key,
  numero text not null unique,
  fecha date not null,
  validez date not null,
  cliente_id text references clientes(id) on delete set null,
  cliente_nombre text not null,
  cliente_doc text default '-',
  items jsonb not null default '[]',
  subtotal numeric(12,2) not null,
  igv numeric(12,2) not null,
  total numeric(12,2) not null,
  estado text not null default 'PENDIENTE' check (estado in ('PENDIENTE','ACEPTADA','RECHAZADA','FACTURADA')),
  observaciones text default '',
  venta_numero text,
  created_at timestamptz default now()
);

create table if not exists planillas (
  id text primary key,
  periodo text not null,
  tipo text not null check (tipo in ('MENSUAL','GRATIFICACION','CTS')),
  detalle jsonb not null default '[]',
  total_bruto numeric(12,2) not null,
  total_descuentos numeric(12,2) not null,
  total_neto numeric(12,2) not null,
  total_essalud numeric(12,2) not null default 0,
  estado text not null default 'CALCULADA' check (estado in ('CALCULADA','PAGADA')),
  created_at timestamptz default now(),
  unique (periodo, tipo)
);

create table if not exists perfiles (
  id text primary key,
  email text not null unique,
  nombre text default '',
  rol text not null default 'Pendiente' check (rol in ('Administrador','Vendedor','Almacén','Contador','Pendiente')),
  activo boolean not null default true,
  created_at timestamptz default now()
);

create index if not exists idx_pagos_doc on pagos(documento_id);
create index if not exists idx_ventas_credito on ventas(condicion) where condicion = 'CREDITO';

-- ---------------------------------------------------------------------
--  Roles: funciones de apoyo (se ejecutan con permisos del dueño)
-- ---------------------------------------------------------------------
create or replace function public.mi_rol() returns text
language sql stable security definer set search_path = public as $$
  select rol from perfiles where lower(email) = lower(auth.jwt() ->> 'email') and activo
$$;

-- Crea el perfil del usuario que inicia sesión. El PRIMER usuario es Administrador;
-- los siguientes quedan "Pendiente" hasta que un administrador les asigne un rol.
create or replace function public.registrar_perfil() returns perfiles
language plpgsql security definer set search_path = public as $$
declare
  p perfiles;
  e text := lower(auth.jwt() ->> 'email');
begin
  if e is null then raise exception 'No autenticado'; end if;
  select * into p from perfiles where lower(email) = e;
  if found then return p; end if;
  insert into perfiles (id, email, nombre, rol)
  values (gen_random_uuid()::text, e, split_part(e, '@', 1),
          case when exists (select 1 from perfiles) then 'Pendiente' else 'Administrador' end)
  returning * into p;
  return p;
end $$;

revoke all on function public.mi_rol() from public;
revoke all on function public.registrar_perfil() from public;
grant execute on function public.mi_rol() to authenticated;
grant execute on function public.registrar_perfil() to authenticated;

-- ---------------------------------------------------------------------
--  Seguridad: solo usuarios ACTIVOS con rol asignado acceden a los datos.
--  Personal y planillas: solo Administrador y Contador.
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['empresa','clientes','proveedores','productos','ventas','compras','kardex','finanzas','pagos','cotizaciones']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "usuarios autenticados" on %I', t);
    execute format('drop policy if exists "usuarios activos" on %I', t);
    execute format($p$create policy "usuarios activos" on %I for all to authenticated
                    using (coalesce(public.mi_rol(), 'Pendiente') <> 'Pendiente')
                    with check (coalesce(public.mi_rol(), 'Pendiente') <> 'Pendiente')$p$, t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;

  foreach t in array array['empleados','planillas']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "usuarios autenticados" on %I', t);
    execute format('drop policy if exists "rrhh" on %I', t);
    execute format($p$create policy "rrhh" on %I for all to authenticated
                    using (public.mi_rol() in ('Administrador','Contador'))
                    with check (public.mi_rol() in ('Administrador','Contador'))$p$, t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;
end $$;

alter table perfiles enable row level security;
drop policy if exists "ver perfiles" on perfiles;
drop policy if exists "admin gestiona perfiles" on perfiles;
create policy "ver perfiles" on perfiles for select to authenticated
  using (lower(email) = lower(auth.jwt() ->> 'email') or public.mi_rol() = 'Administrador');
create policy "admin gestiona perfiles" on perfiles for update to authenticated
  using (public.mi_rol() = 'Administrador') with check (public.mi_rol() = 'Administrador');
grant select, update on perfiles to authenticated;
