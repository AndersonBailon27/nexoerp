-- =====================================================================
--  NexoERP v5 · Gastos de trabajadores (boletas y tickets por reembolsar)
--  Cada trabajador ve y registra los suyos; Administrador y Contador
--  ven todos, los aprueban o rechazan y registran el reembolso. Idempotente.
-- =====================================================================

create table if not exists gastos (
  id text primary key,
  fecha date not null,
  usuario text not null,              -- correo de quien lo registró
  trabajador text not null,           -- a quién se le devuelve
  empleado_id text,
  tipo_doc text not null default 'BOLETA' check (tipo_doc in ('BOLETA','FACTURA','TICKET','RECIBO','OTRO')),
  numero text,
  proveedor_ruc text,
  proveedor_nombre text not null default '',
  descripcion text not null default '',
  categoria text not null default 'Otros gastos',
  total numeric(12,2) not null check (total > 0),
  igv numeric(12,2) not null default 0,
  archivo text,
  estado text not null default 'PENDIENTE' check (estado in ('PENDIENTE','APROBADO','RECHAZADO','REEMBOLSADO')),
  observacion text,
  revisado_por text,
  metodo_reembolso text,
  fecha_reembolso date,
  created_at timestamptz default now()
);
create index if not exists idx_gastos_usuario on gastos(usuario);

alter table gastos enable row level security;
drop policy if exists "gastos ver" on gastos;
drop policy if exists "gastos registrar" on gastos;
drop policy if exists "gastos revisar" on gastos;
drop policy if exists "gastos borrar" on gastos;

-- Ver: los propios, o todos si es Administrador / Contador
create policy "gastos ver" on gastos for select to authenticated
  using (coalesce(public.mi_rol(), 'Pendiente') in ('Administrador','Contador')
         or (coalesce(public.mi_rol(), 'Pendiente') <> 'Pendiente' and usuario = auth.jwt() ->> 'email'));
-- Registrar: cualquier usuario activo, siempre a su nombre de usuario y en estado pendiente
create policy "gastos registrar" on gastos for insert to authenticated
  with check (coalesce(public.mi_rol(), 'Pendiente') <> 'Pendiente' and usuario = auth.jwt() ->> 'email' and estado = 'PENDIENTE');
-- Aprobar, rechazar y reembolsar: solo Administrador / Contador
create policy "gastos revisar" on gastos for update to authenticated
  using (public.mi_rol() in ('Administrador','Contador'))
  with check (public.mi_rol() in ('Administrador','Contador'));
-- Eliminar: el propio mientras está pendiente, o el Administrador
create policy "gastos borrar" on gastos for delete to authenticated
  using (public.mi_rol() = 'Administrador' or (usuario = auth.jwt() ->> 'email' and estado = 'PENDIENTE'));

grant select, insert, update, delete on gastos to authenticated;
