import { supabase } from "./supabase";

/** Llama a la función del servidor "nexo-sunat" (los tokens de los servicios quedan solo en el servidor). */
async function llamar<T>(body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error("Disponible al usar el ERP con tu cuenta en la nube (no en modo demo).");
  const { data, error } = await supabase.functions.invoke("nexo-sunat", { body });
  if (error) {
    let msg = error.message;
    try { const ctx = (error as { context?: Response }).context; if (ctx) msg = (await ctx.json()).error ?? msg; } catch { /* sin detalle */ }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data as T;
}

export interface DatosDocumento { tipo: "RUC" | "DNI"; numero: string; nombre: string; direccion?: string; estado?: string; condicion?: string; agente_retencion?: boolean; buen_contribuyente?: boolean }

/** Nombre, dirección y condición de un RUC (SUNAT) o DNI (RENIEC). */
export const consultarDocumento = (numero: string) => llamar<DatosDocumento>({ accion: "documento", numero });
/** Tipo de cambio SUNAT del día (compra y venta). */
export const tipoCambioSunat = (fecha: string) => llamar<{ compra: number; venta: number; fecha: string }>({ accion: "tipo_cambio", fecha });
/** Envía la factura, boleta o nota de crédito a SUNAT mediante el proveedor de facturación. */
export const emitirElectronico = (venta_id: string) => llamar<{ sunat_estado: string; sunat_mensaje: string; sunat_enlace: string | null }>({ accion: "emitir", venta_id });
/** Comunica la baja (anulación) del comprobante ante SUNAT. */
export const anularElectronico = (venta_id: string, motivo: string) => llamar<{ mensaje: string }>({ accion: "anular", venta_id, motivo });
/** Qué integraciones están activas. */
export const estadoIntegraciones = () => llamar<{ consultas: boolean; facturacion: boolean }>({ accion: "estado" });

/** Texto del código QR de SUNAT: RUC|TIPO|SERIE|NUMERO|IGV|TOTAL|FECHA|TIPO DOC CLIENTE|NUM DOC CLIENTE|HASH */
export function textoQR(ruc: string, v: { tipo_comprobante: string; numero: string; igv: number; total: number; fecha: string; cliente_doc: string; sunat_hash?: string | null }) {
  const tipo = v.tipo_comprobante === "FACTURA" ? "01" : v.tipo_comprobante === "BOLETA" ? "03" : v.tipo_comprobante === "NOTA DE CREDITO" ? "07" : "00";
  const [serie, num] = v.numero.split("-");
  const doc = (v.cliente_doc ?? "").replace(/\D/g, "");
  return [ruc, tipo, serie, num, Math.abs(v.igv).toFixed(2), Math.abs(v.total).toFixed(2), v.fecha, doc.length === 11 ? "6" : doc.length === 8 ? "1" : "0", doc || "0", v.sunat_hash ?? ""].join("|") + "|";
}
