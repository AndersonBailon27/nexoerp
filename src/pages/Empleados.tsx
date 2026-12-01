import { useState } from "react";
import { Cake, FileSignature, IdCard, Printer, Users, Wallet } from "lucide-react";
import { CrudPage } from "../components/CrudPage";
import { Datos, Firmas, Membrete, PieDoc, useEmpresa } from "../components/Documento";
import { Badge, Modal, StatCard } from "../components/ui";
import { imprimir } from "../lib/imprimir";
import { asignacion, PARAMS, SISTEMAS } from "../lib/planilla";
import { antiguedad, BANCOS, diasHasta, edad, TIPOS_CONTRATO } from "../lib/personal";
import type { Empleado } from "../lib/types";
import { fmtDate, fmtMoney, today } from "../lib/utils";

const AREAS = ["Gerencia", "Administración", "Ventas", "Logística", "Finanzas", "Recursos Humanos", "Producción", "Sistemas", "Otros"];

function contratoBadge(e: Empleado) {
  if (e.estado === "CESADO") return <Badge>Cesado</Badge>;
  if (!e.fin_contrato) return <Badge tone="green">{e.tipo_contrato === "INDETERMINADO" || !e.tipo_contrato ? "Indeterminado" : e.tipo_contrato}</Badge>;
  const d = diasHasta(e.fin_contrato);
  return <span className="inline-flex flex-col items-start gap-0.5"><Badge tone={d < 0 ? "red" : d <= 30 ? "amber" : "blue"}>{e.tipo_contrato ?? "Plazo fijo"}</Badge>
    <span className={d <= 30 ? "text-[11px] font-medium text-amber-600" : "text-[11px] text-slate-400"}>{d < 0 ? `venció ${fmtDate(e.fin_contrato)}` : `hasta ${fmtDate(e.fin_contrato)}`}</span></span>;
}

/** Ficha (legajo) imprimible del trabajador. */
function Ficha({ e }: { e: Empleado }) {
  const [open, setOpen] = useState(false);
  const emp = useEmpresa();
  return (
    <span onClick={(ev) => ev.stopPropagation()}>
      <button className="btn-ghost p-1.5 text-brand-600" title="Ficha del trabajador" onClick={(ev) => { ev.stopPropagation(); setOpen(true); }}><IdCard className="h-4 w-4" /></button>
      <Modal open={open} onClose={() => setOpen(false)} title="Ficha del trabajador" size="lg" footer={<button className="btn-primary" onClick={imprimir}><Printer className="h-4 w-4" /> Imprimir / PDF</button>}>
        {open && <div id="print-area" className="bg-white text-left text-sm text-slate-800 dark:bg-transparent dark:text-slate-100">
          <Membrete emp={emp} titulo="Ficha del trabajador" numero={`DNI ${e.dni}`}
            extra={<p className={`mx-3 mb-2 rounded px-2 py-0.5 text-[10px] font-bold ${e.estado === "ACTIVO" ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700"}`}>{e.estado}</p>} />
          <Datos titulo="Datos personales" filas={[
            ["Apellidos y nombres", <b key="n">{e.nombres}</b>], ["DNI", e.dni],
            ["Fecha de nacimiento", e.fecha_nacimiento ? `${fmtDate(e.fecha_nacimiento)} (${edad(e.fecha_nacimiento)} años)` : "—"], ["Teléfono", e.telefono || "—"],
            ["Dirección", e.direccion || "—"], ["Correo (acceso al ERP)", e.email || "—"],
          ]} />
          <Datos className="mt-3" titulo="Datos laborales" filas={[
            ["Cargo", e.cargo], ["Área", e.area],
            ["Fecha de ingreso", fmtDate(e.fecha_ingreso)], ["Tiempo de servicios", antiguedad(e.fecha_ingreso, e.fecha_cese ?? today())],
            ["Tipo de contrato", e.tipo_contrato ?? "—"], ["Fin de contrato", e.fin_contrato ? fmtDate(e.fin_contrato) : "Indeterminado"],
            ["Remuneración básica", fmtMoney(e.sueldo)], ["Asignación familiar", e.asignacion_familiar === "SI" ? fmtMoney(asignacion(e)) : "No"],
            ...(e.fecha_cese ? [["Fecha de cese", fmtDate(e.fecha_cese)] as [string, string]] : []),
          ]} />
          <Datos className="mt-3" titulo="Pensión y pago" filas={[
            ["Sistema de pensiones", e.sistema_pension ?? "ONP"], ["CUSPP", e.cuspp || (e.sistema_pension === "ONP" ? "No aplica" : "—")],
            ["Banco", e.banco || "—"], ["Cuenta sueldo", e.cuenta_sueldo || "—"], ["CCI", e.cci || "—"], ["Seguro de salud", "EsSalud (régimen regular)"],
          ]} />
          <Datos className="mt-3" titulo="Contacto de emergencia" filas={[["Nombre y parentesco", e.contacto_emergencia || "—"], ["Teléfono", e.telefono_emergencia || "—"]]} />
          <p className="mt-4 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">Declaro que la información consignada es verdadera y me comprometo a comunicar a la empresa cualquier cambio en mis datos personales, domicilio o derechohabientes.</p>
          <Firmas izq={[emp?.razon_social ?? "Empleador", "Recursos Humanos"]} der={[e.nombres, `Trabajador · DNI ${e.dni}`]} />
          <PieDoc>Legajo personal del trabajador. Emitido el {fmtDate(today())}.</PieDoc>
        </div>}
      </Modal>
    </span>
  );
}

/** Empleados: legajo completo de cada trabajador. */
export default function Empleados() {
  return <CrudPage table="empleados" title="Empleados y legajo" subtitle="Datos personales, contrato, remuneración, pensión, cuenta sueldo y contacto de emergencia de cada trabajador." singular="Empleado"
    headerExtra={(rows) => {
      const act = rows.filter((e) => e.estado === "ACTIVO");
      const porVencer = act.filter((e) => e.fin_contrato && diasHasta(e.fin_contrato) <= 30);
      const cumple = act.filter((e) => e.fecha_nacimiento?.slice(5, 7) === today().slice(5, 7));
      return (
        <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Empleados activos" value={String(act.length)} icon={<Users className="h-4 w-4" />} hint={`${rows.length - act.length} cesado(s)`} />
          <StatCard label="Planilla mensual" value={fmtMoney(act.reduce((a, e) => a + e.sueldo + asignacion(e), 0))} icon={<Wallet className="h-4 w-4" />} tone="green"
            hint={`EsSalud aprox. ${fmtMoney(act.reduce((a, e) => a + Math.max(e.sueldo, PARAMS.RMV), 0) * PARAMS.ESSALUD)}`} />
          <StatCard label="Contratos por vencer (30 días)" value={String(porVencer.length)} icon={<FileSignature className="h-4 w-4" />} tone={porVencer.length ? "amber" : "green"} hint={porVencer[0] ? porVencer[0].nombres : "Ninguno"} />
          <StatCard label="Cumpleaños del mes" value={String(cumple.length)} icon={<Cake className="h-4 w-4" />} tone="red" hint={cumple.map((e) => e.nombres.split(" ")[0]).join(", ") || "Ninguno"} />
        </div>
      );
    }}
    columns={[
      { key: "nombres", label: "Trabajador", render: (r: Empleado) => <div><p className="font-medium">{r.nombres}</p><p className="text-xs text-slate-400">DNI {r.dni}{r.telefono ? ` · ${r.telefono}` : ""}</p></div> },
      { key: "cargo", label: "Cargo y área", render: (r: Empleado) => <div><p>{r.cargo}</p><p className="text-xs text-slate-400">{r.area}</p></div> },
      { key: "fecha_ingreso", label: "Ingreso", render: (r: Empleado) => <div><p className="tabular-nums">{fmtDate(r.fecha_ingreso)}</p><p className="text-xs text-slate-400">{antiguedad(r.fecha_ingreso, r.fecha_cese ?? today())}</p></div> },
      { key: "tipo_contrato", label: "Contrato", value: (r: Empleado) => r.tipo_contrato ?? "", render: contratoBadge },
      { key: "sistema_pension", label: "Pensión", value: (r: Empleado) => r.sistema_pension ?? "ONP", render: (r: Empleado) => <span className="text-slate-500">{r.sistema_pension ?? "ONP"}</span> },
      { key: "sueldo", label: "Sueldo", align: "right", render: (r: Empleado) => <span className="font-medium tabular-nums">{fmtMoney(r.sueldo)}</span> },
      { key: "estado", label: "Estado", render: (r: Empleado) => <Badge tone={r.estado === "ACTIVO" ? "green" : "gray"}>{r.estado}</Badge> },
    ]}
    fields={[
      { key: "dni", label: "DNI", required: true, seccion: "Datos personales" },
      { key: "nombres", label: "Apellidos y nombres", required: true },
      { key: "fecha_nacimiento", label: "Fecha de nacimiento", type: "date" },
      { key: "telefono", label: "Celular" },
      { key: "direccion", label: "Dirección", span: 2 },
      { key: "email", label: "Correo con el que entra al ERP", type: "email", span: 2, hint: "Así podrá marcar asistencia y ver sus boletas, vacaciones y adelantos en Mi portal" },
      { key: "cargo", label: "Cargo", required: true, seccion: "Datos laborales" },
      { key: "area", label: "Área", type: "select", options: AREAS },
      { key: "fecha_ingreso", label: "Fecha de ingreso", type: "date", required: true },
      { key: "tipo_contrato", label: "Tipo de contrato", type: "select", options: [...TIPOS_CONTRATO] },
      { key: "fin_contrato", label: "Fin de contrato", type: "date", hint: "Déjalo vacío si es indeterminado" },
      { key: "estado", label: "Estado", type: "select", options: ["ACTIVO", "CESADO"] },
      { key: "sueldo", label: "Sueldo mensual (S/)", type: "number", required: true, seccion: "Remuneración y pensión" },
      { key: "asignacion_familiar", label: "Asignación familiar (hijos menores)", type: "select", options: ["NO", "SI"] },
      { key: "sistema_pension", label: "Sistema de pensiones", type: "select", options: SISTEMAS },
      { key: "cuspp", label: "CUSPP (solo AFP)" },
      { key: "banco", label: "Banco", type: "select", options: ["", ...BANCOS], seccion: "Cuenta sueldo" },
      { key: "cuenta_sueldo", label: "N.° de cuenta" },
      { key: "cci", label: "CCI (20 dígitos)", span: 2 },
      { key: "contacto_emergencia", label: "Nombre y parentesco", seccion: "Contacto de emergencia" },
      { key: "telefono_emergencia", label: "Teléfono" },
      { key: "fecha_cese", label: "Fecha de cese", type: "date", seccion: "Cese", hint: "Para cesar con liquidación usa Recursos humanos → Liquidaciones" },
    ]}
    defaults={{ area: "Ventas", estado: "ACTIVO", sueldo: PARAMS.RMV, sistema_pension: "ONP", asignacion_familiar: "NO", tipo_contrato: "INDETERMINADO", banco: "" }}
    validate={(d, rows, id) => {
      if (!/^\d{8}$/.test(String(d.dni))) return "El DNI debe tener 8 dígitos";
      if (Number(d.sueldo) < PARAMS.RMV && d.tipo_contrato !== "PARCIAL" && d.tipo_contrato !== "PRÁCTICAS" && d.tipo_contrato !== "LOCACIÓN") return `El sueldo no puede ser menor a la RMV (S/ ${PARAMS.RMV})`;
      if (d.tipo_contrato === "PLAZO FIJO" && !d.fin_contrato) return "Un contrato a plazo fijo necesita fecha de fin";
      if (d.fin_contrato && String(d.fin_contrato) < String(d.fecha_ingreso)) return "El fin de contrato es anterior al ingreso";
      if (d.cci && !/^\d{20}$/.test(String(d.cci).replace(/\D/g, ""))) return "El CCI debe tener 20 dígitos";
      if (d.telefono && !/^9\d{8}$/.test(String(d.telefono).replace(/\s/g, ""))) return "El celular debe tener 9 dígitos y empezar con 9";
      return rows.some((r) => r.id !== id && r.dni === String(d.dni)) ? "Ya existe un trabajador con ese DNI" : null;
    }}
    extraActions={(r) => <Ficha e={r} />} />;
}
