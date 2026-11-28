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
import { fmtDate, fmtMoney, today } from "../lib/utils";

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
          <button className="btn-primary" onClick={() => window.print()}><Printer className="h-4 w-4" /> Imprimir / PDF</button>
        </>}>
        {ver && (
          <div id="print-area" className="space-y-4 text-sm">
            <div className="flex justify-between gap-4">
              <div><p className="text-base font-semibold">{emp?.razon_social}</p><p className="text-slate-500">RUC {emp?.ruc} · {emp?.direccion}</p></div>
              <div className="rounded-lg border border-slate-300 px-4 py-2 text-center dark:border-slate-700"><p className="text-xs text-slate-500">ORDEN DE COMPRA</p><p className="font-semibold tabular-nums">{ver.numero}</p></div>
            </div>
            <div className="grid grid-cols-3 gap-3 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
              <div><p className="text-xs text-slate-500">Proveedor</p><p className="font-medium">{ver.proveedor_nombre}</p></div>
              <div><p className="text-xs text-slate-500">Fecha</p><p>{fmtDate(ver.fecha)}</p></div>
              <div><p className="text-xs text-slate-500">Entrega esperada</p><p>{fmtDate(ver.fecha_entrega)}</p></div>
            </div>
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 text-left text-xs text-slate-500 dark:border-slate-700"><tr><th className="py-1.5">Código</th><th>Producto</th><th className="text-right">Cant.</th><th className="text-right">P. unit.</th><th className="text-right">Importe</th></tr></thead>
              <tbody>{ver.items.map((i, k) => <tr key={k} className="border-b border-slate-100 dark:border-slate-800"><td className="py-1.5 text-slate-500">{i.codigo}</td><td>{i.nombre}</td><td className="text-right tabular-nums">{i.cantidad}</td><td className="text-right tabular-nums">{fmtMoney(i.precio)}</td><td className="text-right tabular-nums">{fmtMoney(i.importe)}</td></tr>)}</tbody>
            </table>
            <div className="ml-auto w-60 space-y-1">
              <div className="flex justify-between text-slate-500"><span>Op. gravada</span><span>{fmtMoney(ver.subtotal)}</span></div>
              <div className="flex justify-between text-slate-500"><span>IGV 18 %</span><span>{fmtMoney(ver.igv)}</span></div>
              <div className="flex justify-between border-t border-slate-200 pt-1 font-semibold dark:border-slate-700"><span>Total</span><span>{fmtMoney(ver.total)}</span></div>
            </div>
            {ver.observaciones && <p className="text-xs text-slate-500">Observaciones: {ver.observaciones}</p>}
            <p><Badge tone={TONO[ver.estado]}>{ver.estado}</Badge>{ver.compra_numero && <span className="ml-2 text-xs text-slate-500">Recibida con la compra {ver.compra_numero}</span>}</p>
          </div>
        )}
      </Modal>
    </>
  );
}
