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
  try { has = !!localStorage.getItem(PREFIX + "seeded-v2"); } catch { /* */ }
  if (has && !force) return;
  const seed = buildSeed();
  for (const [t, rows] of Object.entries(seed)) {
    memory[t] = rows;
    try { localStorage.setItem(PREFIX + t, JSON.stringify(rows)); } catch { /* */ }
  }
  try { localStorage.setItem(PREFIX + "seeded-v2", "1"); } catch { /* */ }
}

export function resetDemo() {
  ensureSeed(true);
}

export async function list<K extends TableName>(t: K): Promise<Tables[K][]> {
  if (supabase) {
    const { data, error } = await supabase.from(t).select("*").order("created_at", { ascending: false });
    if (error) throw error;
    return data as Tables[K][];
  }
  return readLocal<Tables[K]>(t);
}

export async function insert<K extends TableName>(t: K, row: Omit<Tables[K], "id" | "created_at">): Promise<Tables[K]> {
  const full = { ...row, id: uid(), created_at: new Date().toISOString() } as Tables[K];
  if (supabase) {
    const { data, error } = await supabase.from(t).insert(full as never).select().single();
    if (error) throw error;
    return data as Tables[K];
  }
  writeLocal(t, [full, ...readLocal(t)]);
  return full;
}

export async function update<K extends TableName>(t: K, id: string, patch: Partial<Tables[K]>): Promise<void> {
  if (supabase) {
    const { error } = await supabase.from(t).update(patch as never).eq("id", id);
    if (error) throw error;
    return;
  }
  writeLocal(t, readLocal<Tables[K]>(t).map((r) => (r.id === id ? { ...r, ...patch } : r)));
}

export async function remove(t: TableName, id: string): Promise<void> {
  if (supabase) {
    const { error } = await supabase.from(t).delete().eq("id", id);
    if (error) throw error;
    return;
  }
  writeLocal(t, readLocal<{ id: string }>(t).filter((r) => r.id !== id));
}
