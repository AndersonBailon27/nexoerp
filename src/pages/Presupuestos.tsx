import { useSoloLectura } from "../lib/auth";
import { useEffect, useMemo, useState } from "react";
import { Copy, PiggyBank, Save, Target, TrendingDown } from "lucide-react";
import { PageHeader, StatCard, useUI } from "../components/ui";
import * as db from "../lib/db";
import { useTable } from "../lib/hooks";
import { CATEGORIAS_GASTO, CATEGORIAS_REEMBOLSO } from "../lib/ops";
import { cn, fmtMoney, round2, today } from "../lib/utils";

const anterior = (p: string) => { const y = Number(p.slice(0, 4)), m = Number(p.slice(5, 7)); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`; };

/** Presupuesto mensual por categoría comparado con lo gastado (o vendido) de verdad. */
export default function Presupuestos() {
  const lectura = useSoloLectura();
  const presupuestos = useTable("presupuestos");
  const finanzas = useTable("finanzas");
  const { toast } = useUI();
  const [periodo, setPeriodo] = useState(today().slice(0, 7));
  const [montos, setMontos] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);

  const delMes = finanzas.rows.filter((f) => f.fecha.startsWith(periodo));
  const real = (cat: string, tipo: "INGRESO" | "EGRESO") => round2(delMes.filter((f) => f.tipo === tipo && f.categoria === cat).reduce((a, f) => a + f.monto, 0));
  const categorias = useMemo(() => {
    const egr = new Set<string>(["Compras", "Pago a proveedores", "Planilla", "Servicios", "Alquiler", ...CATEGORIAS_GASTO.filter((c) => c !== "Mercadería"), ...CATEGORIAS_REEMBOLSO]);
    finanzas.rows.filter((f) => f.tipo === "EGRESO").forEach((f) => egr.add(f.categoria));
    presupuestos.rows.filter((p) => p.tipo === "EGRESO").forEach((p) => egr.add(p.categoria));
    ["Detracciones", "Anulaciones", "Devoluciones", "Percepciones IGV"].forEach((c) => egr.delete(c));
    return [...egr].sort((a, b) => a.localeCompare(b, "es"));
  }, [finanzas.rows, presupuestos.rows]);
  const clave = (tipo: string, cat: string) => `${tipo}|${cat}`;

  useEffect(() => {
    const m: Record<string, number> = {};
    for (const p of presupuestos.rows.filter((x) => x.periodo === periodo)) m[clave(p.tipo, p.categoria)] = p.monto;
    setMontos(m);
  }, [presupuestos.rows, periodo]);

  const guardar = async () => {
    setBusy(true);
    try {
      const actuales = presupuestos.rows.filter((x) => x.periodo === periodo);
      for (const [k, monto] of Object.entries(montos)) {
        const [tipo, categoria] = k.split("|") as ["INGRESO" | "EGRESO", string];
        const ya = actuales.find((p) => p.tipo === tipo && p.categoria === categoria);
        if (ya) { if (ya.monto !== monto) await db.update("presupuestos", ya.id, { monto }); }
        else if (monto > 0) await db.insert("presupuestos", { periodo, tipo, categoria, monto });
      }
      toast("Presupuesto guardado"); presupuestos.reload();
    } catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
    finally { setBusy(false); }
  };
  const copiarAnterior = () => {
    const prev = presupuestos.rows.filter((x) => x.periodo === anterior(periodo));
    if (!prev.length) return toast("El mes anterior no tiene presupuesto", "error");
    const m: Record<string, number> = { ...montos };
    for (const p of prev) m[clave(p.tipo, p.categoria)] = p.monto;
    setMontos(m); toast("Copiado del mes anterior. Revisa y guarda.");
  };

  const metaVentas = montos[clave("INGRESO", "Ventas")] ?? 0;
  const ventasReal = round2(real("Ventas", "INGRESO") + real("Cobranzas", "INGRESO"));
  const totPres = round2(categorias.reduce((a, c) => a + (montos[clave("EGRESO", c)] ?? 0), 0));
  const totReal = round2(categorias.filter((c) => (montos[clave("EGRESO", c)] ?? 0) > 0).reduce((a, c) => a + real(c, "EGRESO"), 0));
  const fuera = categorias.filter((c) => (montos[clave("EGRESO", c)] ?? 0) > 0 && real(c, "EGRESO") > (montos[clave("EGRESO", c)] ?? 0));
  const barra = (r: number, p: number) => {
    const pct = p > 0 ? Math.round((r / p) * 100) : 0;
    return <div className="flex items-center gap-2"><div className="h-2 flex-1 rounded-full bg-slate-100 dark:bg-slate-800"><div className={cn("h-full rounded-full", pct > 100 ? "bg-red-500" : pct > 85 ? "bg-amber-500" : "bg-emerald-500")} style={{ width: `${Math.min(100, pct)}%` }} /></div><span className={cn("w-12 text-right text-xs tabular-nums", pct > 100 && "font-semibold text-red-600")}>{p > 0 ? `${pct}%` : "—"}</span></div>;
  };

  return (
    <>
      <PageHeader title="Presupuestos" subtitle="Define cuánto planeas gastar y vender cada mes y compáralo con lo real."
        actions={<><input className="input w-auto" type="month" value={periodo} onChange={(e) => setPeriodo(e.target.value)} />{lectura ? <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">Solo consulta</span> : <><button className="btn-outline" onClick={copiarAnterior}><Copy className="h-4 w-4" /> Copiar mes anterior</button><button className="btn-primary" disabled={busy} onClick={guardar}><Save className="h-4 w-4" /> Guardar</button></>}</>} />
      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Gasto presupuestado" value={fmtMoney(totPres)} icon={<PiggyBank className="h-4 w-4" />} />
        <StatCard label="Gastado (categorías con presupuesto)" value={fmtMoney(totReal)} icon={<TrendingDown className="h-4 w-4" />} tone={totReal > totPres && totPres > 0 ? "red" : "green"} hint={totPres ? `${Math.round((totReal / totPres) * 100)} % del presupuesto` : undefined} />
        <StatCard label="Meta de ventas (cobrado)" value={fmtMoney(ventasReal)} icon={<Target className="h-4 w-4" />} tone={metaVentas && ventasReal >= metaVentas ? "green" : "amber"} hint={metaVentas ? `Meta ${fmtMoney(metaVentas)} · ${Math.round((ventasReal / metaVentas) * 100)} %` : "Sin meta definida"} />
        <StatCard label="Categorías excedidas" value={String(fuera.length)} icon={<TrendingDown className="h-4 w-4" />} tone={fuera.length ? "red" : "green"} hint={fuera.slice(0, 2).join(", ")} />
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500 dark:bg-slate-800/50"><tr><th className="px-4 py-2">Concepto</th><th className="w-40 text-right">Presupuesto</th><th className="w-32 text-right">Real</th><th className="w-32 text-right">Diferencia</th><th className="w-56 px-4">Ejecución</th></tr></thead>
          <tbody>
            <tr className="border-t border-slate-100 bg-emerald-50/40 dark:border-slate-800 dark:bg-emerald-500/5">
              <td className="px-4 py-2 font-medium">Meta de ventas (ingresos cobrados)</td>
              <td className="pl-4"><input className="input text-right" disabled={lectura} type="number" min={0} step="100" value={metaVentas || ""} placeholder="0" onChange={(e) => setMontos({ ...montos, [clave("INGRESO", "Ventas")]: Number(e.target.value) })} /></td>
              <td className="text-right tabular-nums">{fmtMoney(ventasReal)}</td>
              <td className={cn("text-right tabular-nums", ventasReal >= metaVentas ? "text-emerald-600" : "text-amber-600")}>{metaVentas ? fmtMoney(round2(ventasReal - metaVentas)) : "—"}</td>
              <td className="px-4">{barra(ventasReal, metaVentas)}</td>
            </tr>
            {categorias.map((c) => {
              const p = montos[clave("EGRESO", c)] ?? 0, r = real(c, "EGRESO");
              return (
                <tr key={c} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-4 py-1.5">{c}</td>
                  <td className="pl-4"><input className="input text-right" disabled={lectura} type="number" min={0} step="10" value={p || ""} placeholder="0" onChange={(e) => setMontos({ ...montos, [clave("EGRESO", c)]: Number(e.target.value) })} /></td>
                  <td className="text-right tabular-nums">{fmtMoney(r)}</td>
                  <td className={cn("text-right tabular-nums", p && r > p ? "text-red-600" : "text-slate-500")}>{p ? fmtMoney(round2(p - r)) : "—"}</td>
                  <td className="px-4">{barra(r, p)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
