import { ReactNode, useMemo, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Download, Search } from "lucide-react";
import { Empty, Spinner } from "./ui";
import { exportCSV } from "../lib/utils";

export interface Column<T> {
  key: string;
  label: string;
  render?: (row: T) => ReactNode;
  value?: (row: T) => string | number; // para ordenar, buscar y exportar
  align?: "right" | "center";
  className?: string;
}

interface Props<T> {
  rows: T[];
  columns: Column<T>[];
  loading?: boolean;
  searchPlaceholder?: string;
  exportName?: string;
  toolbar?: ReactNode;
  actions?: (row: T) => ReactNode;
  onRowClick?: (row: T) => void;
  pageSize?: number;
}

export function DataTable<T extends { id: string }>({ rows, columns, loading, searchPlaceholder = "Buscar...", exportName, toolbar, actions, onRowClick, pageSize = 10 }: Props<T>) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);

  const val = (r: T, c: Column<T>) => (c.value ? c.value(r) : (r as Record<string, unknown>)[c.key]) as string | number;

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    let out = s ? rows.filter((r) => columns.some((c) => String(val(r, c) ?? "").toLowerCase().includes(s))) : rows;
    if (sort) {
      const c = columns.find((x) => x.key === sort.key)!;
      out = [...out].sort((a, b) => {
        const x = val(a, c), y = val(b, c);
        return (typeof x === "number" && typeof y === "number" ? x - y : String(x ?? "").localeCompare(String(y ?? ""), "es")) * sort.dir;
      });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, sort, columns]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const cur = Math.min(page, pages - 1);
  const slice = filtered.slice(cur * pageSize, cur * pageSize + pageSize);

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center dark:border-slate-800">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input className="input pl-9" placeholder={searchPlaceholder} value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
        </div>
        <div className="flex flex-1 flex-wrap items-center gap-2 sm:justify-end">
          {toolbar}
          {exportName && (
            <button className="btn-outline" onClick={() => exportCSV(exportName, filtered.map((r) => Object.fromEntries(columns.map((c) => [c.key, val(r, c)]))), columns)}>
              <Download className="h-4 w-4" /> Exportar
            </button>
          )}
        </div>
      </div>
      {loading ? <Spinner /> : filtered.length === 0 ? <Empty text={q ? "Sin resultados para tu búsqueda" : undefined} /> : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800">
            <thead className="bg-slate-50 dark:bg-slate-900/60">
              <tr>
                {columns.map((c) => (
                  <th key={c.key} className={`th cursor-pointer select-none ${c.align === "right" ? "text-right" : c.align === "center" ? "text-center" : ""}`}
                    onClick={() => setSort((s) => (s?.key === c.key ? (s.dir === 1 ? { key: c.key, dir: -1 } : null) : { key: c.key, dir: 1 }))}>
                    <span className="inline-flex items-center gap-1">
                      {c.label}
                      {sort?.key === c.key && (sort.dir === 1 ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)}
                    </span>
                  </th>
                ))}
                {actions && <th className="th text-right">Acciones</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {slice.map((r) => (
                <tr key={r.id} className={`transition hover:bg-slate-50 dark:hover:bg-slate-800/40 ${onRowClick ? "cursor-pointer" : ""}`} onClick={() => onRowClick?.(r)}>
                  {columns.map((c) => (
                    <td key={c.key} className={`td ${c.align === "right" ? "text-right tabular-nums" : c.align === "center" ? "text-center" : ""} ${c.className ?? ""}`}>
                      {c.render ? c.render(r) : String(val(r, c) ?? "")}
                    </td>
                  ))}
                  {actions && <td className="td text-right" onClick={(e) => e.stopPropagation()}><div className="inline-flex gap-1">{actions(r)}</div></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!loading && filtered.length > 0 && (
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-500 dark:border-slate-800">
          <span>{filtered.length} registro{filtered.length !== 1 && "s"}</span>
          <div className="flex items-center gap-1">
            <button className="btn-ghost p-1.5" disabled={cur === 0} onClick={() => setPage(cur - 1)} aria-label="Anterior"><ChevronLeft className="h-4 w-4" /></button>
            <span className="px-2">Página {cur + 1} de {pages}</span>
            <button className="btn-ghost p-1.5" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)} aria-label="Siguiente"><ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>
      )}
    </div>
  );
}
