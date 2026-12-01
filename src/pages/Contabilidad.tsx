import { useMemo, useState } from "react";
import { BookOpen, Download, FileSpreadsheet, Scale } from "lucide-react";
import { PageHeader, StatCard } from "../components/ui";
import { useTable } from "../lib/hooks";
import { CUENTAS, libroDiario, mayor, nombrePLE, registroCompras, registroVentas, txtPLE } from "../lib/contabilidad";
import { cn, descargarTexto, exportCSV, fmtDate, fmtMoney, round2, today } from "../lib/utils";

type Tab = "ventas" | "compras" | "diario" | "balance" | "retenciones";

/** Contabilidad: registros PLE para SUNAT, libro diario automático y balance de comprobación. */
export default function Contabilidad() {
  const ventas = useTable("ventas");
  const compras = useTable("compras");
  const proveedores = useTable("proveedores");
  const pagos = useTable("pagos");
  const planillas = useTable("planillas");
  const finanzas = useTable("finanzas");
  const productos = useTable("productos");
  const empresa = useTable("empresa");
  const activos = useTable("activos");
  const [periodo, setPeriodo] = useState(today().slice(0, 7));
  const [tab, setTab] = useState<Tab>("ventas");

  const ruc = empresa.rows[0]?.ruc ?? "00000000000";
  const rv = useMemo(() => registroVentas(ventas.rows, periodo), [ventas.rows, periodo]);
  const rc = useMemo(() => registroCompras(compras.rows, proveedores.rows, periodo), [compras.rows, proveedores.rows, periodo]);
  const diario = useMemo(() => libroDiario(periodo, { ventas: ventas.rows, compras: compras.rows, pagos: pagos.rows, planillas: planillas.rows, finanzas: finanzas.rows, productos: productos.rows, activos: activos.rows }),
    [periodo, ventas.rows, compras.rows, pagos.rows, planillas.rows, finanzas.rows, productos.rows, activos.rows]);
  // Retenciones del IGV efectuadas en el mes (para el PDT 626) y percepciones recibidas
  const retenciones = pagos.rows.filter((p) => p.fecha.startsWith(periodo) && /^retenci/i.test(p.metodo));
  const percepciones = compras.rows.filter((c) => c.fecha.startsWith(periodo) && c.estado === "REGISTRADA" && (c.percepcion ?? 0) > 0);
  const bal = useMemo(() => mayor(diario), [diario]);
  const sum = (a: { base: number; igv: number; total: number }[]) => ({ base: round2(a.reduce((s, x) => s + x.base, 0)), igv: round2(a.reduce((s, x) => s + x.igv, 0)), total: round2(a.reduce((s, x) => s + x.total, 0)) });
  const tv = sum(rv), tc = sum(rc);
  const totDebe = round2(bal.reduce((a, x) => a + x.debe, 0)), totHaber = round2(bal.reduce((a, x) => a + x.haber, 0));

  const bajarPLE = (libro: "140100" | "080100") => {
    const filas = libro === "140100" ? rv : rc;
    descargarTexto(nombrePLE(ruc, periodo, libro, filas.length > 0), txtPLE(filas));
  };
  const bajarDiario = () => exportCSV(`libro-diario-${periodo}`, diario.flatMap((a) => a.lineas.map((l) => ({ n: a.n, fecha: a.fecha, doc: a.doc, glosa: a.glosa, cuenta: l.cuenta, nombre: CUENTAS[l.cuenta] ?? "", debe: l.debe, haber: l.haber }))),
    [{ key: "n", label: "Asiento" }, { key: "fecha", label: "Fecha" }, { key: "doc", label: "Documento" }, { key: "glosa", label: "Glosa" }, { key: "cuenta", label: "Cuenta" }, { key: "nombre", label: "Denominación" }, { key: "debe", label: "Debe" }, { key: "haber", label: "Haber" }]);

  const tabs: [Tab, string][] = [["ventas", "Registro de Ventas 14.1"], ["compras", "Registro de Compras 8.1"], ["diario", "Libro diario"], ["balance", "Balance de comprobación"], ["retenciones", "Retenciones y percepciones"]];
  const th = "px-3 py-2 text-left text-xs font-medium text-slate-500";
  const td = "px-3 py-1.5";

  const registro = (filas: typeof rv, t: typeof tv, libro: "140100" | "080100") => (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 p-3 dark:border-slate-800">
        <p className="text-xs text-slate-500">Archivo: <span className="font-mono">{nombrePLE(ruc, periodo, libro, filas.length > 0)}</span> · {filas.length} registro(s)</p>
        <button className="btn-primary" onClick={() => bajarPLE(libro)}><Download className="h-4 w-4" /> Descargar TXT para el PLE</button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/50"><tr><th className={th}>Fecha</th><th className={th}>Tipo</th><th className={th}>Comprobante</th><th className={th}>{libro === "140100" ? "Cliente" : "Proveedor"}</th><th className={cn(th, "text-right")}>Base imponible</th><th className={cn(th, "text-right")}>IGV</th><th className={cn(th, "text-right")}>Total</th>{libro === "080100" && <th className={th}>Detracción</th>}</tr></thead>
          <tbody>
            {filas.map((f, k) => (
              <tr key={k} className={cn("border-t border-slate-100 dark:border-slate-800", f.campos[f.campos.length - 1] === "2" && "text-slate-400 line-through")}>
                <td className={td}>{f.campos[3]}</td><td className={td}>{f.campos[5]}</td><td className={cn(td, "tabular-nums")}>{f.doc}</td><td className={td}>{f.tercero}</td>
                <td className={cn(td, "text-right tabular-nums")}>{fmtMoney(f.base)}</td><td className={cn(td, "text-right tabular-nums")}>{fmtMoney(f.igv)}</td><td className={cn(td, "text-right font-medium tabular-nums")}>{fmtMoney(f.total)}</td>
                {libro === "080100" && <td className={cn(td, "text-xs text-slate-500")}>{f.campos[32] ? `Const. ${f.campos[32]}` : ""}</td>}
              </tr>
            ))}
            {!filas.length && <tr><td colSpan={8} className="p-6 text-center text-slate-500">No hay comprobantes en este periodo</td></tr>}
          </tbody>
          {filas.length > 0 && <tfoot className="border-t-2 border-slate-200 font-semibold dark:border-slate-700"><tr><td className={td} colSpan={4}>Totales</td><td className={cn(td, "text-right tabular-nums")}>{fmtMoney(t.base)}</td><td className={cn(td, "text-right tabular-nums")}>{fmtMoney(t.igv)}</td><td className={cn(td, "text-right tabular-nums")}>{fmtMoney(t.total)}</td>{libro === "080100" && <td />}</tr></tfoot>}
        </table>
      </div>
      <p className="border-t border-slate-200 p-3 text-xs text-slate-500 dark:border-slate-800">Formato referencial del PLE de SUNAT (moneda soles). Valídalo con el programa PLE o el SIRE antes de presentarlo.</p>
    </div>
  );

  return (
    <>
      <PageHeader title="Contabilidad" subtitle="Registros de compras y ventas para SUNAT, libro diario automático y balance de comprobación."
        actions={<input className="input w-auto" type="month" value={periodo} onChange={(e) => setPeriodo(e.target.value)} />} />
      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="IGV de ventas (débito)" value={fmtMoney(tv.igv)} icon={<FileSpreadsheet className="h-4 w-4" />} hint={`${rv.length} comprobantes`} />
        <StatCard label="IGV de compras (crédito)" value={fmtMoney(tc.igv)} icon={<FileSpreadsheet className="h-4 w-4" />} tone="green" hint={`${rc.length} comprobantes`} />
        <StatCard label={tv.igv - tc.igv >= 0 ? "IGV por pagar" : "Saldo a favor"} value={fmtMoney(Math.abs(round2(tv.igv - tc.igv)))} icon={<Scale className="h-4 w-4" />} tone={tv.igv - tc.igv > 0 ? "amber" : "green"} hint="Referencial, antes de percepciones y retenciones" />
        <StatCard label="Asientos del mes" value={String(diario.length)} icon={<BookOpen className="h-4 w-4" />} tone={Math.abs(totDebe - totHaber) < 0.05 ? "green" : "red"} hint={Math.abs(totDebe - totHaber) < 0.05 ? "Debe y haber cuadran" : "Descuadre"} />
      </div>

      <div className="mb-4 flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
        {tabs.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={cn("rounded-md px-3 py-1.5 text-sm", tab === k ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800")}>{l}</button>)}
      </div>

      {tab === "ventas" && registro(rv, tv, "140100")}
      {tab === "compras" && registro(rc, tc, "080100")}
      {tab === "diario" && (
        <div className="card overflow-hidden">
          <div className="flex justify-end border-b border-slate-200 p-3 dark:border-slate-800"><button className="btn-outline" onClick={bajarDiario}><Download className="h-4 w-4" /> Exportar a Excel (CSV)</button></div>
          <div className="max-h-[65vh] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800"><tr><th className={th}>N.°</th><th className={th}>Fecha</th><th className={th}>Cuenta</th><th className={th}>Denominación / glosa</th><th className={cn(th, "text-right")}>Debe</th><th className={cn(th, "text-right")}>Haber</th></tr></thead>
              <tbody>
                {diario.map((a) => [
                  <tr key={a.n} className="border-t-2 border-slate-200 bg-slate-50/60 dark:border-slate-700 dark:bg-slate-800/30"><td className={cn(td, "font-semibold")}>{a.n}</td><td className={td}>{fmtDate(a.fecha)}</td><td className={cn(td, "text-xs italic text-slate-500")} colSpan={4}>{a.glosa}{a.doc ? ` · ${a.doc}` : ""}</td></tr>,
                  ...a.lineas.map((l, k) => (
                    <tr key={`${a.n}-${k}`}><td /><td /><td className={cn(td, "font-mono text-xs", l.haber > 0 && "pl-8")}>{l.cuenta}</td><td className={cn(td, l.haber > 0 && "pl-8")}>{CUENTAS[l.cuenta]}</td>
                      <td className={cn(td, "text-right tabular-nums")}>{l.debe ? fmtMoney(l.debe) : ""}</td><td className={cn(td, "text-right tabular-nums")}>{l.haber ? fmtMoney(l.haber) : ""}</td></tr>)),
                ])}
                {!diario.length && <tr><td colSpan={6} className="p-6 text-center text-slate-500">No hay movimientos en este periodo</td></tr>}
              </tbody>
              {diario.length > 0 && <tfoot className="sticky bottom-0 border-t-2 border-slate-300 bg-white font-semibold dark:border-slate-700 dark:bg-slate-900"><tr><td className={td} colSpan={4}>Totales</td><td className={cn(td, "text-right tabular-nums")}>{fmtMoney(totDebe)}</td><td className={cn(td, "text-right tabular-nums")}>{fmtMoney(totHaber)}</td></tr></tfoot>}
            </table>
          </div>
        </div>
      )}
      {tab === "balance" && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/50"><tr><th className={th}>Cuenta</th><th className={th}>Denominación</th><th className={cn(th, "text-right")}>Debe</th><th className={cn(th, "text-right")}>Haber</th><th className={cn(th, "text-right")}>Saldo deudor</th><th className={cn(th, "text-right")}>Saldo acreedor</th></tr></thead>
            <tbody>{bal.map((b) => <tr key={b.cuenta} className="border-t border-slate-100 dark:border-slate-800"><td className={cn(td, "font-mono text-xs")}>{b.cuenta}</td><td className={td}>{b.nombre}</td><td className={cn(td, "text-right tabular-nums")}>{fmtMoney(b.debe)}</td><td className={cn(td, "text-right tabular-nums")}>{fmtMoney(b.haber)}</td><td className={cn(td, "text-right tabular-nums")}>{b.deudor ? fmtMoney(b.deudor) : ""}</td><td className={cn(td, "text-right tabular-nums")}>{b.acreedor ? fmtMoney(b.acreedor) : ""}</td></tr>)}</tbody>
            <tfoot className="border-t-2 border-slate-300 font-semibold dark:border-slate-700"><tr><td className={td} colSpan={2}>Totales</td><td className={cn(td, "text-right tabular-nums")}>{fmtMoney(totDebe)}</td><td className={cn(td, "text-right tabular-nums")}>{fmtMoney(totHaber)}</td><td className={cn(td, "text-right tabular-nums")}>{fmtMoney(round2(bal.reduce((a, b) => a + b.deudor, 0)))}</td><td className={cn(td, "text-right tabular-nums")}>{fmtMoney(round2(bal.reduce((a, b) => a + b.acreedor, 0)))}</td></tr></tfoot>
          </table>
        </div>
      )}
      {tab === "retenciones" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 p-3 dark:border-slate-800">
              <p className="text-sm font-semibold">Retenciones efectuadas (PDT 626) · {fmtMoney(round2(retenciones.reduce((a, r) => a + r.monto, 0)))}</p>
              <button className="btn-outline py-1 text-xs" onClick={() => exportCSV(`retenciones-${periodo}`, retenciones.map((r) => ({ fecha: r.fecha, proveedor: r.tercero, ruc: proveedores.rows.find((p) => p.razon_social === r.tercero)?.num_doc ?? "", compra: r.documento_numero, documento: compras.rows.find((c) => c.numero === r.documento_numero)?.documento ?? "", retencion: r.monto })),
                [{ key: "fecha", label: "Fecha de pago" }, { key: "ruc", label: "RUC proveedor" }, { key: "proveedor", label: "Proveedor" }, { key: "documento", label: "Comprobante" }, { key: "compra", label: "Compra" }, { key: "retencion", label: "Retención 3 %" }])}><Download className="h-3.5 w-3.5" /> Excel</button>
            </div>
            <table className="w-full text-sm"><tbody>{retenciones.map((r) => <tr key={r.id} className="border-t border-slate-100 dark:border-slate-800"><td className={td}>{fmtDate(r.fecha)}</td><td className={td}>{r.tercero}</td><td className={cn(td, "text-right tabular-nums")}>{fmtMoney(r.monto)}</td></tr>)}
              {!retenciones.length && <tr><td className="p-6 text-center text-slate-500">Sin retenciones en este periodo</td></tr>}</tbody></table>
          </div>
          <div className="card overflow-hidden">
            <p className="border-b border-slate-200 p-3 text-sm font-semibold dark:border-slate-800">Percepciones recibidas (se descuentan del IGV a pagar) · {fmtMoney(round2(percepciones.reduce((a, c) => a + (c.percepcion ?? 0), 0)))}</p>
            <table className="w-full text-sm"><tbody>{percepciones.map((c) => <tr key={c.id} className="border-t border-slate-100 dark:border-slate-800"><td className={td}>{fmtDate(c.fecha)}</td><td className={td}>{c.proveedor_nombre} · {c.documento}</td><td className={cn(td, "text-right tabular-nums")}>{fmtMoney(c.percepcion ?? 0)}</td></tr>)}
              {!percepciones.length && <tr><td className="p-6 text-center text-slate-500">Sin percepciones en este periodo</td></tr>}</tbody></table>
          </div>
        </div>
      )}
    </>
  );
}
