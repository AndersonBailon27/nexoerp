import { useEffect, useState } from "react";
import { Ban, Eye, HandCoins, PackagePlus, Plus, Printer, ScanLine, ShoppingCart, Truck } from "lucide-react";
import * as db from "../lib/db";
import { leerFactura, DatosFactura } from "../lib/ocr";
import { CobroModal } from "./Cuentas";
import { DataTable } from "../components/DataTable";
import { ItemsEditor } from "../components/ItemsEditor";
import { Comprobante } from "../components/Comprobante";
import { Badge, Field, Modal, PageHeader, StatCard, useUI } from "../components/ui";
import { useTable } from "../lib/hooks";
import { anularCompra, registrarCompra, saldoDe } from "../lib/ops";
import type { Compra, Item } from "../lib/types";
import { fmtDate, fmtMoney, today } from "../lib/utils";

export default function Compras() {
  const { rows, loading, reload } = useTable("compras");
  const proveedores = useTable("proveedores");
  const productos = useTable("productos");
  const { toast, confirm } = useUI();
  const [nueva, setNueva] = useState(false);
  const [ver, setVer] = useState<Compra | null>(null);
  const [provId, setProvId] = useState("");
  const [fecha, setFecha] = useState(today());
  const [documento, setDocumento] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [saving, setSaving] = useState(false);
  const [condicion, setCondicion] = useState<"CONTADO" | "CREDITO">("CONTADO");
  const [dias, setDias] = useState(30);
  const [pagar, setPagar] = useState<Compra | null>(null);
  const [ocr, setOcr] = useState<{ msg: string; pct: number } | null>(null);
  const [leido, setLeido] = useState<DatosFactura | null>(null);

  const escanear = async (file?: File) => {
    if (!file) return;
    setLeido(null);
    try {
      const emp = (await db.list("empresa"))[0];
      const d = await leerFactura(file, emp?.ruc, (msg, pct) => setOcr({ msg, pct }));
      setLeido(d);
      if (d.numero) setDocumento(d.numero);
      if (d.fecha) setFecha(d.fecha);
      if (d.ruc) {
        let prov = proveedores.rows.find((p) => p.num_doc === d.ruc);
        if (!prov) {
          prov = await db.insert("proveedores", { tipo_doc: "RUC", num_doc: d.ruc, razon_social: d.razonSocial ?? `Proveedor RUC ${d.ruc}`, email: "", telefono: "", direccion: "" });
          await proveedores.reload();
          toast("Proveedor nuevo registrado desde la factura");
        }
        setProvId(prov.id);
      }
      toast(d.ruc || d.total ? "Datos leídos de la factura. Revísalos antes de guardar." : "No se pudieron leer datos claros. Prueba con una imagen más nítida.", d.ruc || d.total ? "ok" : "error");
    } catch (e) {
      toast("No se pudo leer el archivo: " + (e instanceof Error ? e.message : String(e)), "error");
    } finally { setOcr(null); }
  };

  useEffect(() => { if (nueva) { productos.reload(); proveedores.reload(); } }, [nueva]); // eslint-disable-line react-hooks/exhaustive-deps

  const mes = today().slice(0, 7);
  const regs = rows.filter((c) => c.estado === "REGISTRADA");
  const delMes = regs.filter((c) => c.fecha.startsWith(mes));
  const bajos = productos.rows.filter((p) => p.stock <= p.stock_minimo);

  const guardar = async () => {
    const prov = proveedores.rows.find((p) => p.id === provId);
    if (!prov) return toast("Selecciona un proveedor", "error");
    if (!items.length) return toast("Agrega al menos un producto", "error");
    const venc = new Date(new Date(fecha + "T12:00:00").getTime() + dias * 86400000).toISOString().slice(0, 10);
    setSaving(true);
    try {
      const c = await registrarCompra({ fecha, proveedor_id: prov.id, proveedor_nombre: prov.razon_social, documento, items, condicion, vencimiento: condicion === "CREDITO" ? venc : null });
      toast(`Compra ${c.numero} registrada · stock actualizado`);
      setNueva(false); reload(); productos.reload();
    } catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
    finally { setSaving(false); }
  };

  const reponer = () => {
    setItems(bajos.map((p) => {
      const cantidad = Math.max(p.stock_minimo * 3 - p.stock, 1);
      return { producto_id: p.id, codigo: p.codigo, nombre: p.nombre, cantidad, precio: p.precio_compra, importe: Math.round(cantidad * p.precio_compra * 100) / 100 };
    }));
  };

  const anular = async (c: Compra) => {
    if (!(await confirm(`¿Anular ${c.numero}? Se descontará del stock la mercadería ingresada.`))) return;
    try { await anularCompra(c); toast("Compra anulada"); reload(); setVer(null); }
    catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
  };

  return (
    <>
      <PageHeader title="Compras" subtitle="Registra el ingreso de mercadería de tus proveedores."
        actions={<button className="btn-primary" onClick={() => { setProvId(""); setFecha(today()); setDocumento(""); setItems([]); setCondicion("CONTADO"); setDias(30); setLeido(null); setNueva(true); }}><Plus className="h-4 w-4" /> Nueva compra</button>} />
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <StatCard label="Compras del mes" value={fmtMoney(delMes.reduce((a, c) => a + c.total, 0))} icon={<ShoppingCart className="h-4 w-4" />} hint={`${delMes.length} órdenes`} />
        <StatCard label="Proveedores activos" value={String(new Set(regs.map((c) => c.proveedor_id)).size)} icon={<Truck className="h-4 w-4" />} tone="green" />
        <StatCard label="Productos por reponer" value={String(bajos.length)} icon={<PackagePlus className="h-4 w-4" />} tone={bajos.length ? "amber" : "green"} hint="Stock en o bajo el mínimo" />
      </div>
      <DataTable rows={rows} loading={loading} exportName="compras" onRowClick={setVer}
        columns={[
          { key: "numero", label: "Número", className: "font-medium tabular-nums" },
          { key: "fecha", label: "Fecha", render: (r) => fmtDate(r.fecha) },
          { key: "proveedor_nombre", label: "Proveedor" },
          { key: "documento", label: "Doc. proveedor", className: "text-slate-500 tabular-nums" },
          { key: "items", label: "Ítems", align: "right", value: (r) => r.items.length },
          { key: "total", label: "Total", align: "right", render: (r) => <span className="font-medium">{fmtMoney(r.total)}</span> },
          { key: "estado", label: "Estado", value: (r) => (r.estado === "ANULADA" ? "ANULADA" : saldoDe(r) > 0 ? "PENDIENTE" : "PAGADA"), render: (r) =>
            r.estado === "ANULADA" ? <Badge tone="red">ANULADA</Badge> : saldoDe(r) > 0 ? <Badge tone="amber">Debemos {fmtMoney(saldoDe(r))}</Badge> : <Badge tone="green">PAGADA</Badge> },
        ]}
        actions={(r) => (
          <>
            {saldoDe(r) > 0 && <button className="btn-ghost p-1.5 text-emerald-600" title="Registrar pago" onClick={() => setPagar(r)}><HandCoins className="h-4 w-4" /></button>}
            <button className="btn-ghost p-1.5" title="Ver" onClick={() => setVer(r)}><Eye className="h-4 w-4" /></button>
            {r.estado === "REGISTRADA" && <button className="btn-ghost p-1.5 text-red-500" title="Anular" onClick={() => anular(r)}><Ban className="h-4 w-4" /></button>}
          </>
        )} />

      <Modal open={nueva} onClose={() => setNueva(false)} title="Nueva compra" size="xl"
        footer={<><button className="btn-outline" onClick={() => setNueva(false)}>Cancelar</button><button className="btn-primary" onClick={guardar} disabled={saving}>{saving ? "Registrando..." : "Registrar compra"}</button></>}>
        <div className="mb-4 flex flex-col gap-3 rounded-lg border border-dashed border-brand-300 bg-brand-50/50 p-4 sm:flex-row sm:items-center dark:border-brand-500/40 dark:bg-brand-500/5">
          <ScanLine className="h-8 w-8 shrink-0 text-brand-600" />
          <div className="flex-1 text-sm">
            <p className="font-medium">Escanear factura del proveedor</p>
            <p className="text-slate-500">Sube la foto o el PDF y se llenan solos el RUC, el proveedor, el número y la fecha.</p>
            {ocr && (
              <div className="mt-2"><div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"><div className="h-full bg-brand-600 transition-all" style={{ width: `${ocr.pct}%` }} /></div><p className="mt-1 text-xs text-slate-500">{ocr.msg}</p></div>
            )}
          </div>
          <label className={`btn-primary cursor-pointer ${ocr ? "pointer-events-none opacity-50" : ""}`}>
            <ScanLine className="h-4 w-4" /> {ocr ? "Leyendo..." : "Subir factura"}
            <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { escanear(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
        </div>
        {leido && (
          <div className="mb-4 grid gap-2 rounded-lg bg-slate-50 p-3 text-sm sm:grid-cols-5 dark:bg-slate-800/50">
            <div><p className="text-xs text-slate-500">RUC leído</p><p className="font-medium tabular-nums">{leido.ruc ?? "—"}</p></div>
            <div className="sm:col-span-2"><p className="text-xs text-slate-500">Razón social</p><p className="truncate font-medium">{leido.razonSocial ?? "—"}</p></div>
            <div><p className="text-xs text-slate-500">IGV leído</p><p className="font-medium">{leido.igv != null ? fmtMoney(leido.igv) : "—"}</p></div>
            <div><p className="text-xs text-slate-500">Total leído</p><p className="font-semibold">{leido.total != null ? fmtMoney(leido.total) : "—"}</p></div>
            {leido.total != null && items.length > 0 && (() => {
              const calc = items.reduce((a, i) => a + i.importe, 0);
              const ok = Math.abs(calc - leido.total!) < 0.5;
              return <p className={`sm:col-span-5 text-xs font-medium ${ok ? "text-emerald-600" : "text-amber-600"}`}>{ok ? "✓ El total de los productos coincide con la factura." : `El total de los productos (${fmtMoney(calc)}) no coincide con la factura (${fmtMoney(leido.total!)}). Revisa cantidades y precios.`}</p>;
            })()}
            <details className="sm:col-span-5 text-xs text-slate-500"><summary className="cursor-pointer">Ver texto leído ({leido.metodo === "pdf-texto" ? "texto del PDF" : "OCR"})</summary><pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-white p-2 dark:bg-slate-900">{leido.texto}</pre></details>
          </div>
        )}
        <div className="mb-4 grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <Field label="Proveedor *" className="sm:col-span-2">
            <select className="input" value={provId} onChange={(e) => setProvId(e.target.value)}>
              <option value="">Selecciona un proveedor</option>
              {proveedores.rows.map((p) => <option key={p.id} value={p.id}>{p.razon_social} · {p.num_doc}</option>)}
            </select>
          </Field>
          <Field label="N.° factura del proveedor"><input className="input" placeholder="F001-000123" value={documento} onChange={(e) => setDocumento(e.target.value)} /></Field>
          <Field label="Fecha"><input className="input" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></Field>
          <Field label="Condición">
            <select className="input" value={condicion} onChange={(e) => setCondicion(e.target.value as "CONTADO" | "CREDITO")}><option value="CONTADO">Contado</option><option value="CREDITO">Crédito</option></select>
          </Field>
          {condicion === "CREDITO" && (
            <Field label="Plazo"><select className="input" value={dias} onChange={(e) => setDias(Number(e.target.value))}>{[15, 30, 45, 60, 90].map((d) => <option key={d} value={d}>{d} días</option>)}</select></Field>
          )}
        </div>
        {bajos.length > 0 && (
          <div className="mb-3 flex items-center justify-between rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
            <span>{bajos.length} producto(s) con stock bajo.</span>
            <button className="font-medium underline" onClick={reponer}>Cargar sugerencia de reposición</button>
          </div>
        )}
        <ItemsEditor productos={productos.rows} items={items} setItems={setItems} precio="precio_compra" />
      </Modal>

      <CobroModal doc={pagar} kind="compra" onClose={() => setPagar(null)} onDone={() => { setPagar(null); reload(); }} />

      <Modal open={!!ver} onClose={() => setVer(null)} title={ver ? `Orden ${ver.numero}` : ""} size="lg"
        footer={ver && <button className="btn-primary" onClick={() => window.print()}><Printer className="h-4 w-4" /> Imprimir / PDF</button>}>
        {ver && <Comprobante doc={ver} kind="compra" />}
      </Modal>
    </>
  );
}
