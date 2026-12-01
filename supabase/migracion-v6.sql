-- =====================================================================
--  NexoERP v6 · Notas de crédito de venta, dólares, listas de precios,
--  código de barras, facturación electrónica (Nubefact), consulta RUC/DNI,
--  retenciones y percepciones, bancos y conciliación, presupuestos,
--  activos fijos, lotes y vencimientos, asistencia, vacaciones y portal
--  del trabajador. Idempotente: se puede ejecutar más de una vez.
-- =====================================================================

-- Clientes y proveedores
alter table clientes    add column if not exists lista_precio text default 'MINORISTA';
alter table clientes    add column if not exists buen_contribuyente boolean default false;
alter table proveedores add column if not exists lista_precio text;
alter table proveedores add column if not exists buen_contribuyente boolean default false;

-- Productos
alter table productos add column if not exists codigo_barras text;
alter table productos add column if not exists precio_mayorista numeric(12,2) default 0;
alter table productos add column if not exists cantidad_mayorista numeric(12,2) default 0;
alter table productos add column if not exists maneja_lotes boolean default false;
create index if not exists idx_productos_barras on productos(codigo_barras);

-- Ventas: notas de crédito, moneda y estado ante SUNAT
alter table ventas drop constraint if exists ventas_tipo_comprobante_check;
alter table ventas add constraint ventas_tipo_comprobante_check check (tipo_comprobante in ('BOLETA','FACTURA','NOTA DE VENTA','NOTA DE CREDITO'));
alter table ventas add column if not exists moneda text not null default 'PEN';
alter table ventas add column if not exists tipo_cambio numeric(8,3);
alter table ventas add column if not exists referencia text;
alter table ventas add column if not exists motivo text;
alter table ventas add column if not exists sunat_estado text;
alter table ventas add column if not exists sunat_mensaje text;
alter table ventas add column if not exists sunat_enlace text;
alter table ventas add column if not exists sunat_hash text;

-- Compras: moneda, retención y percepción del IGV
alter table compras add column if not exists moneda text not null default 'PEN';
alter table compras add column if not exists tipo_cambio numeric(8,3);
alter table compras add column if not exists retencion numeric(12,2);
alter table compras add column if not exists percepcion numeric(12,2);

-- Empresa y empleados
alter table empresa add column if not exists agente_retencion boolean default false;
alter table empresa add column if not exists serie_factura text default 'F001';
alter table empresa add column if not exists serie_boleta text default 'B001';
alter table empleados add column if not exists email text;
alter table empleados add column if not exists fecha_cese date;

-- Tokens de servicios externos: solo el administrador (y la función del servidor)
create table if not exists config_privada (
  id text primary key,
  facturador text not null default 'NINGUNO',
  facturador_ruta text,
  facturador_token text,
  consulta_token text,
  envio_automatico boolean not null default true,
  created_at timestamptz default now()
);

create table if not exists cuentas_bancarias (
  id text primary key, banco text not null, nombre text not null, numero text not null, cci text,
  moneda text not null default 'PEN', saldo_inicial numeric(14,2) not null default 0, activa boolean not null default true,
  created_at timestamptz default now()
);
create table if not exists movimientos_banco (
  id text primary key, cuenta_id text not null references cuentas_bancarias(id) on delete cascade,
  fecha date not null, descripcion text not null default '', monto numeric(14,2) not null, referencia text,
  conciliado boolean not null default false, finanza_id text, created_at timestamptz default now()
);
create index if not exists idx_movbanco_cuenta on movimientos_banco(cuenta_id, fecha);

create table if not exists presupuestos (
  id text primary key, periodo text not null, categoria text not null, tipo text not null default 'EGRESO',
  monto numeric(14,2) not null default 0, created_at timestamptz default now()
);

create table if not exists activos (
  id text primary key, codigo text not null, nombre text not null, tipo text not null, fecha_adquisicion date not null,
  costo numeric(14,2) not null, tasa numeric(6,2) not null, valor_residual numeric(14,2) not null default 0,
  ubicacion text, responsable text, estado text not null default 'ACTIVO' check (estado in ('ACTIVO','BAJA')), fecha_baja date,
  created_at timestamptz default now()
);

create table if not exists lotes (
  id text primary key, producto_id text not null, producto_nombre text not null, lote text not null, vencimiento date not null,
  cantidad numeric(12,2) not null default 0, inicial numeric(12,2) not null default 0, referencia text,
  created_at timestamptz default now()
);
create index if not exists idx_lotes_producto on lotes(producto_id, vencimiento);

create table if not exists asistencias (
  id text primary key, empleado_id text not null, empleado_nombre text not null, fecha date not null,
  entrada text, salida text, estado text not null default 'PRESENTE' check (estado in ('PRESENTE','TARDANZA','FALTA','PERMISO','VACACIONES')),
  observacion text, created_at timestamptz default now()
);
create index if not exists idx_asistencias on asistencias(empleado_id, fecha);

create table if not exists vacaciones (
  id text primary key, empleado_id text not null, empleado_nombre text not null, desde date not null, hasta date not null,
  dias integer not null, estado text not null default 'PENDIENTE' check (estado in ('PENDIENTE','APROBADA','RECHAZADA')),
  motivo text, solicitado_por text not null default '', created_at timestamptz default now()
);

-- ---------------------------------------------------------------------
--  Funciones del portal del trabajador (solo devuelven SUS datos)
-- ---------------------------------------------------------------------
create or replace function public.mi_empleado_id() returns text
language sql stable security definer set search_path = public as $$
  select id from empleados where lower(email) = lower(auth.jwt() ->> 'email') and estado = 'ACTIVO' limit 1
$$;
create or replace function public.mi_empleado() returns setof empleados
language sql stable security definer set search_path = public as $$
  select * from empleados where lower(email) = lower(auth.jwt() ->> 'email') and estado = 'ACTIVO' limit 1
$$;
create or replace function public.mis_boletas() returns table (planilla_id text, periodo text, tipo text, estado text, linea jsonb)
language sql stable security definer set search_path = public as $$
  select p.id, p.periodo, p.tipo, p.estado, l
  from planillas p, jsonb_array_elements(p.detalle) l
  where l ->> 'empleado_id' = public.mi_empleado_id()
  order by p.periodo desc
$$;
revoke all on function public.mi_empleado_id() from public;
revoke all on function public.mi_empleado() from public;
revoke all on function public.mis_boletas() from public;
grant execute on function public.mi_empleado_id() to authenticated;
grant execute on function public.mi_empleado() to authenticated;
grant execute on function public.mis_boletas() to authenticated;

-- ---------------------------------------------------------------------
--  Seguridad
-- ---------------------------------------------------------------------
alter table config_privada enable row level security;
drop policy if exists "solo administrador" on config_privada;
create policy "solo administrador" on config_privada for all to authenticated
  using (public.mi_rol() = 'Administrador') with check (public.mi_rol() = 'Administrador');
grant select, insert, update, delete on config_privada to authenticated;

-- Finanzas de la empresa: Administrador y Contador
do $$
declare t text;
begin
  foreach t in array array['cuentas_bancarias','movimientos_banco','presupuestos','activos']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "finanzas" on %I', t);
    execute format($p$create policy "finanzas" on %I for all to authenticated
                    using (public.mi_rol() in ('Administrador','Contador'))
                    with check (public.mi_rol() in ('Administrador','Contador'))$p$, t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;
end $$;

-- Lotes: todos los usuarios activos (las ventas descuentan lotes)
alter table lotes enable row level security;
drop policy if exists "usuarios activos" on lotes;
create policy "usuarios activos" on lotes for all to authenticated
  using (coalesce(public.mi_rol(), 'Pendiente') <> 'Pendiente') with check (coalesce(public.mi_rol(), 'Pendiente') <> 'Pendiente');
grant select, insert, update, delete on lotes to authenticated;

-- Asistencia: RRHH ve y edita todo; cada trabajador marca y ve la suya
alter table asistencias enable row level security;
drop policy if exists "asistencia ver" on asistencias;
drop policy if exists "asistencia marcar" on asistencias;
drop policy if exists "asistencia editar" on asistencias;
drop policy if exists "asistencia borrar" on asistencias;
create policy "asistencia ver" on asistencias for select to authenticated
  using (public.mi_rol() in ('Administrador','Contador') or empleado_id = public.mi_empleado_id());
create policy "asistencia marcar" on asistencias for insert to authenticated
  with check (public.mi_rol() in ('Administrador','Contador') or (empleado_id = public.mi_empleado_id() and fecha = current_date));
create policy "asistencia editar" on asistencias for update to authenticated
  using (public.mi_rol() in ('Administrador','Contador') or (empleado_id = public.mi_empleado_id() and fecha = current_date))
  with check (public.mi_rol() in ('Administrador','Contador') or (empleado_id = public.mi_empleado_id() and fecha = current_date));
create policy "asistencia borrar" on asistencias for delete to authenticated using (public.mi_rol() in ('Administrador','Contador'));
grant select, insert, update, delete on asistencias to authenticated;

-- Vacaciones: el trabajador solicita y ve las suyas; RRHH aprueba
alter table vacaciones enable row level security;
drop policy if exists "vacaciones ver" on vacaciones;
drop policy if exists "vacaciones pedir" on vacaciones;
drop policy if exists "vacaciones resolver" on vacaciones;
drop policy if exists "vacaciones borrar" on vacaciones;
create policy "vacaciones ver" on vacaciones for select to authenticated
  using (public.mi_rol() in ('Administrador','Contador') or empleado_id = public.mi_empleado_id());
create policy "vacaciones pedir" on vacaciones for insert to authenticated
  with check (public.mi_rol() in ('Administrador','Contador') or (empleado_id = public.mi_empleado_id() and estado = 'PENDIENTE'));
create policy "vacaciones resolver" on vacaciones for update to authenticated
  using (public.mi_rol() in ('Administrador','Contador')) with check (public.mi_rol() in ('Administrador','Contador'));
create policy "vacaciones borrar" on vacaciones for delete to authenticated
  using (public.mi_rol() in ('Administrador','Contador') or (empleado_id = public.mi_empleado_id() and estado = 'PENDIENTE'));
grant select, insert, update, delete on vacaciones to authenticated;
