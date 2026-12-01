import * as db from "./db";
import { supabase } from "./supabase";
import { PARAMS } from "./planilla";
import type { Asistencia, Empleado, LineaPlanilla, Planilla, Vacacion } from "./types";
import { round2, today } from "./utils";

/** Hora de ingreso del personal; marcar después de la tolerancia cuenta como tardanza. */
export const HORA_INGRESO = "08:00";
export const TOLERANCIA_MIN = 10;
export const horaActual = () => new Date().toTimeString().slice(0, 5);
export const esTardanza = (hora: string) => {
  const [h, m] = HORA_INGRESO.split(":").map(Number);
  const [hh, mm] = hora.split(":").map(Number);
  return hh * 60 + mm > h * 60 + m + TOLERANCIA_MIN;
};

/** Ficha del trabajador que inició sesión (por su correo). */
export async function miEmpleado(email: string): Promise<Empleado | null> {
  if (supabase) {
    const { data, error } = await supabase.rpc("mi_empleado");
    if (error) throw error;
    return ((data as Empleado[]) ?? [])[0] ?? null;
  }
  return (await db.list("empleados")).find((e) => (e.email ?? "").toLowerCase() === email.toLowerCase() && e.estado === "ACTIVO") ?? null;
}

export type Boleta = { planilla_id: string; periodo: string; tipo: Planilla["tipo"]; estado: Planilla["estado"]; linea: LineaPlanilla };
/** Boletas de pago del trabajador (sin ver las de los demás). */
export async function misBoletas(emp: Empleado): Promise<Boleta[]> {
  if (supabase) {
    const { data, error } = await supabase.rpc("mis_boletas");
    if (error) throw error;
    return (data as Boleta[]) ?? [];
  }
  return (await db.list("planillas")).flatMap((p) => p.detalle.filter((l) => l.empleado_id === emp.id).map((linea) => ({ planilla_id: p.id, periodo: p.periodo, tipo: p.tipo, estado: p.estado, linea })))
    .sort((a, b) => b.periodo.localeCompare(a.periodo));
}

/* ---------------- Vacaciones (régimen general: 30 días por año completo) ---------------- */

const mesesEntre = (desde: string, hasta: string) => {
  const a = new Date(desde + "T12:00:00"), b = new Date(hasta + "T12:00:00");
  let m = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
  if (b.getDate() < a.getDate()) m--;
  return Math.max(0, m);
};
export const diasEntre = (desde: string, hasta: string) => Math.round((new Date(hasta + "T12:00:00").getTime() - new Date(desde + "T12:00:00").getTime()) / 86400000) + 1;

/** Solo las vacaciones descuentan del saldo; permisos, descansos médicos y licencias no. */
export const esVacacion = (v: Vacacion) => (v.tipo ?? "VACACIONES") === "VACACIONES";
export const TIPOS_AUSENCIA = ["VACACIONES", "PERMISO", "DESCANSO MÉDICO", "LICENCIA"] as const;
export const TIPOS_CONTRATO = ["INDETERMINADO", "PLAZO FIJO", "PARCIAL", "PRÁCTICAS", "LOCACIÓN"] as const;
export const BANCOS = ["BCP", "BBVA", "Interbank", "Scotiabank", "Banco de la Nación", "BanBif", "Pichincha", "Caja Arequipa", "Otro"];

/** Edad en años cumplidos. */
export const edad = (nac: string, al = today()) => {
  const a = new Date(nac + "T12:00:00"), b = new Date(al + "T12:00:00");
  return b.getFullYear() - a.getFullYear() - (b.getMonth() < a.getMonth() || (b.getMonth() === a.getMonth() && b.getDate() < a.getDate()) ? 1 : 0);
};
/** Tiempo de servicio legible: "3 años y 4 meses". */
export const antiguedad = (ingreso: string, al = today()) => {
  const m = mesesEntre(ingreso, al), a = Math.floor(m / 12), r = m % 12;
  return [a && `${a} año${a > 1 ? "s" : ""}`, r && `${r} mes${r > 1 ? "es" : ""}`].filter(Boolean).join(" y ") || "Menos de un mes";
};
/** Días que faltan para una fecha (negativo si ya pasó). */
export const diasHasta = (fecha: string, desde = today()) => Math.round((new Date(fecha + "T12:00:00").getTime() - new Date(desde + "T12:00:00").getTime()) / 86400000);

export function saldoVacaciones(e: Empleado, vacaciones: Vacacion[], al = today()) {
  const anios = Math.floor(mesesEntre(e.fecha_ingreso, al) / 12);
  const ganados = anios * 30;
  const vacs = vacaciones.filter(esVacacion);
  const gozados = vacs.filter((v) => v.empleado_id === e.id && v.estado === "APROBADA").reduce((a, v) => a + v.dias, 0);
  const pendientesAprob = vacs.filter((v) => v.empleado_id === e.id && v.estado === "PENDIENTE").reduce((a, v) => a + v.dias, 0);
  const mesesTruncos = mesesEntre(e.fecha_ingreso, al) % 12;
  return { anios, ganados, gozados, disponibles: Math.max(0, ganados - gozados), pendientesAprob, mesesTruncos };
}

/* ---------------- Liquidación de beneficios sociales ---------------- */

export interface Liquidacion {
  empleado: Empleado; cese: string; motivo: string;
  remuneracion: { dias: number; monto: number };
  cts: { meses: number; dias: number; computable: number; monto: number; desde: string };
  gratificacion: { meses: number; monto: number; bonificacion: number };
  vacaciones: { truncas: number; pendientes: number; diasPendientes: number; mesesTruncos: number };
  descuentos: number; total: number; sistema: string;
}

/** Calcula la liquidación al cese (régimen general). Montos referenciales: revísalos con tu contador. */
export function calcularLiquidacion(e: Empleado, cese: string, motivo: string, vacaciones: Vacacion[]): Liquidacion {
  const asig = e.asignacion_familiar === "SI" ? round2(PARAMS.RMV * PARAMS.ASIG_FAMILIAR) : 0;
  const rc = e.sueldo + asig;
  const y = Number(cese.slice(0, 4)), m = Number(cese.slice(5, 7)), d = Number(cese.slice(8, 10));
  // Día siguiente al cese: así un mes trabajado completo (del 1 al 30) cuenta como mes completo
  const sigD = new Date(cese + "T12:00:00"); sigD.setDate(sigD.getDate() + 1);
  const sig = sigD.toISOString().slice(0, 10);
  // Remuneración de los días trabajados del mes del cese
  const diasMes = Math.min(30, d);
  const remu = round2((rc / 30) * diasMes);
  // Gratificación trunca: meses completos del semestre (ene–jun o jul–dic)
  const iniSem = m <= 6 ? `${y}-01-01` : `${y}-07-01`;
  const desdeG = e.fecha_ingreso > iniSem ? e.fecha_ingreso : iniSem;
  const mesesG = Math.min(6, mesesEntre(desdeG, sig));
  const grati = round2((rc / 6) * mesesG);
  const bonif = round2(grati * PARAMS.BONIF_EXTRAORDINARIA);
  // CTS trunca: desde el último depósito (1 nov o 1 may) hasta el cese
  const iniCts = m >= 11 ? `${y}-11-01` : m >= 5 ? `${y}-05-01` : `${y - 1}-11-01`;
  const desdeC = e.fecha_ingreso > iniCts ? e.fecha_ingreso : iniCts;
  const mesesC = mesesEntre(desdeC, sig);
  const intermedia = new Date(desdeC + "T12:00:00"); intermedia.setMonth(intermedia.getMonth() + mesesC);
  const diasC = Math.min(29, Math.max(0, diasEntre(intermedia.toISOString().slice(0, 10), cese)));
  const compCts = rc + rc / 6;
  const cts = round2((compCts / 12) * mesesC + (compCts / 360) * diasC);
  // Vacaciones: no gozadas de años completos + truncas por los meses desde el último aniversario
  const sv = saldoVacaciones(e, vacaciones, sig);
  const vacPend = round2((rc / 30) * sv.disponibles);
  const vacTruncas = round2((rc / 12) * sv.mesesTruncos);
  // Aporte de pensión (ONP/AFP) sobre remuneración, vacaciones y gratificación; la CTS y la bonificación extraordinaria no aportan
  const afecto = remu + vacPend + vacTruncas + grati;
  const sistema = e.sistema_pension ?? "ONP";
  const tasa = sistema === "ONP" ? PARAMS.ONP : PARAMS.AFP_APORTE + PARAMS.AFP_PRIMA + (PARAMS.AFP_COMISION[sistema] ?? 0.016);
  const descuentos = round2(afecto * tasa);
  const total = round2(remu + grati + bonif + cts + vacPend + vacTruncas - descuentos);
  return {
    empleado: e, cese, motivo, sistema,
    remuneracion: { dias: diasMes, monto: remu },
    cts: { meses: mesesC, dias: diasC, computable: round2(compCts), monto: cts, desde: desdeC },
    gratificacion: { meses: mesesG, monto: grati, bonificacion: bonif },
    vacaciones: { truncas: vacTruncas, pendientes: vacPend, diasPendientes: sv.disponibles, mesesTruncos: sv.mesesTruncos },
    descuentos, total,
  };
}

/** Resumen de asistencia del mes por trabajador. */
export function resumenAsistencia(asis: Asistencia[], empleadoId: string, periodo: string) {
  const r = asis.filter((a) => a.empleado_id === empleadoId && a.fecha.startsWith(periodo));
  return { presentes: r.filter((a) => a.estado === "PRESENTE" || a.estado === "TARDANZA").length, tardanzas: r.filter((a) => a.estado === "TARDANZA").length, faltas: r.filter((a) => a.estado === "FALTA").length, permisos: r.filter((a) => a.estado === "PERMISO" || a.estado === "VACACIONES").length };
}
