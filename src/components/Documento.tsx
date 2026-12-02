import { ReactNode, useEffect, useState } from "react";
import { Download, Loader2, Printer } from "lucide-react";
import * as db from "../lib/db";
import { descargarPDF, imprimir } from "../lib/imprimir";
import { useUI } from "./ui";
import type { Empresa } from "../lib/types";
import { cn } from "../lib/utils";

/** Datos de la empresa para los membretes. */
export function useEmpresa() {
  const [emp, setEmp] = useState<Empresa | null>(null);
  useEffect(() => { db.list("empresa").then((r) => setEmp(r[0] ?? null)).catch(() => {}); }, []);
  return emp;
}

const iniciales = (s?: string) => (s ?? "Mi empresa").replace(/S\.?A\.?C\.?|E\.?I\.?R\.?L\.?|S\.?A\.?A?\.?|S\.?R\.?L\.?/gi, "").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

/**
 * Membrete de documento: logo y datos de la empresa a la izquierda y, a la derecha, el recuadro
 * con RUC, tipo y número del documento (al estilo de los comprobantes peruanos).
 */
/** Botones para imprimir y para descargar el PDF del documento (#print-area) abierto. */
export function AccionesDoc({ nombre, principal = "pdf" }: { nombre: string; principal?: "pdf" | "imprimir" }) {
  const [bajando, setBajando] = useState(false);
  const { toast } = useUI();
  const bajar = async () => {
    setBajando(true);
    try { await descargarPDF(nombre); toast("PDF descargado"); }
    catch (e) { toast(e instanceof Error ? e.message : "No se pudo generar el PDF", "error"); }
    finally { setBajando(false); }
  };
  return (
    <>
      <button className={principal === "imprimir" ? "btn-primary" : "btn-outline"} onClick={imprimir}><Printer className="h-4 w-4" /> Imprimir</button>
      <button className={principal === "pdf" ? "btn-primary" : "btn-outline"} onClick={bajar} disabled={bajando}>
        {bajando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} {bajando ? "Generando…" : "Descargar PDF"}
      </button>
    </>
  );
}

export function Membrete({ emp, titulo, numero, extra }: { emp: Empresa | null; titulo: string; numero?: string; extra?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 border-b-2 border-slate-800 pb-4 dark:border-slate-300 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
      <div className="flex min-w-0 items-start gap-3">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-brand-700 text-lg font-bold tracking-wide text-white">{iniciales(emp?.razon_social)}</div>
        <div className="leading-snug">
          <p className="text-base font-bold uppercase text-slate-900 dark:text-white">{emp?.razon_social ?? "Mi empresa"}</p>
          {emp?.direccion && <p className="text-xs text-slate-600 dark:text-slate-300">{emp.direccion}</p>}
          <p className="text-xs text-slate-600 dark:text-slate-300">{[emp?.telefono && `Tel. ${emp.telefono}`, emp?.email].filter(Boolean).join(" · ")}</p>
        </div>
      </div>
      <div className="w-full shrink-0 overflow-hidden rounded-lg border-2 sm:w-auto sm:min-w-[190px] border-slate-800 text-center dark:border-slate-300">
        <p className="px-4 pt-2 text-xs font-semibold text-slate-700 dark:text-slate-200">R.U.C. {emp?.ruc ?? "—"}</p>
        <p className="bg-slate-800 px-4 py-1.5 text-sm font-bold uppercase tracking-wide text-white dark:bg-slate-200 dark:text-slate-900">{titulo}</p>
        {numero && <p className="px-4 pb-2 pt-1 text-base font-bold tabular-nums text-slate-900 dark:text-white">{numero}</p>}
        {extra}
      </div>
    </div>
  );
}

/** Recuadro de datos en dos columnas (etiqueta: valor). */
export function Datos({ titulo, filas, className }: { titulo?: string; filas: [string, ReactNode][]; className?: string }) {
  return (
    <div className={cn("evitar-corte mt-4 rounded-lg border border-slate-300 dark:border-slate-700", className)}>
      {titulo && <p className="border-b border-slate-300 bg-slate-100 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">{titulo}</p>}
      <div className="grid gap-x-6 gap-y-1 px-3 py-2 text-xs sm:grid-cols-2">
        {filas.filter(([, v]) => v !== null && v !== undefined && v !== "").map(([k, v]) => (
          <p key={k} className="flex gap-2"><span className="w-32 shrink-0 text-slate-500">{k}</span><span className="font-medium text-slate-900 dark:text-slate-100">{v}</span></p>
        ))}
      </div>
    </div>
  );
}

/** Líneas para firmas al pie. */
export function Firmas({ izq, der }: { izq: [string, string?]; der: [string, string?] }) {
  return (
    <div className="evitar-corte mt-14 grid grid-cols-2 gap-16 text-center text-xs">
      {[izq, der].map(([a, b], k) => (
        <div key={k} className="border-t border-slate-500 pt-1.5"><p className="font-semibold text-slate-800 dark:text-slate-100">{a}</p>{b && <p className="text-slate-500">{b}</p>}</div>
      ))}
    </div>
  );
}

/** Nota final pequeña (base legal, fecha de emisión). */
export function PieDoc({ children }: { children: ReactNode }) {
  return <p className="mt-6 border-t border-slate-200 pt-2 text-[10px] leading-relaxed text-slate-500 dark:border-slate-800">{children}</p>;
}

export const th = "border-b border-slate-300 bg-slate-100 px-2 py-1.5 text-left text-[11px] font-bold uppercase tracking-wide text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200";
export const td = "border-b border-slate-200 px-2 py-1.5 dark:border-slate-800";
