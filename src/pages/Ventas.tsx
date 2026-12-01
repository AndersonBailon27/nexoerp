import { useSoloLectura } from "../lib/auth";
import { imprimir } from "../lib/imprimir";
import { useEffect, useMemo, useState } from "react";
import { Ban, Eye, HandCoins, Mail, MessageCircle, Plus, Printer, Receipt, RotateCcw, Search, Send, TrendingUp, Users } from "lucide-react";
import { DataTable } from "../components/DataTable";
import { ItemsEditor } from "../components/ItemsEditor";
import { Comprobante } from "../components/Comprobante";
import { Badge, Field, Modal, PageHeader, StatCard, useUI } from "../components/ui";
import * as db from "../lib/db";
import { useTable } from "../lib/hooks";
import { anularVenta, registrarNotaCreditoVenta, registrarVenta, saldoDe } from "../lib/ops";
import { anularElectronico, consultarDocumento, emitirElectronico, estadoIntegraciones, tipoCambioSunat } from "../lib/sunat";
import { CobroModal } from "./Cuentas";
import type { Cliente, Item, Moneda, Venta } from "../lib/types";
import { cn, enSoles, fmtDate, fmtMoney, round2, today, waLink } from "../lib/utils";

const TONO_SUNAT: Record<string, string> = { ACEPTADO: "green", OBSERVADO: "amber", RECHAZADO: "red", ERROR: "red", "NO ENVIADO": "gray" };

/** Texto para enviar el comprobante por WhatsApp o correo. */
export function mensajeComprobante(v: Venta, empresa?: string) {
  const m = v.moneda ?? "PEN";
  return [
    `Hola${v.cliente_nombre && v.cliente_nombre !== "Clientes varios" ? ` ${v.cliente_nombre}` : ""}, te enviamos tu ${v.tipo_comprobante.toLowerCase()} ${v.numero} de ${empresa ?? "nuestra empresa"}.`,
    `Fecha: ${fmtDate(v.fecha)} · Total: ${fmtMoney(Math.abs(v.total), m)}`,
    v.condicion === "CREDITO" && saldoDe(v) > 0 ? `Saldo pendiente: ${fmtMoney(saldoDe(v), m)} · vence el ${fmtDate(v.vencimiento ?? "")}` : "",
    v.sunat_enlace ? `Descárgalo aquí: ${v.sunat_enlace}` : "",
    "¡Gracias por tu preferencia!",
  ].filter(Boolean).join("\n");
}

export default function Ventas() {
  const lectura = useSoloLectura();
  const { rows, loading, reload } = useTable("ventas");
  const clientes = useTable("clientes");
  const productos = useTable("productos");
  const empresa = useTable("empresa");
  const { toast, confirm } = useUI();
  const [nueva, setNueva] = useState(false);
  const [ver, setVer] = useState<Venta | null>(null);
  const [filtro, setFiltro] = useState<"TODAS" | Venta["tipo_comprobante"]>("TODAS");
  const [integ, setInteg] = useState<{ consultas: boolean; facturacion: boolean; auto: boolean }>({ consultas: false, facturacion: false, auto: false });

  // Formulario de nueva venta
  const [tipo, setTipo] = useState<Venta["tipo_comprobante"]>("BOLETA");
  const [clienteId, setClienteId] = useState("");
  const [fecha, setFecha] = useState(today());
  const [pago, setPago] = useState("Efectivo");
  const [condicion, setCondicion] = useState<"CONTADO" | "CREDITO">("CONTADO");
  const [dias, setDias] = useState(30);
  const [moneda, setMoneda] = useState<Moneda>("PEN");
  const [tc, setTc] = useState<number>(0);
  const [cobrar, setCobrar] = useState<Venta | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [saving, setSaving] = useState(false);
  const [docNuevo, setDocNuevo] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [enviando, setEnviando] = useState<string | null>(null);

  // Nota de crédito (devolución)
  const [nc, setNc] = useState<Venta | null>(null);
  const [ncItems, setNcItems] = useState<Item[]>([]);
  const [ncMotivo, setNcMotivo] = useState("Devolución de mercadería");
  const [ncStock, setNcStock] = useState(true);
  const [ncMetodo, setNcMetodo] = useState("Efectivo");

  useEffect(() => { if (nueva) { productos.reload(); clientes.reload(); } }, [nueva]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    estadoIntegraciones().then(async (e) => {
      const cfg = (await db.list("config_privada").catch(() => []))[0];
      setInteg({ ...e, auto: !!cfg?.envio_automatico });
    }).catch(() => { /* modo demo o sin configurar */ });
  }, []);

  const cli = clientes.rows.find((c) => c.id === clienteId);
  const clientesFiltrados = clientes.rows.filter((c) => (tipo === "FACTURA" ? c.tipo_doc === "RUC" : true));
  const mes = today().slice(0, 7);
  const emitidas = rows.filter((v) => v.estado === "EMITIDA");
  const delMes = emitidas.filter((v) => v.fecha.startsWith(mes));
  const totalMes = delMes.reduce((a, v) => a + enSoles(v.total, v), 0);
  const conVenta = delMes.filter((v) => v.tipo_comprobante !== "NOTA DE CREDITO");
  const lista = useMemo(() => (filtro === "TODAS" ? rows : rows.filter((v) => v.tipo_comprobante === filtro)), [rows, filtro]);
  const emp = empresa.rows[0];

  const reset = () => { setTipo("BOLETA"); setClienteId(""); setFecha(today()); setPago("Efectivo"); setItems([]); setCondicion("CONTADO"); setDias(30); setMoneda("PEN"); setTc(0); setDocNuevo(""); };

  const cambiarMoneda = async (m: Moneda) => {
    setMoneda(m);
    if (m === "USD" && !tc) {
      try { const r = await tipoCambioSunat(fecha); setTc(r.venta); toast(`Tipo de cambio SUNAT del ${fmtDate(r.fecha)}: ${r.venta}`); }
      catch { toast("Escribe el tipo de cambio del día (no se pudo consultar automáticamente)", "error"); }
    }
  };

  /** Crea el cliente con los datos de SUNAT/RENIEC solo escribiendo su RUC o DNI. */
  const buscarCliente = async () => {
    const n = docNuevo.replace(/\D/g, "");
    const ya = clientes.rows.find((c) => c.num_doc === n);
    if (ya) { setClienteId(ya.id); if (ya.tipo_doc === "RUC") setTipo("FACTURA"); return toast(`Cliente ya registrado: ${ya.razon_social}`); }
    setBuscando(true);
    try {
      const d = await consultarDocumento(n);
      if (d.tipo === "RUC" && d.estado && d.estado !== "ACTIVO") toast(`Atención: el RUC figura como ${d.estado} / ${d.condicion} en SUNAT`, "error");
      const c = await db.insert("clientes", { tipo_doc: d.tipo, num_doc: d.numero, razon_social: d.nombre, direccion: d.direccion ?? "", email: "", telefono: "" } as Omit<Cliente, "id" | "created_at">);
      await clientes.reload(); setClienteId(c.id); if (d.tipo === "RUC") setTipo("FACTURA"); setDocNuevo("");
      toast(`Cliente agregado: ${d.nombre}`);
    } catch (e) { toast(e instanceof Error ? e.message : "No se pudo consultar", "error"); }
    finally { setBuscando(false); }
  };

  const enviarSunat = async (v: Venta, silencioso = false) => {
    setEnviando(v.id);
    try {
      const r = await emitirElectronico(v.id);
      if (!silencioso || r.sunat_estado !== "ACEPTADO") toast(`SUNAT: ${r.sunat_mensaje}`, r.sunat_estado === "ACEPTADO" ? "ok" : "error");
      await reload();
      setVer((x) => (x?.id === v.id ? { ...x, ...r } as Venta : x));
    } catch (e) { toast(e instanceof Error ? e.message : "No se pudo enviar", "error"); }
    finally { setEnviando(null); }
  };

  const guardar = async () => {
    if (!items.length) return toast("Agrega al menos un producto", "error");
    if (tipo === "FACTURA" && !cli) return toast("La factura requiere un cliente con RUC", "error");
    const total = enSoles(items.reduce((a, i) => a + i.importe, 0), { moneda, tipo_cambio: tc });
    if (tipo === "BOLETA" && !cli && total > 700) return toast("Boletas mayores a S/ 700 requieren identificar al cliente", "error");
    if (condicion === "CREDITO" && !cli) return toast("Las ventas al crédito requieren un cliente identificado", "error");
    if (moneda === "USD" && !(tc > 0)) return toast("Escribe el tipo de cambio", "error");
    const venc = new Date(new Date(fecha + "T12:00:00").getTime() + dias * 86400000).toISOString().slice(0, 10);
    setSaving(true);
    try {
      const v = await registrarVenta({
        fecha, tipo_comprobante: tipo, cliente_id: cli?.id ?? null, cliente_nombre: cli?.razon_social ?? "Clientes varios",
        cliente_doc: cli?.num_doc ?? "-", metodo_pago: condicion === "CREDITO" ? "Crédito" : pago, items,
        condicion, vencimiento: condicion === "CREDITO" ? venc : null, moneda, tipo_cambio: moneda === "USD" ? tc : null,
      });
      toast(`Venta ${v.numero} registrada`);
      setNueva(false); reset(); reload(); setVer(v);
      if (integ.facturacion && integ.auto && v.tipo_comprobante !== "NOTA DE VENTA") enviarSunat(v, true);
    } catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
    finally { setSaving(false); }
  };

  const anular = async (v: Venta) => {
    const aceptado = v.sunat_estado === "ACEPTADO";
    if (!(await confirm(`¿Anular ${v.numero}? Se devolverá el stock y se registrará la salida de dinero.${aceptado ? " También se comunicará la baja a SUNAT." : ""}`))) return;
    try {
      if (aceptado) await anularElectronico(v.id, "ERROR EN LA EMISIÓN");
      await anularVenta(v); toast("Venta anulada"); reload(); setVer(null);
    } catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
  };

  const abrirNC = (v: Venta) => {
    const previas = rows.filter((x) => x.tipo_comprobante === "NOTA DE CREDITO" && x.referencia === v.numero && x.estado === "EMITIDA");
    setNcItems(v.items.map((i) => {
      const dev = previas.reduce((a, n) => a + (n.items.find((x) => x.producto_id === i.producto_id)?.cantidad ?? 0), 0);
      return { ...i, cantidad: Math.max(0, i.cantidad - dev), importe: round2(Math.max(0, i.cantidad - dev) * i.importe / i.cantidad) };
    }));
    setNcMotivo("Devolución de mercadería"); setNcStock(true); setNcMetodo(v.metodo_pago === "Crédito" ? "Efectivo" : v.metodo_pago); setNc(v); setVer(null);
  };
  const guardarNC = async () => {
    if (!nc) return;
    const sel = ncItems.filter((i) => i.cantidad > 0);
    try {
      const r = await registrarNotaCreditoVenta(nc, sel, ncMotivo, ncStock, ncMetodo);
      toast(`Nota de crédito ${r.numero} emitida`); setNc(null); reload(); setVer(r);
      if (integ.facturacion && integ.auto) enviarSunat(r, true);
    } catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
  };
  const ncTotal = round2(ncItems.reduce((a, i) => a + i.importe, 0));

  const telefono = (v: Venta) => clientes.rows.find((c) => c.id === v.cliente_id)?.telefono ?? "";
  const correo = (v: Venta) => clientes.rows.find((c) => c.id === v.cliente_id)?.email ?? "";

  return (
    <>
      <PageHeader title="Ventas" subtitle={lectura ? "Consulta de comprobantes emitidos (solo lectura para tu rol)." : "Emite boletas, facturas, notas de venta y notas de crédito."} actions={lectura ? <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"><Eye className="h-4 w-4" /> Solo consulta</span> : <button className="btn-primary" onClick={() => { reset(); setNueva(true); }}><Plus className="h-4 w-4" /> Nueva venta</button>} />
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <StatCard label="Ventas del mes (neto)" value={fmtMoney(totalMes)} icon={<TrendingUp className="h-4 w-4" />} tone="green" hint={`${conVenta.length} comprobantes`} />
        <StatCard label="Ticket promedio" value={fmtMoney(conVenta.length ? conVenta.reduce((a, v) => a + enSoles(v.total, v), 0) / conVenta.length : 0)} icon={<Receipt className="h-4 w-4" />} />
        <StatCard label="Clientes atendidos (mes)" value={String(new Set(conVenta.map((v) => v.cliente_nombre)).size)} icon={<Users className="h-4 w-4" />} tone="amber"
          hint={integ.facturacion ? "Facturación electrónica activa" : "Facturación electrónica: no configurada"} />
      </div>
      <DataTable rows={lista} loading={loading} exportName="ventas" onRowClick={setVer} searchPlaceholder="Buscar por número o cliente..."
        toolbar={
          <select className="input w-auto" value={filtro} onChange={(e) => setFiltro(e.target.value as typeof filtro)}>
            <option value="TODAS">Todos los comprobantes</option><option value="BOLETA">Boletas</option><option value="FACTURA">Facturas</option><option value="NOTA DE CREDITO">Notas de crédito</option><option value="NOTA DE VENTA">Notas de venta</option>
          </select>
        }
        columns={[
          { key: "numero", label: "Número", className: "font-medium tabular-nums" },
          { key: "fecha", label: "Fecha", render: (r) => fmtDate(r.fecha) },
          { key: "tipo_comprobante", label: "Tipo", render: (r) => <Badge tone={r.tipo_comprobante === "FACTURA" ? "blue" : r.tipo_comprobante === "NOTA DE CREDITO" ? "amber" : "gray"}>{r.tipo_comprobante}</Badge> },
          { key: "cliente_nombre", label: "Cliente" },
          { key: "total", label: "Total", align: "right", value: (r) => enSoles(r.total, r), render: (r) => <span className={cn("font-medium", r.total < 0 && "text-red-600")}>{fmtMoney(r.total, r.moneda ?? "PEN")}</span> },
          { key: "sunat_estado", label: "SUNAT", value: (r) => r.sunat_estado ?? "", render: (r) => r.tipo_comprobante === "NOTA DE VENTA" ? <span className="text-xs text-slate-400">—</span> : <Badge tone={TONO_SUNAT[r.sunat_estado ?? "NO ENVIADO"]}>{r.sunat_estado ?? "NO ENVIADO"}</Badge> },
          { key: "estado", label: "Estado", value: (r) => (r.estado === "ANULADA" ? "ANULADA" : saldoDe(r) > 0 ? "PENDIENTE" : "PAGADA"), render: (r) =>
            r.estado === "ANULADA" ? <Badge tone="red">ANULADA</Badge> : r.tipo_comprobante === "NOTA DE CREDITO" ? <span className="text-xs text-slate-500">a {r.referencia}</span> : saldoDe(r) > 0 ? <Badge tone="amber">Debe {fmtMoney(saldoDe(r), r.moneda ?? "PEN")}</Badge> : <Badge tone="green">PAGADA</Badge> },
        ]}
        actions={(r) => (
          <>
            {!lectura && saldoDe(r) > 0 && <button className="btn-ghost p-1.5 text-emerald-600" title="Registrar cobro" onClick={() => setCobrar(r)}><HandCoins className="h-4 w-4" /></button>}
            {!lectura && integ.facturacion && r.estado === "EMITIDA" && r.tipo_comprobante !== "NOTA DE VENTA" && r.sunat_estado !== "ACEPTADO" &&
              <button className="btn-ghost p-1.5 text-brand-600" title="Enviar a SUNAT" disabled={enviando === r.id} onClick={() => enviarSunat(r)}><Send className="h-4 w-4" /></button>}
            <button className="btn-ghost p-1.5" title="Ver" onClick={() => setVer(r)}><Eye className="h-4 w-4" /></button>
            {!lectura && r.estado === "EMITIDA" && (r.tipo_comprobante === "FACTURA" || r.tipo_comprobante === "BOLETA") && <button className="btn-ghost p-1.5 text-amber-600" title="Devolución / nota de crédito" onClick={() => abrirNC(r)}><RotateCcw className="h-4 w-4" /></button>}
            {!lectura && r.estado === "EMITIDA" && <button className="btn-ghost p-1.5 text-red-500" title="Anular" onClick={() => anular(r)}><Ban className="h-4 w-4" /></button>}
          </>
        )} />

      <Modal open={nueva} onClose={() => setNueva(false)} title="Nueva venta" size="xl"
        footer={<><button className="btn-outline" onClick={() => setNueva(false)}>Cancelar</button><button className="btn-primary" onClick={guardar} disabled={saving}>{saving ? "Registrando..." : "Emitir comprobante"}</button></>}>
        <div className="mb-4 grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <Field label="Comprobante">
            <select className="input" value={tipo} onChange={(e) => { setTipo(e.target.value as Venta["tipo_comprobante"]); if (e.target.value === "FACTURA" && cli?.tipo_doc !== "RUC") setClienteId(""); }}>
              <option>BOLETA</option><option>FACTURA</option><option>NOTA DE VENTA</option>
            </select>
          </Field>
          <Field label={tipo === "FACTURA" ? "Cliente (con RUC) *" : "Cliente"} className="sm:col-span-2">
            <select className="input" value={clienteId} onChange={(e) => setClienteId(e.target.value)}>
              <option value="">{tipo === "FACTURA" ? "Selecciona un cliente" : "Clientes varios"}</option>
              {clientesFiltrados.map((c) => <option key={c.id} value={c.id}>{c.razon_social} · {c.num_doc}{c.lista_precio === "MAYORISTA" ? " · mayorista" : ""}</option>)}
            </select>
          </Field>
          <Field label="¿Cliente nuevo? RUC o DNI" className="sm:col-span-2">
            <div className="flex gap-1.5">
              <input className="input" inputMode="numeric" maxLength={11} placeholder="20512345671" value={docNuevo} onChange={(e) => setDocNuevo(e.target.value.replace(/\D/g, ""))} onKeyDown={(e) => e.key === "Enter" && buscarCliente()} />
              <button className="btn-outline shrink-0" disabled={buscando || (docNuevo.length !== 8 && docNuevo.length !== 11)} onClick={buscarCliente} title="Buscar en SUNAT / RENIEC"><Search className="h-4 w-4" /></button>
            </div>
          </Field>
          <Field label="Fecha"><input className="input" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></Field>
          <Field label="Moneda">
            <select className="input" value={moneda} onChange={(e) => cambiarMoneda(e.target.value as Moneda)}><option value="PEN">Soles (S/)</option><option value="USD">Dólares (US$)</option></select>
          </Field>
          {moneda === "USD" && <Field label="Tipo de cambio"><input className="input" type="number" step="0.001" value={tc || ""} onChange={(e) => setTc(Number(e.target.value))} /></Field>}
          <Field label="Condición de pago">
            <select className="input" value={condicion} onChange={(e) => setCondicion(e.target.value as "CONTADO" | "CREDITO")}>
              <option value="CONTADO">Contado</option><option value="CREDITO">Crédito</option>
            </select>
          </Field>
          {condicion === "CONTADO" ? (
            <Field label="Método de pago">
              <select className="input" value={pago} onChange={(e) => setPago(e.target.value)}>
                {["Efectivo", "Yape", "Plin", "Transferencia", "Tarjeta"].map((m) => <option key={m}>{m}</option>)}
              </select>
            </Field>
          ) : (
            <Field label="Plazo (días)">
              <select className="input" value={dias} onChange={(e) => setDias(Number(e.target.value))}>
                {[7, 15, 30, 45, 60, 90].map((d) => <option key={d} value={d}>{d} días</option>)}
              </select>
            </Field>
          )}
        </div>
        {cli?.lista_precio === "MAYORISTA" && <p className="mb-2 text-xs text-emerald-700 dark:text-emerald-300">Cliente mayorista: se aplican los precios por mayor.</p>}
        <ItemsEditor productos={productos.rows} items={items} setItems={setItems} precio="precio_venta" checkStock conDescuento lista={cli?.lista_precio} moneda={moneda} />
      </Modal>

      <CobroModal doc={cobrar} kind="venta" onClose={() => setCobrar(null)} onDone={() => { setCobrar(null); reload(); }} />

      <Modal open={!!nc} onClose={() => setNc(null)} title={nc ? `Nota de crédito a ${nc.numero}` : ""} size="lg"
        footer={<><button className="btn-outline" onClick={() => setNc(null)}>Cancelar</button><button className="btn-primary" disabled={ncTotal <= 0} onClick={guardarNC}>Emitir nota de crédito por {fmtMoney(ncTotal, nc?.moneda ?? "PEN")}</button></>}>
        {nc && (
          <div className="space-y-4 text-sm">
            <p className="text-slate-500">Indica cuánto devuelve el cliente de cada producto. Pon 0 en lo que no se devuelve.</p>
            <table className="w-full">
              <thead className="text-left text-xs text-slate-500"><tr><th className="py-1">Producto</th><th className="text-right">Vendido</th><th className="w-28 text-right">Devuelve</th><th className="text-right">Importe</th></tr></thead>
              <tbody>{ncItems.map((i, k) => {
                const orig = nc.items.find((x) => x.producto_id === i.producto_id)!;
                return (
                  <tr key={k} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-1.5">{i.nombre}</td><td className="text-right tabular-nums">{orig.cantidad}</td>
                    <td className="pl-2"><input className="input text-right" type="number" min={0} max={orig.cantidad} value={i.cantidad}
                      onChange={(e) => { const c = Math.min(orig.cantidad, Math.max(0, Number(e.target.value))); setNcItems(ncItems.map((x, j) => (j === k ? { ...x, cantidad: c, importe: round2(c * orig.importe / orig.cantidad) } : x))); }} /></td>
                    <td className="text-right tabular-nums">{fmtMoney(i.importe, nc.moneda ?? "PEN")}</td>
                  </tr>);
              })}</tbody>
            </table>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Motivo" className="sm:col-span-2"><input className="input" value={ncMotivo} onChange={(e) => setNcMotivo(e.target.value)} /></Field>
              {saldoDe(nc) < ncTotal && <Field label="¿Cómo se devuelve el dinero?"><select className="input" value={ncMetodo} onChange={(e) => setNcMetodo(e.target.value)}>{["Efectivo", "Yape", "Plin", "Transferencia", "Tarjeta"].map((m) => <option key={m}>{m}</option>)}</select></Field>}
              <label className="flex items-center gap-2 self-end pb-2"><input type="checkbox" checked={ncStock} onChange={(e) => setNcStock(e.target.checked)} /> Los productos vuelven al stock</label>
            </div>
            {saldoDe(nc) > 0 && <p className="text-xs text-slate-500">La venta tiene un saldo de {fmtMoney(saldoDe(nc), nc.moneda ?? "PEN")}: primero se descuenta de esa deuda{ncTotal > saldoDe(nc) ? " y el resto se devuelve al cliente" : ""}.</p>}
          </div>
        )}
      </Modal>

      <Modal open={!!ver} onClose={() => setVer(null)} title={ver ? `Comprobante ${ver.numero}` : ""} size="lg"
        footer={ver && <>
          {!lectura && ver.estado === "EMITIDA" && ver.tipo_comprobante !== "NOTA DE CREDITO" && <button className="btn-outline text-red-600" onClick={() => anular(ver)}><Ban className="h-4 w-4" /> Anular</button>}
          {!lectura && ver.estado === "EMITIDA" && (ver.tipo_comprobante === "FACTURA" || ver.tipo_comprobante === "BOLETA") && <button className="btn-outline" onClick={() => abrirNC(ver)}><RotateCcw className="h-4 w-4" /> Devolución</button>}
          {!lectura && integ.facturacion && ver.tipo_comprobante !== "NOTA DE VENTA" && ver.sunat_estado !== "ACEPTADO" && ver.estado === "EMITIDA" && <button className="btn-outline" disabled={enviando === ver.id} onClick={() => enviarSunat(ver)}><Send className="h-4 w-4" /> {enviando === ver.id ? "Enviando..." : "Enviar a SUNAT"}</button>}
          <a className="btn-outline" href={waLink(telefono(ver), mensajeComprobante(ver, emp?.razon_social))} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4" /> WhatsApp</a>
          <a className="btn-outline" href={`mailto:${correo(ver)}?subject=${encodeURIComponent(`${ver.tipo_comprobante} ${ver.numero} · ${emp?.razon_social ?? ""}`)}&body=${encodeURIComponent(mensajeComprobante(ver, emp?.razon_social))}`}><Mail className="h-4 w-4" /> Correo</a>
          <button className="btn-primary" onClick={imprimir}><Printer className="h-4 w-4" /> Imprimir / PDF</button>
        </>}>
        {ver && <>
          {ver.sunat_estado && ver.sunat_estado !== "NO ENVIADO" && <p className={cn("mb-3 rounded-lg px-3 py-2 text-xs", ver.sunat_estado === "ACEPTADO" ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200" : "bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200")}>
            SUNAT: {ver.sunat_estado} · {ver.sunat_mensaje}{ver.sunat_enlace && <> · <a className="underline" href={ver.sunat_enlace} target="_blank" rel="noreferrer">PDF oficial</a></>}</p>}
          <Comprobante doc={ver} kind="venta" />
        </>}
      </Modal>
    </>
  );
}
