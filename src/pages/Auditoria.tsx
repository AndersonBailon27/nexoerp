import { useMemo, useState } from "react";
import { History } from "lucide-react";
import { DataTable } from "../components/DataTable";
import { Badge, PageHeader } from "../components/ui";
import { useTable } from "../lib/hooks";

const TONO = { CREAR: "green", EDITAR: "blue", ELIMINAR: "red" } as const;

/** Historial de cambios: quién creó, editó o eliminó cada registro y cuándo. Solo lo ve el administrador. */
export default function Auditoria() {
  const { rows, loading, error } = useTable("auditoria");
  const [usuario, setUsuario] = useState("");
  const [tabla, setTabla] = useState("");
  const usuarios = useMemo(() => [...new Set(rows.map((r) => r.usuario))].sort(), [rows]);
  const tablas = useMemo(() => [...new Set(rows.map((r) => r.tabla))].sort(), [rows]);
  const lista = rows.filter((r) => (!usuario || r.usuario === usuario) && (!tabla || r.tabla === tabla)).sort((a, b) => b.fecha.localeCompare(a.fecha));

  return (
    <>
      <PageHeader title="Historial de cambios" subtitle="Cada registro que se crea, modifica o elimina queda anotado con el usuario y la hora." />
      {error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-200">{error}</p>}
      <DataTable rows={lista} loading={loading} exportName="historial-cambios" pageSize={20}
        toolbar={<>
          <select className="input w-auto" value={usuario} onChange={(e) => setUsuario(e.target.value)}><option value="">Todos los usuarios</option>{usuarios.map((u) => <option key={u}>{u}</option>)}</select>
          <select className="input w-auto" value={tabla} onChange={(e) => setTabla(e.target.value)}><option value="">Todos los módulos</option>{tablas.map((t) => <option key={t}>{t}</option>)}</select>
        </>}
        columns={[
          { key: "fecha", label: "Fecha y hora", render: (r) => <span className="whitespace-nowrap tabular-nums">{new Date(r.fecha).toLocaleString("es-PE", { dateStyle: "short", timeStyle: "short" })}</span> },
          { key: "usuario", label: "Usuario" },
          { key: "accion", label: "Acción", render: (r) => <Badge tone={TONO[r.accion]}>{r.accion}</Badge> },
          { key: "tabla", label: "Módulo" },
          { key: "resumen", label: "Detalle", render: (r) => <span className="line-clamp-2 text-xs text-slate-600 dark:text-slate-300">{r.resumen}</span> },
        ]} />
      {!loading && !rows.length && <p className="mt-4 flex items-center gap-2 text-sm text-slate-500"><History className="h-4 w-4" /> Los cambios aparecerán aquí a medida que se usen los módulos.</p>}
    </>
  );
}
