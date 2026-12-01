-- =====================================================================
--  NexoERP · Migración v8 · Roles detallados
--  Roles: Administrador, Gerente, Vendedor, Cajero, Almacén, Compras,
--         Contador, Tesorería, RR.HH. (y Pendiente = cuenta sin aprobar)
--  Ajusta la seguridad de la base de datos a cada rol.
--  Requiere haber ejecutado antes la v7. Se puede ejecutar más de una vez.
-- =====================================================================

-- 1) Nuevos roles permitidos
alter table perfiles drop constraint if exists perfiles_rol_check;
alter table perfiles add constraint perfiles_rol_check
  check (rol in ('Administrador','Gerente','Vendedor','Cajero','Almacén','Compras','Contador','Tesorería','RR.HH.','Pendiente'));

-- 2) Ayudante: ¿el usuario actual tiene alguno de estos roles?
create or replace function public.rol_en(variadic roles text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.mi_rol(), 'Pendiente') = any(roles)
$$;
revoke all on function public.rol_en(text[]) from public;
grant execute on function public.rol_en(text[]) to authenticated;

-- 3) Empleados y planillas: gestionan Administrador, Gerente y RR.HH.; el Contador solo consulta
do $$
declare t text;
begin
  foreach t in array array['empleados','planillas']
  loop
    execute format('drop policy if exists "rrhh" on %I', t);
    execute format('drop policy if exists "rrhh ver" on %I', t);
    execute format('drop policy if exists "rrhh gestionar" on %I', t);
    execute format($p$create policy "rrhh ver" on %I for select to authenticated
                    using (public.rol_en('Administrador','Gerente','RR.HH.','Contador'))$p$, t);
    execute format($p$create policy "rrhh gestionar" on %I for all to authenticated
                    using (public.rol_en('Administrador','Gerente','RR.HH.'))
                    with check (public.rol_en('Administrador','Gerente','RR.HH.'))$p$, t);
  end loop;
end $$;

-- 4) Bancos y activos: Administrador, Gerente, Contador y Tesorería
do $$
declare t text;
begin
  foreach t in array array['cuentas_bancarias','movimientos_banco','activos']
  loop
    execute format('drop policy if exists "finanzas" on %I', t);
    execute format($p$create policy "finanzas" on %I for all to authenticated
                    using (public.rol_en('Administrador','Gerente','Contador','Tesorería'))
                    with check (public.rol_en('Administrador','Gerente','Contador','Tesorería'))$p$, t);
  end loop;
end $$;
-- Presupuestos: además Compras puede consultarlos
drop policy if exists "finanzas" on presupuestos;
drop policy if exists "presupuestos ver" on presupuestos;
drop policy if exists "presupuestos gestionar" on presupuestos;
create policy "presupuestos ver" on presupuestos for select to authenticated
  using (public.rol_en('Administrador','Gerente','Contador','Tesorería','Compras'));
create policy "presupuestos gestionar" on presupuestos for all to authenticated
  using (public.rol_en('Administrador','Gerente','Contador','Tesorería'))
  with check (public.rol_en('Administrador','Gerente','Contador','Tesorería'));

-- 5) Asistencia, vacaciones/permisos y adelantos: gestionan Administrador, Gerente y RR.HH.;
--    cada trabajador ve y solicita lo suyo
drop policy if exists "asistencia ver" on asistencias;
drop policy if exists "asistencia marcar" on asistencias;
drop policy if exists "asistencia editar" on asistencias;
drop policy if exists "asistencia borrar" on asistencias;
create policy "asistencia ver" on asistencias for select to authenticated
  using (public.rol_en('Administrador','Gerente','RR.HH.','Contador') or empleado_id = public.mi_empleado_id());
create policy "asistencia marcar" on asistencias for insert to authenticated
  with check (public.rol_en('Administrador','Gerente','RR.HH.') or (empleado_id = public.mi_empleado_id() and fecha = current_date));
create policy "asistencia editar" on asistencias for update to authenticated
  using (public.rol_en('Administrador','Gerente','RR.HH.') or (empleado_id = public.mi_empleado_id() and fecha = current_date))
  with check (public.rol_en('Administrador','Gerente','RR.HH.') or (empleado_id = public.mi_empleado_id() and fecha = current_date));
create policy "asistencia borrar" on asistencias for delete to authenticated
  using (public.rol_en('Administrador','Gerente','RR.HH.'));

drop policy if exists "vacaciones ver" on vacaciones;
drop policy if exists "vacaciones pedir" on vacaciones;
drop policy if exists "vacaciones resolver" on vacaciones;
drop policy if exists "vacaciones borrar" on vacaciones;
create policy "vacaciones ver" on vacaciones for select to authenticated
  using (public.rol_en('Administrador','Gerente','RR.HH.','Contador') or empleado_id = public.mi_empleado_id());
create policy "vacaciones pedir" on vacaciones for insert to authenticated
  with check (public.rol_en('Administrador','Gerente','RR.HH.') or (empleado_id = public.mi_empleado_id() and estado = 'PENDIENTE'));
create policy "vacaciones resolver" on vacaciones for update to authenticated
  using (public.rol_en('Administrador','Gerente','RR.HH.')) with check (public.rol_en('Administrador','Gerente','RR.HH.'));
create policy "vacaciones borrar" on vacaciones for delete to authenticated
  using (public.rol_en('Administrador','Gerente','RR.HH.') or (empleado_id = public.mi_empleado_id() and estado = 'PENDIENTE'));

drop policy if exists "adelantos ver" on adelantos;
drop policy if exists "adelantos pedir" on adelantos;
drop policy if exists "adelantos resolver" on adelantos;
drop policy if exists "adelantos borrar" on adelantos;
create policy "adelantos ver" on adelantos for select to authenticated
  using (public.rol_en('Administrador','Gerente','RR.HH.','Contador') or empleado_id = public.mi_empleado_id());
create policy "adelantos pedir" on adelantos for insert to authenticated
  with check (public.rol_en('Administrador','Gerente','RR.HH.') or (empleado_id = public.mi_empleado_id() and estado = 'PENDIENTE'));
create policy "adelantos resolver" on adelantos for update to authenticated
  using (public.rol_en('Administrador','Gerente','RR.HH.')) with check (public.rol_en('Administrador','Gerente','RR.HH.'));
create policy "adelantos borrar" on adelantos for delete to authenticated
  using (public.rol_en('Administrador','Gerente','RR.HH.'));

-- 6) Gastos del personal: aprueban y reembolsan Administrador, Gerente, Contador y Tesorería
drop policy if exists "gastos ver" on gastos;
drop policy if exists "gastos revisar" on gastos;
create policy "gastos ver" on gastos for select to authenticated
  using (public.rol_en('Administrador','Gerente','Contador','Tesorería')
         or (coalesce(public.mi_rol(), 'Pendiente') <> 'Pendiente' and usuario = auth.jwt() ->> 'email'));
create policy "gastos revisar" on gastos for update to authenticated
  using (public.rol_en('Administrador','Gerente','Contador','Tesorería'))
  with check (public.rol_en('Administrador','Gerente','Contador','Tesorería'));

-- 7) Historial de cambios: lo leen Administrador y Gerente
drop policy if exists "admin lee historial" on auditoria;
create policy "admin lee historial" on auditoria for select to authenticated
  using (public.rol_en('Administrador','Gerente'));

notify pgrst, 'reload schema';
