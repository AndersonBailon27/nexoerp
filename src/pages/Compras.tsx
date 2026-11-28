import { useEffect, useState } from "react";
import { Ban, Eye, PackagePlus, Plus, Printer, ShoppingCart, Truck } from "lucide-react";
import { DataTable } from "../components/DataTable";
import { ItemsEditor } from "../components/ItemsEditor";
import { Comprobante } from "../components/Comprobante";
import { Badge, Field, Modal, PageHeader, StatCard, useUI } from "../components/ui";
import { useTable } from "../lib/hooks";
import { anularCompra, registrarCompra } from "../lib/ops";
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

  useEffect(() => { if (nueva) { productos.reload(); proveedores.reload(); } }, [nueva]); // eslint-disable-line react-hooks/exhaustive-deps

  const mes = today().slice(0, 7);
  const regs = rows.filter((c) => c.estado === "REGISTRADA");
  const delMes = regs.filter((c) => c.fecha.startsWith(mes));
  const bajos = productos.rows.filter((p) => p.stock <= p.stock_minimo);

  const guardar = async () => {
    const prov = proveedores.rows.find((p) => p.id === provId);
    if (!prov) return toast("Selecciona un proveedor", "error");
    if (!items.length) return toast("Agrega al menos un producto", "error");
    setSaving(true);
    try {
      const c = await registrarCompra({ fecha, proveedor_id: prov.id, proveedor_nombre: prov.razon_social, documento, items });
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
        actions={<button className="btn-primary" onClick={() => { setProvId(""); setFecha(today()); setDocumento(""); setItems([]); setNueva(true); }}><Plus className="h-4 w-4" /> Nueva compra</button>} />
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
          { key: "estado", label: "Estado", render: (r) => <Badge tone={r.estado === "REGISTRADA" ? "green" : "red"}>{r.estado}</Badge> },
        ]}
        actions={(r) => (
          <>
            <button className="btn-ghost p-1.5" title="Ver" onClick={() => setVer(r)}><Eye className="h-4 w-4" /></button>
            {r.estado === "REGISTRADA" && <button className="btn-ghost p-1.5 text-red-500" title="Anular" onClick={() => anular(r)}><Ban className="h-4 w-4" /></button>}
          </>
        )} />

      <Modal open={nueva} onClose={() => setNueva(false)} title="Nueva compra" size="xl"
        footer={<><button className="btn-outline" onClick={() => setNueva(false)}>Cancelar</button><button className="btn-primary" onClick={guardar} disabled={saving}>{saving ? "Registrando..." : "Registrar compra"}</button></>}>
        <div className="mb-4 grid gap-4 sm:grid-cols-4">
          <Field label="Proveedor *" className="sm:col-span-2">
            <select className="input" value={provId} onChange={(e) => setProvId(e.target.value)}>
              <option value="">Selecciona un proveedor</option>
              {proveedores.rows.map((p) => <option key={p.id} value={p.id}>{p.razon_social} · {p.num_doc}</option>)}
            </select>
          </Field>
          <Field label="N.° factura del proveedor"><input className="input" placeholder="F001-000123" value={documento} onChange={(e) => setDocumento(e.target.value)} /></Field>
          <Field label="Fecha"><input className="input" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></Field>
        </div>
        {bajos.length > 0 && (
          <div className="mb-3 flex items-center justify-between rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
            <span>{bajos.length} producto(s) con stock bajo.</span>
            <button className="font-medium underline" onClick={reponer}>Cargar sugerencia de reposición</button>
          </div>
        )}
        <ItemsEditor productos={productos.rows} items={items} setItems={setItems} precio="precio_compra" />
      </Modal>

      <Modal open={!!ver} onClose={() => setVer(null)} title={ver ? `Orden ${ver.numero}` : ""} size="lg"
        footer={ver && <button className="btn-primary" onClick={() => window.print()}><Printer className="h-4 w-4" /> Imprimir / PDF</button>}>
        {ver && <Comprobante doc={ver} kind="compra" />}
      </Modal>
    </>
  );
}
