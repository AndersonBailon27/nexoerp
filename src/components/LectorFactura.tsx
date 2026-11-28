import { useEffect, useRef, useState } from "react";
import { urlArchivo } from "../lib/archivos";
import { Modal } from "./ui";
import { Camera, CheckCircle2, FileSearch, Minus, Plus, ScanLine, Trash2, TriangleAlert } from "lucide-react";
import type { DatosFactura, ItemLeido } from "../lib/ocr";
import type { Producto } from "../lib/types";
import { fmtMoney } from "../lib/utils";

/** Destino de cada línea de la factura: un producto existente, un producto nuevo o un gasto sin stock. */
export type Destino = string | "nuevo" | "gasto";
export interface LineaFactura extends ItemLeido { destino: Destino }

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ")
  .replace(/(\d)([a-z])/g, "$1 $2").replace(/([a-z])(\d)/g, "$1 $2")
  .replace(/\b(lt|lts|litros?)\b/g, "l").replace(/\b(kgs?|kilos?)\b/g, "kg").replace(/\b(gr|grs|gramos?)\b/g, "g").replace(/\b(und|unid|unidades?)\b/g, "u");
const tokens = (s: string) => norm(s).split(/\s+/).filter((t) => t.length > 1 || /\d/.test(t));

/** Busca el producto más parecido por palabras en común. */
export function emparejar(descripcion: string, productos: Producto[]): string | null {
  const t = new Set(tokens(descripcion));
  let mejor: { id: string; score: number } | null = null;
  for (const p of productos) {
    const tp = tokens(p.nombre);
    if (!tp.length) continue;
    const comunes = tp.filter((x) => t.has(x));
    const numeros = tp.filter((x) => /\d/.test(x));
    // Si el producto tiene medidas (1 L, 400 g...), deben coincidir
    if (numeros.length && !numeros.every((x) => t.has(x))) continue;
    const score = comunes.length / tp.length;
    if (score >= 0.5 && (!mejor || score > mejor.score)) mejor = { id: p.id, score };
  }
  return mejor?.id ?? null;
}

export function lineasDesde(d: DatosFactura, productos: Producto[]): LineaFactura[] {
  return d.items.map((it) => {
    const id = emparejar(it.descripcion, productos);
    const esServicio = /servicio|transporte|flete|alquiler|mantenimiento|honorario|asesor|consultor|instalaci/i.test(it.descripcion);
    return { ...it, destino: id ?? (esServicio ? "gasto" : "nuevo") };
  });
}

/** Panel con la factura: imagen con zoom o el PDF original con el visor del navegador. */
export function VisorFactura({ d, nombre }: { d: DatosFactura; nombre: string }) {
  const [zoom, setZoom] = useState(1);
  const [modo, setModo] = useState<"imagen" | "original">(d.renderVacio || !d.paginas.length ? "original" : "imagen");
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-lg border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900">
        <span className="flex min-w-0 items-center gap-1.5 truncate font-medium"><FileSearch className="h-4 w-4 shrink-0 text-brand-600" /><span className="truncate">{nombre}</span></span>
        <div className="flex shrink-0 items-center gap-1">
          {d.esPdf && (
            <div className="mr-1 flex rounded-md border border-slate-200 p-0.5 dark:border-slate-700">
              {(["imagen", "original"] as const).map((m) => (
                <button key={m} onClick={() => setModo(m)} className={`rounded px-2 py-0.5 ${modo === m ? "bg-brand-600 text-white" : "text-slate-600 dark:text-slate-300"}`}>{m === "imagen" ? "Imagen" : "PDF original"}</button>
              ))}
            </div>
          )}
          {modo === "imagen" && <>
            <button className="btn-ghost p-1" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} aria-label="Alejar"><Minus className="h-3.5 w-3.5" /></button>
            <span className="w-10 text-center tabular-nums">{Math.round(zoom * 100)} %</span>
            <button className="btn-ghost p-1" onClick={() => setZoom((z) => Math.min(3, z + 0.25))} aria-label="Acercar"><Plus className="h-3.5 w-3.5" /></button>
          </>}
        </div>
      </div>
      {modo === "original" ? (
        <object data={d.url} type="application/pdf" className="h-full w-full flex-1">
          <div className="p-6 text-center text-sm text-slate-500">Tu navegador no puede mostrar el PDF aquí. <a className="font-medium text-brand-600 underline" href={d.url} target="_blank" rel="noreferrer">Ábrelo en otra pestaña</a>.</div>
        </object>
      ) : (
        <div className="flex-1 overflow-auto p-3">
          {d.paginas.map((src, i) => (
            <img key={i} src={src} alt={`Página ${i + 1} de la factura`} className="mx-auto mb-3 max-w-none rounded bg-white shadow" style={{ width: `${zoom * 100}%` }} />
          ))}
        </div>
      )}
    </div>
  );
}

/** Campo de precio que siempre muestra 2 decimales (el valor exacto se guarda por dentro). */
function PrecioInput({ valor, onCambio }: { valor: number; onCambio: (v: number) => void }) {
  const [texto, setTexto] = useState<string | null>(null);
  return (
    <input className="input py-1.5 text-right tabular-nums" inputMode="decimal"
      value={texto ?? valor.toFixed(2)}
      onFocus={(e) => { setTexto(valor.toFixed(2)); e.target.select(); }}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={() => { const v = Number((texto ?? "").replace(",", ".")); if (texto != null && !isNaN(v) && v.toFixed(2) !== valor.toFixed(2)) onCambio(v); setTexto(null); }}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
  );
}

/** Tabla para revisar lo leído y decidir a qué producto va cada línea. */
export function TablaLineas({ lineas, setLineas, productos }: { lineas: LineaFactura[]; setLineas: (l: LineaFactura[]) => void; productos: Producto[] }) {
  const upd = (i: number, patch: Partial<LineaFactura>) => setLineas(lineas.map((l, k) => {
    // El importe se calcula con el precio exacto (sin redondear) para que cuadre con la factura
    if (k !== i) return l;
    const n = { ...l, ...patch };
    return { ...n, importe: Math.round(n.cantidad * n.precio * 100) / 100 };
  }));
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
      <table className="min-w-full text-sm">
        <thead className="bg-slate-50 dark:bg-slate-900/60">
          <tr><th className="th">Línea de la factura</th><th className="th w-[26%]">Registrar como</th><th className="th w-24 text-right">Cant.</th><th className="th w-28 text-right" title="Valor unitario de la factura, sin IGV">V. unit.<br /><span className="font-normal normal-case">sin IGV</span></th><th className="th w-28 text-right" title="Valor unitario + 18 % de IGV">P. unit.<br /><span className="font-normal normal-case">con IGV</span></th><th className="th w-28 text-right">Importe<br /><span className="font-normal normal-case">con IGV</span></th><th className="th w-8" /></tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {lineas.length === 0 && <tr><td colSpan={7} className="py-6 text-center text-slate-400">No se detectaron productos. Agrégalos abajo manualmente.</td></tr>}
          {lineas.map((l, i) => (
            <tr key={i} className={l.destino === "nuevo" ? "bg-amber-50/50 dark:bg-amber-500/5" : ""}>
              <td className="td"><p className="font-medium leading-snug">{l.descripcion}</p>{l.unidad && <p className="text-xs text-slate-400">{l.unidad}</p>}</td>
              <td className="td">
                <select className="input py-1.5 text-xs" value={l.destino} onChange={(e) => upd(i, { destino: e.target.value })}>
                  <option value="nuevo">➕ Crear producto nuevo</option>
                  <option value="gasto">Gasto / servicio (sin stock)</option>
                  <optgroup label="Productos existentes">
                    {productos.map((p) => <option key={p.id} value={p.id}>{p.codigo} · {p.nombre}</option>)}
                  </optgroup>
                </select>
              </td>
              <td className="td"><input className="input py-1.5 text-right" type="number" min={0} step="any" value={l.cantidad} onChange={(e) => upd(i, { cantidad: Number(e.target.value) })} /></td>
              <td className="td"><PrecioInput valor={l.precio / 1.18} onCambio={(v) => upd(i, { precio: v * 1.18 })} /></td>
              <td className="td"><PrecioInput valor={l.precio} onCambio={(v) => upd(i, { precio: v })} /></td>
              <td className="td text-right font-medium tabular-nums">{fmtMoney(l.importe)}</td>
              <td className="td"><button className="btn-ghost p-1 text-red-500" onClick={() => setLineas(lineas.filter((_, k) => k !== i))} aria-label="Quitar línea"><Trash2 className="h-4 w-4" /></button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Resumen de lo leído y comparación contra la factura. */
export function ResumenLectura({ d, sumaLineas }: { d: DatosFactura; sumaLineas: number }) {
  const nc = d.tipo === "NOTA_CREDITO";
  const campos: [string, string | null][] = [
    ["RUC", d.ruc], ["Proveedor", d.razonSocial], [nc ? "Nota de crédito" : "Factura", d.numero], ["Emisión", d.fecha], ["Vencimiento", d.vencimiento],
    ["Forma de pago", d.formaPago === "CREDITO" ? "Crédito" : d.formaPago === "CONTADO" ? "Contado" : null],
    ["Op. gravada", d.subtotal != null ? fmtMoney(d.subtotal) : null], ["IGV", d.igv != null ? fmtMoney(d.igv) : null], ["Total", d.total != null ? fmtMoney(d.total) : null],
  ];
  const cuadra = nc || (d.total != null && Math.abs(sumaLineas - d.total) <= 0.5);
  const igvOk = d.total != null && d.igv != null && d.subtotal != null ? Math.abs(d.subtotal + d.igv - d.total) <= 0.1 : null;
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-x-3 gap-y-1.5 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800/50">
        {campos.map(([k, v]) => (
          <div key={k} className="min-w-0"><p className="text-slate-500">{k}</p><p className={`truncate font-medium ${v ? "" : "text-slate-300 dark:text-slate-600"}`}>{v ?? "no leído"}</p></div>
        ))}
      </div>
      {nc && <p className="rounded-md bg-violet-100 px-2.5 py-1.5 text-xs font-medium text-violet-800 dark:bg-violet-500/15 dark:text-violet-200">Es una NOTA DE CRÉDITO{d.referencia ? ` que modifica la factura ${d.referencia}` : ""}.</p>}
      {d.totalEnLetras != null && d.total != null && Math.abs(d.totalEnLetras - d.total) > 0.05 && <p className="flex items-center gap-1.5 text-xs font-medium text-amber-600"><TriangleAlert className="h-3.5 w-3.5" /> El monto en letras ({fmtMoney(d.totalEnLetras)}) no coincide con el total leído.</p>}
      {d.calculados.length > 0 && <p className="text-xs text-slate-500">{d.calculados.join(" e ")} {d.calculados.length > 1 ? "se calcularon" : "se calculó"} a partir del total (IGV 18 %), porque en la imagen no se leía bien.</p>}
      {d.omitidas.length > 0 && <p className="text-xs text-slate-500">Se omitieron {d.omitidas.length} página(s) que no son comprobantes: {d.omitidas.join(" · ")}.</p>}
      {d.moneda === "USD" && <p className="flex items-center gap-1.5 text-xs font-medium text-amber-600"><TriangleAlert className="h-3.5 w-3.5" /> La factura está en dólares: convierte los precios a soles antes de guardar.</p>}
      <p className={`flex items-center gap-1.5 text-xs font-medium ${cuadra ? "text-emerald-600" : "text-amber-600"}`}>
        {cuadra ? <CheckCircle2 className="h-3.5 w-3.5" /> : <TriangleAlert className="h-3.5 w-3.5" />}
        {nc ? `Monto de la nota de crédito: ${d.total != null ? fmtMoney(d.total) : "no leído"}.` : d.total == null ? "No se encontró el total en la factura." : cuadra ? `${d.items.length === 1 ? "La línea suma" : `Las ${d.items.length} líneas suman`} ${fmtMoney(sumaLineas)}: cuadra con el total de la factura.` : `Las líneas suman ${fmtMoney(sumaLineas)} y la factura dice ${fmtMoney(d.total)}. Revisa cantidades y precios.`}
      </p>
      {igvOk === false && <p className="flex items-center gap-1.5 text-xs font-medium text-amber-600"><TriangleAlert className="h-3.5 w-3.5" /> Gravada + IGV no suma el total de la factura.</p>}
      <details className="text-xs text-slate-500"><summary className="cursor-pointer">Ver texto leído ({d.metodo === "pdf-texto" ? "texto del PDF" : "OCR"})</summary><pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-2 font-mono text-[11px] dark:bg-slate-900">{d.texto}</pre></details>
    </div>
  );
}

export function ZonaSubida({ onFiles, progreso, compacto }: { onFiles: (f: File[]) => void; progreso: { msg: string; pct: number } | null; compacto?: boolean }) {
  const [over, setOver] = useState(false);
  const archivo = useRef<HTMLInputElement>(null);
  const camara = useRef<HTMLInputElement>(null);
  const onFile = (f: File) => onFiles([f]);
  const abrir = () => { if (!progreso) archivo.current?.click(); };
  return (
    <div
      role="button" tabIndex={0} onClick={abrir} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrir(); } }}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const fs = [...(e.dataTransfer.files ?? [])]; if (fs.length) onFiles(fs); }}
      className={`flex cursor-pointer flex-col gap-3 rounded-lg border-2 border-dashed p-4 transition sm:flex-row sm:items-center ${over ? "border-brand-500 bg-brand-50 dark:bg-brand-500/10" : "border-brand-300 bg-brand-50/40 dark:border-brand-500/40 dark:bg-brand-500/5"} ${progreso ? "pointer-events-none" : ""}`}>
      <ScanLine className="h-8 w-8 shrink-0 text-brand-600" />
      <div className="flex-1 text-sm">
        <p className="font-medium">{compacto ? "Cambiar factura" : "Lee la factura del proveedor"} <span className="ml-1 rounded bg-brand-100 px-1.5 py-0.5 text-[10px] font-semibold text-brand-700 dark:bg-brand-500/20 dark:text-brand-200">Lector v3</span></p>
        {!compacto && <p className="text-slate-500">Arrastra aquí uno o varios PDF o fotos, o haz clic. Se llenan solos el proveedor, los productos, el IGV, el total y la detracción. Si un PDF trae 2 o más facturas, se separan solas y quedan en una bandeja para registrarlas una tras otra.</p>}
        {!compacto && !progreso && (
          <select className="mt-2 rounded-md border border-slate-200 bg-transparent px-2 py-1 text-xs text-slate-500 dark:border-slate-700" value=""
            onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}
            onChange={async (e) => {
              const n = e.target.value; if (!n) return;
              const r = await fetch(`./ejemplos/${n}.pdf`); onFile(new File([await r.blob()], `${n}.pdf`, { type: "application/pdf" }));
            }}>
            <option value="">¿Sin factura a mano? Prueba un ejemplo (opcional)</option>
            <option value="sunat_portal">Factura del portal SUNAT</option>
            <option value="ose_detraccion">Servicio con detracción</option>
            <option value="item_numerado">Mercadería (4 productos)</option>
          </select>
        )}
        {progreso && (
          <div className="mt-2"><div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"><div className="h-full bg-brand-600 transition-all" style={{ width: `${progreso.pct}%` }} /></div><p className="mt-1 text-xs text-slate-500">{progreso.msg}</p></div>
        )}
      </div>
      <div className="flex shrink-0 gap-2">
        <button type="button" className="btn-outline sm:hidden" onClick={(e) => { e.stopPropagation(); if (!progreso) camara.current?.click(); }} disabled={!!progreso}><Camera className="h-4 w-4" /> Tomar foto</button>
        <button type="button" className="btn-primary" onClick={(e) => { e.stopPropagation(); abrir(); }} disabled={!!progreso}>{progreso ? "Leyendo..." : compacto ? "Subir otras" : "Subir facturas"}</button>
      </div>
      <input ref={archivo} type="file" multiple accept="image/*,application/pdf" className="hidden" onClick={(e) => e.stopPropagation()}
        onChange={(e) => { const fs = [...(e.target.files ?? [])]; if (fs.length) onFiles(fs); e.target.value = ""; }} />
      <input ref={camara} type="file" accept="image/*" capture="environment" className="hidden" onClick={(e) => e.stopPropagation()}
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
    </div>
  );
}

/** Muestra el PDF o la imagen original guardada en el archivo digital. */
export function ArchivoModal({ ref_, titulo, onClose }: { ref_: string | null; titulo: string; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    setUrl(null); setError(false);
    if (!ref_) return;
    let vivo = true, creado: string | null = null;
    urlArchivo(ref_).then((u) => { if (!vivo) return; creado = u; if (u) setUrl(u); else setError(true); });
    return () => { vivo = false; if (creado?.startsWith("blob:")) URL.revokeObjectURL(creado); };
  }, [ref_]);
  const esImagen = /\.(png|jpe?g|webp|gif|bmp|heic)$/i.test(ref_ ?? "");
  return (
    <Modal open={!!ref_} onClose={onClose} title={titulo} size="xl"
      footer={url ? <><a className="btn-outline" href={url} target="_blank" rel="noreferrer">Abrir en otra pestaña</a><a className="btn-primary" href={url} download={titulo.replace(/[^\w.-]+/g, "_") + (esImagen ? "" : ".pdf")}>Descargar</a></> : undefined}>
      {error ? <p className="py-10 text-center text-sm text-slate-500">No se encontró el archivo original (en modo demo se guarda solo en este navegador).</p>
        : !url ? <p className="py-10 text-center text-sm text-slate-500">Cargando archivo...</p>
        : esImagen ? <img src={url} alt={titulo} className="mx-auto max-h-[75vh]" />
        : <iframe src={url} title={titulo} className="h-[75vh] w-full rounded-lg border border-slate-200 dark:border-slate-800" />}
    </Modal>
  );
}
