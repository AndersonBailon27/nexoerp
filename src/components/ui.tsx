import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Inbox, X, XCircle } from "lucide-react";
import { cn } from "../lib/utils";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, hint, icon, tone = "brand" }: { label: string; value: string; hint?: ReactNode; icon: ReactNode; tone?: "brand" | "green" | "amber" | "red" }) {
  const tones = {
    brand: "bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300",
    green: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300",
    amber: "bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300",
    red: "bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-300",
  };
  return (
    <div className="card min-w-0 p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-sm font-medium text-slate-500 dark:text-slate-400">{label}</p>
        <span className={cn("shrink-0 rounded-lg p-2", tones[tone])}>{icon}</span>
      </div>
      <p className="mt-2 break-words text-2xl font-semibold tracking-tight">{value}</p>
      {hint && <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{hint}</div>}
    </div>
  );
}

const badgeTones: Record<string, string> = {
  green: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300",
  red: "bg-red-50 text-red-700 ring-1 ring-red-600/20 dark:bg-red-500/10 dark:text-red-300",
  amber: "bg-amber-50 text-amber-700 ring-1 ring-amber-600/20 dark:bg-amber-500/10 dark:text-amber-300",
  blue: "bg-brand-50 text-brand-700 ring-1 ring-brand-600/20 dark:bg-brand-500/10 dark:text-brand-300",
  gray: "bg-slate-100 text-slate-600 ring-1 ring-slate-500/20 dark:bg-slate-800 dark:text-slate-300",
};
export function Badge({ tone = "gray", children }: { tone?: keyof typeof badgeTones | string; children: ReactNode }) {
  return <span className={cn("badge", badgeTones[tone] ?? badgeTones.gray)}>{children}</span>;
}

export function Empty({ text = "No hay registros todavía" }: { text?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-14 text-slate-400">
      <Inbox className="mb-2 h-10 w-10" strokeWidth={1.5} />
      <p className="text-sm">{text}</p>
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer, size = "md" }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; size?: "md" | "lg" | "xl" | "full" }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  const w = { md: "max-w-lg", lg: "max-w-2xl", xl: "max-w-4xl", full: "max-w-[1500px]" }[size];
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-sm sm:p-8" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={cn("card w-full", w)}>
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 className="text-base font-semibold">{title}</h2>
          <button className="btn-ghost p-1.5" onClick={onClose} aria-label="Cerrar"><X className="h-4 w-4" /></button>
        </div>
        <div className="px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 px-5 py-3 dark:border-slate-800 [&>*]:shrink-0">{footer}</div>}
      </div>
    </div>
  );
}

/* ---------- Notificaciones y confirmaciones ---------- */
type Toast = { id: number; type: "ok" | "error"; text: string };
interface UiCtx { toast: (text: string, type?: "ok" | "error") => void; confirm: (text: string, danger?: boolean) => Promise<boolean> }
const Ctx = createContext<UiCtx>(null!);
export const useUI = () => useContext(Ctx);

export function UIProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [ask, setAsk] = useState<{ text: string; danger: boolean; resolve: (v: boolean) => void } | null>(null);
  const toast = useCallback((text: string, type: "ok" | "error" = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, type, text }].slice(-3)); // máximo 3 avisos a la vez
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500);
  }, []);
  const confirm = useCallback((text: string, danger = true) => new Promise<boolean>((resolve) => setAsk({ text, danger, resolve })), []);
  const close = (v: boolean) => { ask?.resolve(v); setAsk(null); };
  return (
    <Ctx.Provider value={{ toast, confirm }}>
      {children}
      <div className="no-print pointer-events-none fixed right-4 top-4 z-[60] flex max-w-md flex-col gap-2">
        {toasts.map((t) => (
          <div key={t.id} className="card pointer-events-auto flex cursor-pointer items-center gap-2 px-4 py-3 text-sm shadow-lg" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}>
            {t.type === "ok" ? <CheckCircle2 className="h-4 w-4 text-emerald-500" /> : <XCircle className="h-4 w-4 text-red-500" />}
            {t.text}
          </div>
        ))}
      </div>
      <Modal open={!!ask} onClose={() => close(false)} title="Confirmar acción"
        footer={<><button className="btn-outline" onClick={() => close(false)}>Cancelar</button><button className={ask?.danger ? "btn-danger" : "btn-primary"} onClick={() => close(true)}>Confirmar</button></>}>
        <div className="flex gap-3">
          <AlertTriangle className={cn("h-5 w-5 shrink-0", ask?.danger ? "text-red-500" : "text-amber-500")} />
          <p className="text-sm text-slate-600 dark:text-slate-300">{ask?.text}</p>
        </div>
      </Modal>
    </Ctx.Provider>
  );
}

export function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return <label className={cn("block", className)}><span className="label">{label}</span>{children}</label>;
}

export function Spinner() {
  return <div className="flex justify-center py-14"><div className="h-7 w-7 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" /></div>;
}
