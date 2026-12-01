import { imprimir } from "../lib/imprimir";
import { useMemo, useState } from "react";
import { CalendarCheck2, Check, Clock, LogIn, LogOut, Palmtree, Printer, UserMinus, X } from "lucide-react";
import { Badge, Field, Modal, PageHeader, StatCard, useUI } from "../components/ui";
import * as db from "../lib/db";
import { useAuth } from "../lib/auth";
import { useTable } from "../lib/hooks";
import { calcularLiquidacion, diasEntre, esTardanza, horaActual, HORA_INGRESO, Liquidacion, resumenAsistencia, saldoVacaciones, TIPOS_AUSENCIA, TOLERANCIA_MIN } from "../lib/personal";
import type { Asistencia, Empleado, TipoAusencia } from "../lib/types";
import { cn, enLetras, exportCSV, fmtDate, fmtMoney, today } from "../lib/utils";
import { Datos, Firmas, Membrete, PieDoc, td, th } from "../components/Documento";

export type Tab = "asistencia" | "vacaciones" | "liquidacion";

const TITULOS: Record<Tab, [string, string]> = {
  asistencia: ["Asistencia", `Control diario de entrada y salida (ingreso ${HORA_INGRESO}, tolerancia ${TOLERANCIA_MIN} min). Cada trabajador también puede marcar desde "Mi portal".`],
  vacaciones: ["Vacaciones y permisos", "Saldo de vacaciones, permisos, descansos médicos y licencias. Aprueba lo que solicitan los trabajadores."],
  liquidacion: ["Liquidaciones", "Cálculo de beneficios sociales al cese del trabajador: CTS, gratificación y vacaciones truncas."],
};
const TONO_TIPO: Record<string, "green" | "blue" | "amber" | "red" | "gray"> = { VACACIONES: "green", PERMISO: "blue", "DESCANSO MÉDICO": "red", LICENCIA: "amber" };

/** Recursos humanos: asistencia diaria, vacaciones y permisos, y liquidación de beneficios sociales. */
export default function Personal({ tab }: { tab: Tab }) {
  const { user } = useAuth();
  const empleados = useTable("empleados");
  const asistencias = useTable("asistencias");
  const vacaciones = useTable("vacaciones");
  const empresa = useTable("empresa");
  const adelantos = useTable("adelantos");
  const { toast, confirm } = useUI();
  const [dia, setDia] = useState(today());
  const [mes, setMes] = useState(today().slice(0, 7));
  const [nuevaVac, setNuevaVac] = useState<{ empleado_id: string; desde: string; hasta: string; motivo: string; tipo: TipoAusencia } | null>(null);
  const [liqEmp, setLiqEmp] = useState("");
  const [cese, setCese] = useState(today());
  const [motivo, setMotivo] = useState("Renuncia voluntaria");
  const [liq, setLiq] = useState<Liquidacion | null>(null);

  const activos = empleados.rows.filter((e) => e.estado === "ACTIVO");
  const delDia = (e: Empleado) => asistencias.rows.find((a) => a.empleado_id === e.id && a.fecha === dia);

  const marcar = async (e: Empleado, campo: "entrada" | "salida") => {
    const hora = horaActual();
    const ya = delDia(e);
    if (ya) await db.update("asistencias", ya.id, campo === "entrada" ? { entrada: hora, estado: esTardanza(hora) ? "TARDANZA" : "PRESENTE" } : { salida: hora });
    else await db.insert("asistencias", { empleado_id: e.id, empleado_nombre: e.nombres, fecha: dia, entrada: campo === "entrada" ? hora : null, salida: campo === "salida" ? hora : null, estado: campo === "entrada" && esTardanza(hora) ? "TARDANZA" : "PRESENTE", observacion: null });
    asistencias.reload();
  };
  const ponerEstado = async (e: Empleado, estado: Asistencia["estado"]) => {
    const ya = delDia(e);
    if (ya) await db.update("asistencias", ya.id, { estado });
    else await db.insert("asistencias", { empleado_id: e.id, empleado_nombre: e.nombres, fecha: dia, entrada: null, salida: null, estado, observacion: null });
    asistencias.reload();
  };
  const exportarMes = () => exportCSV(`asistencia-${mes}`, activos.map((e) => ({ trabajador: e.nombres, dni: e.dni, ...resumenAsistencia(asistencias.rows, e.id, mes) })),
    [{ key: "trabajador", label: "Trabajador" }, { key: "dni", label: "DNI" }, { key: "presentes", label: "Días asistidos" }, { key: "tardanzas", label: "Tardanzas" }, { key: "faltas", label: "Faltas" }, { key: "permisos", label: "Permisos / vacaciones" }]);

  const guardarVac = async () => {
    const e = empleados.rows.find((x) => x.id === nuevaVac?.empleado_id);
    if (!nuevaVac || !e || !nuevaVac.desde || !nuevaVac.hasta || nuevaVac.hasta < nuevaVac.desde) return toast("Elige trabajador y fechas", "error");
    await db.insert("vacaciones", { empleado_id: e.id, empleado_nombre: e.nombres, desde: nuevaVac.desde, hasta: nuevaVac.hasta, dias: diasEntre(nuevaVac.desde, nuevaVac.hasta), estado: "APROBADA", motivo: nuevaVac.motivo || null, solicitado_por: user?.email ?? "", ...(nuevaVac.tipo !== "VACACIONES" ? { tipo: nuevaVac.tipo } : {}) });
    toast(nuevaVac.tipo === "VACACIONES" ? "Vacaciones registradas" : "Ausencia registrada"); setNuevaVac(null); vacaciones.reload();
  };
  const resolverVac = async (id: string, estado: "APROBADA" | "RECHAZADA") => { await db.update("vacaciones", id, { estado }); vacaciones.reload(); toast(estado === "APROBADA" ? "Solicitud aprobada" : "Solicitud rechazada"); };

  const calcular = () => {
    const e = empleados.rows.find((x) => x.id === liqEmp);
    if (!e) return toast("Elige al trabajador", "error");
    if (cese < e.fecha_ingreso) return toast("La fecha de cese es anterior al ingreso", "error");
    setLiq(calcularLiquidacion(e, cese, motivo, vacaciones.rows));
  };
  // Adelantos y préstamos con saldo: se descuentan de la liquidación
  const adeLiq = liq ? adelantos.rows.filter((a) => a.empleado_id === liq.empleado.id && a.estado === "APROBADO" && a.saldo > 0) : [];
  const descAde = liq ? Math.min(liq.total, Math.round(adeLiq.reduce((s, a) => s + a.saldo, 0) * 100) / 100) : 0;
  const totalLiq = liq ? Math.round((liq.total - descAde) * 100) / 100 : 0;
  const cesar = async () => {
    if (!liq || !(await confirm(`¿Registrar el cese de ${liq.empleado.nombres} al ${fmtDate(liq.cese)} y el pago de su liquidación (${fmtMoney(totalLiq)})?`))) return;
    await db.update("empleados", liq.empleado.id, { estado: "CESADO", fecha_cese: liq.cese });
    let resto = descAde;
    for (const a of adeLiq) {
      const c = Math.min(a.saldo, resto); if (c <= 0) break;
      resto = Math.round((resto - c) * 100) / 100;
      const saldo = Math.round((a.saldo - c) * 100) / 100;
      await db.update("adelantos", a.id, { saldo, estado: saldo <= 0 ? "CANCELADO" : "APROBADO", descuentos: [...(a.descuentos ?? []), { periodo: `Liquidación ${liq.cese}`, monto: c, planilla_id: `LIQ-${liq.empleado.dni}` }] });
    }
    await db.insert("finanzas", { fecha: today(), tipo: "EGRESO", categoria: "Planilla", descripcion: `Liquidación de beneficios sociales · ${liq.empleado.nombres}`, monto: totalLiq, referencia: `LIQ-${liq.empleado.dni}` });
    toast("Cese y liquidación registrados"); empleados.reload(); adelantos.reload();
  };
  const pendientes = vacaciones.rows.filter((v) => v.estado === "PENDIENTE");
  const hoyAsis = useMemo(() => asistencias.rows.filter((a) => a.fecha === dia), [asistencias.rows, dia]);

  return (
    <>
      <PageHeader title={TITULOS[tab][0]} subtitle={TITULOS[tab][1]} />
      {tab !== "liquidacion" && <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Trabajadores activos" value={String(activos.length)} icon={<CalendarCheck2 className="h-4 w-4" />} />
        <StatCard label="Asistieron hoy" value={`${hoyAsis.filter((a) => a.estado === "PRESENTE" || a.estado === "TARDANZA").length} / ${activos.length}`} icon={<LogIn className="h-4 w-4" />} tone="green" />
        <StatCard label="Tardanzas hoy" value={String(hoyAsis.filter((a) => a.estado === "TARDANZA").length)} icon={<Clock className="h-4 w-4" />} tone="amber" />
        <StatCard label="Solicitudes por aprobar" value={String(pendientes.length)} icon={<Palmtree className="h-4 w-4" />} tone={pendientes.length ? "amber" : "green"} />
      </div>}

      {tab === "asistencia" && (
        <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
          <div className="card overflow-x-auto">
            <div className="flex items-center gap-2 border-b border-slate-200 p-3 dark:border-slate-800"><input className="input w-auto" type="date" value={dia} onChange={(e) => setDia(e.target.value)} /><span className="text-sm text-slate-500">Marca entrada y salida, o indica falta o permiso.</span></div>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500 dark:bg-slate-800/50"><tr><th className="px-3 py-2">Trabajador</th><th>Entrada</th><th>Salida</th><th>Estado</th><th className="px-3 text-right">Marcar</th></tr></thead>
              <tbody>{activos.map((e) => {
                const a = delDia(e);
                return (
                  <tr key={e.id} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="px-3 py-2"><p className="font-medium">{e.nombres}</p><p className="text-xs text-slate-500">{e.cargo}</p></td>
                    <td className="tabular-nums">{a?.entrada ?? "—"}</td><td className="tabular-nums">{a?.salida ?? "—"}</td>
                    <td>{a ? <Badge tone={a.estado === "PRESENTE" ? "green" : a.estado === "TARDANZA" ? "amber" : a.estado === "FALTA" ? "red" : "blue"}>{a.estado}</Badge> : <span className="text-xs text-slate-400">Sin marcar</span>}</td>
                    <td className="whitespace-nowrap px-3 text-right">
                      {!a?.entrada && <button className="btn-outline px-2 py-1 text-xs" onClick={() => marcar(e, "entrada")}><LogIn className="h-3.5 w-3.5" /> Entrada</button>}
                      {a?.entrada && !a.salida && <button className="btn-outline px-2 py-1 text-xs" onClick={() => marcar(e, "salida")}><LogOut className="h-3.5 w-3.5" /> Salida</button>}
                      <select className="input ml-1 inline-block w-auto px-2 py-1 text-xs" value="" onChange={(ev) => ev.target.value && ponerEstado(e, ev.target.value as Asistencia["estado"])}>
                        <option value="">Otro…</option><option value="FALTA">Falta</option><option value="PERMISO">Permiso</option><option value="VACACIONES">Vacaciones</option><option value="PRESENTE">Presente</option>
                      </select>
                    </td>
                  </tr>);
              })}</tbody>
            </table>
          </div>
          <div className="card p-4">
            <div className="mb-3 flex items-center justify-between"><p className="font-semibold">Resumen del mes</p><input className="input w-auto" type="month" value={mes} onChange={(e) => setMes(e.target.value)} /></div>
            <table className="w-full text-sm"><thead className="text-left text-xs text-slate-500"><tr><th className="py-1">Trabajador</th><th className="text-right">Días</th><th className="text-right">Tard.</th><th className="text-right">Faltas</th></tr></thead>
              <tbody>{activos.map((e) => { const r = resumenAsistencia(asistencias.rows, e.id, mes); return <tr key={e.id} className="border-t border-slate-100 dark:border-slate-800"><td className="py-1.5">{e.nombres}</td><td className="text-right tabular-nums">{r.presentes}</td><td className={cn("text-right tabular-nums", r.tardanzas > 0 && "text-amber-600")}>{r.tardanzas}</td><td className={cn("text-right tabular-nums", r.faltas > 0 && "text-red-600")}>{r.faltas}</td></tr>; })}</tbody></table>
            <button className="btn-outline mt-3 w-full" onClick={exportarMes}>Exportar a Excel</button>
          </div>
        </div>
      )}

      {tab === "vacaciones" && (
        <div className="grid gap-6 xl:grid-cols-2">
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 p-3 dark:border-slate-800"><p className="font-semibold">Saldo por trabajador</p><button className="btn-primary py-1.5 text-sm" onClick={() => setNuevaVac({ empleado_id: activos[0]?.id ?? "", desde: today(), hasta: today(), motivo: "", tipo: "VACACIONES" })}><Palmtree className="h-4 w-4" /> Registrar</button></div>
            <table className="w-full text-sm"><thead className="bg-slate-50 text-left text-xs text-slate-500 dark:bg-slate-800/50"><tr><th className="px-3 py-2">Trabajador</th><th className="text-right">Años</th><th className="text-right">Ganados</th><th className="text-right">Gozados</th><th className="px-3 text-right">Disponibles</th></tr></thead>
              <tbody>{activos.map((e) => { const s = saldoVacaciones(e, vacaciones.rows); return <tr key={e.id} className="border-t border-slate-100 dark:border-slate-800"><td className="px-3 py-2">{e.nombres}<p className="text-xs text-slate-400">Ingreso {fmtDate(e.fecha_ingreso)} · {s.mesesTruncos} mes(es) truncos</p></td><td className="text-right tabular-nums">{s.anios}</td><td className="text-right tabular-nums">{s.ganados}</td><td className="text-right tabular-nums">{s.gozados}</td><td className={cn("px-3 text-right font-semibold tabular-nums", s.disponibles >= 30 && "text-amber-600")}>{s.disponibles}</td></tr>; })}</tbody></table>
            <p className="p-3 text-xs text-slate-500">Régimen general: 30 días por cada año completo de servicios. Más de 30 días acumulados puede generar indemnización por vacaciones no gozadas.</p>
          </div>
          <div className="card overflow-hidden">
            <p className="border-b border-slate-200 p-3 font-semibold dark:border-slate-800">Solicitudes y ausencias registradas</p>
            <table className="w-full text-sm"><tbody>{vacaciones.rows.slice().sort((a, b) => b.desde.localeCompare(a.desde)).map((v) => (
              <tr key={v.id} className="border-t border-slate-100 dark:border-slate-800">
                <td className="px-3 py-2"><p className="flex flex-wrap items-center gap-2 font-medium">{v.empleado_nombre}<Badge tone={TONO_TIPO[v.tipo ?? "VACACIONES"]}>{v.tipo ?? "VACACIONES"}</Badge></p><p className="text-xs text-slate-500">{fmtDate(v.desde)} → {fmtDate(v.hasta)} · {v.dias} días{v.motivo ? ` · ${v.motivo}` : ""}</p></td>
                <td className="px-3 text-right">{v.estado === "PENDIENTE" ? <span className="whitespace-nowrap"><button className="btn-ghost p-1.5 text-emerald-600" title="Aprobar" onClick={() => resolverVac(v.id, "APROBADA")}><Check className="h-4 w-4" /></button><button className="btn-ghost p-1.5 text-red-500" title="Rechazar" onClick={() => resolverVac(v.id, "RECHAZADA")}><X className="h-4 w-4" /></button></span>
                  : <Badge tone={v.estado === "APROBADA" ? "green" : "red"}>{v.estado}</Badge>}</td>
              </tr>))}
              {!vacaciones.rows.length && <tr><td className="p-6 text-center text-slate-500">Aún no hay solicitudes registradas</td></tr>}</tbody></table>
          </div>
        </div>
      )}

      {tab === "liquidacion" && (
        <div className="grid gap-6 xl:grid-cols-[360px_1fr]">
          <div className="card space-y-4 p-4">
            <p className="font-semibold">Calcular liquidación</p>
            <Field label="Trabajador"><select className="input" value={liqEmp} onChange={(e) => { setLiqEmp(e.target.value); setLiq(null); }}><option value="">Selecciona</option>{empleados.rows.map((e) => <option key={e.id} value={e.id}>{e.nombres}{e.estado === "CESADO" ? " (cesado)" : ""}</option>)}</select></Field>
            <Field label="Fecha de cese (último día trabajado)"><input className="input" type="date" value={cese} onChange={(e) => { setCese(e.target.value); setLiq(null); }} /></Field>
            <Field label="Motivo"><select className="input" value={motivo} onChange={(e) => setMotivo(e.target.value)}>{["Renuncia voluntaria", "Término de contrato", "Mutuo acuerdo", "Despido", "Jubilación", "Fallecimiento"].map((m) => <option key={m}>{m}</option>)}</select></Field>
            <button className="btn-primary w-full" onClick={calcular}>Calcular</button>
            <p className="text-xs text-slate-500">Cálculo referencial del régimen general: CTS, gratificación y vacaciones truncas, vacaciones pendientes y días del mes. No incluye indemnización por despido arbitrario ni horas extra; revísalo con tu contador.</p>
          </div>
          {liq ? (
            <div className="card p-6">
              <div id="print-area" className="bg-white text-sm text-slate-800 dark:bg-transparent dark:text-slate-100">
                <Membrete emp={empresa.rows[0] ?? null} titulo="Liquidación de beneficios sociales" numero={`CESE ${fmtDate(liq.cese)}`} />
                <Datos titulo="Datos del trabajador" filas={[
                  ["Apellidos y nombres", <b key="n">{liq.empleado.nombres}</b>], ["DNI", liq.empleado.dni],
                  ["Cargo", liq.empleado.cargo], ["Régimen pensionario", liq.sistema],
                  ["Fecha de ingreso", fmtDate(liq.empleado.fecha_ingreso)], ["Fecha de cese", fmtDate(liq.cese)],
                  ["Motivo del cese", liq.motivo], ["Remuneración mensual", `${fmtMoney(liq.empleado.sueldo)}${liq.empleado.asignacion_familiar === "SI" ? " + asignación familiar" : ""}`],
                ]} />
                <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[520px] border border-slate-300 text-xs dark:border-slate-700">
                  <thead><tr><th className={th}>Concepto</th><th className={th}>Detalle del cálculo</th><th className={cn(th, "w-28 text-right")}>Importe</th></tr></thead>
                  <tbody>
                    {([
                      ["Remuneración pendiente", `${liq.remuneracion.dias} días del mes de cese`, liq.remuneracion.monto],
                      ["CTS trunca", `${liq.cts.meses} meses y ${liq.cts.dias} días desde ${fmtDate(liq.cts.desde)} · R. computable ${fmtMoney(liq.cts.computable)}`, liq.cts.monto],
                      ["Gratificación trunca", `${liq.gratificacion.meses} meses completos del semestre`, liq.gratificacion.monto],
                      ["Bonificación extraordinaria 9 %", "Ley N.° 30334", liq.gratificacion.bonificacion],
                      ["Vacaciones no gozadas", `${liq.vacaciones.diasPendientes} días`, liq.vacaciones.pendientes],
                      ["Vacaciones truncas", `${liq.vacaciones.mesesTruncos} meses desde el último récord`, liq.vacaciones.truncas],
                    ] as [string, string, number][]).map(([a, b, m]) => <tr key={a}><td className={cn(td, "font-medium")}>{a}</td><td className={cn(td, "text-slate-500")}>{b}</td><td className={cn(td, "text-right tabular-nums")}>{fmtMoney(m)}</td></tr>)}
                    <tr><td className={cn(td, "font-medium text-red-700")}>Descuento {liq.sistema}</td><td className={cn(td, "text-slate-500")}>Sobre remuneración, gratificación y vacaciones</td><td className={cn(td, "text-right tabular-nums text-red-700")}>−{fmtMoney(liq.descuentos)}</td></tr>
                    {descAde > 0 && <tr><td className={cn(td, "font-medium text-red-700")}>Adelantos / préstamos pendientes</td><td className={cn(td, "text-slate-500")}>{adeLiq.length} pendiente(s) de descontar</td><td className={cn(td, "text-right tabular-nums text-red-700")}>−{fmtMoney(descAde)}</td></tr>}
                  </tbody>
                </table></div>
                <div className="evitar-corte mt-4 flex items-stretch overflow-hidden rounded-lg border-2 border-slate-800 dark:border-slate-300">
                  <div className="flex-1 px-4 py-2"><p className="text-[11px] font-bold uppercase text-slate-500">Total a pagar</p><p className="text-[11px] text-slate-600 dark:text-slate-300">{enLetras(totalLiq)}</p></div>
                  <div className="flex items-center bg-slate-800 px-5 text-xl font-bold tabular-nums text-white dark:bg-slate-200 dark:text-slate-900">{fmtMoney(totalLiq)}</div>
                </div>
                <p className="mt-4 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">Declaro haber recibido de {empresa.rows[0]?.razon_social ?? "la empresa"} la suma indicada por concepto de mis beneficios sociales, conforme al detalle de la presente liquidación.</p>
                <Firmas izq={[empresa.rows[0]?.razon_social ?? "Empleador", "Empleador"]} der={[liq.empleado.nombres, `Trabajador · DNI ${liq.empleado.dni}`]} />
                <PieDoc>Cálculo referencial del régimen laboral general (D.S. 001-97-TR CTS, Ley 27735 gratificaciones, D. Leg. 713 vacaciones). No incluye indemnización por despido arbitrario, horas extra ni renta de 5.ª categoría. Emitido el {fmtDate(today())}.</PieDoc>
              </div>
              <div className="mt-6 flex justify-end gap-2">
                <button className="btn-outline" onClick={imprimir}><Printer className="h-4 w-4" /> Imprimir</button>
                {liq.empleado.estado === "ACTIVO" && <button className="btn-primary" onClick={cesar}><UserMinus className="h-4 w-4" /> Registrar cese y pago</button>}
              </div>
            </div>
          ) : <div className="card flex items-center justify-center p-10 text-sm text-slate-400">Elige un trabajador y la fecha de cese para ver su liquidación.</div>}
        </div>
      )}

      <Modal open={!!nuevaVac} onClose={() => setNuevaVac(null)} title="Registrar vacaciones, permiso o descanso"
        footer={<><button className="btn-outline" onClick={() => setNuevaVac(null)}>Cancelar</button><button className="btn-primary" onClick={guardarVac}>Guardar</button></>}>
        {nuevaVac && <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Trabajador" className="sm:col-span-2"><select className="input" value={nuevaVac.empleado_id} onChange={(e) => setNuevaVac({ ...nuevaVac, empleado_id: e.target.value })}>{activos.map((e) => <option key={e.id} value={e.id}>{e.nombres} · {saldoVacaciones(e, vacaciones.rows).disponibles} días disponibles</option>)}</select></Field>
          <Field label="Tipo" className="sm:col-span-2"><select className="input" value={nuevaVac.tipo} onChange={(e) => setNuevaVac({ ...nuevaVac, tipo: e.target.value as TipoAusencia })}>{TIPOS_AUSENCIA.map((t) => <option key={t}>{t}</option>)}</select>
            {nuevaVac.tipo !== "VACACIONES" && <span className="mt-1 block text-xs font-normal text-slate-400">No descuenta del saldo de vacaciones.</span>}</Field>
          <Field label="Desde"><input className="input" type="date" value={nuevaVac.desde} onChange={(e) => setNuevaVac({ ...nuevaVac, desde: e.target.value })} /></Field>
          <Field label="Hasta"><input className="input" type="date" value={nuevaVac.hasta} onChange={(e) => setNuevaVac({ ...nuevaVac, hasta: e.target.value })} /></Field>
          <Field label="Observación" className="sm:col-span-2"><input className="input" value={nuevaVac.motivo} onChange={(e) => setNuevaVac({ ...nuevaVac, motivo: e.target.value })} /></Field>
          {nuevaVac.desde && nuevaVac.hasta >= nuevaVac.desde && <p className="text-sm text-slate-500 sm:col-span-2">{diasEntre(nuevaVac.desde, nuevaVac.hasta)} días calendario.</p>}
        </div>}
      </Modal>
    </>
  );
}
