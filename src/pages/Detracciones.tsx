import { useMemo, useState } from "react";
import { BadgeCheck, FileSpreadsheet, HandCoins, Landmark, Pencil } from "lucide-react";
import { DataTable } from "../components/DataTable";
import { Badge, Field, Modal, PageHeader, StatCard, useUI } from "../components/ui";
import { CobroModal } from "./Cuentas";
import * as db from "../lib/db";
import { useTable } from "../lib/hooks";
import type { Compra } from "../lib/types";
import { exportCSV, fmtDate, fmtMoney, round2, today } from "../lib/utils";

/** Detracciones (SPOT): control de depósitos en el Banco de la Nación y constancias, con reporte mensual. */
export default function Detracciones() {
  const { rows, loading, reload } = useTable("compras");
  const proveedores = useTable("proveedores");
  const { toast } = useUI();
  const [mes, setMes] = useState(today().slice(0, 7));
  const [pagar, setPagar] = useState<Compra | null>(null);
  const [edit, setEdit] = useState<Compra | null>(null);
  const [constancia, setConstancia] = useState("");
  const [fechaDep, setFechaDep] = useState(today());

  const ruc = (c: Compra) => proveedores.rows.find((p) => p.id === c.proveedor_id)?.num_doc ?? "";
  const cuenta = (c: Compra) => proveedores.rows.find((p) => p.id === c.proveedor_id)?.cuenta_detraccion ?? "";
  const todas = useMemo(() => rows.filter((c) => c.estado === "REGISTRADA" && (c.detraccion ?? 0) > 0), [rows]);
  const delMes = todas.filter((c) => c.fecha.startsWith(mes));
  const pendientes = todas.filter((c) => !c.detraccion_pagada);
  const sinConstancia = todas.filter((c) => c.detraccion_pagada && !c.detraccion_constancia);

  const guardarConstancia = async () => {
    if (!edit) return;
    await db.update("compras", edit.id, { detraccion_constancia: constancia.trim() || null, detraccion_fecha: fechaDep });
    toast("Constancia guardada"); setEdit(null); reload();
  };

  const exportar = () => exportCSV(`detracciones-${mes}`, delMes.map((c) => ({
    fecha: c.fecha, ruc: ruc(c), proveedor: c.proveedor_nombre, documento: c.documento, codigo: c.detraccion_codigo ?? "", porcentaje: c.detraccion_pct ?? "",
    total: c.total, detraccion: c.detraccion ?? 0, cuenta: cuenta(c), estado: c.detraccion_pagada ? "DEPOSITADA" : "PENDIENTE", constancia: c.detraccion_constancia ?? "", fecha_deposito: c.detraccion_fecha ?? "",
  })), [
    { key: "fecha", label: "Fecha emisión" }, { key: "ruc", label: "RUC proveedor" }, { key: "proveedor", label: "Proveedor" }, { key: "documento", label: "Comprobante" },
    { key: "codigo", label: "Código bien/servicio" }, { key: "porcentaje", label: "%" }, { key: "total", label: "Importe total" }, { key: "detraccion", label: "Monto detracción" },
    { key: "cuenta", label: "Cta. Banco de la Nación" }, { key: "estado", label: "Estado" }, { key: "constancia", label: "N.° constancia" }, { key: "fecha_deposito", label: "Fecha depósito" },
  ]);

  return (
    <>
      <PageHeader title="Detracciones" subtitle="Depósitos SPOT en el Banco de la Nación: lo pendiente, las constancias y el reporte del mes."
        actions={<div className="flex gap-2"><input className="input w-auto" type="month" value={mes} onChange={(e) => setMes(e.target.value)} /><button className="btn-outline" onClick={exportar}><FileSpreadsheet className="h-4 w-4" /> Reporte del mes</button></div>} />
      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Por depositar" value={fmtMoney(pendientes.reduce((a, c) => a + (c.detraccion ?? 0), 0))} icon={<HandCoins className="h-4 w-4" />} tone={pendientes.length ? "red" : "green"} hint={`${pendientes.length} comprobante(s)`} />
        <StatCard label="Detracciones del mes" value={fmtMoney(delMes.reduce((a, c) => a + (c.detraccion ?? 0), 0))} icon={<Landmark className="h-4 w-4" />} hint={`${delMes.length} comprobante(s)`} />
        <StatCard label="Depositadas del mes" value={fmtMoney(round2(delMes.filter((c) => c.detraccion_pagada).reduce((a, c) => a + (c.detraccion ?? 0), 0)))} icon={<BadgeCheck className="h-4 w-4" />} tone="green" />
        <StatCard label="Sin constancia" value={String(sinConstancia.length)} icon={<Pencil className="h-4 w-4" />} tone={sinConstancia.length ? "amber" : "green"} hint="Depósitos sin número de constancia" />
      </div>
      <DataTable rows={delMes} loading={loading}
        columns={[
          { key: "fecha", label: "Fecha", render: (r) => fmtDate(r.fecha) },
          { key: "proveedor_nombre", label: "Proveedor", render: (r) => <div><p>{r.proveedor_nombre}</p><p className="text-xs text-slate-500">RUC {ruc(r)}</p></div> },
          { key: "documento", label: "Comprobante", className: "tabular-nums" },
          { key: "detraccion_codigo", label: "Código", render: (r) => <span className="tabular-nums">{r.detraccion_codigo ?? "—"} · {r.detraccion_pct ?? "–"} %</span> },
          { key: "detraccion", label: "Monto", align: "right", value: (r) => r.detraccion ?? 0, render: (r) => <span className="font-medium">{fmtMoney(r.detraccion ?? 0)}</span> },
          { key: "cuenta", label: "Cta. BN", value: (r) => cuenta(r), render: (r) => <span className="text-xs tabular-nums text-slate-500">{cuenta(r) || "—"}</span> },
          { key: "estado", label: "Estado", value: (r) => (r.detraccion_pagada ? "DEPOSITADA" : "PENDIENTE"), render: (r) => r.detraccion_pagada
            ? <div><Badge tone="green">DEPOSITADA</Badge><p className="mt-0.5 text-xs text-slate-500">{r.detraccion_constancia ? `Const. ${r.detraccion_constancia}` : "sin constancia"}{r.detraccion_fecha ? ` · ${fmtDate(r.detraccion_fecha)}` : ""}</p></div>
            : <Badge tone="red">PENDIENTE</Badge> },
        ]}
        actions={(r) => r.detraccion_pagada
          ? <button className="btn-ghost p-1.5" title="Editar constancia" onClick={() => { setEdit(r); setConstancia(r.detraccion_constancia ?? ""); setFechaDep(r.detraccion_fecha ?? r.fecha); }}><Pencil className="h-4 w-4" /></button>
          : <button className="btn-ghost p-1.5 text-emerald-600" title="Registrar depósito" onClick={() => setPagar(r)}><HandCoins className="h-4 w-4" /></button>} />

      {pendientes.some((c) => !c.fecha.startsWith(mes)) && (
        <p className="mt-3 text-xs text-amber-700 dark:text-amber-300">Hay {pendientes.filter((c) => !c.fecha.startsWith(mes)).length} detracción(es) pendiente(s) de otros meses. Cambia el mes arriba para verlas.</p>
      )}

      <CobroModal doc={pagar} kind="compra" onClose={() => setPagar(null)} onDone={() => { setPagar(null); reload(); }} />
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit ? `Constancia · ${edit.documento}` : ""}
        footer={<><button className="btn-outline" onClick={() => setEdit(null)}>Cancelar</button><button className="btn-primary" onClick={guardarConstancia}>Guardar</button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="N.° de constancia"><input className="input" value={constancia} onChange={(e) => setConstancia(e.target.value)} /></Field>
          <Field label="Fecha del depósito"><input className="input" type="date" value={fechaDep} onChange={(e) => setFechaDep(e.target.value)} /></Field>
        </div>
      </Modal>
    </>
  );
}
