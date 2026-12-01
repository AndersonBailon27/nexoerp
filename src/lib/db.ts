import { supabase } from "./supabase";
import type { TableName, Tables } from "./types";
import { uid } from "./utils";
import { buildSeed } from "./seed";

/**
 * Capa de datos única para todo el ERP.
 * - Con Supabase configurado: lee/escribe en tu base PostgreSQL en la nube.
 * - Sin Supabase: "modo demo", guarda en el navegador (localStorage).
 * Las páginas solo usan estas funciones, así que cambiar de modo no toca la interfaz.
 */

const PREFIX = "nexoerp:";

/* ---------------- Historial de cambios (auditoría) ---------------- */
let usuarioActual = "sistema";
export function setUsuarioActual(email: string) { usuarioActual = email || "sistema"; }
const SIN_AUDITAR = new Set<string>(["auditoria", "kardex", "finanzas", "pagos"]); // movimientos derivados: ya quedan en el documento que los origina
const NOMBRE_TABLA: Record<string, string> = {
  ventas: "Venta", compras: "Compra", clientes: "Cliente", proveedores: "Proveedor", productos: "Producto", empleados: "Empleado",
  cotizaciones: "Cotización", planillas: "Planilla", perfiles: "Usuario", empresa: "Empresa", ordenes_compra: "Orden de compra",
  almacenes: "Almacén", traslados: "Traslado", cajas: "Caja", gastos: "Gasto por reembolsar", adelantos: "Adelanto / préstamo", config_privada: "Configuración de integraciones", cuentas_bancarias: "Cuenta bancaria", movimientos_banco: "Movimiento bancario", presupuestos: "Presupuesto", activos: "Activo fijo", lotes: "Lote", asistencias: "Asistencia", vacaciones: "Vacaciones",
};
function describir(r: Record<string, unknown> | undefined) {
  if (!r) return "";
  return String(r.numero ?? r.razon_social ?? r.nombre ?? r.nombres ?? r.email ?? r.periodo ?? r.id ?? "");
}
async function auditar(accion: "CREAR" | "EDITAR" | "ELIMINAR", t: string, id: string, resumen: string) {
  if (SIN_AUDITAR.has(t)) return;
  try {
    await insertSinAuditar("auditoria", { fecha: new Date().toISOString(), usuario: usuarioActual, accion, tabla: NOMBRE_TABLA[t] ?? t, registro_id: id, resumen: resumen.slice(0, 300) });
  } catch { /* el historial nunca debe bloquear la operación */ }
}
const memory: Record<string, unknown[]> = {};

function readLocal<T>(t: TableName): T[] {
  ensureSeed();
  try {
    const raw = localStorage.getItem(PREFIX + t);
    if (raw) return JSON.parse(raw);
  } catch { /* almacenamiento no disponible */ }
  return (memory[t] as T[]) ?? [];
}
function writeLocal(t: TableName, rows: unknown[]) {
  memory[t] = rows;
  try { localStorage.setItem(PREFIX + t, JSON.stringify(rows)); } catch { /* sin almacenamiento: queda en memoria */ }
}

let seeded = false;
function ensureSeed(force = false) {
  if (seeded && !force) return;
  seeded = true;
  let has = false;
  try { has = !!localStorage.getItem(PREFIX + "seeded-v10"); } catch { /* */ }
  if (has && !force) return;
  const seed = buildSeed();
  for (const [t, rows] of Object.entries(seed)) {
    memory[t] = rows;
    try { localStorage.setItem(PREFIX + t, JSON.stringify(rows)); } catch { /* */ }
  }
  try { localStorage.setItem(PREFIX + "seeded-v10", "1"); } catch { /* */ }
}

export function resetDemo() {
  ensureSeed(true);
}

export async function list<K extends TableName>(t: K): Promise<Tables[K][]> {
  if (supabase) {
    // Supabase devuelve máximo 1000 filas por consulta: se piden por bloques para no perder registros
    const todo: Tables[K][] = [];
    for (let desde = 0; ; desde += 1000) {
      const { data, error } = await supabase.from(t).select("*").order("created_at", { ascending: false }).order("id").range(desde, desde + 999);
      if (error) throw error;
      todo.push(...(data as Tables[K][]));
      if (!data || data.length < 1000) break;
    }
    return todo;
  }
  return readLocal<Tables[K]>(t);
}

/** Borra los registros cuyo id empieza con el prefijo (datos de prueba). Devuelve cuántos borró. */
export async function borrarPorPrefijo<K extends TableName>(t: K, prefijo: string): Promise<number> {
  if (supabase) {
    const { count, error } = await supabase.from(t).delete({ count: "exact" }).like("id", `${prefijo}%`);
    if (error) throw new Error(`${t}: ${error.message}`);
    return count ?? 0;
  }
  const filas = readLocal<Tables[K]>(t);
  const quedan = filas.filter((r) => !String(r.id).startsWith(prefijo));
  writeLocal(t, quedan);
  return filas.length - quedan.length;
}

/** Restaura filas desde una copia de seguridad (crea las que faltan y actualiza las existentes por id). */
export async function restaurar<K extends TableName>(t: K, rows: Tables[K][]): Promise<number> {
  if (!rows.length) return 0;
  if (supabase) {
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await supabase.from(t).upsert(rows.slice(i, i + 500) as never, { onConflict: "id", defaultToNull: false }); // campos que falten usan su valor por defecto
      if (error) throw new Error(`${t}: ${error.message}`);
    }
  } else {
    const actuales = readLocal<Tables[K]>(t);
    const ids = new Set(rows.map((r) => r.id));
    writeLocal(t, [...rows, ...actuales.filter((r) => !ids.has(r.id))]);
  }
  return rows.length;
}

export async function insert<K extends TableName>(t: K, row: Omit<Tables[K], "id" | "created_at">): Promise<Tables[K]> {
  const r = await insertSinAuditar(t, row);
  await auditar("CREAR", t, r.id, describir(r as unknown as Record<string, unknown>));
  return r;
}

async function insertSinAuditar<K extends TableName>(t: K, row: Omit<Tables[K], "id" | "created_at">): Promise<Tables[K]> {
  const full = { ...row, id: uid(), created_at: new Date().toISOString() } as Tables[K];
  if (supabase && t === "auditoria") { // el historial solo lo lee el administrador: se inserta sin devolver la fila
    const { error } = await supabase.from(t).insert(full as never);
    if (error) throw error;
    return full;
  }
  if (supabase) {
    const { data, error } = await supabase.from(t).insert(full as never).select().single();
    if (error) throw error;
    return data as Tables[K];
  }
  writeLocal(t, [full, ...readLocal(t)]);
  return full;
}

export async function update<K extends TableName>(t: K, id: string, patch: Partial<Tables[K]>): Promise<void> {
  let nombre = describir(patch as Record<string, unknown>);
  if (!nombre && !SIN_AUDITAR.has(t)) { // para el historial: nombre legible del registro (número, razón social...)
    if (supabase) nombre = describir(((await supabase.from(t).select("*").eq("id", id).maybeSingle()).data ?? undefined) as Record<string, unknown> | undefined);
    else nombre = describir(readLocal<Record<string, unknown>>(t).find((r) => r.id === id));
  }
  if (supabase) {
    const { error } = await supabase.from(t).update(patch as never).eq("id", id);
    if (error) throw error;
  } else writeLocal(t, readLocal<Tables[K]>(t).map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const campos = Object.keys(patch).filter((k) => k !== "stock" && k !== "stock_almacenes");
  if (campos.length) await auditar("EDITAR", t, id, `${nombre || id}: ${campos.map((k) => `${k} = ${/token|clave|password/i.test(k) ? "(oculto)" : JSON.stringify((patch as Record<string, unknown>)[k])?.slice(0, 40)}`).join(", ")}`);
}

export async function remove(t: TableName, id: string): Promise<void> {
  let antes: Record<string, unknown> | undefined;
  if (supabase) {
    const { data } = await supabase.from(t).select("*").eq("id", id).maybeSingle();
    antes = data ?? undefined;
    const { error } = await supabase.from(t).delete().eq("id", id);
    if (error) throw error;
  } else {
    const filas = readLocal<{ id: string }>(t);
    antes = filas.find((r) => r.id === id) as Record<string, unknown> | undefined;
    writeLocal(t, filas.filter((r) => r.id !== id));
  }
  await auditar("ELIMINAR", t, id, describir(antes));
}
