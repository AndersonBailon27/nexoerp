import { useEffect, useMemo, useState } from "react";
import { Ban, Eye, HandCoins, Plus, Printer } from "lucide-react";
import { DataTable } from "../components/DataTable";
import { ItemsEditor } from "../components/ItemsEditor";
import { Comprobante } from "../components/Comprobante";
import { Badge, Field, Modal, PageHeader, StatCard, useUI } from "../components/ui";
import { useTable } from "../lib/hooks";
import { anularVenta, registrarVenta, saldoDe } from "../lib/ops";
import { CobroModal } from "./Cuentas";
import type { Item, Venta } from "../lib/types";
import { fmtDate, fmtMoney, today } from "../lib/utils";
import { Receipt, TrendingUp, Users } from "lucide-react";

export default function Ventas() {
  const { rows, loading, reload } = useTable("ventas");
  const clientes = useTable("clientes");
  const productos = useTable("productos");
  const { toast, confirm } = useUI();
  const [nueva, setNueva] = useState(false);
  const [ver, setVer] = useState<Venta | null>(null);
  const [filtro, setFiltro] = useState<"TODAS" | Venta["tipo_comprobante"]>("TODAS");

  // Formulario de nueva venta
  const [tipo, setTipo] = useState<Venta["tipo_comprobante"]>("BOLETA");
  const [clienteId, setClienteId] = useState("");
  const [fecha, setFecha] = useState(today());
  const [pago, setPago] = useState("Efectivo");
  const [condicion, setCondicion] = useState<"CONTADO" | "CREDITO">("CONTADO");
  const [dias, setDias] = useState(30);
  const [cobrar, setCobrar] = useState<Venta | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (nueva) { productos.reload(); clientes.reload(); } }, [nueva]); // eslint-disable-line react-hooks/exhaustive-deps

  const clientesFiltrados = clientes.rows.filter((c) => (tipo === "FACTURA" ? c.tipo_doc === "RUC" : true));
  const mes = today().slice(0, 7);
  const emitidas = rows.filter((v) => v.estado === "EMITIDA");
  const delMes = emitidas.filter((v) => v.fecha.startsWith(mes));
  const totalMes = delMes.reduce((a, v) => a + v.total, 0);
  const lista = useMemo(() => (filtro === "TODAS" ? rows : rows.filter((v) => v.tipo_comprobante === filtro)), [rows, filtro]);

  const reset = () => { setTipo("BOLETA"); setClienteId(""); setFecha(today()); setPago("Efectivo"); setItems([]); setCondicion("CONTADO"); setDias(30); };

  const guardar = async () => {
    if (!items.length) return toast("Agrega al menos un producto", "error");
    const cli = clientes.rows.find((c) => c.id === clienteId);
    if (tipo === "FACTURA" && !cli) return toast("La factura requiere un cliente con RUC", "error");
    const total = items.reduce((a, i) => a + i.importe, 0);
    if (tipo === "BOLETA" && !cli && total > 700) return toast("Boletas mayores a S/ 700 requieren identificar al cliente", "error");
    if (condicion === "CREDITO" && !cli) return toast("Las ventas al crédito requieren un cliente identificado", "error");
    const venc = new Date(new Date(fecha + "T12:00:00").getTime() + dias * 86400000).toISOString().slice(0, 10);
    setSaving(true);
    try {
      const v = await registrarVenta({
        fecha, tipo_comprobante: tipo, cliente_id: cli?.id ?? null, cliente_nombre: cli?.razon_social ?? "Clientes varios",
        cliente_doc: cli?.num_doc ?? "-", metodo_pago: condicion === "CREDITO" ? "Crédito" : pago, items,
        condicion, vencimiento: condicion === "CREDITO" ? venc : null,
      });
      toast(`Venta ${v.numero} registrada`);
      setNueva(false); reset(); reload(); setVer(v);
    } catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
    finally { setSaving(false); }
  };

  const anular = async (v: Venta) => {
    if (!(await confirm(`¿Anular ${v.numero}? Se devolverá el stock y se registrará la salida de dinero.`))) return;
    try { await anularVenta(v); toast("Venta anulada"); reload(); setVer(null); }
    catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
  };

  return (
    <>
      <PageHeader title="Ventas" subtitle="Emite boletas, facturas y notas de venta." actions={<button className="btn-primary" onClick={() => { reset(); setNueva(true); }}><Plus className="h-4 w-4" /> Nueva venta</button>} />
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <StatCard label="Ventas del mes" value={fmtMoney(totalMes)} icon={<TrendingUp className="h-4 w-4" />} tone="green" hint={`${delMes.length} comprobantes`} />
        <StatCard label="Ticket promedio" value={fmtMoney(delMes.length ? totalMes / delMes.length : 0)} icon={<Receipt className="h-4 w-4" />} />
        <StatCard label="Clientes atendidos (mes)" value={String(new Set(delMes.map((v) => v.cliente_nombre)).size)} icon={<Users className="h-4 w-4" />} tone="amber" />
      </div>
      <DataTable rows={lista} loading={loading} exportName="ventas" onRowClick={setVer} searchPlaceholder="Buscar por número o cliente..."
        toolbar={
          <select className="input w-auto" value={filtro} onChange={(e) => setFiltro(e.target.value as typeof filtro)}>
            <option value="TODAS">Todos los comprobantes</option><option value="BOLETA">Boletas</option><option value="FACTURA">Facturas</option><option value="NOTA DE VENTA">Notas de venta</option>
          </select>
        }
        columns={[
          { key: "numero", label: "Número", className: "font-medium tabular-nums" },
          { key: "fecha", label: "Fecha", render: (r) => fmtDate(r.fecha) },
          { key: "tipo_comprobante", label: "Tipo", render: (r) => <Badge tone={r.tipo_comprobante === "FACTURA" ? "blue" : "gray"}>{r.tipo_comprobante}</Badge> },
          { key: "cliente_nombre", label: "Cliente" },
          { key: "metodo_pago", label: "Pago", className: "text-slate-500" },
          { key: "total", label: "Total", align: "right", render: (r) => <span className="font-medium">{fmtMoney(r.total)}</span> },
          { key: "estado", label: "Estado", value: (r) => (r.estado === "ANULADA" ? "ANULADA" : saldoDe(r) > 0 ? "PENDIENTE" : "PAGADA"), render: (r) =>
            r.estado === "ANULADA" ? <Badge tone="red">ANULADA</Badge> : saldoDe(r) > 0 ? <Badge tone="amber">Debe {fmtMoney(saldoDe(r))}</Badge> : <Badge tone="green">PAGADA</Badge> },
        ]}
        actions={(r) => (
          <>
            {saldoDe(r) > 0 && <button className="btn-ghost p-1.5 text-emerald-600" title="Registrar cobro" onClick={() => setCobrar(r)}><HandCoins className="h-4 w-4" /></button>}
            <button className="btn-ghost p-1.5" title="Ver" onClick={() => setVer(r)}><Eye className="h-4 w-4" /></button>
            {r.estado === "EMITIDA" && <button className="btn-ghost p-1.5 text-red-500" title="Anular" onClick={() => anular(r)}><Ban className="h-4 w-4" /></button>}
          </>
        )} />

      <Modal open={nueva} onClose={() => setNueva(false)} title="Nueva venta" size="xl"
        footer={<><button className="btn-outline" onClick={() => setNueva(false)}>Cancelar</button><button className="btn-primary" onClick={guardar} disabled={saving}>{saving ? "Registrando..." : "Emitir comprobante"}</button></>}>
        <div className="mb-4 grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <Field label="Comprobante">
            <select className="input" value={tipo} onChange={(e) => { setTipo(e.target.value as Venta["tipo_comprobante"]); setClienteId(""); }}>
              <option>BOLETA</option><option>FACTURA</option><option>NOTA DE VENTA</option>
            </select>
          </Field>
          <Field label={tipo === "FACTURA" ? "Cliente (con RUC) *" : "Cliente"} className="sm:col-span-2">
            <select className="input" value={clienteId} onChange={(e) => setClienteId(e.target.value)}>
              <option value="">{tipo === "FACTURA" ? "Selecciona un cliente" : "Clientes varios"}</option>
              {clientesFiltrados.map((c) => <option key={c.id} value={c.id}>{c.razon_social} · {c.num_doc}</option>)}
            </select>
          </Field>
          <Field label="Fecha"><input className="input" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></Field>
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
        <ItemsEditor productos={productos.rows} items={items} setItems={setItems} precio="precio_venta" checkStock />
      </Modal>

      <CobroModal doc={cobrar} kind="venta" onClose={() => setCobrar(null)} onDone={() => { setCobrar(null); reload(); }} />

      <Modal open={!!ver} onClose={() => setVer(null)} title={ver ? `Comprobante ${ver.numero}` : ""} size="lg"
        footer={ver && <>
          {ver.estado === "EMITIDA" && <button className="btn-outline text-red-600" onClick={() => anular(ver)}><Ban className="h-4 w-4" /> Anular</button>}
          <button className="btn-primary" onClick={() => window.print()}><Printer className="h-4 w-4" /> Imprimir / PDF</button>
        </>}>
        {ver && <Comprobante doc={ver} kind="venta" />}
      </Modal>
    </>
  );
}
