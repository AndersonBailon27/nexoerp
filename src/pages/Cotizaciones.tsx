import { imprimir } from "../lib/imprimir";
import { useEffect, useMemo, useState } from "react";
import { Check, Eye, FilePlus2, FileText, Pencil, Printer, Receipt, Send, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { DataTable } from "../components/DataTable";
import { ItemsEditor } from "../components/ItemsEditor";
import { Comprobante } from "../components/Comprobante";
import { Badge, Field, Modal, PageHeader, StatCard, useUI } from "../components/ui";
import * as db from "../lib/db";
import { useTable } from "../lib/hooks";
import { facturarCotizacion, guardarCotizacion } from "../lib/ops";
import type { Cotizacion, Item, Venta } from "../lib/types";
import { fmtDate, fmtMoney, today } from "../lib/utils";

const TONO: Record<Cotizacion["estado"], string> = { PENDIENTE: "amber", ACEPTADA: "blue", RECHAZADA: "red", FACTURADA: "green" };
const masDias = (f: string, d: number) => new Date(new Date(f + "T12:00:00").getTime() + d * 86400000).toISOString().slice(0, 10);

export default function Cotizaciones() {
  const { rows, loading, reload } = useTable("cotizaciones");
  const clientes = useTable("clientes");
  const productos = useTable("productos");
  const { toast, confirm } = useUI();
  const nav = useNavigate();

  const [edit, setEdit] = useState<Cotizacion | null | "nueva">(null);
  const [ver, setVer] = useState<Cotizacion | null>(null);
  const [facturar, setFacturar] = useState<Cotizacion | null>(null);
  const [clienteId, setClienteId] = useState("");
  const [fecha, setFecha] = useState(today());
  const [validez, setValidez] = useState(masDias(today(), 15));
  const [obs, setObs] = useState("Precios incluyen IGV. Entrega en 48 horas en Lima Metropolitana.");
  const [items, setItems] = useState<Item[]>([]);
  const [fTipo, setFTipo] = useState<Venta["tipo_comprobante"]>("FACTURA");
  const [fCond, setFCond] = useState<"CONTADO" | "CREDITO">("CONTADO");
  const [fMetodo, setFMetodo] = useState("Transferencia");
  const [fDias, setFDias] = useState(30);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (facturar) { setFTipo(facturar.cliente_doc.length === 11 ? "FACTURA" : "BOLETA"); setFCond("CONTADO"); } }, [facturar]);
  useEffect(() => { if (edit) { clientes.reload(); productos.reload(); } }, [edit]); // eslint-disable-line react-hooks/exhaustive-deps

  const abrir = (c?: Cotizacion) => {
    setEdit(c ?? "nueva");
    setClienteId(c?.cliente_id ?? ""); setFecha(c?.fecha ?? today()); setValidez(c?.validez ?? masDias(today(), 15));
    setObs(c?.observaciones ?? "Precios incluyen IGV. Entrega en 48 horas en Lima Metropolitana."); setItems(c?.items ?? []);
  };

  const guardar = async () => {
    const cli = clientes.rows.find((c) => c.id === clienteId);
    if (!cli) return toast("Selecciona un cliente", "error");
    if (!items.length) return toast("Agrega al menos un producto", "error");
    setBusy(true);
    try {
      await guardarCotizacion({ fecha, validez, cliente_id: cli.id, cliente_nombre: cli.razon_social, cliente_doc: cli.num_doc, items, observaciones: obs }, edit !== "nueva" && edit ? edit.id : undefined);
      toast("Cotización guardada"); setEdit(null); reload();
    } catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
    finally { setBusy(false); }
  };

  const estado = async (c: Cotizacion, e: Cotizacion["estado"]) => {
    await db.update("cotizaciones", c.id, { estado: e }); toast(`Cotización marcada como ${e.toLowerCase()}`); reload(); setVer(null);
  };

  const convertir = async () => {
    if (!facturar) return;
    if (!(await confirm(`Se emitirá ${fTipo === "FACTURA" ? "una factura" : "una boleta"} por ${fmtMoney(facturar.total)} y se descontará el stock.`, false))) return;
    setBusy(true);
    try {
      const v = await facturarCotizacion(facturar, fTipo, fCond, fMetodo, fDias);
      toast(`Venta ${v.numero} emitida`); setFacturar(null); reload(); nav("/ventas");
    } catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
    finally { setBusy(false); }
  };

  const vigentes = rows.filter((c) => c.estado === "PENDIENTE" && c.validez >= today());
  const mes = today().slice(0, 7);
  const delMes = rows.filter((c) => c.fecha.startsWith(mes));
  const cerradas = rows.filter((c) => c.estado === "FACTURADA" || c.estado === "RECHAZADA");
  const tasa = cerradas.length ? (rows.filter((c) => c.estado === "FACTURADA").length / cerradas.length) * 100 : 0;
  const lista = useMemo(() => rows.map((c) => (c.estado === "PENDIENTE" && c.validez < today() ? { ...c, _vencida: true } : c)), [rows]);

  return (
    <>
      <PageHeader title="Cotizaciones" subtitle="Proformas para tus clientes; conviértelas en venta con un clic."
        actions={<button className="btn-primary" onClick={() => abrir()}><FilePlus2 className="h-4 w-4" /> Nueva cotización</button>} />
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <StatCard label="Pendientes vigentes" value={fmtMoney(vigentes.reduce((a, c) => a + c.total, 0))} icon={<FileText className="h-4 w-4" />} hint={`${vigentes.length} cotizaciones por cerrar`} tone="amber" />
        <StatCard label="Cotizado este mes" value={fmtMoney(delMes.reduce((a, c) => a + c.total, 0))} icon={<Send className="h-4 w-4" />} hint={`${delMes.length} emitidas`} />
        <StatCard label="Tasa de cierre" value={`${tasa.toFixed(0)} %`} icon={<Check className="h-4 w-4" />} tone="green" hint="Facturadas sobre cerradas" />
      </div>
      <DataTable rows={lista} loading={loading} exportName="cotizaciones" onRowClick={setVer}
        columns={[
          { key: "numero", label: "Número", className: "font-medium tabular-nums" },
          { key: "fecha", label: "Fecha", render: (r) => fmtDate(r.fecha) },
          { key: "cliente_nombre", label: "Cliente" },
          { key: "validez", label: "Válida hasta", render: (r) => <span className={(r as { _vencida?: boolean })._vencida ? "text-red-600" : ""}>{fmtDate(r.validez)}</span> },
          { key: "total", label: "Total", align: "right", render: (r) => <span className="font-medium">{fmtMoney(r.total)}</span> },
          { key: "estado", label: "Estado", render: (r) => (r as { _vencida?: boolean })._vencida ? <Badge tone="gray">VENCIDA</Badge> : <Badge tone={TONO[r.estado]}>{r.estado}{r.venta_numero ? ` · ${r.venta_numero}` : ""}</Badge> },
        ]}
        actions={(r) => (
          <>
            {(r.estado === "PENDIENTE" || r.estado === "ACEPTADA") && <button className="btn-ghost p-1.5 text-emerald-600" title="Convertir en venta" onClick={() => setFacturar(r)}><Receipt className="h-4 w-4" /></button>}
            {r.estado === "PENDIENTE" && <button className="btn-ghost p-1.5" title="Editar" onClick={() => abrir(r)}><Pencil className="h-4 w-4" /></button>}
            <button className="btn-ghost p-1.5" title="Ver" onClick={() => setVer(r)}><Eye className="h-4 w-4" /></button>
          </>
        )} />

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit === "nueva" ? "Nueva cotización" : `Editar ${(edit as Cotizacion | null)?.numero ?? ""}`} size="xl"
        footer={<><button className="btn-outline" onClick={() => setEdit(null)}>Cancelar</button><button className="btn-primary" onClick={guardar} disabled={busy}>Guardar cotización</button></>}>
        <div className="mb-4 grid gap-4 sm:grid-cols-4">
          <Field label="Cliente *" className="sm:col-span-2">
            <select className="input" value={clienteId} onChange={(e) => setClienteId(e.target.value)}>
              <option value="">Selecciona un cliente</option>
              {clientes.rows.map((c) => <option key={c.id} value={c.id}>{c.razon_social} · {c.num_doc}</option>)}
            </select>
          </Field>
          <Field label="Fecha"><input className="input" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></Field>
          <Field label="Válida hasta"><input className="input" type="date" value={validez} onChange={(e) => setValidez(e.target.value)} /></Field>
          <Field label="Condiciones / observaciones" className="sm:col-span-4"><input className="input" value={obs} onChange={(e) => setObs(e.target.value)} /></Field>
        </div>
        <ItemsEditor productos={productos.rows} items={items} setItems={setItems} precio="precio_venta" />
      </Modal>

      <Modal open={!!ver} onClose={() => setVer(null)} title={ver ? `Cotización ${ver.numero}` : ""} size="lg"
        footer={ver && <>
          {ver.estado === "PENDIENTE" && <><button className="btn-outline text-red-600" onClick={() => estado(ver, "RECHAZADA")}><X className="h-4 w-4" /> Rechazada</button>
            <button className="btn-outline" onClick={() => estado(ver, "ACEPTADA")}><Check className="h-4 w-4" /> Aceptada</button></>}
          {(ver.estado === "PENDIENTE" || ver.estado === "ACEPTADA") && <button className="btn-outline" onClick={() => { setFacturar(ver); setVer(null); }}><Receipt className="h-4 w-4" /> Convertir en venta</button>}
          <button className="btn-primary" onClick={imprimir}><Printer className="h-4 w-4" /> Imprimir / PDF</button>
        </>}>
        {ver && <Comprobante doc={ver} kind="cotizacion" />}
      </Modal>

      <Modal open={!!facturar} onClose={() => setFacturar(null)} title={`Convertir ${facturar?.numero ?? ""} en venta`}
        footer={<><button className="btn-outline" onClick={() => setFacturar(null)}>Cancelar</button><button className="btn-primary" onClick={convertir} disabled={busy}>Emitir comprobante</button></>}>
        {facturar && (
          <div className="space-y-4">
            <p className="text-sm text-slate-500">{facturar.cliente_nombre} · {facturar.items.length} productos · <b className="text-slate-800 dark:text-slate-100">{fmtMoney(facturar.total)}</b></p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Comprobante"><select className="input" value={fTipo} onChange={(e) => setFTipo(e.target.value as Venta["tipo_comprobante"])}>
                {facturar.cliente_doc.length === 11 && <option>FACTURA</option>}<option>BOLETA</option><option>NOTA DE VENTA</option></select></Field>
              <Field label="Condición"><select className="input" value={fCond} onChange={(e) => setFCond(e.target.value as "CONTADO" | "CREDITO")}><option value="CONTADO">Contado</option><option value="CREDITO">Crédito</option></select></Field>
              {fCond === "CONTADO"
                ? <Field label="Método de pago"><select className="input" value={fMetodo} onChange={(e) => setFMetodo(e.target.value)}>{["Transferencia", "Efectivo", "Yape", "Plin", "Tarjeta"].map((m) => <option key={m}>{m}</option>)}</select></Field>
                : <Field label="Plazo"><select className="input" value={fDias} onChange={(e) => setFDias(Number(e.target.value))}>{[7, 15, 30, 45, 60, 90].map((d) => <option key={d} value={d}>{d} días</option>)}</select></Field>}
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
