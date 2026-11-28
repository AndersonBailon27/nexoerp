import { useMemo, useState } from "react";
import { DataTable } from "../components/DataTable";
import { Badge, PageHeader } from "../components/ui";
import { useTable } from "../lib/hooks";
import { fmtNum } from "../lib/utils";

export default function Kardex() {
  const { rows, loading } = useTable("kardex");
  const productos = useTable("productos");
  const [prod, setProd] = useState("");
  const [tipo, setTipo] = useState("");
  const lista = useMemo(() => rows.filter((r) => (!prod || r.producto_id === prod) && (!tipo || r.tipo === tipo)), [rows, prod, tipo]);

  return (
    <>
      <PageHeader title="Kardex de inventario" subtitle="Historial de entradas, salidas y ajustes de cada producto." />
      <DataTable rows={lista} loading={loading} exportName="kardex" pageSize={15} searchPlaceholder="Buscar por producto o referencia..."
        toolbar={<>
          <select className="input w-auto max-w-[220px]" value={prod} onChange={(e) => setProd(e.target.value)}>
            <option value="">Todos los productos</option>
            {productos.rows.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
          <select className="input w-auto" value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="">Todos los movimientos</option><option>ENTRADA</option><option>SALIDA</option><option>AJUSTE</option>
          </select>
        </>}
        columns={[
          { key: "fecha", label: "Fecha y hora", value: (r) => r.fecha, render: (r) => new Date(r.fecha).toLocaleString("es-PE", { dateStyle: "medium", timeStyle: "short" }) },
          { key: "producto_nombre", label: "Producto", className: "font-medium" },
          { key: "tipo", label: "Movimiento", render: (r) => <Badge tone={r.tipo === "ENTRADA" ? "green" : r.tipo === "SALIDA" ? "blue" : "amber"}>{r.tipo}</Badge> },
          { key: "cantidad", label: "Cantidad", align: "right", render: (r) => {
            const signo = r.tipo === "ENTRADA" ? "+" : r.tipo === "SALIDA" ? "−" : r.cantidad > 0 ? "+" : "";
            return <span className={r.tipo === "SALIDA" || r.cantidad < 0 ? "text-red-600" : "text-emerald-600"}>{signo}{fmtNum(r.tipo === "AJUSTE" ? r.cantidad : Math.abs(r.cantidad))}</span>;
          } },
          { key: "stock_resultante", label: "Saldo", align: "right", className: "font-medium" },
          { key: "referencia", label: "Referencia", className: "text-slate-500 tabular-nums" },
        ]} />
    </>
  );
}
