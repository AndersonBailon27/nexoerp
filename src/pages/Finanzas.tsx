import { FormEvent, useMemo, useState } from "react";
import { ArrowDownCircle, ArrowUpCircle, Plus, Scale, Trash2 } from "lucide-react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { DataTable } from "../components/DataTable";
import { Badge, Field, Modal, PageHeader, StatCard, useUI } from "../components/ui";
import * as db from "../lib/db";
import { useTable } from "../lib/hooks";
import type { MovFinanza } from "../lib/types";
import { fmtDate, fmtMoney, today } from "../lib/utils";

const CATS = { INGRESO: ["Ventas", "Préstamos", "Aporte de capital", "Otros ingresos"], EGRESO: ["Alquiler", "Servicios", "Planilla", "Impuestos", "Transporte", "Marketing", "Mantenimiento", "Compras", "Detracciones", "Otros gastos"] };
const COLORS = ["#2546ea", "#0ea5e9", "#14b8a6", "#f59e0b", "#ef4444", "#8b5cf6", "#64748b", "#ec4899", "#84cc16"];

export default function Finanzas() {
  const { rows, loading, reload } = useTable("finanzas");
  const { toast, confirm } = useUI();
  const [periodo, setPeriodo] = useState(today().slice(0, 7));
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Omit<MovFinanza, "id">>({ fecha: today(), tipo: "EGRESO", categoria: "Servicios", descripcion: "", monto: 0 });

  const meses = useMemo(() => [...new Set(rows.map((r) => r.fecha.slice(0, 7)))].sort().reverse(), [rows]);
  const lista = useMemo(() => (periodo ? rows.filter((r) => r.fecha.startsWith(periodo)) : rows), [rows, periodo]);
  const ing = lista.filter((r) => r.tipo === "INGRESO").reduce((a, r) => a + r.monto, 0);
  const egr = lista.filter((r) => r.tipo === "EGRESO").reduce((a, r) => a + r.monto, 0);
  const porCat = Object.entries(lista.filter((r) => r.tipo === "EGRESO").reduce<Record<string, number>>((a, r) => ({ ...a, [r.categoria]: (a[r.categoria] ?? 0) + r.monto }), {}))
    .map(([name, value]) => ({ name, value: Math.round(value) })).sort((a, b) => b.value - a.value);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (form.monto <= 0) return toast("El monto debe ser mayor a cero", "error");
    try { await db.insert("finanzas", { ...form, monto: Number(form.monto) }); toast("Movimiento registrado"); setOpen(false); reload(); }
    catch (err) { toast(err instanceof Error ? err.message : "Error", "error"); }
  };

  const del = async (r: MovFinanza) => {
    if (r.referencia) return toast("Los movimientos de ventas/compras se anulan desde su módulo", "error");
    if (!(await confirm("¿Eliminar este movimiento?"))) return;
    await db.remove("finanzas", r.id); toast("Movimiento eliminado"); reload();
  };

  const nombreMes = (k: string) => new Date(k + "-15").toLocaleDateString("es-PE", { month: "long", year: "numeric" });

  return (
    <>
      <PageHeader title="Finanzas" subtitle="Flujo de caja: ingresos y egresos de la empresa."
        actions={<>
          <select className="input w-auto" value={periodo} onChange={(e) => setPeriodo(e.target.value)}>
            <option value="">Todo el historial</option>
            {meses.map((m) => <option key={m} value={m}>{nombreMes(m)}</option>)}
          </select>
          <button className="btn-primary" onClick={() => { setForm({ fecha: today(), tipo: "EGRESO", categoria: "Servicios", descripcion: "", monto: 0 }); setOpen(true); }}><Plus className="h-4 w-4" /> Registrar movimiento</button>
        </>} />
      <div className="mb-6 grid gap-6 lg:grid-cols-3 [&>*]:min-w-0">
        <div className="grid min-w-0 gap-4 lg:col-span-2 sm:grid-cols-3 [&>*]:min-w-0">
          <StatCard label="Ingresos" value={fmtMoney(ing)} icon={<ArrowUpCircle className="h-4 w-4" />} tone="green" />
          <StatCard label="Egresos" value={fmtMoney(egr)} icon={<ArrowDownCircle className="h-4 w-4" />} tone="red" />
          <StatCard label="Saldo" value={fmtMoney(ing - egr)} icon={<Scale className="h-4 w-4" />} tone={ing - egr >= 0 ? "brand" : "red"} hint={ing ? `Margen de caja ${(((ing - egr) / ing) * 100).toFixed(1)} %` : undefined} />
        </div>
        <div className="card row-span-2 p-5">
          <h3 className="font-semibold">Egresos por categoría</h3>
          {porCat.length === 0 ? <p className="py-10 text-center text-sm text-slate-400">Sin egresos en el período</p> : <>
            <div className="h-44"><ResponsiveContainer><PieChart>
              <Pie data={porCat} dataKey="value" nameKey="name" innerRadius={45} outerRadius={70} paddingAngle={2}>{porCat.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie>
              <Tooltip formatter={(v) => fmtMoney(Number(v))} contentStyle={{ borderRadius: 8, fontSize: 12 }} />
            </PieChart></ResponsiveContainer></div>
            <ul className="mt-2 space-y-1.5 text-sm">
              {porCat.map((c, i) => (
                <li key={c.name} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: COLORS[i % COLORS.length] }} /><span className="flex-1">{c.name}</span><span className="tabular-nums text-slate-500">{fmtMoney(c.value)}</span></li>
              ))}
            </ul>
          </>}
        </div>
        <div className="lg:col-span-2">
          <DataTable rows={lista} loading={loading} exportName="finanzas"
            columns={[
              { key: "fecha", label: "Fecha", render: (r) => fmtDate(r.fecha) },
              { key: "tipo", label: "Tipo", render: (r) => <Badge tone={r.tipo === "INGRESO" ? "green" : "red"}>{r.tipo}</Badge> },
              { key: "categoria", label: "Categoría" },
              { key: "descripcion", label: "Descripción", className: "text-slate-500" },
              { key: "monto", label: "Monto", align: "right", render: (r) => <span className={`font-medium ${r.tipo === "INGRESO" ? "text-emerald-600" : "text-red-600"}`}>{r.tipo === "INGRESO" ? "+" : "−"}{fmtMoney(r.monto)}</span> },
            ]}
            actions={(r) => !r.referencia ? <button className="btn-ghost p-1.5 text-red-500" onClick={() => del(r)} title="Eliminar"><Trash2 className="h-4 w-4" /></button> : null} />
        </div>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Registrar movimiento"
        footer={<><button className="btn-outline" onClick={() => setOpen(false)}>Cancelar</button><button form="fin-form" className="btn-primary">Guardar</button></>}>
        <form id="fin-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <Field label="Tipo"><select className="input" value={form.tipo} onChange={(e) => { const t = e.target.value as MovFinanza["tipo"]; setForm({ ...form, tipo: t, categoria: CATS[t][0] }); }}><option>INGRESO</option><option>EGRESO</option></select></Field>
          <Field label="Categoría"><select className="input" value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value })}>{CATS[form.tipo].map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Fecha"><input className="input" type="date" required value={form.fecha} onChange={(e) => setForm({ ...form, fecha: e.target.value })} /></Field>
          <Field label="Monto (S/)"><input className="input" type="number" step="0.01" min="0" required value={form.monto || ""} onChange={(e) => setForm({ ...form, monto: Number(e.target.value) })} /></Field>
          <Field label="Descripción" className="sm:col-span-2"><input className="input" required value={form.descripcion} onChange={(e) => setForm({ ...form, descripcion: e.target.value })} placeholder="Ej. Pago de luz de noviembre" /></Field>
        </form>
      </Modal>
    </>
  );
}
