import { useMemo, useState } from "react";
import { Banknote, Calculator, Eye, FileText, Printer, Trash2, Users } from "lucide-react";
import { Badge, Field, Modal, PageHeader, StatCard, useUI } from "../components/ui";
import { DataTable } from "../components/DataTable";
import * as db from "../lib/db";
import { useTable } from "../lib/hooks";
import { generarPlanilla, pagarPlanilla } from "../lib/ops";
import { calcular, PARAMS, semestre, TIPOS, totales } from "../lib/planilla";
import type { LineaPlanilla, Planilla } from "../lib/types";
import { exportCSV, fmtMoney, today } from "../lib/utils";

const nombreTipo = (t: Planilla["tipo"]) => TIPOS.find((x) => x.k === t)!.label;

function TablaPlanilla({ lineas, tipo, onBoleta }: { lineas: LineaPlanilla[]; tipo: Planilla["tipo"]; onBoleta?: (l: LineaPlanilla) => void }) {
  const t = totales(lineas);
  const cts = tipo === "CTS";
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
      <table className="min-w-full text-sm">
        <thead className="bg-slate-50 dark:bg-slate-900/60">
          <tr>
            <th className="th">Trabajador</th>
            <th className="th text-right">{tipo === "MENSUAL" ? "Días" : "Meses"}</th>
            <th className="th text-right">{cts ? "Sueldo" : "Básico"}</th>
            <th className="th text-right">Asig. fam.</th>
            {tipo !== "MENSUAL" && <th className="th text-right">{cts ? "1/6 grati." : "Bonif. 9 %"}</th>}
            <th className="th text-right">{cts ? "CTS" : "Bruto"}</th>
            {!cts && <th className="th text-right">Pensión</th>}
            {!cts && <th className="th text-right">Neto</th>}
            {tipo === "MENSUAL" && <th className="th text-right">EsSalud</th>}
            {onBoleta && <th className="th" />}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {lineas.map((l) => (
            <tr key={l.empleado_id}>
              <td className="td min-w-[200px]"><p className="font-medium">{l.nombres}</p><p className="text-xs text-slate-400">{l.cargo} · {l.sistema_pension}</p></td>
              <td className="td text-right tabular-nums">{tipo === "MENSUAL" ? l.dias : l.meses}</td>
              <td className="td text-right tabular-nums">{fmtMoney(l.basico)}</td>
              <td className="td text-right tabular-nums">{fmtMoney(l.asignacion)}</td>
              {tipo !== "MENSUAL" && <td className="td text-right tabular-nums">{fmtMoney(l.bonificacion)}</td>}
              <td className="td text-right font-medium tabular-nums">{fmtMoney(l.bruto)}</td>
              {!cts && <td className="td text-right tabular-nums text-red-600">−{fmtMoney(l.descuentos)}</td>}
              {!cts && <td className="td text-right font-semibold tabular-nums">{fmtMoney(l.neto)}</td>}
              {tipo === "MENSUAL" && <td className="td text-right tabular-nums text-slate-500">{fmtMoney(l.essalud)}</td>}
              {onBoleta && <td className="td text-right"><button className="btn-ghost p-1.5" title="Boleta de pago" onClick={() => onBoleta(l)}><FileText className="h-4 w-4" /></button></td>}
            </tr>
          ))}
        </tbody>
        <tfoot className="bg-slate-50 font-semibold dark:bg-slate-900/60">
          <tr>
            <td className="td" colSpan={tipo === "MENSUAL" ? 4 : 5}>Totales ({lineas.length} trabajadores)</td>
            <td className="td text-right tabular-nums">{fmtMoney(t.total_bruto)}</td>
            {!cts && <td className="td text-right tabular-nums text-red-600">−{fmtMoney(t.total_descuentos)}</td>}
            {!cts && <td className="td text-right tabular-nums">{fmtMoney(t.total_neto)}</td>}
            {tipo === "MENSUAL" && <td className="td text-right tabular-nums">{fmtMoney(t.total_essalud)}</td>}
            {onBoleta && <td />}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export function Boleta({ l, p }: { l: LineaPlanilla; p: Pick<Planilla, "periodo" | "tipo" | "estado"> }) {
  const fila = (a: string, b: number, neg = false) => <div className="flex justify-between py-1"><span>{a}</span><span className={`tabular-nums ${neg ? "text-red-600" : ""}`}>{neg ? "−" : ""}{fmtMoney(b)}</span></div>;
  return (
    <div id="print-area" className="text-sm">
      <div className="flex justify-between border-b border-slate-300 pb-3 dark:border-slate-700">
        <div><p className="text-lg font-bold">Boleta de pago</p><p className="text-slate-500">{nombreTipo(p.tipo)} · {semestre(p.periodo, p.tipo).nombre}</p></div>
        <Badge tone={p.estado === "PAGADA" ? "green" : "amber"}>{p.estado}</Badge>
      </div>
      <div className="mt-3 grid gap-1 sm:grid-cols-2">
        <p><span className="text-slate-500">Trabajador:</span> <b>{l.nombres}</b></p><p><span className="text-slate-500">DNI:</span> {l.dni}</p>
        <p><span className="text-slate-500">Cargo:</span> {l.cargo}</p><p><span className="text-slate-500">Pensión:</span> {l.sistema_pension}</p>
        <p><span className="text-slate-500">{p.tipo === "MENSUAL" ? "Días laborados" : "Meses computables"}:</span> {p.tipo === "MENSUAL" ? l.dias : l.meses}</p>
      </div>
      <div className="mt-4 grid gap-6 sm:grid-cols-2">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Ingresos</p>
          {fila(p.tipo === "CTS" ? "Remuneración básica" : p.tipo === "GRATIFICACION" ? "Gratificación (básico)" : "Remuneración básica", l.basico)}
          {l.asignacion > 0 && fila("Asignación familiar", l.asignacion)}
          {p.tipo === "GRATIFICACION" && fila("Bonificación extraordinaria 9 %", l.bonificacion)}
          {p.tipo === "CTS" && fila("1/6 de gratificación", l.bonificacion)}
          <div className="mt-1 flex justify-between border-t border-slate-200 pt-1 font-semibold dark:border-slate-700"><span>{p.tipo === "CTS" ? "CTS a depositar" : "Total ingresos"}</span><span className="tabular-nums">{fmtMoney(l.bruto)}</span></div>
        </div>
        {p.tipo !== "CTS" && (
          <div>
            <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Descuentos</p>
            {l.sistema_pension === "ONP" ? fila("ONP 13 %", l.aporte, true) : <>{fila("AFP aporte 10 %", l.aporte, true)}{fila("AFP prima de seguro", l.prima, true)}{fila("AFP comisión", l.comision, true)}</>}
            <div className="mt-1 flex justify-between border-t border-slate-200 pt-1 font-semibold dark:border-slate-700"><span>Total descuentos</span><span className="tabular-nums text-red-600">−{fmtMoney(l.descuentos)}</span></div>
          </div>
        )}
      </div>
      <div className="mt-5 flex items-center justify-between rounded-lg bg-brand-50 px-4 py-3 dark:bg-brand-500/10">
        <span className="font-semibold">Neto a pagar</span><span className="text-xl font-bold tabular-nums">{fmtMoney(l.neto)}</span>
      </div>
      {p.tipo === "MENSUAL" && <p className="mt-3 text-xs text-slate-500">Aporte del empleador: EsSalud 9 % = {fmtMoney(l.essalud)}</p>}
      <p className="mt-6 text-xs text-slate-400">Cálculo referencial del régimen general. No incluye renta de 5.ª categoría, horas extra ni descuentos por faltas.</p>
    </div>
  );
}

export default function Planillas() {
  const { rows, loading, reload } = useTable("planillas");
  const empleados = useTable("empleados");
  const { toast, confirm } = useUI();
  const d = new Date();
  const [periodo, setPeriodo] = useState(today().slice(0, 7));
  const [tipo, setTipo] = useState<Planilla["tipo"]>("MENSUAL");
  const [ver, setVer] = useState<Planilla | null>(null);
  const [boleta, setBoleta] = useState<{ l: LineaPlanilla; p: Planilla } | null>(null);
  const [busy, setBusy] = useState(false);

  const preview = useMemo(() => calcular(empleados.rows, periodo, tipo), [empleados.rows, periodo, tipo]);
  const t = totales(preview);
  const existe = rows.some((p) => p.periodo === periodo && p.tipo === tipo);
  const activos = empleados.rows.filter((e) => e.estado === "ACTIVO").length;
  const pendientes = rows.filter((p) => p.estado === "CALCULADA");
  const anio = String(d.getFullYear());
  const pagadoAnio = rows.filter((p) => p.estado === "PAGADA" && p.periodo.startsWith(anio)).reduce((a, p) => a + p.total_bruto + p.total_essalud, 0);

  const generar = async () => {
    setBusy(true);
    try { const p = await generarPlanilla(empleados.rows, periodo, tipo); toast("Planilla generada"); reload(); setVer(p); }
    catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
    finally { setBusy(false); }
  };
  const pagar = async (p: Planilla) => {
    if (!(await confirm(`Se registrará un egreso de ${fmtMoney(p.total_bruto + p.total_essalud)} (remuneraciones + EsSalud) en Finanzas.`, false))) return;
    await pagarPlanilla(p); toast("Planilla pagada y registrada en Finanzas"); reload(); setVer(null);
  };
  const eliminar = async (p: Planilla) => {
    if (!(await confirm("¿Eliminar esta planilla calculada?"))) return;
    await db.remove("planillas", p.id); toast("Planilla eliminada"); reload(); setVer(null);
  };

  return (
    <>
      <PageHeader title="Planillas" subtitle={`Remuneraciones, gratificaciones y CTS · RMV vigente S/ ${PARAMS.RMV.toLocaleString("es-PE")}`} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label="Trabajadores activos" value={String(activos)} icon={<Users className="h-4 w-4" />} />
        <StatCard label="Planillas por pagar" value={String(pendientes.length)} icon={<Calculator className="h-4 w-4" />} tone={pendientes.length ? "amber" : "green"} hint={pendientes.length ? fmtMoney(pendientes.reduce((a, p) => a + p.total_neto, 0)) + " netos" : undefined} />
        <StatCard label={`Costo laboral pagado ${anio}`} value={fmtMoney(pagadoAnio)} icon={<Banknote className="h-4 w-4" />} tone="green" hint="Remuneraciones + EsSalud" />
      </div>

      <div className="card mb-6 p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end">
          <Field label="Tipo de planilla" className="lg:w-56">
            <select className="input" value={tipo} onChange={(e) => setTipo(e.target.value as Planilla["tipo"])}>{TIPOS.map((x) => <option key={x.k} value={x.k}>{x.label}</option>)}</select>
          </Field>
          <Field label={tipo === "MENSUAL" ? "Mes" : "Mes de pago"} className="lg:w-48">
            <input className="input" type="month" value={periodo} onChange={(e) => setPeriodo(e.target.value)} />
          </Field>
          <div className="flex-1 text-sm text-slate-500">
            <p><b className="text-slate-700 dark:text-slate-200">{semestre(periodo, tipo).nombre}</b> · {TIPOS.find((x) => x.k === tipo)!.ayuda}</p>
          </div>
          <div className="flex gap-2">
            <button className="btn-outline" disabled={!preview.length} onClick={() => exportCSV(`planilla-${tipo}-${periodo}`, preview as unknown as Record<string, unknown>[], [
              { key: "dni", label: "DNI" }, { key: "nombres", label: "Trabajador" }, { key: "sistema_pension", label: "Pensión" }, { key: "basico", label: "Básico" },
              { key: "asignacion", label: "Asig. familiar" }, { key: "bonificacion", label: "Bonificación" }, { key: "bruto", label: "Bruto" }, { key: "descuentos", label: "Descuentos" }, { key: "neto", label: "Neto" }, { key: "essalud", label: "EsSalud" },
            ])}>Exportar</button>
            <button className="btn-primary" onClick={generar} disabled={busy || existe || !preview.length}><Calculator className="h-4 w-4" /> {existe ? "Ya generada" : "Generar planilla"}</button>
          </div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          {[["Total bruto", t.total_bruto], ["Descuentos (AFP/ONP)", t.total_descuentos], ["Neto a pagar", t.total_neto], ["EsSalud (empresa)", t.total_essalud]].map(([l, v]) => (
            <div key={l as string} className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50"><p className="text-xs text-slate-500">{l}</p><p className="font-semibold tabular-nums">{fmtMoney(v as number)}</p></div>
          ))}
        </div>
        <div className="mt-4">{preview.length ? <TablaPlanilla lineas={preview} tipo={tipo} /> : <p className="py-6 text-center text-sm text-slate-400">No hay trabajadores con derecho a pago en este período.</p>}</div>
      </div>

      <h3 className="mb-3 font-semibold">Historial de planillas</h3>
      <DataTable rows={rows} loading={loading} onRowClick={setVer} exportName="planillas"
        columns={[
          { key: "periodo", label: "Período", render: (r) => semestre(r.periodo, r.tipo).nombre, className: "capitalize" },
          { key: "tipo", label: "Tipo", render: (r) => <Badge tone="blue">{nombreTipo(r.tipo)}</Badge> },
          { key: "trab", label: "Trabajadores", align: "right", value: (r) => r.detalle.length },
          { key: "total_bruto", label: "Bruto", align: "right", render: (r) => fmtMoney(r.total_bruto) },
          { key: "total_neto", label: "Neto", align: "right", render: (r) => fmtMoney(r.total_neto) },
          { key: "estado", label: "Estado", render: (r) => <Badge tone={r.estado === "PAGADA" ? "green" : "amber"}>{r.estado}</Badge> },
        ]}
        actions={(r) => <>
          {r.estado === "CALCULADA" && <button className="btn-outline py-1 text-xs" onClick={() => pagar(r)}><Banknote className="h-3.5 w-3.5" /> Pagar</button>}
          <button className="btn-ghost p-1.5" onClick={() => setVer(r)} title="Ver"><Eye className="h-4 w-4" /></button>
        </>} />

      <Modal open={!!ver} onClose={() => setVer(null)} size="xl" title={ver ? `${nombreTipo(ver.tipo)} · ${semestre(ver.periodo, ver.tipo).nombre}` : ""}
        footer={ver && <>
          {ver.estado === "CALCULADA" && <button className="btn-outline text-red-600" onClick={() => eliminar(ver)}><Trash2 className="h-4 w-4" /> Eliminar</button>}
          {ver.estado === "CALCULADA" && <button className="btn-primary" onClick={() => pagar(ver)}><Banknote className="h-4 w-4" /> Marcar como pagada</button>}
        </>}>
        {ver && <TablaPlanilla lineas={ver.detalle} tipo={ver.tipo} onBoleta={(l) => setBoleta({ l, p: ver })} />}
        <p className="mt-3 text-xs text-slate-500">Pulsa el ícono de documento para ver e imprimir la boleta de cada trabajador.</p>
      </Modal>

      <Modal open={!!boleta} onClose={() => setBoleta(null)} title="Boleta de pago" size="lg"
        footer={<button className="btn-primary" onClick={() => window.print()}><Printer className="h-4 w-4" /> Imprimir / PDF</button>}>
        {boleta && <Boleta l={boleta.l} p={boleta.p} />}
      </Modal>
    </>
  );
}
