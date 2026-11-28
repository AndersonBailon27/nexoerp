import { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { Item, Producto } from "../lib/types";
import { desglose, fmtMoney, round2 } from "../lib/utils";
import { itemDe } from "../lib/ops";

/** Tabla editable de líneas (productos, cantidades y precios) para ventas y compras. */
export function ItemsEditor({ productos, items, setItems, precio, checkStock, sinTotales }: {
  productos: Producto[];
  items: Item[];
  setItems: (i: Item[]) => void;
  precio: "precio_venta" | "precio_compra";
  checkStock?: boolean;
  sinTotales?: boolean;
}) {
  const [sel, setSel] = useState("");
  const [q, setQ] = useState("");
  const opciones = useMemo(() => {
    const s = q.toLowerCase();
    return productos.filter((p) => !items.some((i) => i.producto_id === p.id) && (!s || p.nombre.toLowerCase().includes(s) || p.codigo.toLowerCase().includes(s)));
  }, [productos, items, q]);

  const add = (id = sel) => {
    const p = productos.find((x) => x.id === id);
    if (!p) return;
    setItems([...items, itemDe(p, 1, p[precio])]);
    setSel(""); setQ("");
  };
  const upd = (idx: number, patch: Partial<Item>) =>
    setItems(items.map((it, i) => {
      if (i !== idx) return it;
      const n = { ...it, ...patch };
      return { ...n, importe: round2(n.cantidad * n.precio) };
    }));

  const tot = desglose(items.reduce((a, i) => a + i.importe, 0));

  return (
    <div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input className="input sm:max-w-[200px]" placeholder="Filtrar producto..." value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input flex-1" value={sel} onChange={(e) => { setSel(e.target.value); add(e.target.value); }}>
          <option value="">+ Agregar producto ({opciones.length} disponibles)</option>
          {opciones.map((p) => (
            <option key={p.id} value={p.id} disabled={checkStock && p.stock <= 0}>
              {p.codigo} · {p.nombre} — {fmtMoney(p[precio])}{checkStock ? ` · stock ${p.stock}` : ""}
            </option>
          ))}
        </select>
        <button type="button" className="btn-outline" onClick={() => add()} disabled={!sel}><Plus className="h-4 w-4" /></button>
      </div>

      <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-900/60">
            <tr><th className="th">Producto</th><th className="th w-28 text-right">Cantidad</th><th className="th w-32 text-right">P. unit.</th><th className="th w-28 text-right">Importe</th><th className="th w-10" /></tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-slate-400">Agrega productos para empezar</td></tr>}
            {items.map((it, idx) => {
              const p = productos.find((x) => x.id === it.producto_id);
              const sinStock = checkStock && p && it.cantidad > p.stock;
              return (
                <tr key={it.producto_id}>
                  <td className="td"><p className="font-medium">{it.nombre}</p><p className={`text-xs ${sinStock ? "text-red-500" : "text-slate-400"}`}>{it.codigo}{checkStock && p ? ` · stock ${p.stock}` : ""}{sinStock ? " · stock insuficiente" : ""}</p></td>
                  <td className="td"><input className={`input text-right ${sinStock ? "border-red-400" : ""}`} type="number" min={1} value={it.cantidad} onChange={(e) => upd(idx, { cantidad: Math.max(1, Number(e.target.value)) })} /></td>
                  <td className="td"><input className="input text-right" type="number" min={0} step="0.01" value={it.precio} onChange={(e) => upd(idx, { precio: Number(e.target.value) })} /></td>
                  <td className="td text-right font-medium tabular-nums">{fmtMoney(it.importe)}</td>
                  <td className="td"><button type="button" className="btn-ghost p-1.5 text-red-500" onClick={() => setItems(items.filter((_, i) => i !== idx))} aria-label="Quitar"><Trash2 className="h-4 w-4" /></button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {!sinTotales && <div className="mt-3 ml-auto w-full max-w-xs space-y-1 text-sm">
        <div className="flex justify-between text-slate-500"><span>Op. gravada</span><span className="tabular-nums">{fmtMoney(tot.subtotal)}</span></div>
        <div className="flex justify-between text-slate-500"><span>IGV (18 %)</span><span className="tabular-nums">{fmtMoney(tot.igv)}</span></div>
        <div className="flex justify-between border-t border-slate-200 pt-1 text-base font-semibold dark:border-slate-800"><span>Total</span><span className="tabular-nums">{fmtMoney(tot.total)}</span></div>
      </div>}
    </div>
  );
}
