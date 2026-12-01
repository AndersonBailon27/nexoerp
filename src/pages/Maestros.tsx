import { useState } from "react";
import { AlertTriangle, PackageSearch, Search, SlidersHorizontal } from "lucide-react";
import { consultarDocumento } from "../lib/sunat";
import { CrudPage } from "../components/CrudPage";
import { Badge, Field, Modal, useUI } from "../components/ui";
import { ajustarStock } from "../lib/ops";
import type { Cliente, Empleado, Producto } from "../lib/types";
import { fmtDate, fmtMoney, fmtNum } from "../lib/utils";
import { PARAMS, SISTEMAS } from "../lib/planilla";
import { rucValido } from "../lib/utils";

const docValid = (d: Record<string, unknown>) => {
  const n = String(d.num_doc);
  if (d.tipo_doc === "DNI" && !/^\d{8}$/.test(n)) return "El DNI debe tener 8 dígitos";
  if (d.tipo_doc === "RUC" && !/^(10|15|17|20)\d{9}$/.test(n)) return "El RUC debe tener 11 dígitos y empezar con 10, 15, 17 o 20";
  if (d.tipo_doc === "RUC" && !rucValido(n)) return "El RUC no es válido: el dígito verificador no coincide (revisa que esté bien escrito)";
  return null;
};
const unico = (key: string, label: string) => (d: Record<string, unknown>, rows: Record<string, unknown>[], id?: string) =>
  rows.some((r) => r.id !== id && String(r[key]) === String(d[key])) ? `Ya existe un registro con ese ${label}` : null;

const personaFields = [
  { key: "tipo_doc", label: "Tipo de documento", type: "select" as const, options: ["RUC", "DNI", "CE"], required: true },
  { key: "num_doc", label: "N.° de documento", required: true },
  { key: "razon_social", label: "Razón social / Nombre", required: true, span: 2 as const },
  { key: "email", label: "Correo", type: "email" as const },
  { key: "telefono", label: "Teléfono" },
  { key: "direccion", label: "Dirección", span: 2 as const },
];
const personaCols = [
  { key: "razon_social", label: "Razón social / Nombre", className: "font-medium" },
  { key: "num_doc", label: "Documento", render: (r: Cliente) => <span><Badge>{r.tipo_doc}</Badge> <span className="ml-1 tabular-nums">{r.num_doc}</span></span> },
  { key: "telefono", label: "Teléfono" },
  { key: "email", label: "Correo", className: "text-slate-500" },
];

/** Autocompleta nombre y dirección desde SUNAT (RUC) o RENIEC (DNI). */
function BuscarDocumento({ form, setForm, proveedor }: { form: Record<string, unknown>; setForm: (f: Record<string, unknown>) => void; proveedor?: boolean }) {
  const { toast } = useUI();
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const buscar = async () => {
    setBusy(true); setInfo(null);
    try {
      const d = await consultarDocumento(String(form.num_doc ?? ""));
      setForm({ ...form, tipo_doc: d.tipo, razon_social: d.nombre, direccion: d.direccion || form.direccion, ...(proveedor && d.tipo === "RUC" ? { buen_contribuyente: !!d.buen_contribuyente } : {}) });
      if (d.tipo === "RUC") setInfo(`${d.estado ?? ""} · ${d.condicion ?? ""}${d.agente_retencion ? " · agente de retención" : ""}${d.buen_contribuyente ? " · buen contribuyente" : ""}`);
    } catch (e) { toast(e instanceof Error ? e.message : "No se pudo consultar", "error"); }
    finally { setBusy(false); }
  };
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-brand-50 p-2.5 text-sm dark:bg-brand-500/10">
      <span className="text-brand-800 dark:text-brand-200">Escribe el RUC o DNI abajo y</span>
      <button type="button" className="btn-outline py-1 text-xs" disabled={busy} onClick={buscar}><Search className="h-3.5 w-3.5" /> {busy ? "Buscando..." : "Autocompletar desde SUNAT / RENIEC"}</button>
      {info && <span className={`text-xs ${/ACTIVO · HABIDO/.test(info) ? "text-emerald-700" : "text-red-600"}`}>{info}</span>}
    </div>
  );
}

export function Clientes() {
  return <CrudPage table="clientes" title="Clientes" subtitle="Directorio de clientes para tus comprobantes de venta." singular="Cliente"
    columns={[...personaCols, { key: "lista_precio", label: "Precios", value: (r: Cliente) => r.lista_precio ?? "MINORISTA", render: (r: Cliente) => r.lista_precio === "MAYORISTA" ? <Badge tone="green">Mayorista</Badge> : <span className="text-xs text-slate-400">Minorista</span> }]}
    fields={[...personaFields, { key: "lista_precio", label: "Lista de precios", type: "select", options: ["MINORISTA", "MAYORISTA"] }]} defaults={{ tipo_doc: "RUC", lista_precio: "MINORISTA" }}
    formExtra={(f, set) => <BuscarDocumento form={f} setForm={set} />}
    validate={(d, rows, id) => docValid(d) ?? unico("num_doc", "documento")(d, rows as unknown as Record<string, unknown>[], id)} />;
}

export function Proveedores() {
  return <CrudPage table="proveedores" title="Proveedores" subtitle="Empresas a las que les compras mercadería." singular="Proveedor"
    columns={personaCols} fields={[...personaFields, { key: "cuenta_detraccion", label: "Cta. detracciones (Banco de la Nación)" }, { key: "buen_contribuyente", label: "Buen contribuyente / exceptuado de retención", type: "boolean" }]} defaults={{ tipo_doc: "RUC", buen_contribuyente: false }}
    formExtra={(f, set) => <BuscarDocumento form={f} setForm={set} proveedor />}
    validate={(d, rows, id) => docValid(d) ?? unico("num_doc", "documento")(d, rows as unknown as Record<string, unknown>[], id)} />;
}

function AjusteStock({ p, onDone }: { p: Producto; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [stock, setStock] = useState(p.stock);
  const [motivo, setMotivo] = useState("Inventario físico");
  const { toast } = useUI();
  const save = async () => {
    try { await ajustarStock(p, Number(stock), motivo); toast("Stock ajustado"); setOpen(false); onDone(); }
    catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
  };
  return (
    <>
      <button className="btn-ghost p-1.5" title="Ajustar stock" onClick={() => { setStock(p.stock); setOpen(true); }}><SlidersHorizontal className="h-4 w-4" /></button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Ajustar stock · ${p.nombre}`}
        footer={<><button className="btn-outline" onClick={() => setOpen(false)}>Cancelar</button><button className="btn-primary" onClick={save}>Guardar ajuste</button></>}>
        <div className="space-y-4">
          <p className="text-sm text-slate-500">Stock actual: <b className="text-slate-800 dark:text-slate-100">{p.stock} {p.unidad}</b></p>
          <Field label="Nuevo stock"><input className="input" type="number" min={0} value={stock} onChange={(e) => setStock(Number(e.target.value))} /></Field>
          <Field label="Motivo"><input className="input" value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Field>
          <p className="text-xs text-slate-500">El ajuste quedará registrado en el kardex.</p>
        </div>
      </Modal>
    </>
  );
}

export function Productos() {
  return <CrudPage table="productos" title="Productos e inventario" subtitle="Catálogo, precios y stock disponible." singular="Producto"
    headerExtra={(rows) => {
      const bajos = rows.filter((p) => p.stock <= p.stock_minimo);
      const valor = rows.reduce((a, p) => a + p.stock * p.precio_compra, 0);
      return (
        <div className="mb-4 grid gap-4 sm:grid-cols-3">
          <div className="card flex items-center gap-3 p-4"><PackageSearch className="h-5 w-5 text-brand-600" /><div><p className="text-xs text-slate-500">Productos</p><p className="font-semibold">{rows.length}</p></div></div>
          <div className="card flex items-center gap-3 p-4"><span className="text-lg font-semibold text-emerald-600">S/</span><div><p className="text-xs text-slate-500">Valor del inventario (costo)</p><p className="font-semibold">{fmtMoney(valor)}</p></div></div>
          <div className="card flex items-center gap-3 p-4"><AlertTriangle className="h-5 w-5 text-amber-500" /><div><p className="text-xs text-slate-500">Con stock bajo</p><p className="font-semibold">{bajos.length}</p></div></div>
        </div>
      );
    }}
    columns={[
      { key: "codigo", label: "Código", className: "tabular-nums text-slate-500" },
      { key: "nombre", label: "Producto", className: "font-medium", render: (r: Producto) => <div><p className="font-medium">{r.nombre}</p>{(r.codigo_barras || r.maneja_lotes) && <p className="text-xs text-slate-400">{r.codigo_barras ? `▮▯ ${r.codigo_barras}` : ""}{r.maneja_lotes ? " · con lotes" : ""}</p>}</div> },
      { key: "categoria", label: "Categoría", render: (r: Producto) => <Badge>{r.categoria}</Badge> },
      { key: "precio_compra", label: "P. compra", align: "right", render: (r: Producto) => fmtMoney(r.precio_compra) },
      { key: "precio_venta", label: "P. venta", align: "right", render: (r: Producto) => <div>{fmtMoney(r.precio_venta)}{r.precio_mayorista ? <p className="text-xs text-emerald-600">x mayor {fmtMoney(r.precio_mayorista)}{r.cantidad_mayorista ? ` (desde ${r.cantidad_mayorista})` : ""}</p> : null}</div> },
      { key: "margen", label: "Margen", align: "right", value: (r: Producto) => r.precio_venta ? Math.round(((r.precio_venta - r.precio_compra) / r.precio_venta) * 100) : 0, render: (r: Producto) => `${r.precio_venta ? Math.round(((r.precio_venta - r.precio_compra) / r.precio_venta) * 100) : 0}%` },
      { key: "stock", label: "Stock", align: "right", render: (r: Producto) => (
        <span className="inline-flex items-center gap-2">
          {r.stock <= 0 ? <Badge tone="red">Agotado</Badge> : r.stock <= r.stock_minimo ? <Badge tone="amber">Bajo</Badge> : null}
          <span className="font-medium tabular-nums">{fmtNum(r.stock)}</span><span className="text-xs text-slate-400">{r.unidad}</span>
        </span>) },
    ]}
    fields={[
      { key: "codigo", label: "Código", required: true },
      { key: "nombre", label: "Nombre", required: true },
      { key: "categoria", label: "Categoría", type: "select", options: ["Abarrotes", "Lácteos", "Conservas", "Menestras", "Limpieza", "Bebidas", "Otros"] },
      { key: "unidad", label: "Unidad", type: "select", options: ["UND", "BOL", "BOT", "PAQ", "LAT", "CAJ", "KG", "LT"] },
      { key: "precio_compra", label: "Precio de compra (inc. IGV)", type: "number", required: true },
      { key: "precio_venta", label: "Precio de venta (inc. IGV)", type: "number", required: true },
      { key: "precio_mayorista", label: "Precio por mayor (opcional)", type: "number" },
      { key: "cantidad_mayorista", label: "Precio por mayor desde (unidades)", type: "number", step: "1", hint: "Déjalo en 0 para usarlo solo con clientes mayoristas" },
      { key: "codigo_barras", label: "Código de barras", hint: "Para venderlo escaneando con la cámara o un lector" },
      { key: "maneja_lotes", label: "Controlar lotes y vencimiento", type: "boolean" },
      { key: "stock_minimo", label: "Stock mínimo", type: "number", step: "1" },
      { key: "stock", label: "Stock inicial", type: "number", step: "1" },
    ]}
    defaults={{ categoria: "Abarrotes", unidad: "UND", stock: 0, stock_minimo: 5, precio_compra: 0, precio_venta: 0, precio_mayorista: 0, cantidad_mayorista: 0, codigo_barras: "", maneja_lotes: false }}
    validate={(d, rows, id) => (Number(d.precio_venta) < Number(d.precio_compra) ? "El precio de venta es menor que el de compra" : unico("codigo", "código")(d, rows as unknown as Record<string, unknown>[], id))}
    extraActions={(r, reload) => <AjusteStock p={r} onDone={reload} />} />;
}

export function RRHH() {
  return <CrudPage table="empleados" title="Empleados" subtitle="Personal de la empresa, cargos, remuneraciones y régimen de pensiones." singular="Empleado"
    headerExtra={(rows) => {
      const act = rows.filter((e) => e.estado === "ACTIVO");
      const planilla = act.reduce((a, e) => a + e.sueldo, 0);
      return (
        <div className="mb-4 grid gap-4 sm:grid-cols-3">
          <div className="card p-4"><p className="text-xs text-slate-500">Empleados activos</p><p className="text-lg font-semibold">{act.length}</p></div>
          <div className="card p-4"><p className="text-xs text-slate-500">Planilla mensual (sueldos)</p><p className="text-lg font-semibold">{fmtMoney(planilla)}</p></div>
          <div className="card p-4"><p className="text-xs text-slate-500">EsSalud estimado (9 %, a cargo de la empresa)</p><p className="text-lg font-semibold">{fmtMoney(act.reduce((a, e) => a + Math.max(e.sueldo, PARAMS.RMV), 0) * PARAMS.ESSALUD)}</p></div>
        </div>
      );
    }}
    columns={[
      { key: "nombres", label: "Nombres", className: "font-medium" },
      { key: "dni", label: "DNI", className: "tabular-nums" },
      { key: "cargo", label: "Cargo" },
      { key: "area", label: "Área", render: (r: Empleado) => <Badge tone="blue">{r.area}</Badge> },
      { key: "fecha_ingreso", label: "Ingreso", render: (r: Empleado) => fmtDate(r.fecha_ingreso) },
      { key: "sistema_pension", label: "Pensión", value: (r: Empleado) => r.sistema_pension ?? "ONP", render: (r: Empleado) => <span className="text-slate-500">{r.sistema_pension ?? "ONP"}</span> },
      { key: "sueldo", label: "Sueldo", align: "right", render: (r: Empleado) => fmtMoney(r.sueldo) },
      { key: "estado", label: "Estado", render: (r: Empleado) => <Badge tone={r.estado === "ACTIVO" ? "green" : "gray"}>{r.estado}</Badge> },
    ]}
    fields={[
      { key: "dni", label: "DNI", required: true },
      { key: "nombres", label: "Nombres y apellidos", required: true },
      { key: "cargo", label: "Cargo", required: true },
      { key: "area", label: "Área", type: "select", options: ["Gerencia", "Ventas", "Logística", "Finanzas", "Sistemas", "Otros"] },
      { key: "sueldo", label: "Sueldo mensual (S/)", type: "number", required: true },
      { key: "fecha_ingreso", label: "Fecha de ingreso", type: "date", required: true },
      { key: "sistema_pension", label: "Sistema de pensiones", type: "select", options: SISTEMAS },
      { key: "asignacion_familiar", label: "Asignación familiar (hijos)", type: "select", options: ["NO", "SI"] },
      { key: "estado", label: "Estado", type: "select", options: ["ACTIVO", "CESADO"] },
      { key: "email", label: "Correo con el que entra al ERP", type: "email", hint: "Así podrá ver sus boletas de pago, asistencia y vacaciones" },
      { key: "fecha_cese", label: "Fecha de cese", type: "date" },
    ]}
    defaults={{ area: "Ventas", estado: "ACTIVO", sueldo: PARAMS.RMV, sistema_pension: "ONP", asignacion_familiar: "NO" }}
    validate={(d, rows, id) => (!/^\d{8}$/.test(String(d.dni)) ? "El DNI debe tener 8 dígitos" : Number(d.sueldo) < PARAMS.RMV ? `El sueldo no puede ser menor a la RMV (S/ ${PARAMS.RMV})` : unico("dni", "DNI")(d, rows as unknown as Record<string, unknown>[], id))} />;
}
