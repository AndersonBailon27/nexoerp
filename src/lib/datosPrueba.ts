import * as db from "./db";
import { buildSeed } from "./seed";
import type { TableName } from "./types";

/**
 * Datos de prueba para la cuenta real: una distribuidora ficticia con clientes, productos, ventas,
 * compras, planillas, bancos, etc. Todo se guarda con el id "prueba-…" para poder borrarlo de un solo
 * golpe sin tocar los registros verdaderos. Usa series propias (F900, B900) para no chocar con las reales.
 */
export const PREFIJO = "prueba-";
const DESDE = (() => { const d = new Date(); d.setMonth(d.getMonth() - 2, 1); return d.toISOString().slice(0, 10); })(); // ~2 meses de historia

// Orden de carga (primero lo que otros registros referencian)
const TABLAS: TableName[] = ["clientes", "proveedores", "productos", "almacenes", "empleados", "cuentas_bancarias", "activos", "presupuestos",
  "ventas", "compras", "cotizaciones", "ordenes_compra", "pagos", "finanzas", "kardex", "traslados", "cajas", "lotes", "movimientos_banco",
  "planillas", "asistencias", "vacaciones", "gastos", "adelantos"];
const CON_FECHA: Partial<Record<TableName, string>> = { ventas: "fecha", finanzas: "fecha", pagos: "fecha", kardex: "fecha", asistencias: "fecha" };

/** Cambia cada id (como valor o como clave de objeto) por su versión con prefijo. */
function remapear(v: unknown, ids: Map<string, string>): unknown {
  if (typeof v === "string") return ids.get(v) ?? v;
  if (Array.isArray(v)) return v.map((x) => remapear(x, ids));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [ids.get(k) ?? k, remapear(x, ids)]));
  return v;
}
/** Series propias de prueba para que la numeración real no choque. */
const SERIES: [RegExp, string][] = [[/^F001-/, "F900-"], [/^B001-/, "B900-"], [/^NV01-/, "NV90-"], [/^OC-/, "OCP-"], [/^COT-/, "COTP-"], [/^PED-/, "PEDP-"], [/^TRA-/, "TRAP-"]];
const serie = (s: unknown) => (typeof s === "string" ? SERIES.reduce((a, [re, r]) => a.replace(re, r), s) : s);
const CAMPOS_NUM = ["numero", "documento_numero", "referencia", "compra_numero", "cotizacion_numero", "factura_numero"];

export async function cargarDatosPrueba(email: string, nombre: string, avance: (m: string) => void) {
  const seed = buildSeed() as unknown as Record<string, Record<string, unknown>[]>;
  const ids = new Map<string, string>();
  for (const t of TABLAS) for (const r of seed[t] ?? []) if (r.id !== "alm-principal") ids.set(String(r.id), PREFIJO + r.id);

  // Para no chocar con lo que ya existe
  const [planillasReales, productosReales] = await Promise.all([db.list("planillas"), db.list("productos")]);
  const codigos = new Set(productosReales.map((p) => p.codigo));

  let total = 0;
  for (const t of TABLAS) {
    let filas = (seed[t] ?? []).filter((r) => r.id !== "alm-principal");
    const campoFecha = CON_FECHA[t];
    if (campoFecha) filas = filas.filter((r) => String(r[campoFecha]).slice(0, 10) >= DESDE);
    if (t === "planillas") filas = filas.filter((r) => !planillasReales.some((p) => p.periodo === r.periodo && p.tipo === r.tipo));
    filas = filas.map((r) => {
      const n = remapear(r, ids) as Record<string, unknown>;
      for (const c of CAMPOS_NUM) if (c in n) n[c] = serie(n[c]);
      if (Array.isArray(n.items)) n.items = (n.items as Record<string, unknown>[]).map((i) => ({ ...i, codigo: codigos.has(String(i.codigo)) ? `T-${i.codigo}` : i.codigo }));
      if (t === "productos" && codigos.has(String(n.codigo))) n.codigo = `T-${n.codigo}`;
      if (t === "almacenes") n.principal = false;
      if (t === "gastos") { n.usuario = email; n._estado = n.estado; n.estado = "PENDIENTE"; } // las reglas solo dejan crear gastos propios y pendientes
      return n;
    });
    if (!filas.length) continue;
    avance(`Cargando ${t} (${filas.length})…`);
    const estados = filas.map((f) => [f.id, f._estado] as const);
    filas.forEach((f) => delete f._estado);
    await db.restaurar(t, filas as never);
    if (t === "gastos") for (const [id, e] of estados) if (e && e !== "PENDIENTE") await db.update("gastos", String(id), { estado: e as never, revisado_por: nombre });
    total += filas.length;
  }
  return total;
}

export async function borrarDatosPrueba(avance: (m: string) => void) {
  let total = 0;
  for (const t of [...TABLAS].reverse()) { avance(`Borrando ${t}…`); total += await db.borrarPorPrefijo(t, PREFIJO); }
  return total;
}

export async function hayDatosPrueba() {
  return (await db.list("clientes")).some((c) => c.id.startsWith(PREFIJO));
}
