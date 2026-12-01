import { imprimir } from "../lib/imprimir";
import { useEffect, useState } from "react";
import { CalendarCheck2, FileText, LogIn, LogOut, Palmtree, Printer, UserRound } from "lucide-react";
import { Badge, Field, Modal, PageHeader, StatCard, useUI } from "../components/ui";
import * as db from "../lib/db";
import { useAuth } from "../lib/auth";
import { Boleta as BoletaPago } from "./Planillas";
import { Boleta, diasEntre, esTardanza, horaActual, HORA_INGRESO, miEmpleado, misBoletas, resumenAsistencia, saldoVacaciones } from "../lib/personal";
import type { Asistencia, Empleado, Vacacion } from "../lib/types";
import { fmtDate, fmtMoney, today } from "../lib/utils";

/** Portal del trabajador: marcar asistencia, ver sus boletas de pago y pedir vacaciones. */
export default function MiPortal() {
  const { user } = useAuth();
  const { toast } = useUI();
  const [emp, setEmp] = useState<Empleado | null | undefined>(undefined);
  const [boletas, setBoletas] = useState<Boleta[]>([]);
  const [asis, setAsis] = useState<Asistencia[]>([]);
  const [vacs, setVacs] = useState<Vacacion[]>([]);
  const [ver, setVer] = useState<Boleta | null>(null);
  const [pedir, setPedir] = useState<{ desde: string; hasta: string; motivo: string } | null>(null);
  const [hora, setHora] = useState(horaActual());

  const cargar = async () => {
    try {
      const e = await miEmpleado(user?.email ?? "");
      setEmp(e);
      if (!e) return;
      const [b, a, v] = await Promise.all([misBoletas(e), db.list("asistencias"), db.list("vacaciones")]);
      setBoletas(b); setAsis(a.filter((x) => x.empleado_id === e.id)); setVacs(v.filter((x) => x.empleado_id === e.id));
    } catch (err) { setEmp(null); toast(err instanceof Error ? err.message : "Error", "error"); }
  };
  useEffect(() => { cargar(); const t = setInterval(() => setHora(horaActual()), 15000); return () => clearInterval(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (emp === undefined) return <p className="p-8 text-center text-sm text-slate-500">Cargando…</p>;
  if (!emp) return (
    <>
      <PageHeader title="Mi portal" subtitle="Tu asistencia, boletas de pago y vacaciones." />
      <div className="card p-10 text-center text-sm text-slate-500"><UserRound className="mx-auto mb-3 h-8 w-8 text-slate-300" />Tu usuario ({user?.email}) aún no está vinculado a una ficha de trabajador. Pide al administrador que, en <b>Empleados</b>, escriba este correo en tu ficha.</div>
    </>
  );

  const hoy = asis.find((a) => a.fecha === today());
  const marcar = async (campo: "entrada" | "salida") => {
    const h = horaActual();
    try {
      if (hoy) await db.update("asistencias", hoy.id, campo === "entrada" ? { entrada: h, estado: esTardanza(h) ? "TARDANZA" : "PRESENTE" } : { salida: h });
      else await db.insert("asistencias", { empleado_id: emp.id, empleado_nombre: emp.nombres, fecha: today(), entrada: h, salida: null, estado: esTardanza(h) ? "TARDANZA" : "PRESENTE", observacion: null });
      toast(campo === "entrada" ? `Entrada registrada a las ${h}` : `Salida registrada a las ${h}. ¡Buen descanso!`); cargar();
    } catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
  };
  const solicitar = async () => {
    if (!pedir || !pedir.desde || pedir.hasta < pedir.desde) return toast("Elige las fechas", "error");
    try {
      await db.insert("vacaciones", { empleado_id: emp.id, empleado_nombre: emp.nombres, desde: pedir.desde, hasta: pedir.hasta, dias: diasEntre(pedir.desde, pedir.hasta), estado: "PENDIENTE", motivo: pedir.motivo || null, solicitado_por: user?.email ?? "" });
      toast("Solicitud enviada"); setPedir(null); cargar();
    } catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
  };
  const saldo = saldoVacaciones(emp, vacs);
  const r = resumenAsistencia(asis, emp.id, today().slice(0, 7));

  return (
    <>
      <PageHeader title={`Hola, ${emp.nombres.split(" ")[0]}`} subtitle={`${emp.cargo} · ingreso ${fmtDate(emp.fecha_ingreso)}`} />
      <div className="mb-6 grid gap-4 lg:grid-cols-[360px_1fr]">
        <div className="card p-6 text-center">
          <p className="text-sm text-slate-500">{new Date().toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long" })}</p>
          <p className="my-2 text-5xl font-bold tabular-nums">{hora}</p>
          <p className="mb-4 text-xs text-slate-400">Hora de ingreso {HORA_INGRESO}</p>
          {!hoy?.entrada ? <button className="btn-primary w-full justify-center py-3 text-base" onClick={() => marcar("entrada")}><LogIn className="h-5 w-5" /> Marcar entrada</button>
            : !hoy.salida ? <button className="btn-primary w-full justify-center py-3 text-base" onClick={() => marcar("salida")}><LogOut className="h-5 w-5" /> Marcar salida</button>
            : <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">Jornada completa: {hoy.entrada} – {hoy.salida}</p>}
          {hoy?.entrada && <p className="mt-3 text-sm">Entrada {hoy.entrada} {hoy.estado === "TARDANZA" && <Badge tone="amber">Tardanza</Badge>}</p>}
        </div>
        <div className="grid content-start gap-4 sm:grid-cols-3">
          <StatCard label="Días asistidos (mes)" value={String(r.presentes)} icon={<CalendarCheck2 className="h-4 w-4" />} tone="green" hint={`${r.tardanzas} tardanza(s) · ${r.faltas} falta(s)`} />
          <StatCard label="Vacaciones disponibles" value={`${saldo.disponibles} días`} icon={<Palmtree className="h-4 w-4" />} hint={saldo.pendientesAprob ? `${saldo.pendientesAprob} días por aprobar` : `${saldo.mesesTruncos} meses hacia el próximo periodo`} />
          <StatCard label="Último pago" value={boletas[0] ? fmtMoney(boletas[0].linea.neto) : "—"} icon={<FileText className="h-4 w-4" />} tone="amber" hint={boletas[0] ? `${boletas[0].tipo.toLowerCase()} ${boletas[0].periodo}` : "Aún sin boletas"} />
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="card overflow-hidden">
          <p className="border-b border-slate-200 p-3 font-semibold dark:border-slate-800">Mis boletas de pago</p>
          <table className="w-full text-sm"><tbody>{boletas.map((b) => (
            <tr key={b.planilla_id} className="border-t border-slate-100 dark:border-slate-800">
              <td className="px-3 py-2"><p className="font-medium">{b.tipo === "MENSUAL" ? "Sueldo" : b.tipo === "GRATIFICACION" ? "Gratificación" : "CTS"} · {b.periodo}</p><p className="text-xs text-slate-500">{b.estado === "PAGADA" ? "Pagada" : "Por pagar"}</p></td>
              <td className="text-right font-semibold tabular-nums">{fmtMoney(b.linea.neto)}</td>
              <td className="px-3 text-right"><button className="btn-ghost p-1.5 text-brand-600" title="Ver boleta" onClick={() => setVer(b)}><FileText className="h-4 w-4" /></button></td>
            </tr>))}
            {!boletas.length && <tr><td className="p-6 text-center text-slate-500">Aún no hay boletas</td></tr>}</tbody></table>
        </div>
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 p-3 dark:border-slate-800"><p className="font-semibold">Mis vacaciones</p><button className="btn-outline py-1 text-xs" onClick={() => setPedir({ desde: today(), hasta: today(), motivo: "" })}><Palmtree className="h-3.5 w-3.5" /> Solicitar</button></div>
          <table className="w-full text-sm"><tbody>{vacs.slice().sort((a, b) => b.desde.localeCompare(a.desde)).map((v) => (
            <tr key={v.id} className="border-t border-slate-100 dark:border-slate-800"><td className="px-3 py-2">{fmtDate(v.desde)} → {fmtDate(v.hasta)} · {v.dias} días</td><td className="px-3 text-right"><Badge tone={v.estado === "APROBADA" ? "green" : v.estado === "PENDIENTE" ? "amber" : "red"}>{v.estado}</Badge></td></tr>))}
            {!vacs.length && <tr><td className="p-6 text-center text-slate-500">Sin solicitudes</td></tr>}</tbody></table>
        </div>
      </div>

      <Modal open={!!ver} onClose={() => setVer(null)} title="Boleta de pago" size="lg" footer={<button className="btn-primary" onClick={imprimir}><Printer className="h-4 w-4" /> Imprimir / PDF</button>}>
        {ver && <BoletaPago l={ver.linea} p={ver} ingreso={emp.fecha_ingreso} />}
      </Modal>
      <Modal open={!!pedir} onClose={() => setPedir(null)} title="Solicitar vacaciones"
        footer={<><button className="btn-outline" onClick={() => setPedir(null)}>Cancelar</button><button className="btn-primary" onClick={solicitar}>Enviar solicitud</button></>}>
        {pedir && <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Desde"><input className="input" type="date" value={pedir.desde} onChange={(e) => setPedir({ ...pedir, desde: e.target.value })} /></Field>
          <Field label="Hasta"><input className="input" type="date" value={pedir.hasta} onChange={(e) => setPedir({ ...pedir, hasta: e.target.value })} /></Field>
          <Field label="Comentario" className="sm:col-span-2"><input className="input" value={pedir.motivo} onChange={(e) => setPedir({ ...pedir, motivo: e.target.value })} /></Field>
          <p className="text-sm text-slate-500 sm:col-span-2">{pedir.hasta >= pedir.desde ? `${diasEntre(pedir.desde, pedir.hasta)} días · tienes ${saldo.disponibles} disponibles` : ""}</p>
        </div>}
      </Modal>
    </>
  );
}
