import { FormEvent, Fragment, ReactNode, useState } from "react";
import { Eye, Pencil, Plus, Trash2 } from "lucide-react";
import { useSoloLectura } from "../lib/auth";
import { DataTable, Column } from "./DataTable";
import { Field, Modal, PageHeader, useUI } from "./ui";
import * as db from "../lib/db";
import { useTable } from "../lib/hooks";
import type { TableName, Tables } from "../lib/types";

export interface FormField {
  key: string;
  label: string;
  type?: "text" | "number" | "email" | "date" | "select" | "boolean";
  hint?: string;
  options?: string[];
  required?: boolean;
  span?: 1 | 2;
  step?: string;
  /** Título de sección que se muestra antes de este campo (para formularios largos). */
  seccion?: string;
}

interface Props<K extends TableName> {
  table: K;
  title: string;
  subtitle: string;
  singular: string;
  columns: Column<Tables[K]>[];
  fields: FormField[];
  defaults: Record<string, unknown>;
  validate?: (data: Record<string, unknown>, rows: Tables[K][], editingId?: string) => string | null;
  extraActions?: (row: Tables[K], reload: () => void) => ReactNode;
  headerExtra?: (rows: Tables[K][]) => ReactNode;
  /** Contenido extra al inicio del formulario (p. ej. buscar RUC en SUNAT y autocompletar). */
  formExtra?: (form: Record<string, unknown>, setForm: (f: Record<string, unknown>) => void) => ReactNode;
}

export function CrudPage<K extends TableName>({ table, title, subtitle, singular, columns, fields, defaults, validate, extraActions, headerExtra, formExtra }: Props<K>) {
  const { rows, loading, reload } = useTable(table);
  const { toast, confirm } = useUI();
  const [editing, setEditing] = useState<Tables[K] | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Record<string, unknown>>(defaults);
  const [saving, setSaving] = useState(false);
  const lectura = useSoloLectura();

  const openNew = () => { setEditing(null); setForm(defaults); setOpen(true); };
  const openEdit = (r: Tables[K]) => { setEditing(r); setForm({ ...defaults, ...(r as unknown as Record<string, unknown>) }); setOpen(true); };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const data: Record<string, unknown> = {};
    for (const f of fields) data[f.key] = f.type === "number" ? Number(form[f.key]) || 0 : f.type === "boolean" ? form[f.key] === true || form[f.key] === "true" : f.type === "date" && !form[f.key] ? null : String(form[f.key] ?? "").trim();
    const err = validate?.(data, rows, editing?.id);
    if (err) return toast(err, "error");
    setSaving(true);
    try {
      if (editing) await db.update(table, editing.id, data as Partial<Tables[K]>);
      else await db.insert(table, data as unknown as Omit<Tables[K], "id" | "created_at">);
      toast(editing ? `${singular} actualizado` : `${singular} registrado`);
      setOpen(false);
      reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Error al guardar", "error");
    } finally { setSaving(false); }
  };

  const del = async (r: Tables[K]) => {
    if (!(await confirm(`¿Eliminar este ${singular.toLowerCase()}? Esta acción no se puede deshacer.`))) return;
    try { await db.remove(table, r.id); toast(`${singular} eliminado`); reload(); }
    catch (e) { toast(e instanceof Error ? e.message : "Error al eliminar", "error"); }
  };

  return (
    <>
      <PageHeader title={title} subtitle={subtitle} actions={lectura ? <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"><Eye className="h-4 w-4" /> Solo consulta</span> : <button className="btn-primary" onClick={openNew}><Plus className="h-4 w-4" /> Nuevo {singular.toLowerCase()}</button>} />
      {headerExtra?.(rows)}
      <DataTable rows={rows} columns={columns} loading={loading} exportName={table} onRowClick={lectura ? undefined : openEdit}
        actions={lectura ? undefined : (r) => (
          <>
            {extraActions?.(r, reload)}
            <button className="btn-ghost p-1.5" title="Editar" onClick={() => openEdit(r)}><Pencil className="h-4 w-4" /></button>
            <button className="btn-ghost p-1.5 text-red-500 hover:text-red-600" title="Eliminar" onClick={() => del(r)}><Trash2 className="h-4 w-4" /></button>
          </>
        )} />
      <Modal open={open} onClose={() => setOpen(false)} title={editing ? `Editar ${singular.toLowerCase()}` : `Nuevo ${singular.toLowerCase()}`} size="lg"
        footer={<><button type="button" className="btn-outline" onClick={() => setOpen(false)}>Cancelar</button><button form="crud-form" className="btn-primary" disabled={saving}>{saving ? "Guardando..." : "Guardar"}</button></>}>
        <form id="crud-form" onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {formExtra && <div className="sm:col-span-2">{formExtra(form, setForm)}</div>}
          {fields.map((f) => (<Fragment key={f.key}>
            {f.seccion && <p className="border-b border-slate-200 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-brand-600 dark:border-slate-800 dark:text-brand-300 sm:col-span-2">{f.seccion}</p>}
            <Field label={f.label + (f.required ? " *" : "")} className={f.span === 2 ? "sm:col-span-2" : ""}>
              {f.type === "boolean" ? (
                <select className="input" value={form[f.key] === true || form[f.key] === "true" ? "true" : "false"} onChange={(e) => setForm({ ...form, [f.key]: e.target.value === "true" })}>
                  <option value="false">No</option><option value="true">Sí</option>
                </select>
              ) : f.type === "select" ? (
                <select className="input" value={String(form[f.key] ?? "")} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} required={f.required}>
                  {f.options!.map((o) => <option key={o}>{o}</option>)}
                </select>
              ) : (
                <input className="input" type={f.type ?? "text"} step={f.step ?? (f.type === "number" ? "0.01" : undefined)} required={f.required}
                  value={String(form[f.key] ?? "")} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
              )}
              {f.hint && <span className="mt-1 block text-xs font-normal text-slate-400">{f.hint}</span>}
            </Field>
          </Fragment>))}
        </form>
      </Modal>
    </>
  );
}
