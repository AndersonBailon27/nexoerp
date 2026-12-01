import * as db from "./db";
import { registrarVenta, sumarACaja } from "./ops";
import type { Venta } from "./types";
import { round2 } from "./utils";

/**
 * Ventas del punto de venta hechas sin internet: se guardan en el celular/PC y se suben solas
 * (con su número oficial) cuando vuelve la conexión.
 */
const COLA = "nexoerp:pos-pendientes";
const CACHE = "nexoerp:pos-cache";

export type VentaPendiente = { idLocal: string; cajaId: string; almacenId: string | null; principal: boolean; efectivo: boolean; datos: Omit<Venta, "id" | "numero" | "subtotal" | "igv" | "total" | "estado" | "created_at" | "pagado">; creada: string };

export const pendientes = (): VentaPendiente[] => { try { return JSON.parse(localStorage.getItem(COLA) ?? "[]"); } catch { return []; } };
const guardarCola = (c: VentaPendiente[]) => { try { localStorage.setItem(COLA, JSON.stringify(c)); } catch { /* sin espacio */ } };
export function encolar(v: Omit<VentaPendiente, "idLocal" | "creada">) {
  const item = { ...v, idLocal: `OFF-${Date.now().toString(36)}`, creada: new Date().toISOString() };
  guardarCola([...pendientes(), item]);
  return item;
}

/** ¿El error es de falta de conexión (no de stock, permisos, etc.)? */
export const esSinConexion = (e: unknown) => !navigator.onLine || /fetch|network|Failed to|conexi[oó]n|timeout/i.test(e instanceof Error ? e.message : String(e));

let sincronizando = false;
/** Sube las ventas pendientes. Devuelve cuántas se subieron y los errores (p. ej. stock que ya no alcanza). */
export async function sincronizar(): Promise<{ subidas: number; errores: string[] }> {
  if (sincronizando || !navigator.onLine) return { subidas: 0, errores: [] };
  sincronizando = true;
  const errores: string[] = [];
  let subidas = 0;
  try {
    for (const p of pendientes()) {
      try {
        const v = await registrarVenta(p.datos);
        if (p.almacenId && !p.principal) {
          const prods = await db.list("productos");
          for (const it of p.datos.items) {
            const x = prods.find((y) => y.id === it.producto_id);
            if (x) await db.update("productos", x.id, { stock_almacenes: { ...(x.stock_almacenes ?? {}), [p.almacenId]: round2((x.stock_almacenes?.[p.almacenId] ?? 0) - it.cantidad) } });
          }
        }
        const caja = (await db.list("cajas")).find((c) => c.id === p.cajaId);
        if (caja) await sumarACaja(caja, v.total, p.efectivo);
        guardarCola(pendientes().filter((x) => x.idLocal !== p.idLocal));
        subidas++;
      } catch (e) {
        if (esSinConexion(e)) break;
        errores.push(`${p.idLocal}: ${e instanceof Error ? e.message : e}`);
      }
    }
  } finally { sincronizando = false; }
  return { subidas, errores };
}

/** Copia local de lo que el POS necesita para seguir vendiendo sin internet. */
export function guardarCache(d: Record<string, unknown[]>) { try { localStorage.setItem(CACHE, JSON.stringify({ ...leerCache(), ...d })); } catch { /* */ } }
export function leerCache(): Record<string, unknown[]> { try { return JSON.parse(localStorage.getItem(CACHE) ?? "{}"); } catch { return {}; } }
