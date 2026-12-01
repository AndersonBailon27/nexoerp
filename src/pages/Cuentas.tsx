import { useEffect, useMemo, useState } from "react";
import { MessageCircle, AlertTriangle, ArrowDownLeft, ArrowUpRight, CalendarClock, HandCoins } from "lucide-react";
import { DataTable } from "../components/DataTable";
import { Badge, Field, Modal, PageHeader, StatCard, useUI } from "../components/ui";
import { useTable } from "../lib/hooks";
import { aplicaRetencion, registrarCobro, registrarPagoProveedor, saldoDe } from "../lib/ops";
import * as db from "../lib/db";
import type { Compra, Venta } from "../lib/types";
import { fmtDate, fmtMoney, round2, today, waLink } from "../lib/utils";

/** Mensaje amable de cobranza para WhatsApp. */
function recordatorio(v: Venta, empresa?: string) {
  const vencido = (v.vencimiento ?? "") < today();
  return `Hola ${v.cliente_nombre}, le saluda ${empresa ?? "nuestra empresa"}. Le recordamos que ${v.tipo_comprobante.toLowerCase()} ${v.numero} tiene un saldo pendiente de ${fmtMoney(saldoDe(v), v.moneda ?? "PEN")}${v.vencimiento ? `, ${vencido ? "vencido desde" : "con vencimiento el"} ${fmtDate(v.vencimiento)}` : ""}. Si ya realizó el pago, por favor envíenos la constancia. ¡Muchas gracias!`;
}

type Doc = Venta | Compra;
const diasPara = (venc?: string | null) => (venc ? Math.round((new Date(venc + "T12:00:00").getTime() - new Date(today() + "T12:00:00").getTime()) / 86400000) : 0);

function Vence({ venc }: { venc?: string | null }) {
  if (!venc) return <span className="text-slate-400">—</span>;
  const d = diasPara(venc);
  return (
    <span className="inline-flex items-center gap-2">
      {fmtDate(venc)}
      {d < 0 ? <Badge tone="red">Vencido hace {-d} d</Badge> : d <= 7 ? <Badge tone="amber">Vence en {d} d</Badge> : <Badge>En {d} d</Badge>}
    </span>
  );
}

/** Modal para registrar un cobro (venta) o un pago a proveedor (compra). */
export function CobroModal({ doc, kind, onClose, onDone }: { doc: Doc | null; kind: "venta" | "compra"; onClose: () => void; onDone: () => void }) {
  const { toast } = useUI();
  const [monto, setMonto] = useState(0);
  const [metodo, setMetodo] = useState("Transferencia");
  const [fecha, setFecha] = useState(today());
  const [busy, setBusy] = useState(false);
  const [esDet, setEsDet] = useState(false);
  const [constancia, setConstancia] = useState("");
  const [retener, setRetener] = useState(false);
  const [puedeRetener, setPuedeRetener] = useState(false);
  const compra = kind === "compra" ? (doc as Compra | null) : null;
  const detPend = compra?.detraccion && !compra.detraccion_pagada ? compra.detraccion : 0;
  useEffect(() => {
    if (!doc) return;
    setFecha(today()); setEsDet(false); setConstancia("");
    setMonto(round2(saldoDe(doc) - detPend));
    setRetener(false); setPuedeRetener(false);
    if (kind === "compra") (async () => {
      const [emp, provs] = await Promise.all([db.list("empresa"), db.list("proveedores")]);
      const p = provs.find((x) => x.id === (doc as Compra).proveedor_id);
      const aplica = aplicaRetencion(doc as Compra, emp[0]?.agente_retencion, p?.buen_contribuyente);
      setPuedeRetener(aplica); setRetener(aplica);
    })();
  }, [doc]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!doc) return null;
  const saldo = saldoDe(doc);
  const tercero = kind === "venta" ? (doc as Venta).cliente_nombre : (doc as Compra).proveedor_nombre;
  const save = async () => {
    setBusy(true);
    try {
      if (kind === "venta") await registrarCobro(doc as Venta, Number(monto), metodo, fecha);
      else await registrarPagoProveedor(doc as Compra, Number(monto), esDet ? "Depósito Banco de la Nación" : metodo, fecha, esDet, constancia.trim(), retener && !esDet);
      toast(kind === "venta" ? "Cobro registrado" : "Pago registrado");
      onDone();
    } catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
    finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`${kind === "venta" ? "Registrar cobro" : "Registrar pago"} · ${doc.numero}`}
      footer={<><button className="btn-outline" onClick={onClose}>Cancelar</button><button className="btn-primary" onClick={save} disabled={busy}>{busy ? "Guardando..." : "Guardar"}</button></>}>
      <div className="mb-4 grid grid-cols-3 gap-3 rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800/50">
        <div><p className="text-xs text-slate-500">{kind === "venta" ? "Cliente" : "Proveedor"}</p><p className="font-medium">{tercero}</p></div>
        <div><p className="text-xs text-slate-500">Total</p><p className="font-medium">{fmtMoney(doc.total, doc.moneda ?? "PEN")}</p></div>
        <div><p className="text-xs text-slate-500">Saldo</p><p className="font-semibold text-amber-600">{fmtMoney(saldo, doc.moneda ?? "PEN")}</p></div>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={`Monto (${doc.moneda === "USD" ? "US$" : "S/"})`}><input className="input" type="number" step="0.01" min="0.01" max={saldo} value={monto} onChange={(e) => setMonto(Number(e.target.value))} /></Field>
        <Field label="Método"><select className="input" value={metodo} onChange={(e) => setMetodo(e.target.value)}>{["Transferencia", "Efectivo", "Yape", "Plin", "Cheque", "Depósito"].map((m) => <option key={m}>{m}</option>)}</select></Field>
        <Field label="Fecha"><input className="input" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></Field>
      </div>
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        {detPend > 0 ? <>
          <button className={`py-1 ${!esDet ? "btn-primary" : "btn-outline"}`} onClick={() => { setEsDet(false); setMonto(round2(saldo - detPend)); }}>Neto al proveedor {fmtMoney(round2(saldo - detPend))}</button>
          <button className={`py-1 ${esDet ? "btn-primary" : "btn-outline"}`} onClick={() => { setEsDet(true); setMonto(detPend); }}>Detracción al Banco de la Nación {fmtMoney(detPend)}</button>
        </> : <>
          <button className="btn-outline py-1" onClick={() => setMonto(saldo)}>Saldo total</button>
          <button className="btn-outline py-1" onClick={() => setMonto(round2(saldo / 2))}>50 %</button>
        </>}
      </div>
      {puedeRetener && !esDet && (
        <label className="mt-3 flex items-start gap-2 rounded-lg bg-blue-50 p-2.5 text-xs text-blue-900 dark:bg-blue-500/10 dark:text-blue-100">
          <input type="checkbox" className="mt-0.5" checked={retener} onChange={(e) => setRetener(e.target.checked)} />
          <span>Retener el 3 % del IGV ({fmtMoney(round2(Number(monto) * 0.03), doc.moneda ?? "PEN")}). Al proveedor se le paga {fmtMoney(round2(Number(monto) * 0.97), doc.moneda ?? "PEN")} y la retención se declara y paga a SUNAT (PDT 626).</span>
        </label>
      )}
      {detPend > 0 && (
        <p className="mt-3 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
          Esta compra tiene detracción de {fmtMoney(detPend)} ({compra?.detraccion_pct ?? "–"} %{compra?.detraccion_codigo ? `, código ${compra.detraccion_codigo}` : ""}).
          Deposítala en la cuenta del proveedor en el Banco de la Nación y paga el resto directamente al proveedor.
          {esDet && " Este pago se registrará como depósito de detracción."}
        </p>
      )}
      {esDet && <Field label="N.° de constancia de depósito (Banco de la Nación)" className="mt-3"><input className="input" placeholder="Ej. 41234567" value={constancia} onChange={(e) => setConstancia(e.target.value)} /></Field>}
    </Modal>
  );
}

export default function Cuentas() {
  const ventas = useTable("ventas");
  const compras = useTable("compras");
  const pagos = useTable("pagos");
  const clientes = useTable("clientes");
  const empresa = useTable("empresa");
  const [tab, setTab] = useState<"cobrar" | "pagar" | "historial">("cobrar");
  const [sel, setSel] = useState<{ doc: Doc; kind: "venta" | "compra" } | null>(null);
  const [soloPend, setSoloPend] = useState(true);

  const credVentas = useMemo(() => ventas.rows.filter((v) => v.condicion === "CREDITO" && v.estado === "EMITIDA" && (!soloPend || saldoDe(v) > 0)), [ventas.rows, soloPend]);
  const credCompras = useMemo(() => compras.rows.filter((c) => c.condicion === "CREDITO" && c.estado === "REGISTRADA" && (!soloPend || saldoDe(c) > 0)), [compras.rows, soloPend]);

  const porCobrar = ventas.rows.reduce((a, v) => a + saldoDe(v), 0);
  const vencidoCobrar = ventas.rows.filter((v) => saldoDe(v) > 0 && diasPara(v.vencimiento) < 0).reduce((a, v) => a + saldoDe(v), 0);
  const porPagar = compras.rows.reduce((a, c) => a + saldoDe(c), 0);
  const prox7 = compras.rows.filter((c) => saldoDe(c) > 0 && diasPara(c.vencimiento) <= 7).reduce((a, c) => a + saldoDe(c), 0);

  // Antigüedad de la deuda de clientes
  const aging = [
    { label: "Por vencer", f: (d: number) => d >= 0 },
    { label: "1–30 días", f: (d: number) => d < 0 && d >= -30 },
    { label: "31–60 días", f: (d: number) => d < -30 && d >= -60 },
    { label: "Más de 60", f: (d: number) => d < -60 },
  ].map((b) => ({ ...b, monto: ventas.rows.filter((v) => saldoDe(v) > 0 && b.f(diasPara(v.vencimiento))).reduce((a, v) => a + saldoDe(v), 0) }));
  const maxAging = Math.max(1, ...aging.map((a) => a.monto));

  const reload = () => { ventas.reload(); compras.reload(); pagos.reload(); };

  return (
    <>
      <PageHeader title="Cuentas por cobrar y por pagar" subtitle="Ventas y compras al crédito, vencimientos y abonos." />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Por cobrar" value={fmtMoney(porCobrar)} icon={<ArrowDownLeft className="h-4 w-4" />} tone="green" hint={`${ventas.rows.filter((v) => saldoDe(v) > 0).length} documentos`} />
        <StatCard label="Cobranza vencida" value={fmtMoney(vencidoCobrar)} icon={<AlertTriangle className="h-4 w-4" />} tone={vencidoCobrar ? "red" : "green"} hint={porCobrar ? `${((vencidoCobrar / porCobrar) * 100).toFixed(0)} % de lo pendiente` : undefined} />
        <StatCard label="Por pagar a proveedores" value={fmtMoney(porPagar)} icon={<ArrowUpRight className="h-4 w-4" />} />
        <StatCard label="Pagos en los próximos 7 días" value={fmtMoney(prox7)} icon={<CalendarClock className="h-4 w-4" />} tone="amber" />
      </div>

      <div className="card mb-6 p-5">
        <h3 className="font-semibold">Antigüedad de la cobranza</h3>
        <p className="mb-4 text-xs text-slate-500">Saldo pendiente de clientes según días de atraso</p>
        <div className="space-y-2.5">
          {aging.map((a, i) => (
            <div key={a.label} className="grid grid-cols-[100px_1fr_110px] items-center gap-3 text-sm">
              <span className="text-slate-500">{a.label}</span>
              <div className="h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div className="h-full rounded-full" style={{ width: `${(a.monto / maxAging) * 100}%`, background: ["#14b8a6", "#f59e0b", "#f97316", "#ef4444"][i] }} />
              </div>
              <span className="text-right font-medium tabular-nums">{fmtMoney(a.monto)}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {([["cobrar", "Por cobrar"], ["pagar", "Por pagar"], ["historial", "Historial de abonos"]] as const).map(([k, l]) => (
          <button key={k} className={tab === k ? "btn-primary" : "btn-outline"} onClick={() => setTab(k)}>{l}</button>
        ))}
        {tab !== "historial" && (
          <label className="ml-auto flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <input type="checkbox" checked={soloPend} onChange={(e) => setSoloPend(e.target.checked)} className="h-4 w-4 rounded" /> Solo con saldo
          </label>
        )}
      </div>

      {tab === "cobrar" && (
        <DataTable rows={credVentas} loading={ventas.loading} exportName="cuentas-por-cobrar"
          columns={[
            { key: "numero", label: "Documento", className: "font-medium tabular-nums" },
            { key: "cliente_nombre", label: "Cliente" },
            { key: "fecha", label: "Emisión", render: (r) => fmtDate(r.fecha) },
            { key: "vencimiento", label: "Vencimiento", value: (r) => r.vencimiento ?? "", render: (r) => <Vence venc={r.vencimiento} /> },
            { key: "total", label: "Total", align: "right", render: (r) => fmtMoney(r.total) },
            { key: "saldo", label: "Saldo", align: "right", value: (r) => saldoDe(r), render: (r) => <span className={`font-semibold ${saldoDe(r) > 0 ? "text-amber-600" : "text-emerald-600"}`}>{fmtMoney(saldoDe(r))}</span> },
          ]}
          actions={(r) => saldoDe(r) > 0 ? <>
            <a className="btn-ghost p-1.5 text-emerald-600" title="Recordar el pago por WhatsApp" target="_blank" rel="noreferrer"
              href={waLink(clientes.rows.find((c) => c.id === r.cliente_id)?.telefono, recordatorio(r, empresa.rows[0]?.razon_social))}><MessageCircle className="h-4 w-4" /></a>
            <button className="btn-outline py-1 text-xs" onClick={() => setSel({ doc: r, kind: "venta" })}><HandCoins className="h-3.5 w-3.5" /> Cobrar</button>
          </> : null} />
      )}
      {tab === "pagar" && (
        <DataTable rows={credCompras} loading={compras.loading} exportName="cuentas-por-pagar"
          columns={[
            { key: "numero", label: "Orden", className: "font-medium tabular-nums" },
            { key: "documento", label: "Factura proveedor", className: "tabular-nums text-slate-500" },
            { key: "proveedor_nombre", label: "Proveedor" },
            { key: "vencimiento", label: "Vencimiento", value: (r) => r.vencimiento ?? "", render: (r) => <Vence venc={r.vencimiento} /> },
            { key: "total", label: "Total", align: "right", render: (r) => fmtMoney(r.total) },
            { key: "saldo", label: "Saldo", align: "right", value: (r) => saldoDe(r), render: (r) => <span className={`font-semibold ${saldoDe(r) > 0 ? "text-amber-600" : "text-emerald-600"}`}>{fmtMoney(saldoDe(r))}</span> },
          ]}
          actions={(r) => saldoDe(r) > 0 ? <button className="btn-outline py-1 text-xs" onClick={() => setSel({ doc: r, kind: "compra" })}><HandCoins className="h-3.5 w-3.5" /> Pagar</button> : null} />
      )}
      {tab === "historial" && (
        <DataTable rows={pagos.rows} loading={pagos.loading} exportName="abonos"
          columns={[
            { key: "fecha", label: "Fecha", render: (r) => fmtDate(r.fecha) },
            { key: "tipo", label: "Tipo", render: (r) => <Badge tone={r.tipo === "COBRO" ? "green" : "blue"}>{r.tipo === "COBRO" ? "Cobro" : "Pago"}</Badge> },
            { key: "documento_numero", label: "Documento", className: "tabular-nums" },
            { key: "tercero", label: "Cliente / proveedor" },
            { key: "metodo", label: "Método", className: "text-slate-500" },
            { key: "monto", label: "Monto", align: "right", render: (r) => <span className={r.tipo === "COBRO" ? "text-emerald-600" : "text-red-600"}>{fmtMoney(r.monto)}</span> },
          ]} />
      )}

      <CobroModal doc={sel?.doc ?? null} kind={sel?.kind ?? "venta"} onClose={() => setSel(null)} onDone={() => { setSel(null); reload(); }} />
    </>
  );
}
