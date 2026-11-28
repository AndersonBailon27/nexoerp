import { FormEvent, useEffect, useState } from "react";
import { Cloud, Database, HardDrive, RotateCcw, Save } from "lucide-react";
import { Field, PageHeader, useUI } from "../components/ui";
import * as db from "../lib/db";
import { isCloud } from "../lib/supabase";
import type { Empresa } from "../lib/types";
import { PARAMS } from "../lib/planilla";

export default function Configuracion() {
  const { toast, confirm } = useUI();
  const [emp, setEmp] = useState<Empresa | null>(null);
  const [form, setForm] = useState({ razon_social: "", ruc: "", direccion: "", telefono: "", email: "" });

  useEffect(() => {
    db.list("empresa").then((r) => {
      const e = r[0];
      if (e) { setEmp(e); setForm({ razon_social: e.razon_social, ruc: e.ruc, direccion: e.direccion, telefono: e.telefono, email: e.email }); }
    }).catch(() => {});
  }, []);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^(10|20)\d{9}$/.test(form.ruc)) return toast("RUC inválido (11 dígitos, empieza con 10 o 20)", "error");
    try {
      if (emp) await db.update("empresa", emp.id, form);
      else setEmp(await db.insert("empresa", form));
      toast("Datos de la empresa guardados");
    } catch (err) { toast(err instanceof Error ? err.message : "Error", "error"); }
  };

  const reset = async () => {
    if (!(await confirm("Se borrarán todos los datos del modo demo y se cargarán los datos de ejemplo nuevamente."))) return;
    db.resetDemo();
    toast("Datos de demo restablecidos");
    setTimeout(() => location.reload(), 600);
  };

  return (
    <>
      <PageHeader title="Configuración" subtitle="Datos de tu empresa y conexión de la base de datos." />
      <div className="grid gap-6 lg:grid-cols-3">
        <form onSubmit={save} className="card p-6 lg:col-span-2">
          <h3 className="font-semibold">Datos de la empresa</h3>
          <p className="mb-5 text-sm text-slate-500">Aparecen en los comprobantes y órdenes de compra.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Razón social" className="sm:col-span-2"><input className="input" required value={form.razon_social} onChange={(e) => setForm({ ...form, razon_social: e.target.value })} /></Field>
            <Field label="RUC"><input className="input" required value={form.ruc} onChange={(e) => setForm({ ...form, ruc: e.target.value })} /></Field>
            <Field label="Teléfono"><input className="input" value={form.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} /></Field>
            <Field label="Dirección fiscal" className="sm:col-span-2"><input className="input" value={form.direccion} onChange={(e) => setForm({ ...form, direccion: e.target.value })} /></Field>
            <Field label="Correo" className="sm:col-span-2"><input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          </div>
          <div className="mt-6 flex justify-end"><button className="btn-primary"><Save className="h-4 w-4" /> Guardar cambios</button></div>
        </form>

        <div className="space-y-6">
          <div className="card p-6">
            <div className="flex items-center gap-3">
              <div className={`rounded-lg p-2 ${isCloud ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10" : "bg-amber-50 text-amber-600 dark:bg-amber-500/10"}`}>{isCloud ? <Cloud className="h-5 w-5" /> : <HardDrive className="h-5 w-5" />}</div>
              <div><h3 className="font-semibold">Base de datos</h3><p className="text-sm text-slate-500">{isCloud ? "Supabase (PostgreSQL en la nube)" : "Modo demo · navegador"}</p></div>
            </div>
            {isCloud ? (
              <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">Tus datos se guardan en la nube y se comparten entre todos los usuarios de la empresa.</p>
            ) : (
              <div className="mt-4 space-y-3 text-sm text-slate-600 dark:text-slate-300">
                <p>Los datos solo existen en este navegador. Para usarlo en serio:</p>
                <ol className="list-decimal space-y-1 pl-5">
                  <li>Crea un proyecto gratis en supabase.com</li>
                  <li>Ejecuta <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">supabase/schema.sql</code> en el SQL Editor</li>
                  <li>Copia la URL y la anon key en el archivo <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">.env</code></li>
                </ol>
                <button className="btn-outline w-full" onClick={reset}><RotateCcw className="h-4 w-4" /> Restablecer datos de demo</button>
              </div>
            )}
          </div>
          <div className="card p-6">
            <div className="flex items-center gap-3"><div className="rounded-lg bg-brand-50 p-2 text-brand-600 dark:bg-brand-500/10"><Database className="h-5 w-5" /></div><h3 className="font-semibold">Acerca de</h3></div>
            <p className="mt-3 text-sm text-slate-500">NexoERP v2.0 · React + TypeScript + Tailwind CSS + Supabase.</p>
            <p className="mt-2 text-xs text-slate-500">Parámetros laborales: RMV S/ {PARAMS.RMV.toLocaleString("es-PE")} · ONP 13 % · AFP 10 % + prima 1.37 % + comisión · EsSalud 9 %. Se editan en <code>src/lib/planilla.ts</code>.</p>
          </div>
        </div>
      </div>
    </>
  );
}
