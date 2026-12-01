import { useMemo, useState } from "react";
import { Plus, ScanLine, Trash2 } from "lucide-react";
import type { Item, Moneda, Producto } from "../lib/types";
import { desglose, fmtMoney, round2 } from "../lib/utils";
import { itemDe, precioPara } from "../lib/ops";
import { Escaner } from "./Escaner";
import { useUI } from "./ui";

const importeDe = (it: Item) => round2(it.cantidad * it.precio * (1 - (it.descuento ?? 0) / 100));

/** Busca un producto por código de barras o código interno. */
export const buscarPorCodigo = (productos: Producto[], codigo: string) => {
  const c = codigo.trim().toLowerCase();
  return productos.find((p) => (p.codigo_barras ?? "").toLowerCase() === c) ?? productos.find((p) => p.codigo.toLowerCase() === c);
};

/** Tabla editable de líneas (productos, cantidades, precios y descuentos) para ventas, compras y cotizaciones. */
export function ItemsEditor({ productos, items, setItems, precio, checkStock, sinTotales, lista, conDescuento, conLotes, moneda = "PEN" }: {
  productos: Producto[];
  items: Item[];
  setItems: (i: Item[]) => void;
  precio: "precio_venta" | "precio_compra";
  checkStock?: boolean;
  sinTotales?: boolean;
  lista?: string | null; // lista de precios del cliente (MINORISTA / MAYORISTA)
  conDescuento?: boolean;
  conLotes?: boolean; // compras: pedir lote y vencimiento de los productos que lo manejan
  moneda?: Moneda;
}) {
  const { toast } = useUI();
  const [sel, setSel] = useState("");
  const [q, setQ] = useState("");
  const [escanear, setEscanear] = useState(false);
  const opciones = useMemo(() => {
    const s = q.toLowerCase();
    return productos.filter((p) => !items.some((i) => i.producto_id === p.id) && (!s || p.nombre.toLowerCase().includes(s) || p.codigo.toLowerCase().includes(s) || (p.codigo_barras ?? "").includes(s)));
  }, [productos, items, q]);

  const precioDe = (p: Producto, cant: number) => (precio === "precio_venta" ? precioPara(p, cant, lista) : p.precio_compra);
  const add = (id = sel) => {
    const p = productos.find((x) => x.id === id);
    if (!p) return;
    const ya = items.findIndex((i) => i.producto_id === p.id);
    if (ya >= 0) upd(ya, { cantidad: items[ya].cantidad + 1 });
    else setItems([...items, itemDe(p, 1, precioDe(p, 1))]);
    setSel(""); setQ("");
  };
  const upd = (idx: number, patch: Partial<Item>) =>
    setItems(items.map((it, i) => {
      if (i !== idx) return it;
      const n = { ...it, ...patch };
      // al cambiar la cantidad se vuelve a aplicar el precio mayorista o minorista (si no se cambió a mano)
      if (patch.cantidad != null && precio === "precio_venta") {
        const p = productos.find((x) => x.id === it.producto_id);
        if (p && (it.precio === p.precio_venta || it.precio === p.precio_mayorista)) n.precio = precioDe(p, n.cantidad);
      }
      return { ...n, importe: importeDe(n) };
    }));
  const leerCodigo = (codigo: string) => {
    const p = buscarPorCodigo(productos, codigo);
    if (!p) return toast(`No hay ningún producto con el código ${codigo}`, "error");
    add(p.id); toast(`+1 ${p.nombre}`);
  };

  const tot = desglose(items.reduce((a, i) => a + i.importe, 0));
  const descTotal = round2(items.reduce((a, i) => a + i.cantidad * i.precio - i.importe, 0));

  return (
    <div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input className="input sm:max-w-[200px]" placeholder="Filtrar o código..." value={q} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); const p = buscarPorCodigo(productos, q); if (p) add(p.id); else if (opciones.length === 1) add(opciones[0].id); } }} />
        <select className="input flex-1" value={sel} onChange={(e) => { setSel(e.target.value); add(e.target.value); }}>
          <option value="">+ Agregar producto ({opciones.length} disponibles)</option>
          {opciones.map((p) => (
            <option key={p.id} value={p.id} disabled={checkStock && p.stock <= 0}>
              {p.codigo} · {p.nombre} — {fmtMoney(precioDe(p, 1), moneda)}{checkStock ? ` · stock ${p.stock}` : ""}
            </option>
          ))}
        </select>
        <div className="flex gap-2">
          <button type="button" className="btn-outline flex-1" onClick={() => add()} disabled={!sel}><Plus className="h-4 w-4" /></button>
          <button type="button" className="btn-outline flex-1" onClick={() => setEscanear(true)} title="Escanear código de barras con la cámara"><ScanLine className="h-4 w-4" /> <span className="sm:hidden">Escanear</span></button>
        </div>
      </div>

      <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-900/60">
            <tr><th className="th">Producto</th>{conLotes && <th className="th w-56">Lote y vencimiento</th>}<th className="th w-24 text-right">Cantidad</th><th className="th w-28 text-right">P. unit.</th>{conDescuento && <th className="th w-20 text-right">Dscto %</th>}<th className="th w-28 text-right">Importe</th><th className="th w-10" /></tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-slate-400">Agrega productos para empezar</td></tr>}
            {items.map((it, idx) => {
              const p = productos.find((x) => x.id === it.producto_id);
              const sinStock = checkStock && p && it.cantidad > p.stock;
              const esMayorista = p?.precio_mayorista && it.precio === p.precio_mayorista && precio === "precio_venta";
              return (
                <tr key={it.producto_id || idx}>
                  <td className="td"><p className="font-medium">{it.nombre}</p><p className={`text-xs ${sinStock ? "text-red-500" : "text-slate-400"}`}>{it.codigo}{checkStock && p ? ` · stock ${p.stock}` : ""}{sinStock ? " · stock insuficiente" : ""}{esMayorista ? " · precio mayorista" : ""}</p></td>
                  {conLotes && <td className="td">{p?.maneja_lotes ? (
                    <div className="flex gap-1">
                      <input className="input w-24 px-2 text-xs" placeholder="Lote" value={it.lote ?? ""} onChange={(e) => upd(idx, { lote: e.target.value || null })} />
                      <input className="input px-2 text-xs" type="date" value={it.vencimiento ?? ""} onChange={(e) => upd(idx, { vencimiento: e.target.value || null })} />
                    </div>) : <span className="text-xs text-slate-400">—</span>}</td>}
                  <td className="td"><input className={`input text-right ${sinStock ? "border-red-400" : ""}`} type="number" min={0.01} step="any" value={it.cantidad} onChange={(e) => upd(idx, { cantidad: Math.max(0.01, Number(e.target.value)) })} /></td>
                  <td className="td"><input className="input text-right" type="number" min={0} step="0.01" value={it.precio} onChange={(e) => upd(idx, { precio: Number(e.target.value) })} /></td>
                  {conDescuento && <td className="td"><input className="input text-right" type="number" min={0} max={100} step="0.5" value={it.descuento ?? 0} onChange={(e) => upd(idx, { descuento: Math.min(100, Math.max(0, Number(e.target.value))) })} /></td>}
                  <td className="td text-right font-medium tabular-nums">{fmtMoney(it.importe, moneda)}</td>
                  <td className="td"><button type="button" className="btn-ghost p-1.5 text-red-500" onClick={() => setItems(items.filter((_, i) => i !== idx))} aria-label="Quitar"><Trash2 className="h-4 w-4" /></button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {!sinTotales && <div className="mt-3 ml-auto w-full max-w-xs space-y-1 text-sm">
        {descTotal > 0 && <div className="flex justify-between text-emerald-600"><span>Descuentos</span><span className="tabular-nums">−{fmtMoney(descTotal, moneda)}</span></div>}
        <div className="flex justify-between text-slate-500"><span>Op. gravada</span><span className="tabular-nums">{fmtMoney(tot.subtotal, moneda)}</span></div>
        <div className="flex justify-between text-slate-500"><span>IGV (18 %)</span><span className="tabular-nums">{fmtMoney(tot.igv, moneda)}</span></div>
        <div className="flex justify-between border-t border-slate-200 pt-1 text-base font-semibold dark:border-slate-800"><span>Total</span><span className="tabular-nums">{fmtMoney(tot.total, moneda)}</span></div>
      </div>}
      <Escaner open={escanear} onClose={() => setEscanear(false)} onCodigo={leerCodigo} continuo />
    </div>
  );
}
