import { useSoloLectura } from "../lib/auth";
import { imprimir } from "../lib/imprimir";
import { useMemo, useState } from "react";
import { Banknote, Calculator, Eye, FileText, Printer, Trash2, Users } from "lucide-react";
import { Membrete, Datos, Firmas, PieDoc, th, td, useEmpresa } from "../components/Documento";
import { Badge, Field, Modal, PageHeader, StatCard, useUI } from "../components/ui";
import { DataTable } from "../components/DataTable";
import { useTable } from "../lib/hooks";
import { eliminarPlanilla, generarPlanilla, pagarPlanilla } from "../lib/ops";
import { aplicarAdelantos, calcular, PARAMS, semestre, TIPOS, totalAdelantos, totales } from "../lib/planilla";
import type { LineaPlanilla, Planilla } from "../lib/types";
import { cn, enLetras, exportCSV, fmtDate, fmtMoney, today } from "../lib/utils";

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
            {!cts && <th className="th text-right">Descuentos</th>}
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
              {!cts && <td className="td text-right tabular-nums text-red-600">−{fmtMoney(l.descuentos)}{l.adelantos ? <p className="text-[11px] text-slate-400">incl. adelanto {fmtMoney(l.adelantos)}</p> : null}</td>}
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

/** Boleta de pago (formato del D.S. 001-98-TR): datos del trabajador, ingresos, descuentos, aportes del empleador y firmas. */
export function Boleta({ l, p, ingreso }: { l: LineaPlanilla; p: Pick<Planilla, "periodo" | "tipo" | "estado">; ingreso?: string | null }) {
  const emp = useEmpresa();
  const periodoTxt = semestre(p.periodo, p.tipo).nombre;
  const onp = l.sistema_pension === "ONP";
  const ingresos: [string, number][] = [
    [p.tipo === "GRATIFICACION" ? "Gratificación" : p.tipo === "CTS" ? "Remuneración computable" : "Remuneración básica", l.basico],
    ...(l.asignacion > 0 ? [["Asignación familiar", l.asignacion] as [string, number]] : []),
    ...(p.tipo === "GRATIFICACION" ? [["Bonificación extraordinaria 9 % (Ley 30334)", l.bonificacion] as [string, number]] : []),
    ...(p.tipo === "CTS" ? [["1/6 de la gratificación", l.bonificacion] as [string, number]] : []),
  ];
  const descuentos: [string, number][] = p.tipo === "CTS" ? [] : [...(onp ? [["ONP 13 %", l.aporte]] : [["AFP aporte obligatorio 10 %", l.aporte], ["AFP prima de seguro", l.prima], ["AFP comisión", l.comision]]) as [string, number][],
    ...(l.adelantos ? [["Adelantos / préstamos", l.adelantos] as [string, number]] : [])];
  const aportes: [string, number][] = p.tipo === "MENSUAL" ? [["EsSalud 9 %", l.essalud]] : [];
  const n = Math.max(ingresos.length, descuentos.length, aportes.length, 1);
  const celda = (x?: [string, number], rojo = false, borde = false) => x
    ? <><td className={cn(td, borde && "border-l border-l-slate-300 dark:border-l-slate-700")}>{x[0]}</td><td className={cn(td, "text-right tabular-nums", rojo && "text-red-700")}>{fmtMoney(x[1])}</td></>
    : <><td className={cn(td, borde && "border-l border-l-slate-300 dark:border-l-slate-700")} /><td className={td} /></>;
  return (
    <div id="print-area" className="bg-white text-sm text-slate-800 dark:bg-transparent dark:text-slate-100">
      <Membrete emp={emp} titulo={p.tipo === "CTS" ? "Liquidación de CTS" : "Boleta de pago"} numero={periodoTxt.toUpperCase()}
        extra={<p className={cn("mx-3 mb-2 rounded px-2 py-0.5 text-[10px] font-bold", p.estado === "PAGADA" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800")}>{p.estado === "PAGADA" ? "PAGADA" : "POR PAGAR"}</p>} />
      <Datos titulo="Datos del trabajador" filas={[
        ["Apellidos y nombres", <b key="n">{l.nombres}</b>], ["DNI", l.dni],
        ["Cargo", l.cargo], ["Fecha de ingreso", ingreso ? fmtDate(ingreso) : null],
        ["Régimen pensionario", onp ? "ONP (Sistema Nacional)" : `AFP ${String(l.sistema_pension).replace(/^AFP\s*/i, "")}`], ["Tipo de planilla", nombreTipo(p.tipo)],
        ["Periodo", periodoTxt], [p.tipo === "MENSUAL" ? "Días laborados" : "Meses computables", String(p.tipo === "MENSUAL" ? l.dias : l.meses)],
      ]} />
      <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[520px] border border-slate-300 text-xs dark:border-slate-700">
        <thead><tr>
          <th className={th} colSpan={2}>Ingresos</th>
          <th className={cn(th, "border-l")} colSpan={2}>Descuentos al trabajador</th>
          <th className={cn(th, "border-l")} colSpan={2}>Aportes del empleador</th>
        </tr></thead>
        <tbody>
          {Array.from({ length: n }, (_, k) => (
            <tr key={k}>{celda(ingresos[k])}{celda(descuentos[k], true, true)}{celda(aportes[k], false, true)}</tr>
          ))}
          <tr className="font-bold">
            <td className={td}>Total ingresos</td><td className={cn(td, "text-right tabular-nums")}>{fmtMoney(l.bruto)}</td>
            <td className={cn(td, "border-l border-l-slate-300 dark:border-l-slate-700")}>Total descuentos</td><td className={cn(td, "text-right tabular-nums text-red-700")}>{p.tipo === "CTS" ? "—" : fmtMoney(l.descuentos)}</td>
            <td className={cn(td, "border-l border-l-slate-300 dark:border-l-slate-700")}>Total aportes</td><td className={cn(td, "text-right tabular-nums")}>{aportes.length ? fmtMoney(l.essalud) : "—"}</td>
          </tr>
        </tbody>
      </table></div>
      <div className="evitar-corte mt-4 flex items-stretch overflow-hidden rounded-lg border-2 border-slate-800 dark:border-slate-300">
        <div className="flex-1 px-4 py-2"><p className="text-[11px] font-bold uppercase text-slate-500">{p.tipo === "CTS" ? "Monto a depositar" : "Neto a pagar"}</p><p className="text-[11px] text-slate-600 dark:text-slate-300">{enLetras(l.neto)}</p></div>
        <div className="flex items-center bg-slate-800 px-5 text-xl font-bold tabular-nums text-white dark:bg-slate-200 dark:text-slate-900">{fmtMoney(l.neto)}</div>
      </div>
      <Firmas izq={[emp?.razon_social ?? "Empleador", "Empleador"]} der={[l.nombres, `Trabajador · DNI ${l.dni}`]} />
      <PieDoc>Boleta emitida conforme al D.S. N.° 001-98-TR. Cálculo del régimen general; no incluye renta de 5.ª categoría, horas extra ni descuentos por inasistencias. Emitida el {fmtDate(today())}.</PieDoc>
    </div>
  );
}

export default function Planillas() {
  const lectura = useSoloLectura();
  const { rows, loading, reload } = useTable("planillas");
  const empleados = useTable("empleados");
  const adelantos = useTable("adelantos");
  const { toast, confirm } = useUI();
  const d = new Date();
  const [periodo, setPeriodo] = useState(today().slice(0, 7));
  const [tipo, setTipo] = useState<Planilla["tipo"]>("MENSUAL");
  const [ver, setVer] = useState<Planilla | null>(null);
  const [boleta, setBoleta] = useState<{ l: LineaPlanilla; p: Planilla } | null>(null);
  const [busy, setBusy] = useState(false);

  const preview = useMemo(() => aplicarAdelantos(calcular(empleados.rows, periodo, tipo), adelantos.rows, periodo, tipo), [empleados.rows, adelantos.rows, periodo, tipo]);
  const t = totales(preview);
  const existe = rows.some((p) => p.periodo === periodo && p.tipo === tipo);
  const activos = empleados.rows.filter((e) => e.estado === "ACTIVO").length;
  const pendientes = rows.filter((p) => p.estado === "CALCULADA");
  const anio = String(d.getFullYear());
  const pagadoAnio = rows.filter((p) => p.estado === "PAGADA" && p.periodo.startsWith(anio)).reduce((a, p) => a + p.total_bruto + p.total_essalud, 0);

  const generar = async () => {
    setBusy(true);
    try { const p = await generarPlanilla(empleados.rows, periodo, tipo); toast("Planilla generada"); reload(); adelantos.reload(); setVer(p); }
    catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
    finally { setBusy(false); }
  };
  const pagar = async (p: Planilla) => {
    const ade = totalAdelantos(p.detalle);
    if (!(await confirm(`Se registrará un egreso de ${fmtMoney(p.total_bruto + p.total_essalud - ade)} (remuneraciones + EsSalud${ade ? `, menos ${fmtMoney(ade)} de adelantos ya entregados` : ""}) en Finanzas.`, false))) return;
    await pagarPlanilla(p); toast("Planilla pagada y registrada en Finanzas"); reload(); setVer(null);
  };
  const eliminar = async (p: Planilla) => {
    if (!(await confirm("¿Eliminar esta planilla calculada?"))) return;
    await eliminarPlanilla(p); toast("Planilla eliminada"); reload(); adelantos.reload(); setVer(null);
  };

  return (
    <>
      <PageHeader title="Planillas y boletas" subtitle={`Remuneraciones, gratificaciones y CTS · RMV vigente S/ ${PARAMS.RMV.toLocaleString("es-PE")}`}
        actions={lectura ? <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">Solo consulta</span> : undefined} />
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
            {!lectura && <button className="btn-primary" onClick={generar} disabled={busy || existe || !preview.length}><Calculator className="h-4 w-4" /> {existe ? "Ya generada" : "Generar planilla"}</button>}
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
          {!lectura && r.estado === "CALCULADA" && <button className="btn-outline py-1 text-xs" onClick={() => pagar(r)}><Banknote className="h-3.5 w-3.5" /> Pagar</button>}
          <button className="btn-ghost p-1.5" onClick={() => setVer(r)} title="Ver"><Eye className="h-4 w-4" /></button>
        </>} />

      <Modal open={!!ver} onClose={() => setVer(null)} size="xl" title={ver ? `${nombreTipo(ver.tipo)} · ${semestre(ver.periodo, ver.tipo).nombre}` : ""}
        footer={ver && <>
          {!lectura && ver.estado === "CALCULADA" && <button className="btn-outline text-red-600" onClick={() => eliminar(ver)}><Trash2 className="h-4 w-4" /> Eliminar</button>}
          {!lectura && ver.estado === "CALCULADA" && <button className="btn-primary" onClick={() => pagar(ver)}><Banknote className="h-4 w-4" /> Marcar como pagada</button>}
        </>}>
        {ver && <TablaPlanilla lineas={ver.detalle} tipo={ver.tipo} onBoleta={(l) => setBoleta({ l, p: ver })} />}
        <p className="mt-3 text-xs text-slate-500">Pulsa el ícono de documento para ver e imprimir la boleta de cada trabajador.</p>
      </Modal>

      <Modal open={!!boleta} onClose={() => setBoleta(null)} title="Boleta de pago" size="lg"
        footer={<button className="btn-primary" onClick={imprimir}><Printer className="h-4 w-4" /> Imprimir / PDF</button>}>
        {boleta && <Boleta l={boleta.l} p={boleta.p} ingreso={empleados.rows.find((e) => e.id === boleta.l.empleado_id)?.fecha_ingreso} />}
      </Modal>
    </>
  );
}
