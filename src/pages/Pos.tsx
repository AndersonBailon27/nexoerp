import { imprimir } from "../lib/imprimir";
import { useEffect, useMemo, useState } from "react";
import { Banknote, CloudOff, Lock, Minus, Plus, Printer, RefreshCw, ScanLine, Search, ShoppingBag, Trash2, Unlock, Wallet } from "lucide-react";
import { Escaner } from "../components/Escaner";
import { buscarPorCodigo } from "../components/ItemsEditor";
import { encolar, esSinConexion, guardarCache, leerCache, pendientes, sincronizar } from "../lib/offline";
import { Badge, Field, Modal, PageHeader, StatCard, useUI } from "../components/ui";
import * as db from "../lib/db";
import { useAuth } from "../lib/auth";
import { useTable } from "../lib/hooks";
import { abrirCaja, cerrarCaja, precioPara, registrarVenta, stockPorAlmacen, sumarACaja } from "../lib/ops";
import type { Almacen, Caja, Cliente, Empresa, Item, Producto, Venta } from "../lib/types";
import { cn, fmtDate, fmtMoney, round2, today } from "../lib/utils";

const METODOS = ["Efectivo", "Yape", "Plin", "Tarjeta", "Transferencia"];

/** Punto de venta para mostrador: rápido, con caja por turno, vuelto y ticket. */
export default function Pos() {
  const { user } = useAuth();
  const yo = user?.email ?? "sistema";
  const tProductos = useTable("productos");
  const tClientes = useTable("clientes");
  const tCajas = useTable("cajas");
  const tAlmacenes = useTable("almacenes");
  const tEmpresa = useTable("empresa");
  const { toast } = useUI();

  // Sin internet se trabaja con la última copia local; las ventas quedan en cola y se suben solas al volver la señal
  const [enLinea, setEnLinea] = useState(navigator.onLine);
  const [cola, setCola] = useState(pendientes().length);
  const [stockLocal, setStockLocal] = useState<Record<string, number>>({});
  const cache = useMemo(() => leerCache(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const usar = <T,>(t: { rows: T[]; loading: boolean }, k: string, reload: () => void) => ({ rows: t.rows.length || t.loading ? t.rows : ((cache[k] as T[]) ?? []), reload });
  const productosBase = usar<Producto>(tProductos, "productos", tProductos.reload);
  const productos = { ...productosBase, rows: productosBase.rows.map((p) => (stockLocal[p.id] ? { ...p, stock: round2(p.stock - stockLocal[p.id]) } : p)) };
  const clientes = usar<Cliente>(tClientes, "clientes", tClientes.reload);
  const cajas = usar<Caja>(tCajas, "cajas", tCajas.reload);
  const almacenes = usar<Almacen>(tAlmacenes, "almacenes", tAlmacenes.reload);
  const empresa = usar<Empresa>(tEmpresa, "empresa", tEmpresa.reload);
  useEffect(() => {
    if (tProductos.rows.length && tCajas.rows.length) guardarCache({ productos: tProductos.rows, clientes: tClientes.rows, cajas: tCajas.rows, almacenes: tAlmacenes.rows, empresa: tEmpresa.rows });
  }, [tProductos.rows, tClientes.rows, tCajas.rows, tAlmacenes.rows, tEmpresa.rows]);
  const subir = async () => {
    const r = await sincronizar();
    setCola(pendientes().length);
    if (r.subidas) { toast(`${r.subidas} venta(s) sin conexión subidas al sistema`); setStockLocal({}); tProductos.reload(); tCajas.reload(); }
    if (r.errores.length) toast(`No se pudieron subir ${r.errores.length} venta(s): ${r.errores[0]}`, "error");
  };
  useEffect(() => {
    const on = () => { setEnLinea(true); subir(); };
    const off = () => setEnLinea(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    if (navigator.onLine && pendientes().length) subir();
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [escanear, setEscanear] = useState(false);

  const [q, setQ] = useState("");
  const [cat, setCat] = useState("Todas");
  const [carrito, setCarrito] = useState<Item[]>([]);
  const [clienteId, setClienteId] = useState("");
  const [tipo, setTipo] = useState<Venta["tipo_comprobante"]>("BOLETA");
  const [metodo, setMetodo] = useState("Efectivo");
  const [recibido, setRecibido] = useState<number | "">("");
  const [almacenId, setAlmacenId] = useState("");
  const [busy, setBusy] = useState(false);
  const [ticket, setTicket] = useState<{ v: Venta; recibido: number; vuelto: number } | null>(null);
  const [montoInicial, setMontoInicial] = useState(100);
  const [cerrando, setCerrando] = useState(false);
  const [contado, setContado] = useState(0);

  const caja = cajas.rows.find((c) => c.estado === "ABIERTA" && c.usuario === yo) ?? null;
  const almacen = almacenes.rows.find((a) => a.id === almacenId) ?? almacenes.rows.find((a) => a.principal) ?? almacenes.rows[0];
  useEffect(() => { if (!almacenId && almacen) setAlmacenId(almacen.id); }, [almacen, almacenId]);

  const disponible = (pid: string) => {
    const p = productos.rows.find((x) => x.id === pid);
    if (!p) return 0;
    return almacen && almacenes.rows.length > 1 ? stockPorAlmacen(p, almacenes.rows)[almacen.id] ?? 0 : p.stock;
  };
  const categorias = useMemo(() => ["Todas", ...new Set(productos.rows.map((p) => p.categoria))], [productos.rows]);
  const lista = productos.rows.filter((p) => (cat === "Todas" || p.categoria === cat) && (!q || `${p.nombre} ${p.codigo} ${p.codigo_barras ?? ""}`.toLowerCase().includes(q.toLowerCase())));
  const total = round2(carrito.reduce((a, i) => a + i.importe, 0));
  const vuelto = metodo === "Efectivo" && recibido !== "" ? round2(Number(recibido) - total) : 0;
  const cliente = clientes.rows.find((c) => c.id === clienteId);

  const agregar = (pid: string, delta = 1) => {
    const p = productos.rows.find((x) => x.id === pid);
    if (!p) return;
    setCarrito((c) => {
      const ya = c.find((i) => i.producto_id === pid);
      const cant = (ya?.cantidad ?? 0) + delta;
      if (cant > disponible(pid)) { toast(`Solo hay ${disponible(pid)} de "${p.nombre}" en ${almacen?.nombre ?? "almacén"}`, "error"); return c; }
      if (cant <= 0) return c.filter((i) => i.producto_id !== pid);
      const precio = precioPara(p, cant, cliente?.lista_precio);
      const it = { producto_id: p.id, codigo: p.codigo, nombre: p.nombre, cantidad: cant, precio, importe: round2(cant * precio) };
      return ya ? c.map((i) => (i.producto_id === pid ? it : i)) : [...c, it];
    });
  };

  const abrir = async () => {
    try { await abrirCaja(yo, montoInicial); toast("Caja abierta. ¡Buenas ventas!"); cajas.reload(); }
    catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
  };

  const cobrar = async () => {
    if (!caja) return;
    if (!carrito.length) return toast("Agrega productos al carrito", "error");
    if (tipo === "FACTURA" && cliente?.tipo_doc !== "RUC") return toast("Para factura elige un cliente con RUC", "error");
    if (metodo === "Efectivo" && recibido !== "" && Number(recibido) < total) return toast("El monto recibido es menor al total", "error");
    setBusy(true);
    const datos = {
      fecha: today(), tipo_comprobante: tipo, cliente_id: cliente?.id ?? null, cliente_nombre: cliente?.razon_social ?? "Clientes varios", cliente_doc: cliente?.num_doc ?? "-",
      metodo_pago: metodo, items: carrito, condicion: "CONTADO" as const, vencimiento: null,
    };
    const rec = metodo === "Efectivo" && recibido !== "" ? Number(recibido) : total;
    const sinSenal = () => {
      const p = encolar({ cajaId: caja.id, almacenId: almacen?.id ?? null, principal: !!almacen?.principal, efectivo: metodo === "Efectivo", datos });
      setCola(pendientes().length);
      setStockLocal((s) => { const n = { ...s }; for (const it of carrito) n[it.producto_id] = (n[it.producto_id] ?? 0) + it.cantidad; return n; });
      const t = { subtotal: round2(total / 1.18), igv: round2(total - total / 1.18), total };
      setTicket({ v: { ...datos, ...t, id: p.idLocal, numero: "PENDIENTE", estado: "EMITIDA", created_at: p.creada } as Venta, recibido: rec, vuelto: round2(rec - total) });
      setCarrito([]); setRecibido(""); setClienteId(""); setTipo("BOLETA");
      toast("Sin internet: la venta se guardó en este equipo y se subirá sola al volver la conexión");
    };
    if (!navigator.onLine) { sinSenal(); setBusy(false); return; }
    try {
      const v = await registrarVenta(datos);
      // Si se vende desde un almacén secundario (tienda), se descuenta de su stock
      if (almacen && !almacen.principal) {
        const prods = await db.list("productos");
        for (const it of carrito) {
          const p = prods.find((x) => x.id === it.producto_id);
          if (p) await db.update("productos", p.id, { stock_almacenes: { ...(p.stock_almacenes ?? {}), [almacen.id]: round2((p.stock_almacenes?.[almacen.id] ?? 0) - it.cantidad) } });
        }
      }
      await sumarACaja(caja, v.total, metodo === "Efectivo");
      setTicket({ v, recibido: rec, vuelto: round2(rec - v.total) });
      setCarrito([]); setRecibido(""); setClienteId(""); setTipo("BOLETA");
      productos.reload(); cajas.reload();
    } catch (e) { if (esSinConexion(e)) sinSenal(); else toast(e instanceof Error ? e.message : "Error", "error"); }
    finally { setBusy(false); }
  };

  const cerrar = async () => {
    if (!caja) return;
    if (pendientes().length) return toast("Antes de cerrar la caja, conéctate a internet para subir las ventas pendientes", "error");
    const r = await cerrarCaja(caja, contado);
    toast(r.diferencia === 0 ? "Caja cerrada: cuadra exacto" : `Caja cerrada con ${r.diferencia > 0 ? "sobrante" : "faltante"} de ${fmtMoney(Math.abs(r.diferencia))}`, r.diferencia === 0 ? "ok" : "error");
    setCerrando(false); cajas.reload();
  };

  const emp = empresa.rows[0];
  const misCajas = cajas.rows.filter((c) => c.estado === "CERRADA").slice(0, 8);

  if (!caja) return (
    <>
      <PageHeader title="Punto de venta" subtitle="Abre tu caja para empezar a vender en mostrador." />
      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <div className="card p-6">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/10"><Unlock className="h-6 w-6" /></div>
          <p className="text-lg font-semibold">Abrir caja</p>
          <p className="mb-4 text-sm text-slate-500">Cuenta el sencillo con el que empiezas el turno.</p>
          <Field label="Monto inicial en efectivo (S/)"><input className="input text-lg" type="number" step="0.1" min={0} value={montoInicial} onChange={(e) => setMontoInicial(Number(e.target.value))} /></Field>
          <button className="btn-primary mt-4 w-full justify-center py-2.5" onClick={abrir}>Abrir caja</button>
        </div>
        <div className="card overflow-hidden">
          <p className="border-b border-slate-200 p-4 text-sm font-semibold dark:border-slate-800">Últimos cierres de caja</p>
          {/* En celular: una tarjeta por cierre, sin deslizar hacia los costados */}
          <div className="divide-y divide-slate-100 sm:hidden dark:divide-slate-800">
            {misCajas.map((c: Caja) => (
              <div key={c.id} className="space-y-2 p-4 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <div><p className="font-semibold">{fmtDate(c.apertura.slice(0, 10))}</p><p className="text-xs text-slate-500">{new Date(c.apertura).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" })} – {c.cierre ? new Date(c.cierre).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" }) : "abierta"} · {c.usuario}</p></div>
                  <Badge tone={!c.diferencia ? "green" : "red"}>{!c.diferencia ? "Cuadró" : `${(c.diferencia ?? 0) > 0 ? "Sobró" : "Faltó"} ${fmtMoney(Math.abs(c.diferencia ?? 0))}`}</Badge>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800/50">
                  <span className="text-slate-500">Monto inicial</span><span className="text-right tabular-nums">{fmtMoney(c.monto_inicial)}</span>
                  <span className="text-slate-500">Ventas en efectivo</span><span className="text-right tabular-nums">{fmtMoney(c.ventas)}</span>
                  <span className="text-slate-500">Yape, tarjeta y otros</span><span className="text-right tabular-nums">{fmtMoney(c.otros_medios)}</span>
                  <span className="text-slate-500">Efectivo esperado</span><span className="text-right tabular-nums">{fmtMoney(c.esperado ?? 0)}</span>
                  <span className="font-semibold">Efectivo contado</span><span className="text-right font-semibold tabular-nums">{fmtMoney(c.contado ?? 0)}</span>
                </div>
              </div>
            ))}
            {!misCajas.length && <p className="p-6 text-center text-sm text-slate-500">Aún no hay cierres</p>}
          </div>
          <div className="hidden overflow-x-auto sm:block">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500 dark:bg-slate-800/50"><tr><th className="px-4 py-2">Fecha</th><th>Cajero</th><th className="text-right">Inicial</th><th className="text-right">Efectivo</th><th className="text-right">Otros medios</th><th className="text-right">Esperado</th><th className="text-right">Contado</th><th className="px-4 text-right">Diferencia</th></tr></thead>
            <tbody>{misCajas.map((c: Caja) => (
              <tr key={c.id} className="border-t border-slate-100 dark:border-slate-800"><td className="px-4 py-2">{fmtDate(c.apertura.slice(0, 10))}</td><td className="text-slate-500">{c.usuario}</td><td className="text-right tabular-nums">{fmtMoney(c.monto_inicial)}</td><td className="text-right tabular-nums">{fmtMoney(c.ventas)}</td><td className="text-right tabular-nums">{fmtMoney(c.otros_medios)}</td><td className="text-right tabular-nums">{fmtMoney(c.esperado ?? 0)}</td><td className="text-right tabular-nums">{fmtMoney(c.contado ?? 0)}</td>
                <td className="px-4 text-right"><Badge tone={!c.diferencia ? "green" : "red"}>{fmtMoney(c.diferencia ?? 0)}</Badge></td></tr>))}
              {!misCajas.length && <tr><td colSpan={8} className="p-6 text-center text-slate-500">Aún no hay cierres</td></tr>}</tbody>
          </table>
          </div>
        </div>
      </div>
    </>
  );

  return (
    <>
      <PageHeader title="Punto de venta" subtitle={`Caja abierta desde las ${new Date(caja.apertura).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" })} · ${user?.nombre ?? yo}`}
        actions={<div className="flex gap-2">
          {almacenes.rows.length > 1 && <select className="input w-auto" value={almacenId} onChange={(e) => { setAlmacenId(e.target.value); setCarrito([]); }}>{almacenes.rows.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}</select>}
          <button className="btn-outline" onClick={() => { setContado(round2(caja.monto_inicial + caja.ventas)); setCerrando(true); }}><Lock className="h-4 w-4" /> Cerrar caja</button>
        </div>} />
      {(!enLinea || cola > 0) && (
        <div className={cn("mb-4 flex flex-wrap items-center gap-3 rounded-lg px-4 py-3 text-sm", enLinea ? "bg-blue-50 text-blue-900 dark:bg-blue-500/10 dark:text-blue-100" : "bg-amber-50 text-amber-900 dark:bg-amber-500/10 dark:text-amber-100")}>
          <CloudOff className="h-4 w-4" />
          <span className="flex-1">{enLinea ? `${cola} venta(s) hechas sin internet esperan subir al sistema.` : `Sin internet: puedes seguir vendiendo. ${cola ? `${cola} venta(s) se subirán solas` : "Las ventas se subirán solas"} cuando vuelva la conexión.`}</span>
          {enLinea && cola > 0 && <button className="btn-outline py-1 text-xs" onClick={subir}><RefreshCw className="h-3.5 w-3.5" /> Subir ahora</button>}
        </div>
      )}
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <StatCard label="Efectivo en caja" value={fmtMoney(caja.monto_inicial + caja.ventas)} icon={<Banknote className="h-4 w-4" />} hint={`Inicial ${fmtMoney(caja.monto_inicial)}`} />
        <StatCard label="Ventas en efectivo" value={fmtMoney(caja.ventas)} icon={<Wallet className="h-4 w-4" />} tone="green" />
        <StatCard label="Yape, tarjeta y otros" value={fmtMoney(caja.otros_medios)} icon={<ShoppingBag className="h-4 w-4" />} tone="amber" />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_400px]">
        <div className="card min-w-0 p-4">
          <div className="mb-3 flex flex-wrap gap-2">
            <div className="relative min-w-0 flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input autoFocus className="input pl-9" placeholder="Buscar producto o código..." value={q} onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key !== "Enter") return; const p = buscarPorCodigo(productos.rows, q) ?? (lista.length === 1 ? lista[0] : undefined); if (p) { agregar(p.id); setQ(""); } }} /></div>
            <button className="btn-outline" onClick={() => setEscanear(true)} title="Escanear con la cámara"><ScanLine className="h-4 w-4" /> Escanear</button>
          </div>
          <div className="mb-3 flex flex-wrap gap-1.5">{categorias.map((c) => <button key={c} onClick={() => setCat(c)} className={cn("rounded-full px-3 py-1 text-xs", cat === c ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300")}>{c}</button>)}</div>
          <div className="grid max-h-[60vh] grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3 xl:grid-cols-4">
            {lista.map((p) => {
              const d = disponible(p.id);
              return (
                <button key={p.id} disabled={d <= 0} onClick={() => agregar(p.id)}
                  className="flex flex-col rounded-lg border border-slate-200 p-3 text-left transition hover:border-brand-400 hover:bg-brand-50/50 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-brand-500/5">
                  <span className="line-clamp-2 text-sm font-medium leading-tight">{p.nombre}</span>
                  <span className="mt-auto pt-2 text-base font-semibold text-brand-700 dark:text-brand-300">{fmtMoney(p.precio_venta)}</span>
                  <span className={cn("text-[11px]", d <= p.stock_minimo ? "text-amber-600" : "text-slate-400")}>Stock {d} {p.unidad}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="card flex min-w-0 flex-col p-4">
          <p className="mb-2 font-semibold">Venta actual</p>
          <div className="max-h-[32vh] flex-1 space-y-1.5 overflow-y-auto">
            {carrito.map((i) => (
              <div key={i.producto_id} className="flex items-center gap-2 rounded-lg bg-slate-50 p-2 text-sm dark:bg-slate-800/50">
                <div className="min-w-0 flex-1"><p className="truncate font-medium">{i.nombre}</p><p className="text-xs text-slate-500">{fmtMoney(i.precio)} c/u</p></div>
                <button className="btn-ghost p-1" onClick={() => agregar(i.producto_id, -1)} aria-label="Quitar uno"><Minus className="h-3.5 w-3.5" /></button>
                <span className="w-6 text-center tabular-nums">{i.cantidad}</span>
                <button className="btn-ghost p-1" onClick={() => agregar(i.producto_id, 1)} aria-label="Agregar uno"><Plus className="h-3.5 w-3.5" /></button>
                <span className="w-20 text-right font-medium tabular-nums">{fmtMoney(i.importe)}</span>
                <button className="btn-ghost p-1 text-red-500" onClick={() => agregar(i.producto_id, -i.cantidad)} aria-label="Eliminar"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            ))}
            {!carrito.length && <p className="py-8 text-center text-sm text-slate-400">Toca un producto para agregarlo</p>}
          </div>
          <div className="mt-3 space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
            <div className="grid grid-cols-2 gap-2">
              <Field label="Cliente">
                <select className="input" value={clienteId} onChange={(e) => { setClienteId(e.target.value); const c = clientes.rows.find((x) => x.id === e.target.value); setTipo(c?.tipo_doc === "RUC" ? "FACTURA" : "BOLETA"); }}>
                  <option value="">Clientes varios</option>{clientes.rows.map((c) => <option key={c.id} value={c.id}>{c.razon_social}</option>)}
                </select>
              </Field>
              <Field label="Comprobante"><select className="input" value={tipo} onChange={(e) => setTipo(e.target.value as Venta["tipo_comprobante"])}><option value="BOLETA">Boleta</option><option value="FACTURA">Factura</option><option value="NOTA DE VENTA">Nota de venta</option></select></Field>
            </div>
            <div className="flex flex-wrap gap-1.5">{METODOS.map((m) => <button key={m} onClick={() => setMetodo(m)} className={cn("rounded-lg border px-3 py-1.5 text-xs", metodo === m ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 dark:border-slate-700")}>{m}</button>)}</div>
            {metodo === "Efectivo" && (
              <div className="grid grid-cols-2 items-end gap-2">
                <Field label="Recibido (S/)"><input className="input" type="number" step="0.1" value={recibido} onChange={(e) => setRecibido(e.target.value === "" ? "" : Number(e.target.value))} placeholder={total.toFixed(2)} /></Field>
                <div className="pb-2 text-right text-sm">Vuelto: <span className={cn("text-lg font-semibold tabular-nums", vuelto < 0 ? "text-red-600" : "text-emerald-600")}>{fmtMoney(Math.max(0, vuelto))}</span></div>
                <div className="col-span-2 flex flex-wrap gap-1">{[10, 20, 50, 100, 200].filter((b) => b >= total).slice(0, 4).map((b) => <button key={b} className="btn-outline px-2 py-1 text-xs" onClick={() => setRecibido(b)}>S/ {b}</button>)}<button className="btn-outline px-2 py-1 text-xs" onClick={() => setRecibido(total)}>Exacto</button></div>
              </div>
            )}
            <div className="flex items-center justify-between text-xl font-bold"><span>Total</span><span className="tabular-nums">{fmtMoney(total)}</span></div>
            <button className="btn-primary w-full justify-center py-3 text-base" disabled={busy || !carrito.length} onClick={cobrar}>{busy ? "Registrando..." : `Cobrar ${fmtMoney(total)}`}</button>
          </div>
        </div>
      </div>

      <Modal open={!!ticket} onClose={() => setTicket(null)} title="Venta registrada"
        footer={<><button className="btn-outline" onClick={() => setTicket(null)}>Nueva venta</button><button className="btn-primary" onClick={imprimir}><Printer className="h-4 w-4" /> Imprimir ticket</button></>}>
        {ticket && (
          <div id="print-area" className="mx-auto max-w-[300px] font-mono text-xs leading-relaxed">
            <p className="text-center text-sm font-bold">{emp?.razon_social}</p>
            <p className="text-center">RUC {emp?.ruc}</p>
            <p className="text-center">{emp?.direccion}</p>
            <p className="my-2 border-y border-dashed border-slate-400 py-1 text-center font-bold">{ticket.v.tipo_comprobante} {ticket.v.numero === "PENDIENTE" ? "(número al sincronizar)" : ticket.v.numero}</p>
            <p>Fecha: {new Date().toLocaleString("es-PE")}</p>
            <p>Cliente: {ticket.v.cliente_nombre}{ticket.v.cliente_doc !== "-" ? ` (${ticket.v.cliente_doc})` : ""}</p>
            <div className="my-2 border-t border-dashed border-slate-400 pt-1">
              {ticket.v.items.map((i, k) => <div key={k}><p>{i.nombre}</p><p className="flex justify-between"><span>{i.cantidad} x {i.precio.toFixed(2)}</span><span>{i.importe.toFixed(2)}</span></p></div>)}
            </div>
            <div className="border-t border-dashed border-slate-400 pt-1">
              <p className="flex justify-between"><span>Op. gravada</span><span>{ticket.v.subtotal.toFixed(2)}</span></p>
              <p className="flex justify-between"><span>IGV 18%</span><span>{ticket.v.igv.toFixed(2)}</span></p>
              <p className="flex justify-between text-sm font-bold"><span>TOTAL S/</span><span>{ticket.v.total.toFixed(2)}</span></p>
              <p className="flex justify-between"><span>{ticket.v.metodo_pago}</span><span>{ticket.recibido.toFixed(2)}</span></p>
              {ticket.vuelto > 0 && <p className="flex justify-between"><span>Vuelto</span><span>{ticket.vuelto.toFixed(2)}</span></p>}
            </div>
            <p className="mt-3 text-center">¡Gracias por su compra!</p>
          </div>
        )}
      </Modal>

      <Escaner open={escanear} onClose={() => setEscanear(false)} continuo onCodigo={(c) => { const p = buscarPorCodigo(productos.rows, c); if (p) agregar(p.id); else toast(`Código ${c} no registrado`, "error"); }} />

      <Modal open={cerrando} onClose={() => setCerrando(false)} title="Cerrar caja"
        footer={<><button className="btn-outline" onClick={() => setCerrando(false)}>Cancelar</button><button className="btn-primary" onClick={cerrar}>Cerrar caja</button></>}>
        <div className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
            <span className="text-slate-500">Monto inicial</span><span className="text-right tabular-nums">{fmtMoney(caja.monto_inicial)}</span>
            <span className="text-slate-500">Ventas en efectivo</span><span className="text-right tabular-nums">{fmtMoney(caja.ventas)}</span>
            <span className="font-semibold">Efectivo esperado</span><span className="text-right font-semibold tabular-nums">{fmtMoney(caja.monto_inicial + caja.ventas)}</span>
            <span className="text-slate-500">Yape, tarjeta y otros (no están en caja)</span><span className="text-right tabular-nums">{fmtMoney(caja.otros_medios)}</span>
          </div>
          <Field label="Efectivo contado (S/)"><input className="input text-lg" type="number" step="0.1" value={contado} onChange={(e) => setContado(Number(e.target.value))} /></Field>
          {(() => { const d = round2(contado - caja.monto_inicial - caja.ventas); return <p className={cn("font-medium", d === 0 ? "text-emerald-600" : "text-red-600")}>{d === 0 ? "Cuadra exacto" : d > 0 ? `Sobrante de ${fmtMoney(d)}` : `Faltante de ${fmtMoney(-d)}`}</p>; })()}
        </div>
      </Modal>
    </>
  );
}
