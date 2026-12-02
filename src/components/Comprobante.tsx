import { useEffect, useState } from "react";
import * as db from "../lib/db";
import type { Compra, Cotizacion, Empresa, Venta } from "../lib/types";
import { cn, enLetras, fmtDate, fmtMoney as fm, today } from "../lib/utils";
import { Datos, Firmas, Membrete, PieDoc, td, th } from "./Documento";
import { textoQR } from "../lib/sunat";
import QRCode from "qrcode";

/** Vista imprimible de una venta (comprobante) o compra (orden). */
export function Comprobante({ doc, kind }: { doc: Venta | Compra | Cotizacion; kind: "venta" | "compra" | "cotizacion" }) {
  const [emp, setEmp] = useState<Empresa | null>(null);
  useEffect(() => { db.list("empresa").then((r) => setEmp(r[0] ?? null)).catch(() => {}); }, []);
  const v = kind === "venta" ? (doc as Venta) : null;
  const c = kind === "compra" ? (doc as Compra) : null;
  const q = kind === "cotizacion" ? (doc as Cotizacion) : null;
  const titulo = v ? (v.tipo_comprobante === "NOTA DE VENTA" ? "NOTA DE VENTA" : v.tipo_comprobante === "NOTA DE CREDITO" ? "NOTA DE CRÉDITO ELECTRÓNICA" : `${v.tipo_comprobante} DE VENTA ELECTRÓNICA`) : q ? "COTIZACIÓN" : "ORDEN DE COMPRA";
  const moneda = (doc as Venta).moneda ?? "PEN";
  const fmtMoney = (n: number) => fm(Math.abs(n), moneda);
  const fiscal = v && v.tipo_comprobante !== "NOTA DE VENTA";
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    if (!fiscal || !emp?.ruc || !v) return;
    QRCode.toDataURL(textoQR(emp.ruc, v), { margin: 0, width: 160 }).then(setQr).catch(() => setQr(null));
  }, [fiscal, emp?.ruc, v]);
  const cond = (v ?? c)?.condicion === "CREDITO" ? `Crédito · vence ${fmtDate((v ?? c)!.vencimiento ?? "")}` : null;

  const titDoc = v ? (v.tipo_comprobante === "NOTA DE VENTA" ? "Nota de venta" : v.tipo_comprobante === "NOTA DE CREDITO" ? "Nota de crédito electrónica" : `${v.tipo_comprobante === "FACTURA" ? "Factura" : "Boleta de venta"} electrónica`) : q ? "Cotización" : "Registro de compra";
  const tercero = c ? c.proveedor_nombre : (v ?? q)!.cliente_nombre;
  const descTotal = doc.items.reduce((a, i) => a + Math.max(0, i.cantidad * i.precio - i.importe), 0);
  const anulada = (doc.estado as string) === "ANULADA";

  return (
    <div id="print-area" className="relative bg-white text-sm text-slate-800 dark:bg-transparent dark:text-slate-100">
      {anulada && <p className="pointer-events-none absolute inset-x-0 top-1/3 -rotate-12 text-center text-6xl font-black text-red-500/25">ANULADO</p>}
      <Membrete emp={emp} titulo={titDoc} numero={doc.numero} />
      <Datos titulo={c ? "Datos del proveedor" : "Datos del cliente"} filas={[
        [c ? "Proveedor" : "Señor(es)", <b key="t">{tercero}</b>],
        [(v ?? q)?.cliente_doc && (v ?? q)!.cliente_doc !== "-" ? ((v ?? q)!.cliente_doc.length === 11 ? "RUC" : "DNI") : "Documento", (v ?? q)?.cliente_doc && (v ?? q)!.cliente_doc !== "-" ? (v ?? q)!.cliente_doc : c ? null : "—"],
        ["Fecha de emisión", fmtDate(doc.fecha)],
        [q ? "Válida hasta" : "Vencimiento", q ? fmtDate(q.validez) : (v ?? c)?.vencimiento ? fmtDate((v ?? c)!.vencimiento!) : null],
        ["Condición de pago", cond ?? (q ? null : "Contado")],
        ["Forma de pago", v && v.condicion !== "CREDITO" ? v.metodo_pago : null],
        ["Moneda", moneda === "USD" ? `Dólares americanos (T.C. ${(doc as Venta).tipo_cambio})` : "Soles"],
        ["Doc. que modifica", v?.referencia ?? null],
        ["Motivo", v?.motivo ?? null],
        ["Comprobante del proveedor", c?.documento || null],
        ["Guías de remisión", c?.guias?.length ? c.guias.join(", ") : null],
      ]} />
      <div className="mt-4 overflow-x-auto"><table className="w-full border border-slate-300 text-xs dark:border-slate-700 sm:min-w-[520px]">
        <thead><tr>
          <th className={cn(th, "hidden w-10 text-center sm:table-cell")}>N.°</th><th className={cn(th, "w-16 text-right")}>Cant.</th><th className={th}>Descripción</th>
          <th className={cn(th, "hidden w-24 text-right sm:table-cell")}>P. unitario</th>{descTotal > 0 && <th className={cn(th, "hidden w-16 text-right sm:table-cell")}>Dscto.</th>}<th className={cn(th, "w-24 text-right")}>Importe</th>
        </tr></thead>
        <tbody>
          {doc.items.map((i, k) => (
            <tr key={i.producto_id || k}>
              <td className={cn(td, "hidden text-center text-slate-500 sm:table-cell")}>{k + 1}</td>
              <td className={cn(td, "text-right tabular-nums")}>{i.cantidad}</td>
              <td className={td}><span className="font-medium">{i.nombre}</span>{i.codigo ? <span className="ml-1 text-[10px] text-slate-400">[{i.codigo}]</span> : null}{!i.producto_id && <span className="ml-1 text-[10px] text-slate-400">(servicio)</span>}
                <span className="block text-[10px] tabular-nums text-slate-500 sm:hidden">P. unit. {fmtMoney(i.precio)}{i.descuento ? ` · dscto. ${i.descuento} %` : ""}</span>
                {i.lote ? <span className="block text-[10px] text-slate-500">Lote {i.lote}{i.vencimiento ? ` · vence ${fmtDate(i.vencimiento)}` : ""}</span> : null}</td>
              <td className={cn(td, "hidden text-right tabular-nums sm:table-cell")}>{fmtMoney(i.precio)}</td>
              {descTotal > 0 && <td className={cn(td, "hidden text-right tabular-nums text-emerald-700 sm:table-cell")}>{i.descuento ? `${i.descuento} %` : ""}</td>}
              <td className={cn(td, "text-right font-medium tabular-nums")}>{fmtMoney(i.importe)}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
      <div className="evitar-corte mt-3 flex flex-col-reverse gap-4 sm:flex-row sm:items-start">
        <div className="flex-1 space-y-2">
          <p className="rounded border border-slate-300 px-3 py-2 text-[11px] font-semibold dark:border-slate-700">{enLetras(doc.total, moneda)}</p>
          {q?.observaciones && <p className="rounded border border-slate-300 px-3 py-2 text-[11px] dark:border-slate-700"><b>Condiciones:</b> {q.observaciones}</p>}
        </div>
        <table className="w-full text-xs sm:w-64">
          <tbody>
            {descTotal > 0 && <tr><td className="py-0.5 text-slate-500">Descuentos</td><td className="text-right tabular-nums">−{fmtMoney(descTotal)}</td></tr>}
            <tr><td className="py-0.5 text-slate-500">Op. gravada</td><td className="text-right tabular-nums">{fmtMoney(doc.subtotal)}</td></tr>
            <tr><td className="py-0.5 text-slate-500">IGV 18 %</td><td className="text-right tabular-nums">{fmtMoney(doc.igv)}</td></tr>
            <tr className="text-sm font-bold"><td className="border-t-2 border-slate-800 pt-1 dark:border-slate-300">IMPORTE TOTAL</td><td className="border-t-2 border-slate-800 pt-1 text-right tabular-nums dark:border-slate-300">{fmtMoney(doc.total)}</td></tr>
            {c?.detraccion ? <>
              <tr className="text-amber-700"><td className="py-0.5">Detracción {c.detraccion_pct ?? ""} %</td><td className="text-right tabular-nums">−{fmtMoney(c.detraccion)}</td></tr>
              <tr className="font-semibold"><td>Neto al proveedor</td><td className="text-right tabular-nums">{fmtMoney(doc.total - c.detraccion)}</td></tr>
            </> : null}
          </tbody>
        </table>
      </div>
      {fiscal && (
        <div className="evitar-corte mt-5 flex items-center gap-4 rounded-lg border border-slate-300 p-3 dark:border-slate-700">
          {qr && <img src={qr} alt="Código QR SUNAT" className="h-24 w-24 bg-white p-1" />}
          <div className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
            {v!.sunat_estado === "ACEPTADO" ? <>Representación impresa de la {titDoc.toLowerCase()}, aceptada por SUNAT.{v!.sunat_hash && <><br />Código hash: {v!.sunat_hash}</>}<br />Consulte su validez en www.sunat.gob.pe</>
              : <>Documento aún no enviado a SUNAT ({v!.sunat_estado?.toLowerCase() ?? "no enviado"}). Hasta su aceptación es solo de uso interno.</>}
          </div>
        </div>
      )}
      {q && <Firmas izq={[emp?.razon_social ?? "Empresa", "Área comercial"]} der={["Aceptado por el cliente", tercero]} />}
      <PieDoc>{emp?.razon_social} · RUC {emp?.ruc} · Documento generado el {fmtDate(today())}{v?.tipo_comprobante === "NOTA DE VENTA" ? " · Nota de venta: no es comprobante de pago." : ""}</PieDoc>
    </div>
  );
}
