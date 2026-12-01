import type { Adelanto, Empleado, LineaPlanilla, Planilla, SistemaPension } from "./types";
import { round2 } from "./utils";

/**
 * Parámetros laborales del régimen general (Perú). Revísalos cuando cambien:
 * - RMV: S/ 1,230 desde el 1 de octubre de 2026 (D.S. 015-2026-TR). Subirá a S/ 1,300 en 2027.
 * - AFP: aporte 10 % + prima de seguro 1.37 % + comisión sobre flujo de cada AFP (SBS, 2026).
 */
export const PARAMS = {
  RMV: 1230,
  ASIG_FAMILIAR: 0.1, // 10 % de la RMV
  ONP: 0.13,
  AFP_APORTE: 0.1,
  AFP_PRIMA: 0.0137,
  AFP_COMISION: { "AFP Habitat": 0.0147, "AFP Integra": 0.0155, "AFP Prima": 0.016, "AFP Profuturo": 0.0169 } as Record<string, number>,
  ESSALUD: 0.09,
  BONIF_EXTRAORDINARIA: 0.09, // Ley 30334: la gratificación paga el 9 % que iría a EsSalud
};

export const SISTEMAS: SistemaPension[] = ["ONP", "AFP Habitat", "AFP Integra", "AFP Prima", "AFP Profuturo"];
export const TIPOS: { k: Planilla["tipo"]; label: string; ayuda: string }[] = [
  { k: "MENSUAL", label: "Planilla mensual", ayuda: "Sueldos del mes con descuentos de pensión y EsSalud." },
  { k: "GRATIFICACION", label: "Gratificación", ayuda: "Julio (ene–jun) y diciembre (jul–dic), más bonificación extraordinaria del 9 %." },
  { k: "CTS", label: "CTS", ayuda: "Depósito de mayo (nov–abr) y noviembre (may–oct)." },
];

export const asignacion = (e: Empleado) => (e.asignacion_familiar === "SI" ? round2(PARAMS.RMV * PARAMS.ASIG_FAMILIAR) : 0);

function pension(bruto: number, sistema: SistemaPension) {
  if (sistema === "ONP") return { aporte: round2(bruto * PARAMS.ONP), prima: 0, comision: 0 };
  return {
    aporte: round2(bruto * PARAMS.AFP_APORTE),
    prima: round2(bruto * PARAMS.AFP_PRIMA),
    comision: round2(bruto * (PARAMS.AFP_COMISION[sistema] ?? 0.016)),
  };
}

/** Meses completos trabajados dentro del rango [desde, hasta] (ambos "YYYY-MM"). */
function mesesCompletos(ingreso: string, desde: string, hasta: string) {
  let n = 0;
  const [y0, m0] = desde.split("-").map(Number);
  const [y1, m1] = hasta.split("-").map(Number);
  for (let y = y0, m = m0; y < y1 || (y === y1 && m <= m1); m === 12 ? (y++, (m = 1)) : m++) {
    const inicioMes = `${y}-${String(m).padStart(2, "0")}-01`;
    if (ingreso <= inicioMes) n++;
  }
  return n;
}

/** Semestre que se paga según el período elegido. */
export function semestre(periodo: string, tipo: Planilla["tipo"]) {
  const [y, m] = periodo.split("-").map(Number);
  if (tipo === "GRATIFICACION") return m <= 7 ? { desde: `${y}-01`, hasta: `${y}-06`, nombre: `Julio ${y} (enero–junio)` } : { desde: `${y}-07`, hasta: `${y}-12`, nombre: `Diciembre ${y} (julio–diciembre)` };
  if (tipo === "CTS") return m <= 5 || m === 12
    ? (m === 12 ? { desde: `${y}-11`, hasta: `${y + 1}-04`, nombre: `Mayo ${y + 1} (nov–abr)` } : { desde: `${y - 1}-11`, hasta: `${y}-04`, nombre: `Mayo ${y} (nov–abr)` })
    : { desde: `${y}-05`, hasta: `${y}-10`, nombre: `Noviembre ${y} (may–oct)` };
  return { desde: periodo, hasta: periodo, nombre: new Date(periodo + "-15").toLocaleDateString("es-PE", { month: "long", year: "numeric" }) };
}

export function calcular(empleados: Empleado[], periodo: string, tipo: Planilla["tipo"]): LineaPlanilla[] {
  const fin = new Date(Number(periodo.slice(0, 4)), Number(periodo.slice(5, 7)), 0).toISOString().slice(0, 10);
  return empleados
    .filter((e) => e.estado === "ACTIVO" && e.fecha_ingreso <= fin)
    .map((e) => {
      const sistema = e.sistema_pension ?? "ONP";
      const asig = asignacion(e);
      const base = { empleado_id: e.id, dni: e.dni, nombres: e.nombres, cargo: e.cargo, sistema_pension: sistema, asignacion: 0, bonificacion: 0, essalud: 0, aporte: 0, prima: 0, comision: 0, dias: 0, meses: 0 };

      if (tipo === "MENSUAL") {
        const dias = e.fecha_ingreso.startsWith(periodo) ? Math.max(0, 30 - Number(e.fecha_ingreso.slice(8, 10)) + 1) : 30;
        const basico = round2((e.sueldo * dias) / 30);
        const asignacionP = round2((asig * dias) / 30);
        const bruto = round2(basico + asignacionP);
        const p = pension(bruto, sistema);
        const descuentos = round2(p.aporte + p.prima + p.comision);
        return { ...base, ...p, dias, basico, asignacion: asignacionP, bruto, descuentos, neto: round2(bruto - descuentos), essalud: round2(Math.max(bruto, PARAMS.RMV) * PARAMS.ESSALUD) };
      }

      const s = semestre(periodo, tipo);
      const meses = Math.min(6, mesesCompletos(e.fecha_ingreso, s.desde, s.hasta));
      const computable = e.sueldo + asig;

      if (tipo === "GRATIFICACION") {
        const basico = round2((e.sueldo * meses) / 6);
        const asignacionP = round2((asig * meses) / 6);
        const grati = basico + asignacionP;
        const bonificacion = round2(grati * PARAMS.BONIF_EXTRAORDINARIA);
        const p = pension(grati, sistema);
        const descuentos = round2(p.aporte + p.prima + p.comision);
        const bruto = round2(grati + bonificacion);
        return { ...base, ...p, meses, basico, asignacion: asignacionP, bonificacion, bruto, descuentos, neto: round2(bruto - descuentos) };
      }

      // CTS: (remuneración computable + 1/6 de la gratificación) / 12 por cada mes del semestre
      const rc = computable + computable / 6;
      const bruto = round2((rc / 12) * meses);
      return { ...base, meses, basico: round2(e.sueldo), asignacion: asig, bonificacion: round2(computable / 6), bruto, descuentos: 0, neto: bruto };
    })
    .filter((l) => l.bruto > 0);
}

/**
 * Descuenta en la planilla mensual las cuotas de adelantos y préstamos aprobados con saldo.
 * Nunca descuenta más que el neto del trabajador ni dos veces en el mismo período.
 */
export function aplicarAdelantos(lineas: LineaPlanilla[], adelantos: Adelanto[], periodo: string, tipo: Planilla["tipo"]): LineaPlanilla[] {
  if (tipo !== "MENSUAL" || !adelantos.length) return lineas;
  const fin = new Date(Number(periodo.slice(0, 4)), Number(periodo.slice(5, 7)), 0).toISOString().slice(0, 10);
  return lineas.map((l) => {
    let disponible = l.neto, total = 0;
    for (const a of cuotasDelPeriodo(adelantos, l.empleado_id, periodo, fin)) {
      const c = round2(Math.min(a.cuota, a.saldo, disponible));
      if (c <= 0) continue;
      total = round2(total + c); disponible = round2(disponible - c);
    }
    return total > 0 ? { ...l, adelantos: total, descuentos: round2(l.descuentos + total), neto: round2(l.neto - total) } : l;
  });
}
/** Adelantos de un trabajador que corresponden descontar en el período (aprobados, con saldo, ya entregados). */
export const cuotasDelPeriodo = (adelantos: Adelanto[], empleadoId: string, periodo: string, fin: string) =>
  adelantos.filter((a) => a.empleado_id === empleadoId && a.estado === "APROBADO" && a.saldo > 0 && a.fecha <= fin && !(a.descuentos ?? []).some((d) => d.periodo === periodo))
    .sort((a, b) => a.fecha.localeCompare(b.fecha));

export const totalAdelantos = (lineas: LineaPlanilla[]) => round2(lineas.reduce((a, l) => a + (l.adelantos ?? 0), 0));

export function totales(lineas: LineaPlanilla[]) {
  return {
    total_bruto: round2(lineas.reduce((a, l) => a + l.bruto, 0)),
    total_descuentos: round2(lineas.reduce((a, l) => a + l.descuentos, 0)),
    total_neto: round2(lineas.reduce((a, l) => a + l.neto, 0)),
    total_essalud: round2(lineas.reduce((a, l) => a + l.essalud, 0)),
  };
}
