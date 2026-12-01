-- =====================================================================
--  NexoERP · Migración v7 · Recursos Humanos completo
--  - Legajo del trabajador (contrato, nacimiento, contacto, cuenta sueldo, CUSPP)
--  - Tipos de ausencia: vacaciones, permiso, descanso médico, licencia
--  - Adelantos de sueldo y préstamos (se descuentan en la planilla)
--  Se puede ejecutar más de una vez sin problema.
-- =====================================================================

-- 1) Legajo del trabajador
alter table empleados add column if not exists tipo_contrato text;
alter table empleados add column if not exists fin_contrato date;
alter table empleados add column if not exists fecha_nacimiento date;
alter table empleados add column if not exists telefono text;
alter table empleados add column if not exists direccion text;
alter table empleados add column if not exists banco text;
alter table empleados add column if not exists cuenta_sueldo text;
alter table empleados add column if not exists cci text;
alter table empleados add column if not exists cuspp text;
alter table empleados add column if not exists contacto_emergencia text;
alter table empleados add column if not exists telefono_emergencia text;

-- 2) Tipo de ausencia (vacío = vacaciones)
alter table vacaciones add column if not exists tipo text;

-- 3) Adelantos y préstamos
create table if not exists adelantos (
  id text primary key,
  empleado_id text not null,
  empleado_nombre text not null,
  fecha date not null default current_date,
  tipo text not null default 'ADELANTO' check (tipo in ('ADELANTO','PRÉSTAMO')),
  monto numeric(12,2) not null check (monto > 0),
  cuotas integer not null default 1 check (cuotas between 1 and 36),
  cuota numeric(12,2) not null,
  saldo numeric(12,2) not null,
  motivo text,
  estado text not null default 'PENDIENTE' check (estado in ('PENDIENTE','APROBADO','RECHAZADO','CANCELADO')),
  solicitado_por text not null default '',
  descuentos jsonb not null default '[]'::jsonb,
  created_at timestamptz default now()
);
create index if not exists idx_adelantos_empleado on adelantos(empleado_id);

-- Administrador y Contador gestionan todo; cada trabajador ve y solicita solo los suyos
alter table adelantos enable row level security;
drop policy if exists "adelantos ver" on adelantos;
drop policy if exists "adelantos pedir" on adelantos;
drop policy if exists "adelantos resolver" on adelantos;
drop policy if exists "adelantos borrar" on adelantos;
create policy "adelantos ver" on adelantos for select to authenticated
  using (public.mi_rol() in ('Administrador','Contador') or empleado_id = public.mi_empleado_id());
create policy "adelantos pedir" on adelantos for insert to authenticated
  with check (public.mi_rol() in ('Administrador','Contador') or (empleado_id = public.mi_empleado_id() and estado = 'PENDIENTE'));
create policy "adelantos resolver" on adelantos for update to authenticated
  using (public.mi_rol() in ('Administrador','Contador')) with check (public.mi_rol() in ('Administrador','Contador'));
create policy "adelantos borrar" on adelantos for delete to authenticated
  using (public.mi_rol() in ('Administrador','Contador'));
grant select, insert, update, delete on adelantos to authenticated;

-- 4) El portal del trabajador devuelve también los nuevos datos del legajo
--    (mi_empleado() ya devuelve la fila completa de empleados: no requiere cambios)

notify pgrst, 'reload schema';
