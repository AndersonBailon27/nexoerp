import { useState } from "react";
import { Ban, Building2, Calculator, Pencil, Plus, TrendingDown } from "lucide-react";
import { DataTable } from "../components/DataTable";
import { Badge, Field, Modal, PageHeader, StatCard, useUI } from "../components/ui";
import * as db from "../lib/db";
import { useTable } from "../lib/hooks";
import { depreciacion, TIPOS_ACTIVO } from "../lib/contabilidad";
import type { Activo } from "../lib/types";
import { exportCSV, fmtDate, fmtMoney, round2, today } from "../lib/utils";

type Form = Omit<Activo, "id" | "created_at">;
const vacio = (): Form => ({ codigo: "", nombre: "", tipo: "Equipos de cómputo", fecha_adquisicion: today(), costo: 0, tasa: 25, valor_residual: 0, ubicacion: "", responsable: "", estado: "ACTIVO", fecha_baja: null });

/** Activos fijos: registro, depreciación mensual automática (va al libro diario) y bajas. */
export default function Activos() {
  const { rows, loading, reload } = useTable("activos");
  const { toast, confirm } = useUI();
  const [periodo, setPeriodo] = useState(today().slice(0, 7));
  const [edit, setEdit] = useState<(Form & { id?: string }) | null>(null);
  const [cuadro, setCuadro] = useState<Activo | null>(null);

  const vivos = rows.filter((a) => a.estado === "ACTIVO" || (a.fecha_baja ?? "") >= `${periodo}-01`);
  const dep = (a: Activo) => depreciacion(a, periodo);
  const totCosto = round2(vivos.reduce((s, a) => s + a.costo, 0));
  const totAcum = round2(vivos.reduce((s, a) => s + dep(a).acumulada, 0));
  const totMes = round2(rows.reduce((s, a) => s + dep(a).delMes, 0));

  const guardar = async () => {
    if (!edit) return;
    if (!edit.nombre.trim() || !(edit.costo > 0)) return toast("Indica el nombre y el costo del activo", "error");
    const n = rows.reduce((m, a) => Math.max(m, Number(a.codigo.replace(/\D/g, "")) || 0), 0);
    const datos = { ...edit, codigo: edit.codigo || `AF-${String(n + 1).padStart(4, "0")}`, ubicacion: edit.ubicacion || null, responsable: edit.responsable || null };
    delete (datos as { id?: string }).id;
    if (edit.id) await db.update("activos", edit.id, datos); else await db.insert("activos", datos);
    toast("Activo guardado"); setEdit(null); reload();
  };
  const darDeBaja = async (a: Activo) => {
    if (!(await confirm(`¿Dar de baja "${a.nombre}"? (venta, pérdida o fin de su vida útil). Dejará de depreciarse desde este mes.`))) return;
    await db.update("activos", a.id, { estado: "BAJA", fecha_baja: today() }); reload();
  };

  const filasCuadro = (a: Activo) => {
    const res: { periodo: string; cuota: number; acumulada: number; neto: number }[] = [];
    let y = Number(a.fecha_adquisicion.slice(0, 4)), m = Number(a.fecha_adquisicion.slice(5, 7));
    for (let i = 0; i < 600; i++) {
      m++; if (m > 12) { m = 1; y++; }
      const p = `${y}-${String(m).padStart(2, "0")}`;
      const d = depreciacion(a, p);
      if (!d.delMes) break;
      res.push({ periodo: p, cuota: d.delMes, acumulada: d.acumulada, neto: d.neto });
    }
    return res;
  };

  return (
    <>
      <PageHeader title="Activos fijos" subtitle="Computadoras, vehículos, maquinaria y muebles: su depreciación mensual va sola al libro diario."
        actions={<><input className="input w-auto" type="month" value={periodo} onChange={(e) => setPeriodo(e.target.value)} /><button className="btn-primary" onClick={() => setEdit(vacio())}><Plus className="h-4 w-4" /> Nuevo activo</button></>} />
      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Costo de los activos" value={fmtMoney(totCosto)} icon={<Building2 className="h-4 w-4" />} hint={`${vivos.length} activo(s)`} />
        <StatCard label="Depreciación acumulada" value={fmtMoney(totAcum)} icon={<TrendingDown className="h-4 w-4" />} tone="amber" />
        <StatCard label="Valor en libros" value={fmtMoney(round2(totCosto - totAcum))} icon={<Calculator className="h-4 w-4" />} tone="green" />
        <StatCard label="Depreciación del mes" value={fmtMoney(totMes)} icon={<TrendingDown className="h-4 w-4" />} hint="Cuenta 6814 / 3391" />
      </div>
      <DataTable rows={rows} loading={loading} exportName="activos-fijos" onRowClick={setCuadro}
        columns={[
          { key: "codigo", label: "Código", className: "tabular-nums text-slate-500" },
          { key: "nombre", label: "Activo", render: (a) => <div><p className="font-medium">{a.nombre}</p><p className="text-xs text-slate-500">{a.tipo} · {a.tasa} % anual{a.responsable ? ` · ${a.responsable}` : ""}</p></div> },
          { key: "fecha_adquisicion", label: "Adquirido", render: (a) => fmtDate(a.fecha_adquisicion) },
          { key: "costo", label: "Costo", align: "right", render: (a) => fmtMoney(a.costo) },
          { key: "dep", label: "Dep. acumulada", align: "right", value: (a) => dep(a).acumulada, render: (a) => fmtMoney(dep(a).acumulada) },
          { key: "neto", label: "Valor en libros", align: "right", value: (a) => dep(a).neto, render: (a) => <span className="font-medium">{fmtMoney(dep(a).neto)}</span> },
          { key: "estado", label: "Estado", render: (a) => a.estado === "BAJA" ? <Badge tone="gray">BAJA {fmtDate(a.fecha_baja ?? "")}</Badge> : dep(a).totalmente ? <Badge tone="amber">Depreciado</Badge> : <Badge tone="green">EN USO</Badge> },
        ]}
        actions={(a) => <>
          <button className="btn-ghost p-1.5" title="Editar" onClick={() => setEdit({ ...a })}><Pencil className="h-4 w-4" /></button>
          {a.estado === "ACTIVO" && <button className="btn-ghost p-1.5 text-red-500" title="Dar de baja" onClick={() => darDeBaja(a)}><Ban className="h-4 w-4" /></button>}
        </>} />

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Editar activo" : "Nuevo activo fijo"}
        footer={<><button className="btn-outline" onClick={() => setEdit(null)}>Cancelar</button><button className="btn-primary" onClick={guardar}>Guardar</button></>}>
        {edit && <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre *" className="sm:col-span-2"><input className="input" placeholder="Laptop Lenovo ThinkPad" value={edit.nombre} onChange={(e) => setEdit({ ...edit, nombre: e.target.value })} /></Field>
          <Field label="Tipo"><select className="input" value={edit.tipo} onChange={(e) => setEdit({ ...edit, tipo: e.target.value, tasa: TIPOS_ACTIVO.find((t) => t.tipo === e.target.value)?.tasa ?? edit.tasa })}>{TIPOS_ACTIVO.map((t) => <option key={t.tipo}>{t.tipo}</option>)}</select></Field>
          <Field label="Depreciación anual (%)"><input className="input" type="number" min={0} max={100} value={edit.tasa} onChange={(e) => setEdit({ ...edit, tasa: Number(e.target.value) })} /></Field>
          <Field label="Fecha de compra"><input className="input" type="date" value={edit.fecha_adquisicion} onChange={(e) => setEdit({ ...edit, fecha_adquisicion: e.target.value })} /></Field>
          <Field label="Costo sin IGV (S/) *"><input className="input" type="number" step="0.01" value={edit.costo || ""} onChange={(e) => setEdit({ ...edit, costo: Number(e.target.value) })} /></Field>
          <Field label="Valor residual (S/)"><input className="input" type="number" step="0.01" value={edit.valor_residual || ""} onChange={(e) => setEdit({ ...edit, valor_residual: Number(e.target.value) })} /></Field>
          <Field label="Código"><input className="input" placeholder="Automático" value={edit.codigo} onChange={(e) => setEdit({ ...edit, codigo: e.target.value })} /></Field>
          <Field label="Ubicación"><input className="input" value={edit.ubicacion ?? ""} onChange={(e) => setEdit({ ...edit, ubicacion: e.target.value })} /></Field>
          <Field label="Responsable"><input className="input" value={edit.responsable ?? ""} onChange={(e) => setEdit({ ...edit, responsable: e.target.value })} /></Field>
          <p className="text-xs text-slate-500 sm:col-span-2">Las tasas sugeridas son las máximas que acepta SUNAT. La depreciación empieza el mes siguiente a la compra.</p>
        </div>}
      </Modal>

      <Modal open={!!cuadro} onClose={() => setCuadro(null)} title={cuadro ? `Cuadro de depreciación · ${cuadro.nombre}` : ""} size="lg"
        footer={cuadro && <button className="btn-outline" onClick={() => exportCSV(`depreciacion-${cuadro.codigo}`, filasCuadro(cuadro), [{ key: "periodo", label: "Periodo" }, { key: "cuota", label: "Depreciación" }, { key: "acumulada", label: "Acumulada" }, { key: "neto", label: "Valor en libros" }])}>Exportar a Excel</button>}>
        {cuadro && <div className="max-h-[60vh] overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-white text-left text-xs text-slate-500 dark:bg-slate-900"><tr><th className="py-1.5">Periodo</th><th className="text-right">Depreciación</th><th className="text-right">Acumulada</th><th className="text-right">Valor en libros</th></tr></thead>
            <tbody>{filasCuadro(cuadro).map((f) => <tr key={f.periodo} className={`border-t border-slate-100 dark:border-slate-800 ${f.periodo === periodo ? "bg-brand-50 font-medium dark:bg-brand-500/10" : ""}`}><td className="py-1">{f.periodo}</td><td className="text-right tabular-nums">{fmtMoney(f.cuota)}</td><td className="text-right tabular-nums">{fmtMoney(f.acumulada)}</td><td className="text-right tabular-nums">{fmtMoney(f.neto)}</td></tr>)}</tbody>
          </table>
        </div>}
      </Modal>
    </>
  );
}
