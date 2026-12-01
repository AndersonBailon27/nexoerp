import { useState } from "react";
import { Check, Eye, HandCoins, Plus, Printer, Trash2, Users, Wallet, X } from "lucide-react";
import { Badge, Field, Modal, PageHeader, StatCard, useUI } from "../components/ui";
import { DataTable } from "../components/DataTable";
import { Datos, Firmas, Membrete, PieDoc, td, th, useEmpresa } from "../components/Documento";
import * as db from "../lib/db";
import { useAuth } from "../lib/auth";
import { useTable } from "../lib/hooks";
import { imprimir } from "../lib/imprimir";
import { aprobarAdelanto } from "../lib/ops";
import type { Adelanto } from "../lib/types";
import { cn, enLetras, fmtDate, fmtMoney, round2, today } from "../lib/utils";

const TONO: Record<Adelanto["estado"], string> = { PENDIENTE: "amber", APROBADO: "blue", CANCELADO: "green", RECHAZADO: "red" };
const ETIQUETA: Record<Adelanto["estado"], string> = { PENDIENTE: "Por aprobar", APROBADO: "Descontando", CANCELADO: "Pagado", RECHAZADO: "Rechazado" };
const METODOS = ["Efectivo", "Transferencia", "Yape / Plin"];

/** Adelantos de sueldo y préstamos al personal: se aprueban, se entregan y se descuentan solos en la planilla mensual. */
export default function Adelantos() {
  const { user } = useAuth();
  const { rows, loading, reload } = useTable("adelantos");
  const empleados = useTable("empleados");
  const { toast, confirm } = useUI();
  const emp = useEmpresa();
  const [nuevo, setNuevo] = useState<{ empleado_id: string; tipo: Adelanto["tipo"]; monto: string; cuotas: string; motivo: string; metodo: string } | null>(null);
  const [aprobar, setAprobar] = useState<{ a: Adelanto; metodo: string } | null>(null);
  const [ver, setVer] = useState<Adelanto | null>(null);
  const [busy, setBusy] = useState(false);

  const activos = empleados.rows.filter((e) => e.estado === "ACTIVO");
  const pendientes = rows.filter((a) => a.estado === "PENDIENTE");
  const vigentes = rows.filter((a) => a.estado === "APROBADO");
  const mes = today().slice(0, 7);
  const entregadoMes = rows.filter((a) => (a.estado === "APROBADO" || a.estado === "CANCELADO") && a.fecha.startsWith(mes)).reduce((s, a) => s + a.monto, 0);

  const guardar = async () => {
    const e = activos.find((x) => x.id === nuevo?.empleado_id);
    const monto = Number(nuevo?.monto), cuotas = Math.max(1, Math.round(Number(nuevo?.cuotas) || 1));
    if (!nuevo || !e || !(monto > 0)) return toast("Elige al trabajador y el monto", "error");
    setBusy(true);
    try {
      const a = await db.insert("adelantos", { empleado_id: e.id, empleado_nombre: e.nombres, fecha: today(), tipo: nuevo.tipo, monto, cuotas, cuota: round2(monto / cuotas), saldo: monto, motivo: nuevo.motivo || null, estado: "PENDIENTE", solicitado_por: user?.email ?? "", descuentos: [] });
      await aprobarAdelanto(a, nuevo.metodo);
      toast("Registrado y entregado: se descontará en la planilla"); setNuevo(null); reload();
    } catch (err) { toast(err instanceof Error ? err.message : "Error", "error"); }
    finally { setBusy(false); }
  };
  const confirmarAprobacion = async () => {
    if (!aprobar) return;
    setBusy(true);
    try { await aprobarAdelanto(aprobar.a, aprobar.metodo); toast("Aprobado: se registró la salida de dinero"); setAprobar(null); reload(); }
    catch (err) { toast(err instanceof Error ? err.message : "Error", "error"); }
    finally { setBusy(false); }
  };
  const rechazar = async (a: Adelanto) => {
    if (!(await confirm(`¿Rechazar la solicitud de ${a.empleado_nombre} por ${fmtMoney(a.monto)}?`))) return;
    await db.update("adelantos", a.id, { estado: "RECHAZADO" }); toast("Solicitud rechazada"); reload();
  };
  const eliminar = async (a: Adelanto) => {
    if (!(await confirm("¿Eliminar este registro?"))) return;
    await db.remove("adelantos", a.id); toast("Eliminado"); reload();
  };

  return (
    <>
      <PageHeader title="Adelantos y préstamos" subtitle="Los trabajadores lo solicitan desde Mi portal; al aprobarlo se registra la salida de caja y la cuota se descuenta sola en la planilla mensual."
        actions={<button className="btn-primary" onClick={() => setNuevo({ empleado_id: activos[0]?.id ?? "", tipo: "ADELANTO", monto: "", cuotas: "1", motivo: "", metodo: "Efectivo" })}><Plus className="h-4 w-4" /> Registrar</button>} />
      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Solicitudes por aprobar" value={String(pendientes.length)} icon={<HandCoins className="h-4 w-4" />} tone={pendientes.length ? "amber" : "green"} hint={pendientes.length ? fmtMoney(pendientes.reduce((s, a) => s + a.monto, 0)) : "Nada pendiente"} />
        <StatCard label="Saldo por descontar" value={fmtMoney(vigentes.reduce((s, a) => s + a.saldo, 0))} icon={<Wallet className="h-4 w-4" />} hint={`${vigentes.length} en curso`} />
        <StatCard label="Cuota del próximo mes" value={fmtMoney(vigentes.reduce((s, a) => s + Math.min(a.cuota, a.saldo), 0))} icon={<Check className="h-4 w-4" />} tone="green" hint="Se descuenta en la planilla mensual" />
        <StatCard label="Trabajadores con saldo" value={String(new Set(vigentes.map((a) => a.empleado_id)).size)} icon={<Users className="h-4 w-4" />} hint={`Entregado este mes: ${fmtMoney(entregadoMes)}`} />
      </div>
      <DataTable rows={rows.slice().sort((a, b) => (a.estado === "PENDIENTE" ? -1 : 0) - (b.estado === "PENDIENTE" ? -1 : 0) || b.fecha.localeCompare(a.fecha))} loading={loading} exportName="adelantos" onRowClick={setVer} searchPlaceholder="Buscar trabajador..."
        columns={[
          { key: "empleado_nombre", label: "Trabajador", className: "font-medium" },
          { key: "tipo", label: "Tipo", render: (r) => <Badge tone={r.tipo === "PRÉSTAMO" ? "blue" : "gray"}>{r.tipo === "PRÉSTAMO" ? "Préstamo" : "Adelanto"}</Badge> },
          { key: "fecha", label: "Fecha", render: (r) => fmtDate(r.fecha) },
          { key: "monto", label: "Monto", align: "right", render: (r) => <span className="font-medium tabular-nums">{fmtMoney(r.monto)}</span> },
          { key: "cuotas", label: "Cuotas", align: "right", value: (r) => r.cuotas, render: (r) => <span className="tabular-nums">{(r.descuentos ?? []).length}/{r.cuotas} · {fmtMoney(r.cuota)}</span> },
          { key: "saldo", label: "Saldo", align: "right", render: (r) => <span className={cn("tabular-nums", r.estado === "APROBADO" && "font-semibold text-amber-600")}>{r.estado === "APROBADO" || r.estado === "CANCELADO" ? fmtMoney(r.saldo) : "—"}</span> },
          { key: "estado", label: "Estado", value: (r) => ETIQUETA[r.estado], render: (r) => <Badge tone={TONO[r.estado]}>{ETIQUETA[r.estado]}</Badge> },
        ]}
        actions={(r) => (
          <>
            {r.estado === "PENDIENTE" && <>
              <button className="btn-ghost p-1.5 text-emerald-600" title="Aprobar y entregar" onClick={() => setAprobar({ a: r, metodo: "Efectivo" })}><Check className="h-4 w-4" /></button>
              <button className="btn-ghost p-1.5 text-red-500" title="Rechazar" onClick={() => rechazar(r)}><X className="h-4 w-4" /></button>
            </>}
            <button className="btn-ghost p-1.5" title="Ver constancia" onClick={() => setVer(r)}><Eye className="h-4 w-4" /></button>
            {(r.estado === "PENDIENTE" || r.estado === "RECHAZADO") && <button className="btn-ghost p-1.5 text-red-500" title="Eliminar" onClick={() => eliminar(r)}><Trash2 className="h-4 w-4" /></button>}
          </>
        )} />

      <Modal open={!!nuevo} onClose={() => setNuevo(null)} title="Registrar adelanto o préstamo"
        footer={<><button className="btn-outline" onClick={() => setNuevo(null)}>Cancelar</button><button className="btn-primary" disabled={busy} onClick={guardar}>{busy ? "Guardando..." : "Registrar y entregar"}</button></>}>
        {nuevo && <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Trabajador" className="sm:col-span-2"><select className="input" value={nuevo.empleado_id} onChange={(e) => setNuevo({ ...nuevo, empleado_id: e.target.value })}>{activos.map((e) => <option key={e.id} value={e.id}>{e.nombres} · sueldo {fmtMoney(e.sueldo)}</option>)}</select></Field>
          <Field label="Tipo"><select className="input" value={nuevo.tipo} onChange={(e) => setNuevo({ ...nuevo, tipo: e.target.value as Adelanto["tipo"], cuotas: e.target.value === "ADELANTO" ? "1" : nuevo.cuotas })}><option value="ADELANTO">Adelanto de sueldo</option><option value="PRÉSTAMO">Préstamo</option></select></Field>
          <Field label="Monto (S/)"><input className="input" type="number" step="0.01" value={nuevo.monto} onChange={(e) => setNuevo({ ...nuevo, monto: e.target.value })} /></Field>
          <Field label="Cuotas mensuales"><input className="input" type="number" min={1} max={24} step="1" disabled={nuevo.tipo === "ADELANTO"} value={nuevo.cuotas} onChange={(e) => setNuevo({ ...nuevo, cuotas: e.target.value })} /></Field>
          <Field label="Forma de entrega"><select className="input" value={nuevo.metodo} onChange={(e) => setNuevo({ ...nuevo, metodo: e.target.value })}>{METODOS.map((m) => <option key={m}>{m}</option>)}</select></Field>
          <Field label="Motivo" className="sm:col-span-2"><input className="input" value={nuevo.motivo} onChange={(e) => setNuevo({ ...nuevo, motivo: e.target.value })} /></Field>
          {Number(nuevo.monto) > 0 && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600 dark:bg-slate-800/50 dark:text-slate-300 sm:col-span-2">Se registra un egreso de {fmtMoney(Number(nuevo.monto))} en Flujo de caja y se descontarán {fmtMoney(Number(nuevo.monto) / Math.max(1, Number(nuevo.cuotas) || 1))} en cada una de las próximas {Math.max(1, Number(nuevo.cuotas) || 1)} planilla(s) mensual(es).</p>}
        </div>}
      </Modal>

      <Modal open={!!aprobar} onClose={() => setAprobar(null)} title="Aprobar y entregar"
        footer={<><button className="btn-outline" onClick={() => setAprobar(null)}>Cancelar</button><button className="btn-primary" disabled={busy} onClick={confirmarAprobacion}><Check className="h-4 w-4" /> Aprobar</button></>}>
        {aprobar && <div className="space-y-4 text-sm">
          <p><b>{aprobar.a.empleado_nombre}</b> solicita un {aprobar.a.tipo === "PRÉSTAMO" ? "préstamo" : "adelanto"} de <b>{fmtMoney(aprobar.a.monto)}</b> en {aprobar.a.cuotas} cuota(s) de {fmtMoney(aprobar.a.cuota)}.{aprobar.a.motivo ? ` Motivo: ${aprobar.a.motivo}.` : ""}</p>
          <Field label="Forma de entrega"><select className="input" value={aprobar.metodo} onChange={(e) => setAprobar({ ...aprobar, metodo: e.target.value })}>{METODOS.map((m) => <option key={m}>{m}</option>)}</select></Field>
          <p className="text-slate-500">Al aprobar se registra la salida de dinero y la cuota empieza a descontarse desde la próxima planilla mensual.</p>
        </div>}
      </Modal>

      <Modal open={!!ver} onClose={() => setVer(null)} title="Constancia" size="lg" footer={<button className="btn-primary" onClick={imprimir}><Printer className="h-4 w-4" /> Imprimir / PDF</button>}>
        {ver && <div id="print-area" className="bg-white text-sm text-slate-800 dark:bg-transparent dark:text-slate-100">
          <Membrete emp={emp} titulo={ver.tipo === "PRÉSTAMO" ? "Constancia de préstamo" : "Constancia de adelanto"} numero={`N.° ${ver.id.slice(-6).toUpperCase()}`}
            extra={<p className="mx-3 mb-2 rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">{ETIQUETA[ver.estado].toUpperCase()}</p>} />
          <Datos titulo="Datos" filas={[
            ["Trabajador", <b key="n">{ver.empleado_nombre}</b>], ["Fecha", fmtDate(ver.fecha)],
            ["Monto", fmtMoney(ver.monto)], ["Cuotas", `${ver.cuotas} de ${fmtMoney(ver.cuota)}`],
            ["Motivo", ver.motivo ?? "—"], ["Saldo pendiente", fmtMoney(ver.estado === "APROBADO" || ver.estado === "CANCELADO" ? ver.saldo : ver.monto)],
          ]} />
          <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[420px] border border-slate-300 text-xs dark:border-slate-700">
            <thead><tr><th className={th}>Cuota</th><th className={th}>Planilla</th><th className={cn(th, "text-right")}>Descontado</th></tr></thead>
            <tbody>{(ver.descuentos ?? []).map((d, i) => <tr key={d.planilla_id + i}><td className={td}>{i + 1}</td><td className={td}>{d.periodo}</td><td className={cn(td, "text-right tabular-nums")}>{fmtMoney(d.monto)}</td></tr>)}
              {!(ver.descuentos ?? []).length && <tr><td className={cn(td, "text-center text-slate-500")} colSpan={3}>Aún no se ha descontado ninguna cuota</td></tr>}</tbody>
          </table></div>
          <p className="mt-4 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">Declaro haber recibido de {emp?.razon_social ?? "la empresa"} la suma de {enLetras(ver.monto)} ({fmtMoney(ver.monto)}) en calidad de {ver.tipo === "PRÉSTAMO" ? "préstamo" : "adelanto de remuneraciones"}, y autorizo que se descuente de mis remuneraciones en {ver.cuotas} cuota(s) mensual(es) de {fmtMoney(ver.cuota)}. En caso de cese, el saldo pendiente se descontará de mi liquidación de beneficios sociales.</p>
          <Firmas izq={[emp?.razon_social ?? "Empleador", "Empleador"]} der={[ver.empleado_nombre, "Trabajador"]} />
          <PieDoc>Documento interno de Recursos Humanos. Emitido el {fmtDate(today())}.</PieDoc>
        </div>}
      </Modal>
    </>
  );
}
