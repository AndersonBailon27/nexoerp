import { useMemo, useState } from "react";
import { ArrowRightLeft, Pencil, Plus, Search, Trash2, Warehouse } from "lucide-react";
import { Badge, Field, Modal, PageHeader, StatCard, useUI } from "../components/ui";
import * as db from "../lib/db";
import { useTable } from "../lib/hooks";
import { registrarTraslado, stockPorAlmacen } from "../lib/ops";
import type { Almacen, Traslado } from "../lib/types";
import { cn, fmtDate, fmtMoney, round2, today } from "../lib/utils";

type Linea = Traslado["items"][number];

/** Varios almacenes o tiendas: stock por local y traslados entre ellos. */
export default function Almacenes() {
  const almacenes = useTable("almacenes");
  const productos = useTable("productos");
  const traslados = useTable("traslados");
  const { toast, confirm } = useUI();
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<Almacen | "nuevo" | null>(null);
  const [nombre, setNombre] = useState("");
  const [direccion, setDireccion] = useState("");
  const [trasladar, setTrasladar] = useState(false);
  const [origen, setOrigen] = useState("");
  const [destino, setDestino] = useState("");
  const [motivo, setMotivo] = useState("Reposición de tienda");
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [prodSel, setProdSel] = useState("");
  const [cant, setCant] = useState(1);
  const [busy, setBusy] = useState(false);

  const alm = almacenes.rows.slice().sort((a, b) => Number(b.principal) - Number(a.principal) || a.nombre.localeCompare(b.nombre));
  const stock = useMemo(() => new Map(productos.rows.map((p) => [p.id, stockPorAlmacen(p, alm)])), [productos.rows, alm]);
  const valor = (aid: string) => round2(productos.rows.reduce((a, p) => a + (stock.get(p.id)?.[aid] ?? 0) * p.precio_compra, 0));
  const lista = productos.rows.filter((p) => !q || `${p.nombre} ${p.codigo}`.toLowerCase().includes(q.toLowerCase()));

  const abrirAlm = (a?: Almacen) => { setEdit(a ?? "nuevo"); setNombre(a?.nombre ?? ""); setDireccion(a?.direccion ?? ""); };
  const guardarAlm = async () => {
    if (!nombre.trim()) return toast("Escribe el nombre del almacén", "error");
    if (edit === "nuevo") await db.insert("almacenes", { nombre: nombre.trim(), direccion, principal: !almacenes.rows.length });
    else if (edit) await db.update("almacenes", edit.id, { nombre: nombre.trim(), direccion });
    toast("Almacén guardado"); setEdit(null); almacenes.reload();
  };
  const eliminarAlm = async (a: Almacen) => {
    if (a.principal) return toast("El almacén principal no se puede eliminar", "error");
    if (productos.rows.some((p) => (stock.get(p.id)?.[a.id] ?? 0) > 0)) return toast("Ese almacén todavía tiene stock. Trasládalo antes de eliminarlo.", "error");
    if (!(await confirm(`¿Eliminar el almacén ${a.nombre}?`))) return;
    await db.remove("almacenes", a.id); almacenes.reload();
  };

  const abrirTraslado = () => {
    if (alm.length < 2) return toast("Crea al menos otro almacén o tienda para trasladar", "error");
    setOrigen(alm[0].id); setDestino(alm[1].id); setLineas([]); setProdSel(""); setCant(1); setMotivo("Reposición de tienda"); setTrasladar(true);
  };
  const agregarLinea = () => {
    const p = productos.rows.find((x) => x.id === prodSel);
    if (!p || !(cant > 0)) return;
    const disp = stock.get(p.id)?.[origen] ?? 0;
    const ya = lineas.find((l) => l.producto_id === p.id)?.cantidad ?? 0;
    if (ya + cant > disp) return toast(`Solo hay ${disp} de "${p.nombre}" en el origen`, "error");
    setLineas((ls) => ls.some((l) => l.producto_id === p.id) ? ls.map((l) => (l.producto_id === p.id ? { ...l, cantidad: l.cantidad + cant } : l)) : [...ls, { producto_id: p.id, codigo: p.codigo, nombre: p.nombre, cantidad: cant }]);
    setProdSel(""); setCant(1);
  };
  const guardarTraslado = async () => {
    const o = alm.find((a) => a.id === origen), d = alm.find((a) => a.id === destino);
    if (!o || !d) return;
    if (!lineas.length) return toast("Agrega productos al traslado", "error");
    setBusy(true);
    try {
      const t = await registrarTraslado({ fecha: today(), origen_id: o.id, origen: o.nombre, destino_id: d.id, destino: d.nombre, items: lineas, motivo });
      toast(`Traslado ${t.numero} registrado`); setTrasladar(false); productos.reload(); traslados.reload();
    } catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
    finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title="Almacenes y traslados" subtitle="Controla el stock de cada almacén o tienda y mueve mercadería entre ellos."
        actions={<><button className="btn-outline" onClick={() => abrirAlm()}><Plus className="h-4 w-4" /> Almacén</button><button className="btn-primary" onClick={abrirTraslado}><ArrowRightLeft className="h-4 w-4" /> Nuevo traslado</button></>} />
      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {alm.map((a) => (
          <div key={a.id} className="relative">
            <StatCard label={a.nombre} value={fmtMoney(valor(a.id))} icon={<Warehouse className="h-4 w-4" />} tone={a.principal ? "brand" : "green"} hint={<>{a.principal ? "Principal · " : ""}{a.direccion || "Valor del stock a costo"}</>} />
            <div className="absolute right-12 top-3 flex">
              <button className="btn-ghost p-1" title="Editar" onClick={() => abrirAlm(a)}><Pencil className="h-3.5 w-3.5" /></button>
              {!a.principal && <button className="btn-ghost p-1 text-red-500" title="Eliminar" onClick={() => eliminarAlm(a)}><Trash2 className="h-3.5 w-3.5" /></button>}
            </div>
          </div>
        ))}
      </div>

      <div className="card mb-6 overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 p-3 dark:border-slate-800">
          <p className="text-sm font-semibold">Stock por almacén</p>
          <div className="relative w-64"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input className="input pl-9" placeholder="Buscar producto..." value={q} onChange={(e) => setQ(e.target.value)} /></div>
        </div>
        <div className="max-h-[50vh] overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-slate-50 text-left text-xs text-slate-500 dark:bg-slate-800"><tr><th className="px-3 py-2">Código</th><th>Producto</th>{alm.map((a) => <th key={a.id} className="px-3 text-right">{a.nombre}</th>)}<th className="px-3 text-right">Total</th></tr></thead>
            <tbody>{lista.map((p) => (
              <tr key={p.id} className="border-t border-slate-100 dark:border-slate-800">
                <td className="px-3 py-1.5 text-slate-500">{p.codigo}</td><td>{p.nombre}</td>
                {alm.map((a) => { const s = stock.get(p.id)?.[a.id] ?? 0; return <td key={a.id} className={cn("px-3 text-right tabular-nums", s < 0 ? "text-red-600" : s === 0 ? "text-slate-300" : "")}>{s}</td>; })}
                <td className={cn("px-3 text-right font-medium tabular-nums", p.stock <= p.stock_minimo && "text-amber-600")}>{p.stock}</td>
              </tr>))}</tbody>
          </table>
        </div>
      </div>

      <div className="card overflow-hidden">
        <p className="border-b border-slate-200 p-3 text-sm font-semibold dark:border-slate-800">Traslados realizados</p>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500 dark:bg-slate-800/50"><tr><th className="px-3 py-2">Número</th><th>Fecha</th><th>Origen → destino</th><th>Productos</th><th>Motivo</th></tr></thead>
          <tbody>{traslados.rows.map((t) => (
            <tr key={t.id} className="border-t border-slate-100 align-top dark:border-slate-800">
              <td className="px-3 py-2 font-medium tabular-nums">{t.numero}</td><td>{fmtDate(t.fecha)}</td><td>{t.origen} → {t.destino}</td>
              <td className="py-2 text-xs">{t.items.map((i) => <p key={i.producto_id}>{i.cantidad} × {i.nombre}</p>)}</td><td className="text-slate-500">{t.motivo}</td>
            </tr>))}
            {!traslados.rows.length && <tr><td colSpan={5} className="p-6 text-center text-slate-500">Aún no hay traslados</td></tr>}</tbody>
        </table>
      </div>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit === "nuevo" ? "Nuevo almacén o tienda" : "Editar almacén"}
        footer={<><button className="btn-outline" onClick={() => setEdit(null)}>Cancelar</button><button className="btn-primary" onClick={guardarAlm}>Guardar</button></>}>
        <div className="grid gap-4">
          <Field label="Nombre *"><input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Tienda Cañete" /></Field>
          <Field label="Dirección"><input className="input" value={direccion} onChange={(e) => setDireccion(e.target.value)} /></Field>
        </div>
      </Modal>

      <Modal open={trasladar} onClose={() => setTrasladar(false)} title="Traslado entre almacenes" size="lg"
        footer={<><button className="btn-outline" onClick={() => setTrasladar(false)}>Cancelar</button><button className="btn-primary" disabled={busy} onClick={guardarTraslado}>{busy ? "Guardando..." : "Registrar traslado"}</button></>}>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Desde"><select className="input" value={origen} onChange={(e) => { const o = e.target.value; setOrigen(o); setLineas([]); if (destino === o) setDestino(alm.find((a) => a.id !== o)?.id ?? ""); }}>{alm.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}</select></Field>
            <Field label="Hacia"><select className="input" value={destino} onChange={(e) => setDestino(e.target.value)}>{alm.filter((a) => a.id !== origen).map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}</select></Field>
            <Field label="Motivo"><input className="input" value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Field>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Producto" className="min-w-[240px] flex-1">
              <select className="input" value={prodSel} onChange={(e) => setProdSel(e.target.value)}>
                <option value="">Selecciona un producto</option>
                {productos.rows.filter((p) => (stock.get(p.id)?.[origen] ?? 0) > 0).map((p) => <option key={p.id} value={p.id}>{p.nombre} · hay {stock.get(p.id)?.[origen]}</option>)}
              </select>
            </Field>
            <Field label="Cantidad" className="w-28"><input className="input" type="number" min={1} value={cant} onChange={(e) => setCant(Number(e.target.value))} /></Field>
            <button className="btn-outline" onClick={agregarLinea}><Plus className="h-4 w-4" /> Agregar</button>
          </div>
          <table className="w-full text-sm">
            <tbody>{lineas.map((l) => (
              <tr key={l.producto_id} className="border-t border-slate-100 dark:border-slate-800"><td className="py-1.5">{l.nombre}</td><td className="text-right tabular-nums">{l.cantidad}</td>
                <td className="w-10 text-right"><button className="btn-ghost p-1 text-red-500" onClick={() => setLineas((ls) => ls.filter((x) => x.producto_id !== l.producto_id))}><Trash2 className="h-3.5 w-3.5" /></button></td></tr>))}</tbody>
          </table>
          {!lineas.length && <p className="text-center text-sm text-slate-400">Agrega los productos que vas a mover</p>}
          {destino && <p className="text-xs text-slate-500"><Badge tone="blue">Nota</Badge> El stock total no cambia: solo pasa de un almacén a otro y queda registrado en el kárdex.</p>}
        </div>
      </Modal>
    </>
  );
}
