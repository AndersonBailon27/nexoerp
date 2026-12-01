import { ReactNode, useMemo } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Cake, CalendarCheck2, Calculator, ChevronRight, FileSignature, HandCoins, Palmtree, UserCog, UserMinus, Users, Wallet } from "lucide-react";
import { Badge, PageHeader, StatCard } from "../components/ui";
import { useTable } from "../lib/hooks";
import { asignacion } from "../lib/planilla";
import { diasHasta, edad, esVacacion, saldoVacaciones } from "../lib/personal";
import { cn, fmtDate, fmtMoney, today } from "../lib/utils";

const MODULOS: { to: string; titulo: string; texto: string; icon: ReactNode }[] = [
  { to: "/empleados", titulo: "Empleados y legajo", texto: "Ficha completa, contrato, cuenta sueldo y contacto de emergencia", icon: <UserCog className="h-5 w-5" /> },
  { to: "/asistencia", titulo: "Asistencia", texto: "Entradas, salidas, tardanzas y faltas del día y del mes", icon: <CalendarCheck2 className="h-5 w-5" /> },
  { to: "/vacaciones", titulo: "Vacaciones y permisos", texto: "Saldos, permisos, descansos médicos y licencias", icon: <Palmtree className="h-5 w-5" /> },
  { to: "/adelantos", titulo: "Adelantos y préstamos", texto: "Se descuentan solos en la planilla mensual", icon: <HandCoins className="h-5 w-5" /> },
  { to: "/planillas", titulo: "Planillas y boletas", texto: "Sueldos, gratificaciones, CTS y boletas de pago", icon: <Calculator className="h-5 w-5" /> },
  { to: "/liquidaciones", titulo: "Liquidaciones", texto: "Beneficios sociales al cese del trabajador", icon: <UserMinus className="h-5 w-5" /> },
];

/** Próximo pago laboral obligatorio del calendario peruano. */
function proximosPagos(hoy: string) {
  const y = Number(hoy.slice(0, 4));
  const fechas = [[`${y}-05-15`, "Depósito de CTS (nov–abr)"], [`${y}-07-15`, "Gratificación de Fiestas Patrias"], [`${y}-11-15`, "Depósito de CTS (may–oct)"], [`${y}-12-15`, "Gratificación de Navidad"], [`${y + 1}-05-15`, "Depósito de CTS (nov–abr)"], [`${y + 1}-07-15`, "Gratificación de Fiestas Patrias"]];
  return fechas.filter(([f]) => f >= hoy).slice(0, 2);
}

/** Panel de Recursos Humanos: resumen del personal, alertas y accesos a cada proceso. */
export default function PanelRRHH() {
  const empleados = useTable("empleados");
  const asistencias = useTable("asistencias");
  const vacaciones = useTable("vacaciones");
  const adelantos = useTable("adelantos");
  const planillas = useTable("planillas");
  const hoy = today();
  const mes = hoy.slice(0, 7);

  const activos = empleados.rows.filter((e) => e.estado === "ACTIVO");
  const cesados = empleados.rows.length - activos.length;
  const costoMensual = activos.reduce((a, e) => a + e.sueldo + asignacion(e), 0);
  const asisHoy = asistencias.rows.filter((a) => a.fecha === hoy);
  const ausentes = vacaciones.rows.filter((v) => v.estado === "APROBADA" && v.desde <= hoy && v.hasta >= hoy);
  const vacPend = vacaciones.rows.filter((v) => v.estado === "PENDIENTE");
  const adePend = adelantos.rows.filter((a) => a.estado === "PENDIENTE");
  const adeSaldo = adelantos.rows.filter((a) => a.estado === "APROBADO").reduce((s, a) => s + a.saldo, 0);
  const planillaMes = planillas.rows.find((p) => p.periodo === mes && p.tipo === "MENSUAL");

  const conteo = {
    presentes: asisHoy.filter((a) => a.estado === "PRESENTE").length,
    tardanzas: asisHoy.filter((a) => a.estado === "TARDANZA").length,
    faltas: asisHoy.filter((a) => a.estado === "FALTA").length,
    justificados: new Set([...asisHoy.filter((a) => a.estado === "PERMISO" || a.estado === "VACACIONES").map((a) => a.empleado_id), ...ausentes.map((v) => v.empleado_id)]).size,
  };
  const sinMarcar = Math.max(0, activos.length - conteo.presentes - conteo.tardanzas - conteo.faltas - conteo.justificados);

  const areas = useMemo(() => {
    const m = new Map<string, { n: number; costo: number }>();
    for (const e of activos) { const x = m.get(e.area || "Sin área") ?? { n: 0, costo: 0 }; x.n++; x.costo += e.sueldo; m.set(e.area || "Sin área", x); }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n);
  }, [activos]);
  const maxArea = Math.max(1, ...areas.map(([, x]) => x.n));

  const cumple = activos.filter((e) => e.fecha_nacimiento && e.fecha_nacimiento.slice(5, 7) === hoy.slice(5, 7))
    .sort((a, b) => a.fecha_nacimiento!.slice(8).localeCompare(b.fecha_nacimiento!.slice(8)));

  const alertas: { tono: "red" | "amber" | "blue"; texto: ReactNode; to: string }[] = [
    ...activos.filter((e) => e.fin_contrato && diasHasta(e.fin_contrato, hoy) <= 30).map((e) => {
      const d = diasHasta(e.fin_contrato!, hoy);
      return { tono: d < 0 ? "red" as const : "amber" as const, to: "/empleados", texto: <>Contrato de <b>{e.nombres}</b> {d < 0 ? `venció hace ${-d} día(s)` : d === 0 ? "vence hoy" : `vence en ${d} día(s)`} ({fmtDate(e.fin_contrato!)})</> };
    }),
    ...(vacPend.length ? [{ tono: "blue" as const, to: "/vacaciones", texto: <><b>{vacPend.length}</b> solicitud(es) de vacaciones o permisos por aprobar</> }] : []),
    ...(adePend.length ? [{ tono: "blue" as const, to: "/adelantos", texto: <><b>{adePend.length}</b> adelanto(s) o préstamo(s) por aprobar</> }] : []),
    ...(() => { const acum = activos.filter((e) => saldoVacaciones(e, vacaciones.rows, hoy).disponibles >= 30); return acum.length ? [{ tono: "amber" as const, to: "/vacaciones", texto: acum.length === 1 ? <><b>{acum[0].nombres}</b> acumula {saldoVacaciones(acum[0], vacaciones.rows, hoy).disponibles} días de vacaciones sin gozar</> : <><b>{acum.length}</b> trabajadores acumulan 30 días o más de vacaciones sin gozar (riesgo de indemnización)</> }] : []; })(),
    ...(() => { const inc = activos.filter((e) => !e.cuenta_sueldo || !e.telefono || !e.tipo_contrato); return inc.length ? [{ tono: "amber" as const, to: "/empleados", texto: <><b>{inc.length}</b> legajo(s) incompleto(s): falta cuenta sueldo, teléfono o tipo de contrato</> }] : []; })(),
    ...(!planillaMes && Number(hoy.slice(8)) >= 20 ? [{ tono: "amber" as const, to: "/planillas", texto: <>Aún no se genera la planilla de este mes</> }] : []),
  ];

  return (
    <>
      <PageHeader title="Recursos humanos" subtitle="Resumen del personal, asistencia de hoy, alertas laborales y acceso a cada proceso de RR.HH."
        actions={<><Link className="btn-outline" to="/asistencia"><CalendarCheck2 className="h-4 w-4" /> Tomar asistencia</Link><Link className="btn-primary" to="/planillas"><Calculator className="h-4 w-4" /> Planillas</Link></>} />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Trabajadores activos" value={String(activos.length)} icon={<Users className="h-4 w-4" />} hint={cesados ? `${cesados} cesado(s) en el historial` : "Sin ceses registrados"} />
        <StatCard label="Planilla mensual (sueldos)" value={fmtMoney(costoMensual)} icon={<Wallet className="h-4 w-4" />} tone="green" hint={planillaMes ? `Planilla del mes: ${planillaMes.estado === "PAGADA" ? "pagada" : "calculada, por pagar"}` : "Planilla del mes sin generar"} />
        <StatCard label="Asistieron hoy" value={`${conteo.presentes + conteo.tardanzas} / ${activos.length}`} icon={<CalendarCheck2 className="h-4 w-4" />} tone={conteo.faltas ? "red" : "brand"} hint={`${conteo.tardanzas} tardanza(s) · ${conteo.faltas} falta(s)`} />
        <StatCard label="Por aprobar" value={String(vacPend.length + adePend.length)} icon={<FileSignature className="h-4 w-4" />} tone={vacPend.length + adePend.length ? "amber" : "green"} hint={`Adelantos por descontar: ${fmtMoney(adeSaldo)}`} />
      </div>

      <div className="mb-6 grid gap-6 xl:grid-cols-3">
        <div className="card min-w-0 p-5 xl:col-span-2">
          <div className="mb-3 flex items-center justify-between gap-2"><p className="font-semibold">Alertas y pendientes</p>{!!alertas.length && <Badge tone="amber">{alertas.length}</Badge>}</div>
          {alertas.length ? (
            <ul className="space-y-2">
              {alertas.map((a, i) => (
                <li key={i}>
                  <Link to={a.to} className={cn("flex items-center gap-3 rounded-lg border px-3 py-2 text-sm transition hover:shadow-sm",
                    a.tono === "red" ? "border-red-200 bg-red-50 text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200" : a.tono === "amber" ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200" : "border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-200")}>
                    <AlertTriangle className="h-4 w-4 shrink-0" /><span className="min-w-0 flex-1">{a.texto}</span><ChevronRight className="h-4 w-4 shrink-0 opacity-60" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="rounded-lg bg-emerald-50 px-3 py-6 text-center text-sm text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300">Todo en orden: no hay contratos por vencer ni solicitudes pendientes.</p>}
        </div>

        <div className="card min-w-0 p-5">
          <p className="mb-3 font-semibold">Asistencia de hoy</p>
          <div className="mb-4 flex h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            {([[conteo.presentes, "bg-emerald-500"], [conteo.tardanzas, "bg-amber-400"], [conteo.faltas, "bg-red-500"], [conteo.justificados, "bg-blue-400"]] as [number, string][]).map(([n, c], i) => n > 0 && <div key={i} className={c} style={{ width: `${(n / Math.max(1, activos.length)) * 100}%` }} />)}
          </div>
          <dl className="space-y-2 text-sm">
            {([["Puntuales", conteo.presentes, "bg-emerald-500"], ["Tardanzas", conteo.tardanzas, "bg-amber-400"], ["Faltas", conteo.faltas, "bg-red-500"], ["Vacaciones / permisos", conteo.justificados, "bg-blue-400"], ["Sin marcar", sinMarcar, "bg-slate-300 dark:bg-slate-600"]] as [string, number, string][]).map(([l, n, c]) => (
              <div key={l} className="flex items-center gap-2"><span className={cn("h-2.5 w-2.5 rounded-full", c)} /><dt className="flex-1 text-slate-600 dark:text-slate-300">{l}</dt><dd className="font-semibold tabular-nums">{n}</dd></div>
            ))}
          </dl>
          {!!ausentes.length && <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Fuera hoy</p>
            {ausentes.map((v) => <p key={v.id} className="flex items-center justify-between gap-2 py-0.5 text-sm"><span className="truncate">{v.empleado_nombre}</span><Badge tone={esVacacion(v) ? "green" : "blue"}>{v.tipo ?? "VACACIONES"}</Badge></p>)}
          </div>}
        </div>
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <div className="card min-w-0 p-5">
          <p className="mb-3 font-semibold">Personal por área</p>
          <div className="space-y-3">
            {areas.map(([area, x]) => (
              <div key={area}>
                <div className="mb-1 flex justify-between gap-2 text-sm"><span className="truncate">{area}</span><span className="shrink-0 tabular-nums text-slate-500">{x.n} · {fmtMoney(x.costo)}</span></div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-2 rounded-full bg-brand-600" style={{ width: `${(x.n / maxArea) * 100}%` }} /></div>
              </div>
            ))}
            {!areas.length && <p className="text-sm text-slate-500">Aún no hay trabajadores registrados.</p>}
          </div>
        </div>
        <div className="card min-w-0 p-5">
          <p className="mb-3 flex items-center gap-2 font-semibold"><Cake className="h-4 w-4 text-pink-500" /> Cumpleaños del mes</p>
          {cumple.length ? cumple.map((e) => {
            const esHoy = e.fecha_nacimiento!.slice(5) === hoy.slice(5);
            return <div key={e.id} className="flex items-center justify-between gap-2 border-b border-slate-100 py-2 text-sm last:border-0 dark:border-slate-800">
              <div className="min-w-0"><p className="truncate font-medium">{e.nombres}</p><p className="text-xs text-slate-500">{e.cargo} · cumple {edad(e.fecha_nacimiento!, `${hoy.slice(0, 4)}-12-31`)}</p></div>
              {esHoy ? <Badge tone="red">¡Hoy!</Badge> : <span className="shrink-0 text-xs tabular-nums text-slate-500">{fmtDate(`${hoy.slice(0, 4)}${e.fecha_nacimiento!.slice(4)}`)}</span>}
            </div>;
          }) : <p className="text-sm text-slate-500">Nadie cumple años este mes{activos.some((e) => !e.fecha_nacimiento) ? " (o falta registrar la fecha de nacimiento en el legajo)" : ""}.</p>}
        </div>
        <div className="card min-w-0 p-5">
          <p className="mb-3 font-semibold">Próximas obligaciones</p>
          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/50"><span>Planilla de {new Date(hoy + "T12:00:00").toLocaleDateString("es-PE", { month: "long" })}</span>
              {planillaMes ? <Badge tone={planillaMes.estado === "PAGADA" ? "green" : "amber"}>{planillaMes.estado === "PAGADA" ? "Pagada" : "Por pagar"}</Badge> : <Badge>Sin generar</Badge>}</div>
            {proximosPagos(hoy).map(([f, t]) => (
              <div key={f} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/50"><span className="min-w-0">{t}</span><span className="shrink-0 text-xs tabular-nums text-slate-500">hasta {fmtDate(f)}</span></div>
            ))}
            <p className="pt-1 text-xs text-slate-500">PLAME y AFPnet: declarar y pagar según el cronograma SUNAT del mes siguiente.</p>
          </div>
        </div>
      </div>

      <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">Procesos de RR.HH.</p>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {MODULOS.map((m) => (
          <Link key={m.to} to={m.to} className="card group flex min-w-0 items-center gap-4 p-4 transition hover:border-brand-300 hover:shadow-md dark:hover:border-brand-700">
            <span className="shrink-0 rounded-xl bg-brand-50 p-3 text-brand-600 dark:bg-brand-950/40 dark:text-brand-300">{m.icon}</span>
            <span className="min-w-0 flex-1"><span className="block font-semibold">{m.titulo}</span><span className="block text-xs text-slate-500">{m.texto}</span></span>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5" />
          </Link>
        ))}
      </div>
      {(empleados.loading) && <p className="mt-4 text-center text-xs text-slate-400">Cargando…</p>}
    </>
  );
}
