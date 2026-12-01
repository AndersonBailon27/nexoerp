import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Field, PageHeader, Spinner } from "../components/ui";
import { useTable } from "../lib/hooks";
import { enSoles, exportCSV, fmtMoney, fmtNum, round2, today } from "../lib/utils";

type Dim = "producto" | "categoria" | "cliente" | "pago" | "dia";
const DIMS: { k: Dim; label: string }[] = [
  { k: "producto", label: "Por producto" }, { k: "categoria", label: "Por categoría" },
  { k: "cliente", label: "Por cliente" }, { k: "pago", label: "Por método de pago" }, { k: "dia", label: "Por día" },
];

export default function Reportes() {
  const ventas = useTable("ventas");
  const productos = useTable("productos");
  const d0 = new Date(); d0.setDate(1);
  const [desde, setDesde] = useState(new Date(d0.getTime() - d0.getTimezoneOffset() * 60000).toISOString().slice(0, 10));
  const [hasta, setHasta] = useState(today());
  const [dim, setDim] = useState<Dim>("producto");

  const data = useMemo(() => {
    const cat = new Map(productos.rows.map((p) => [p.id, { categoria: p.categoria, costo: p.precio_compra }]));
    const acc = new Map<string, { clave: string; cantidad: number; total: number; costo: number; docs: Set<string> }>();
    const add = (clave: string, cantidad: number, total: number, costo: number, doc: string) => {
      const r = acc.get(clave) ?? { clave, cantidad: 0, total: 0, costo: 0, docs: new Set() };
      r.cantidad += cantidad; r.total += total; r.costo += costo; r.docs.add(doc); acc.set(clave, r);
    };
    ventas.rows.filter((v) => v.estado === "EMITIDA" && v.fecha >= desde && v.fecha <= hasta).forEach((v) => {
      v.items.forEach((i) => {
        const info = cat.get(i.producto_id);
        const signo = v.tipo_comprobante === "NOTA DE CREDITO" ? -1 : 1; // las devoluciones restan
        const costo = (info?.costo ?? 0) * i.cantidad * signo;
        const clave = dim === "producto" ? i.nombre : dim === "categoria" ? info?.categoria ?? "Sin categoría" : dim === "cliente" ? v.cliente_nombre : dim === "pago" ? v.metodo_pago : v.fecha;
        add(clave, i.cantidad * signo, enSoles(i.importe, v) * signo, costo, v.id);
      });
    });
    return [...acc.values()]
      .map((r) => ({ clave: r.clave, comprobantes: r.docs.size, cantidad: r.cantidad, total: round2(r.total), utilidad: round2(r.total - r.costo), margen: r.total ? round2(((r.total - r.costo) / r.total) * 100) : 0 }))
      .sort((a, b) => (dim === "dia" ? a.clave.localeCompare(b.clave) : b.total - a.total));
  }, [ventas.rows, productos.rows, desde, hasta, dim]);

  if (ventas.loading || productos.loading) return <Spinner />;
  const tot = data.reduce((a, r) => ({ total: a.total + r.total, utilidad: a.utilidad + r.utilidad }), { total: 0, utilidad: 0 });
  const cols = [
    { key: "clave", label: DIMS.find((d) => d.k === dim)!.label.replace("Por ", "").replace(/^./, (c) => c.toUpperCase()) },
    { key: "comprobantes", label: "Comprobantes" }, { key: "cantidad", label: "Unidades" },
    { key: "total", label: "Venta (S/)" }, { key: "utilidad", label: "Utilidad bruta (S/)" }, { key: "margen", label: "Margen %" },
  ];

  return (
    <>
      <PageHeader title="Reportes" subtitle="Análisis de ventas y rentabilidad por período."
        actions={<button className="btn-outline" onClick={() => exportCSV(`reporte-ventas-${dim}-${desde}-a-${hasta}`, data, cols)}><Download className="h-4 w-4" /> Exportar a Excel</button>} />
      <div className="card mb-6 grid gap-4 p-4 sm:grid-cols-4">
        <Field label="Desde"><input type="date" className="input" value={desde} onChange={(e) => setDesde(e.target.value)} /></Field>
        <Field label="Hasta"><input type="date" className="input" value={hasta} onChange={(e) => setHasta(e.target.value)} /></Field>
        <Field label="Agrupar" className="sm:col-span-2">
          <div className="flex flex-wrap gap-1.5">
            {DIMS.map((d) => <button key={d.k} className={dim === d.k ? "btn-primary py-1.5" : "btn-outline py-1.5"} onClick={() => setDim(d.k)}>{d.label}</button>)}
          </div>
        </Field>
      </div>
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="card p-4"><p className="text-xs text-slate-500">Venta total</p><p className="text-xl font-semibold">{fmtMoney(tot.total)}</p></div>
        <div className="card p-4"><p className="text-xs text-slate-500">Utilidad bruta estimada</p><p className="text-xl font-semibold text-emerald-600">{fmtMoney(tot.utilidad)}</p></div>
        <div className="card p-4"><p className="text-xs text-slate-500">Margen bruto</p><p className="text-xl font-semibold">{tot.total ? ((tot.utilidad / tot.total) * 100).toFixed(1) : 0} %</p></div>
      </div>
      {data.length > 0 && (
        <div className="card mb-6 p-5">
          <div className="h-72"><ResponsiveContainer>
            <BarChart data={data.slice(0, dim === "dia" ? 31 : 12).map((r) => ({ ...r, clave: dim === "dia" ? r.clave.slice(8) + "/" + r.clave.slice(5, 7) : r.clave.length > 16 ? r.clave.slice(0, 15) + "…" : r.clave }))}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="clave" fontSize={11} tickLine={false} axisLine={false} stroke="#64748b" interval={0} angle={dim === "dia" ? 0 : -20} textAnchor={dim === "dia" ? "middle" : "end"} height={dim === "dia" ? 30 : 60} />
              <YAxis fontSize={11} tickLine={false} axisLine={false} stroke="#94a3b8" width={56} tickFormatter={(v) => `S/${v >= 1000 ? (v / 1000).toFixed(1) + "k" : v}`} />
              <Tooltip formatter={(v) => fmtMoney(Number(v))} contentStyle={{ borderRadius: 8, fontSize: 12 }} cursor={{ fill: "#f1f5f9" }} />
              <Bar dataKey="total" name="Venta" fill="#2546ea" radius={[4, 4, 0, 0]} />
              <Bar dataKey="utilidad" name="Utilidad" fill="#14b8a6" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer></div>
        </div>
      )}
      <div className="card overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800">
          <thead className="bg-slate-50 dark:bg-slate-900/60"><tr>{cols.map((c, i) => <th key={c.key} className={`th ${i ? "text-right" : ""}`}>{c.label}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.length === 0 && <tr><td colSpan={6} className="py-10 text-center text-sm text-slate-400">No hay ventas en el período seleccionado</td></tr>}
            {data.map((r) => (
              <tr key={r.clave}>
                <td className="td font-medium">{r.clave}</td>
                <td className="td text-right tabular-nums">{r.comprobantes}</td>
                <td className="td text-right tabular-nums">{fmtNum(r.cantidad)}</td>
                <td className="td text-right tabular-nums">{fmtMoney(r.total)}</td>
                <td className="td text-right tabular-nums text-emerald-600">{fmtMoney(r.utilidad)}</td>
                <td className="td text-right tabular-nums">{r.margen.toFixed(1)} %</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
