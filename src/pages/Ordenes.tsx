import { imprimir } from "../lib/imprimir";
import { useEffect, useState } from "react";
import { Ban, Check, ClipboardCheck, ClipboardList, PackageCheck, Pencil, Plus, Printer, Truck } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { DataTable } from "../components/DataTable";
import { ItemsEditor } from "../components/ItemsEditor";
import { Badge, Field, Modal, PageHeader, StatCard, useUI } from "../components/ui";
import * as db from "../lib/db";
import { useTable } from "../lib/hooks";
import { guardarOrden } from "../lib/ops";
import type { Item, OrdenCompra } from "../lib/types";
import { cn, enLetras, fmtDate, fmtMoney, today } from "../lib/utils";
import { Datos, Firmas, Membrete, PieDoc, td, th } from "../components/Documento";

const TONO: Record<OrdenCompra["estado"], string> = { PENDIENTE: "amber", APROBADA: "blue", RECIBIDA: "green", ANULADA: "red" };
const masDias = (f: string, d: number) => new Date(new Date(f + "T12:00:00").getTime() + d * 86400000).toISOString().slice(0, 10);

/** Órdenes de compra: pedido al proveedor → aprobación → recepción con la factura (concilia cantidades y precios). */
export default function Ordenes() {
  const { rows, loading, reload } = useTable("ordenes_compra");
  const proveedores = useTable("proveedores");
  const productos = useTable("productos");
  const empresa = useTable("empresa");
  const { toast, confirm } = useUI();
  const nav = useNavigate();

  const [edit, setEdit] = useState<OrdenCompra | null | "nueva">(null);
  const [ver, setVer] = useState<OrdenCompra | null>(null);
  const [provId, setProvId] = useState("");
  const [fecha, setFecha] = useState(today());
  const [entrega, setEntrega] = useState(masDias(today(), 5));
  const [obs, setObs] = useState("Entregar en almacén principal de 8:00 a 16:00.");
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (edit) { proveedores.reload(); productos.reload(); } }, [edit]); // eslint-disable-line react-hooks/exhaustive-deps

  const abrir = (o?: OrdenCompra) => {
    setEdit(o ?? "nueva");
    setProvId(o?.proveedor_id ?? ""); setFecha(o?.fecha ?? today()); setEntrega(o?.fecha_entrega ?? masDias(today(), 5));
    setObs(o?.observaciones ?? "Entregar en almacén principal de 8:00 a 16:00."); setItems(o?.items ?? []);
  };

  const sugerir = () => {
    const bajos = productos.rows.filter((p) => p.stock <= p.stock_minimo);
    if (!bajos.length) return toast("No hay productos con stock bajo");
    setItems(bajos.map((p) => { const cantidad = Math.max(p.stock_minimo * 3 - p.stock, 1); return { producto_id: p.id, codigo: p.codigo, nombre: p.nombre, cantidad, precio: p.precio_compra, importe: Math.round(cantidad * p.precio_compra * 100) / 100 }; }));
  };

  const guardar = async () => {
    const prov = proveedores.rows.find((p) => p.id === provId);
    if (!prov) return toast("Selecciona un proveedor", "error");
    if (!items.length) return toast("Agrega al menos un producto", "error");
    setBusy(true);
    try {
      await guardarOrden({ fecha, fecha_entrega: entrega, proveedor_id: prov.id, proveedor_nombre: prov.razon_social, items, observaciones: obs }, edit !== "nueva" && edit ? edit.id : undefined);
      toast("Orden de compra guardada"); setEdit(null); reload();
    } catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
    finally { setBusy(false); }
  };

  const estado = async (o: OrdenCompra, e: OrdenCompra["estado"]) => {
    if (e === "ANULADA" && !(await confirm(`¿Anular el pedido ${o.numero}?`))) return;
    await db.update("ordenes_compra", o.id, { estado: e }); toast(`Pedido ${e === "APROBADA" ? "aprobado" : "anulado"}`); reload(); setVer(null);
  };

  const abiertas = rows.filter((o) => o.estado === "PENDIENTE" || o.estado === "APROBADA");
  const atrasadas = abiertas.filter((o) => o.fecha_entrega && o.fecha_entrega < today());
  const emp = empresa.rows[0];

  return (
    <>
      <PageHeader title="Órdenes de compra" subtitle="Pide a tus proveedores, aprueba y recibe: al llegar la factura se compara con lo pedido."
        actions={<button className="btn-primary" onClick={() => abrir()}><Plus className="h-4 w-4" /> Nuevo pedido</button>} />
      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Por aprobar" value={String(rows.filter((o) => o.estado === "PENDIENTE").length)} icon={<ClipboardList className="h-4 w-4" />} tone="amber" />
        <StatCard label="Aprobadas por recibir" value={String(rows.filter((o) => o.estado === "APROBADA").length)} icon={<Truck className="h-4 w-4" />} />
        <StatCard label="Monto pedido abierto" value={fmtMoney(abiertas.reduce((a, o) => a + o.total, 0))} icon={<ClipboardCheck className="h-4 w-4" />} tone="green" />
        <StatCard label="Entregas atrasadas" value={String(atrasadas.length)} icon={<PackageCheck className="h-4 w-4" />} tone={atrasadas.length ? "red" : "green"} />
      </div>
      <DataTable rows={rows} loading={loading} exportName="ordenes-compra" onRowClick={setVer}
        columns={[
          { key: "numero", label: "Número", className: "font-medium tabular-nums" },
          { key: "fecha", label: "Fecha", render: (r) => fmtDate(r.fecha) },
          { key: "proveedor_nombre", label: "Proveedor" },
          { key: "fecha_entrega", label: "Entrega", render: (r) => <span className={(r.estado === "PENDIENTE" || r.estado === "APROBADA") && r.fecha_entrega < today() ? "font-medium text-red-600" : ""}>{fmtDate(r.fecha_entrega)}</span> },
          { key: "total", label: "Total", align: "right", render: (r) => <span className="font-medium">{fmtMoney(r.total)}</span> },
          { key: "estado", label: "Estado", render: (r) => <Badge tone={TONO[r.estado]}>{r.estado}{r.compra_numero ? ` · ${r.compra_numero}` : ""}</Badge> },
        ]}
        actions={(r) => (
          <>
            {r.estado === "PENDIENTE" && <button className="btn-ghost p-1.5 text-emerald-600" title="Aprobar" onClick={() => estado(r, "APROBADA")}><Check className="h-4 w-4" /></button>}
            {r.estado === "APROBADA" && <button className="btn-ghost p-1.5 text-brand-600" title="Recibir mercadería" onClick={() => nav(`/compras?oc=${r.id}`)}><PackageCheck className="h-4 w-4" /></button>}
            {r.estado === "PENDIENTE" && <button className="btn-ghost p-1.5" title="Editar" onClick={() => abrir(r)}><Pencil className="h-4 w-4" /></button>}
            {(r.estado === "PENDIENTE" || r.estado === "APROBADA") && <button className="btn-ghost p-1.5 text-red-500" title="Anular" onClick={() => estado(r, "ANULADA")}><Ban className="h-4 w-4" /></button>}
          </>
        )} />

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit === "nueva" ? "Nuevo pedido a proveedor" : `Editar ${edit ? (edit as OrdenCompra).numero : ""}`} size="xl"
        footer={<><button className="btn-outline" onClick={() => setEdit(null)}>Cancelar</button><button className="btn-primary" onClick={guardar} disabled={busy}>{busy ? "Guardando..." : "Guardar pedido"}</button></>}>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-4">
            <Field label="Proveedor *" className="sm:col-span-2">
              <select className="input" value={provId} onChange={(e) => setProvId(e.target.value)}>
                <option value="">Selecciona un proveedor</option>
                {proveedores.rows.map((p) => <option key={p.id} value={p.id}>{p.razon_social} · {p.num_doc}</option>)}
              </select>
            </Field>
            <Field label="Fecha"><input className="input" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></Field>
            <Field label="Entrega esperada"><input className="input" type="date" value={entrega} onChange={(e) => setEntrega(e.target.value)} /></Field>
            <Field label="Observaciones" className="sm:col-span-4"><input className="input" value={obs} onChange={(e) => setObs(e.target.value)} /></Field>
          </div>
          <div className="flex justify-end"><button className="text-xs font-medium text-amber-700 underline dark:text-amber-300" onClick={sugerir}>Cargar productos con stock bajo</button></div>
          <ItemsEditor productos={productos.rows} items={items} setItems={setItems} precio="precio_compra" />
        </div>
      </Modal>

      <Modal open={!!ver} onClose={() => setVer(null)} title={ver ? `Orden de compra ${ver.numero}` : ""} size="lg"
        footer={ver && <>
          {ver.estado === "PENDIENTE" && <button className="btn-outline" onClick={() => estado(ver, "APROBADA")}><Check className="h-4 w-4" /> Aprobar</button>}
          {ver.estado === "APROBADA" && <button className="btn-outline" onClick={() => nav(`/compras?oc=${ver.id}`)}><PackageCheck className="h-4 w-4" /> Recibir</button>}
          <button className="btn-primary" onClick={imprimir}><Printer className="h-4 w-4" /> Imprimir / PDF</button>
        </>}>
        {ver && (
          <div id="print-area" className="bg-white text-sm text-slate-800 dark:bg-transparent dark:text-slate-100">
            <Membrete emp={emp ?? null} titulo="Orden de compra" numero={ver.numero}
              extra={<p className="mx-3 mb-2 rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">{ver.estado}</p>} />
            <Datos titulo="Proveedor y entrega" filas={[
              ["Proveedor", <b key="p">{ver.proveedor_nombre}</b>], ["RUC", proveedores.rows.find((x) => x.id === ver.proveedor_id)?.num_doc ?? null],
              ["Fecha de emisión", fmtDate(ver.fecha)], ["Entrega esperada", fmtDate(ver.fecha_entrega)],
              ["Lugar de entrega", emp?.direccion ?? null], ["Recibida con", ver.compra_numero ?? null],
            ]} />
            <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[520px] border border-slate-300 text-xs dark:border-slate-700">
              <thead><tr><th className={cn(th, "w-10 text-center")}>N.°</th><th className={cn(th, "w-20")}>Código</th><th className={th}>Descripción</th><th className={cn(th, "w-16 text-right")}>Cant.</th><th className={cn(th, "w-24 text-right")}>P. unitario</th><th className={cn(th, "w-24 text-right")}>Importe</th></tr></thead>
              <tbody>{ver.items.map((i, k) => <tr key={k}><td className={cn(td, "text-center text-slate-500")}>{k + 1}</td><td className={cn(td, "text-slate-500")}>{i.codigo}</td><td className={cn(td, "font-medium")}>{i.nombre}</td><td className={cn(td, "text-right tabular-nums")}>{i.cantidad}</td><td className={cn(td, "text-right tabular-nums")}>{fmtMoney(i.precio)}</td><td className={cn(td, "text-right tabular-nums")}>{fmtMoney(i.importe)}</td></tr>)}</tbody>
            </table></div>
            <div className="evitar-corte mt-3 flex flex-col-reverse gap-4 sm:flex-row sm:items-start">
              <div className="flex-1 space-y-2">
                <p className="rounded border border-slate-300 px-3 py-2 text-[11px] font-semibold dark:border-slate-700">{enLetras(ver.total)}</p>
                {ver.observaciones && <p className="rounded border border-slate-300 px-3 py-2 text-[11px] dark:border-slate-700"><b>Observaciones:</b> {ver.observaciones}</p>}
              </div>
              <table className="w-64 text-xs"><tbody>
                <tr><td className="py-0.5 text-slate-500">Valor de compra</td><td className="text-right tabular-nums">{fmtMoney(ver.subtotal)}</td></tr>
                <tr><td className="py-0.5 text-slate-500">IGV 18 %</td><td className="text-right tabular-nums">{fmtMoney(ver.igv)}</td></tr>
                <tr className="text-sm font-bold"><td className="border-t-2 border-slate-800 pt-1 dark:border-slate-300">TOTAL</td><td className="border-t-2 border-slate-800 pt-1 text-right tabular-nums dark:border-slate-300">{fmtMoney(ver.total)}</td></tr>
              </tbody></table>
            </div>
            <Firmas izq={["Elaborado por", "Área de compras"]} der={["Aprobado por", emp?.razon_social]} />
            <PieDoc>Favor de indicar el número de esta orden en su factura y guía de remisión. Documento generado el {fmtDate(today())}.</PieDoc>
          </div>
        )}
      </Modal>
    </>
  );
}
