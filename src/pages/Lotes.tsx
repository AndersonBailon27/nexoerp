import { useSoloLectura } from "../lib/auth";
import { useState } from "react";
import { AlarmClock, Ban, CalendarX2, Layers, Plus } from "lucide-react";
import { DataTable } from "../components/DataTable";
import { Badge, Field, Modal, PageHeader, StatCard, useUI } from "../components/ui";
import * as db from "../lib/db";
import { useTable } from "../lib/hooks";
import { ajustarStock } from "../lib/ops";
import type { Lote } from "../lib/types";
import { fmtDate, fmtMoney, round2, today } from "../lib/utils";

export const diasPara = (f: string) => Math.round((new Date(f + "T12:00:00").getTime() - new Date(today() + "T12:00:00").getTime()) / 86400000);

/** Lotes y fechas de vencimiento: se registran al comprar y se venden primero los que vencen antes. */
export default function Lotes() {
  const lectura = useSoloLectura();
  const lotes = useTable("lotes");
  const productos = useTable("productos");
  const { toast, confirm } = useUI();
  const [filtro, setFiltro] = useState<"VIGENTES" | "POR_VENCER" | "VENCIDOS" | "TODOS">("VIGENTES");
  const [nuevo, setNuevo] = useState<{ producto_id: string; lote: string; vencimiento: string; cantidad: number } | null>(null);

  const conStock = lotes.rows.filter((l) => l.cantidad > 0);
  const vencidos = conStock.filter((l) => diasPara(l.vencimiento) < 0);
  const porVencer = conStock.filter((l) => diasPara(l.vencimiento) >= 0 && diasPara(l.vencimiento) <= 30);
  const costo = (l: Lote) => (productos.rows.find((p) => p.id === l.producto_id)?.precio_compra ?? 0) * l.cantidad;
  const lista = (filtro === "VENCIDOS" ? vencidos : filtro === "POR_VENCER" ? porVencer : filtro === "VIGENTES" ? conStock : lotes.rows).slice().sort((a, b) => a.vencimiento.localeCompare(b.vencimiento));

  const darDeBaja = async (l: Lote) => {
    const p = productos.rows.find((x) => x.id === l.producto_id);
    if (!p || !(await confirm(`¿Retirar las ${l.cantidad} unidades vencidas del lote ${l.lote} de "${l.producto_nombre}"? Se descontarán del stock (merma).`))) return;
    await ajustarStock(p, round2(p.stock - l.cantidad), `Merma por vencimiento · lote ${l.lote}`);
    await db.update("lotes", l.id, { cantidad: 0 });
    toast("Lote retirado del stock"); lotes.reload(); productos.reload();
  };
  const guardar = async () => {
    const p = productos.rows.find((x) => x.id === nuevo?.producto_id);
    if (!nuevo || !p || !nuevo.lote || !nuevo.vencimiento || !(nuevo.cantidad > 0)) return toast("Completa producto, lote, vencimiento y cantidad", "error");
    const enLotes = conStock.filter((l) => l.producto_id === p.id).reduce((a, l) => a + l.cantidad, 0);
    if (enLotes + nuevo.cantidad > p.stock) return toast(`El stock de "${p.nombre}" es ${p.stock}; ya hay ${enLotes} asignado a lotes`, "error");
    await db.insert("lotes", { producto_id: p.id, producto_nombre: p.nombre, lote: nuevo.lote, vencimiento: nuevo.vencimiento, cantidad: nuevo.cantidad, inicial: nuevo.cantidad, referencia: "Stock existente" });
    if (!p.maneja_lotes) await db.update("productos", p.id, { maneja_lotes: true });
    setNuevo(null); lotes.reload(); productos.reload();
  };

  return (
    <>
      <PageHeader title="Lotes y vencimientos" subtitle="Controla las fechas de vencimiento: al vender se descuenta primero el lote que vence antes."
        actions={lectura ? <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">Solo consulta</span> : <button className="btn-primary" onClick={() => setNuevo({ producto_id: "", lote: "", vencimiento: "", cantidad: 1 })}><Plus className="h-4 w-4" /> Lote de stock existente</button>} />
      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Lotes con stock" value={String(conStock.length)} icon={<Layers className="h-4 w-4" />} />
        <StatCard label="Vencen en 30 días" value={String(porVencer.length)} icon={<AlarmClock className="h-4 w-4" />} tone={porVencer.length ? "amber" : "green"} hint={fmtMoney(round2(porVencer.reduce((a, l) => a + costo(l), 0)))} />
        <StatCard label="Vencidos con stock" value={String(vencidos.length)} icon={<CalendarX2 className="h-4 w-4" />} tone={vencidos.length ? "red" : "green"} hint={fmtMoney(round2(vencidos.reduce((a, l) => a + costo(l), 0)))} />
        <StatCard label="Productos con control de lote" value={String(productos.rows.filter((p) => p.maneja_lotes).length)} icon={<Layers className="h-4 w-4" />} tone="green" hint="Actívalo en Productos" />
      </div>
      <DataTable rows={lista} loading={lotes.loading} exportName="lotes"
        toolbar={<select className="input w-auto" value={filtro} onChange={(e) => setFiltro(e.target.value as typeof filtro)}>
          <option value="VIGENTES">Con stock</option><option value="POR_VENCER">Vencen en 30 días</option><option value="VENCIDOS">Vencidos</option><option value="TODOS">Todos (incluye agotados)</option></select>}
        columns={[
          { key: "producto_nombre", label: "Producto", className: "font-medium" },
          { key: "lote", label: "Lote", className: "tabular-nums" },
          { key: "vencimiento", label: "Vence", render: (l) => { const d = diasPara(l.vencimiento); return <div><p>{fmtDate(l.vencimiento)}</p><p className={`text-xs ${d < 0 ? "text-red-600" : d <= 30 ? "text-amber-600" : "text-slate-400"}`}>{d < 0 ? `venció hace ${-d} días` : d === 0 ? "vence hoy" : `en ${d} días`}</p></div>; } },
          { key: "cantidad", label: "Quedan", align: "right", render: (l) => <span className="tabular-nums">{l.cantidad} <span className="text-xs text-slate-400">de {l.inicial}</span></span> },
          { key: "referencia", label: "Origen", className: "text-xs text-slate-500" },
          { key: "estado", label: "Estado", value: (l) => diasPara(l.vencimiento), render: (l) => l.cantidad <= 0 ? <Badge tone="gray">Agotado</Badge> : diasPara(l.vencimiento) < 0 ? <Badge tone="red">Vencido</Badge> : diasPara(l.vencimiento) <= 30 ? <Badge tone="amber">Por vencer</Badge> : <Badge tone="green">Vigente</Badge> },
        ]}
        actions={(l) => !lectura && l.cantidad > 0 && diasPara(l.vencimiento) < 0 ? <button className="btn-ghost p-1.5 text-red-500" title="Retirar del stock (merma)" onClick={() => darDeBaja(l)}><Ban className="h-4 w-4" /></button> : null} />

      <Modal open={!!nuevo} onClose={() => setNuevo(null)} title="Registrar lote de stock existente"
        footer={<><button className="btn-outline" onClick={() => setNuevo(null)}>Cancelar</button><button className="btn-primary" onClick={guardar}>Guardar</button></>}>
        {nuevo && <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Producto" className="sm:col-span-2"><select className="input" value={nuevo.producto_id} onChange={(e) => setNuevo({ ...nuevo, producto_id: e.target.value })}><option value="">Selecciona</option>{productos.rows.map((p) => <option key={p.id} value={p.id}>{p.nombre} · stock {p.stock}</option>)}</select></Field>
          <Field label="Lote"><input className="input" value={nuevo.lote} onChange={(e) => setNuevo({ ...nuevo, lote: e.target.value })} /></Field>
          <Field label="Vencimiento"><input className="input" type="date" value={nuevo.vencimiento} onChange={(e) => setNuevo({ ...nuevo, vencimiento: e.target.value })} /></Field>
          <Field label="Cantidad"><input className="input" type="number" min={1} value={nuevo.cantidad} onChange={(e) => setNuevo({ ...nuevo, cantidad: Number(e.target.value) })} /></Field>
          <p className="text-xs text-slate-500 sm:col-span-2">Usa esto para el stock que ya tenías antes de activar el control de lotes. Los lotes nuevos se registran al ingresar la compra.</p>
        </div>}
      </Modal>
    </>
  );
}
