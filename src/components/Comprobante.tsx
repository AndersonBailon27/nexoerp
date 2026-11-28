import { useEffect, useState } from "react";
import * as db from "../lib/db";
import type { Compra, Cotizacion, Empresa, Venta } from "../lib/types";
import { fmtDate, fmtMoney } from "../lib/utils";

/** Vista imprimible de una venta (comprobante) o compra (orden). */
export function Comprobante({ doc, kind }: { doc: Venta | Compra | Cotizacion; kind: "venta" | "compra" | "cotizacion" }) {
  const [emp, setEmp] = useState<Empresa | null>(null);
  useEffect(() => { db.list("empresa").then((r) => setEmp(r[0] ?? null)).catch(() => {}); }, []);
  const v = kind === "venta" ? (doc as Venta) : null;
  const c = kind === "compra" ? (doc as Compra) : null;
  const q = kind === "cotizacion" ? (doc as Cotizacion) : null;
  const titulo = v ? (v.tipo_comprobante === "NOTA DE VENTA" ? "NOTA DE VENTA" : `${v.tipo_comprobante} DE VENTA`) : q ? "COTIZACIÓN" : "ORDEN DE COMPRA";
  const cond = (v ?? c)?.condicion === "CREDITO" ? `Crédito · vence ${fmtDate((v ?? c)!.vencimiento ?? "")}` : null;

  return (
    <div id="print-area" className="text-sm text-slate-800 dark:text-slate-100">
      <div className="flex flex-col justify-between gap-4 sm:flex-row">
        <div>
          <p className="text-lg font-bold">{emp?.razon_social ?? "Mi empresa"}</p>
          <p className="text-slate-500">{emp?.direccion}</p>
          <p className="text-slate-500">{emp?.telefono} · {emp?.email}</p>
        </div>
        <div className="rounded-lg border-2 border-slate-800 px-5 py-3 text-center dark:border-slate-300">
          <p className="font-semibold">RUC {emp?.ruc}</p>
          <p className="font-bold">{titulo}</p>
          <p className="font-semibold">{doc.numero}</p>
        </div>
      </div>
      <div className="mt-5 grid gap-1 rounded-lg bg-slate-50 p-3 sm:grid-cols-2 dark:bg-slate-800/50">
        <p><span className="text-slate-500">{c ? "Proveedor" : "Cliente"}:</span> <b>{c ? c.proveedor_nombre : (v ?? q)!.cliente_nombre}</b></p>
        <p><span className="text-slate-500">Fecha:</span> {fmtDate(doc.fecha)}</p>
        {(v || q) && <p><span className="text-slate-500">Documento:</span> {(v ?? q)!.cliente_doc}</p>}
        {v && <p><span className="text-slate-500">Pago:</span> {v.metodo_pago}</p>}
        {cond && <p><span className="text-slate-500">Condición:</span> {cond}</p>}
        {q && <p><span className="text-slate-500">Válida hasta:</span> {fmtDate(q.validez)}</p>}
        {c && <p><span className="text-slate-500">Doc. proveedor:</span> {c.documento || "-"}</p>}
        {(doc.estado as string) === "ANULADA" && <p className="font-bold text-red-600">DOCUMENTO ANULADO</p>}
      </div>
      <table className="mt-4 min-w-full">
        <thead><tr className="border-b border-slate-300 text-left text-xs uppercase text-slate-500 dark:border-slate-700">
          <th className="py-2">Cant.</th><th className="py-2">Descripción</th><th className="py-2 text-right">P. unit.</th><th className="py-2 text-right">Importe</th></tr></thead>
        <tbody>
          {doc.items.map((i, k) => (
            <tr key={i.producto_id || k} className="border-b border-slate-100 dark:border-slate-800">
              <td className="py-2">{i.cantidad}</td><td className="py-2">{i.nombre}{!i.producto_id && <span className="ml-1 text-xs text-slate-400">(gasto)</span>}</td>
              <td className="py-2 text-right tabular-nums">{fmtMoney(i.precio)}</td><td className="py-2 text-right tabular-nums">{fmtMoney(i.importe)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ml-auto mt-3 w-60 space-y-1">
        <div className="flex justify-between"><span>Op. gravada</span><span className="tabular-nums">{fmtMoney(doc.subtotal)}</span></div>
        <div className="flex justify-between"><span>IGV 18 %</span><span className="tabular-nums">{fmtMoney(doc.igv)}</span></div>
        <div className="flex justify-between border-t border-slate-300 pt-1 text-base font-bold dark:border-slate-700"><span>Total</span><span className="tabular-nums">{fmtMoney(doc.total)}</span></div>
        {c?.detraccion ? <>
          <div className="flex justify-between text-amber-700 dark:text-amber-300"><span>Detracción {c.detraccion_pct ?? ""} %</span><span className="tabular-nums">−{fmtMoney(c.detraccion)}</span></div>
          <div className="flex justify-between font-semibold"><span>Neto al proveedor</span><span className="tabular-nums">{fmtMoney(doc.total - c.detraccion)}</span></div>
        </> : null}
      </div>
      {q?.observaciones && <p className="mt-4 rounded-lg bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-800/50 dark:text-slate-300"><b>Condiciones:</b> {q.observaciones}</p>}
      {v && v.tipo_comprobante !== "NOTA DE VENTA" && (
        <p className="mt-6 text-center text-xs text-slate-400">Representación interna. Para validez tributaria, el comprobante debe emitirse electrónicamente ante SUNAT.</p>
      )}
    </div>
  );
}
