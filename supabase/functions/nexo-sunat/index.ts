// NexoERP · Función del servidor (Supabase Edge Function "nexo-sunat")
// - Consulta RUC / DNI y el tipo de cambio SUNAT (servicio decolecta, con el token guardado en Configuración)
// - Envía facturas, boletas y notas de crédito a SUNAT a través de Nubefact (OSE/PSE), y comunica bajas
// Los tokens nunca llegan al navegador: se leen aquí con la llave de servicio.
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const dmy = (iso: string) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    // Llave de servicio (formato clásico o el nuevo sb_secret_…)
    let llave = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!llave) { try { const ks = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); llave = Object.values(ks)[0] as string ?? ""; } catch { /* */ } }
    const admin = createClient(url, llave, { auth: { persistSession: false } });
    // Quién llama: debe ser un usuario activo del ERP
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: u } = await admin.auth.getUser(jwt);
    if (!u?.user) return json({ error: "Inicia sesión para usar este servicio" }, 401);
    const { data: perfil } = await admin.from("perfiles").select("rol, activo").ilike("email", u.user.email ?? "-").maybeSingle();
    if (!perfil || perfil.rol === "Pendiente" || perfil.activo === false) return json({ error: "Tu usuario aún no está activo" }, 403);

    const body = await req.json();
    const { data: cfg } = await admin.from("config_privada").select("*").eq("id", "principal").maybeSingle();

    // ---------- Consultas (decolecta) ----------
    if (body.accion === "documento" || body.accion === "tipo_cambio") {
      if (!cfg?.consulta_token) return json({ error: "Falta el token de consultas. Agrégalo en Configuración → Integraciones." }, 400);
      const h = { Authorization: `Bearer ${cfg.consulta_token}`, "Content-Type": "application/json" };
      if (body.accion === "tipo_cambio") {
        const r = await fetch(`https://api.decolecta.com/v1/tipo-cambio/sunat?date=${body.fecha}`, { headers: h });
        const d = await r.json();
        if (!r.ok) return json({ error: d?.message ?? d?.error ?? "No se encontró el tipo de cambio" }, 400);
        return json({ compra: Number(d.buy_price ?? d.compra), venta: Number(d.sell_price ?? d.venta), fecha: d.date ?? body.fecha });
      }
      const num = String(body.numero ?? "").replace(/\D/g, "");
      const esRuc = num.length === 11;
      if (!esRuc && num.length !== 8) return json({ error: "Escribe un RUC de 11 dígitos o un DNI de 8" }, 400);
      const r = await fetch(esRuc ? `https://api.decolecta.com/v1/sunat/ruc?numero=${num}` : `https://api.decolecta.com/v1/reniec/dni?numero=${num}`, { headers: h });
      const d = await r.json();
      if (!r.ok) return json({ error: d?.message ?? d?.error ?? "No se encontró el documento" }, 404);
      if (esRuc) return json({
        tipo: "RUC", numero: num, nombre: d.razon_social, direccion: [d.direccion, d.distrito, d.provincia, d.departamento].filter((x: string) => x && x !== "-").join(", "),
        estado: d.estado, condicion: d.condicion, agente_retencion: !!d.es_agente_retencion, buen_contribuyente: !!d.es_buen_contribuyente,
      });
      const nombre = d.full_name ?? [d.first_name ?? d.nombres, d.first_last_name ?? d.apellido_paterno, d.second_last_name ?? d.apellido_materno].filter(Boolean).join(" ");
      return json({ tipo: "DNI", numero: num, nombre });
    }

    // ---------- Facturación electrónica (Nubefact) ----------
    if (body.accion === "emitir" || body.accion === "anular") {
      if (cfg?.facturador !== "NUBEFACT" || !cfg.facturador_ruta || !cfg.facturador_token) return json({ error: "La facturación electrónica no está configurada (Configuración → Integraciones)." }, 400);
      const { data: v } = await admin.from("ventas").select("*").eq("id", body.venta_id).maybeSingle();
      if (!v) return json({ error: "Comprobante no encontrado" }, 404);
      const [serie, correl] = String(v.numero).split("-");
      const tipoCpe = v.tipo_comprobante === "FACTURA" ? 1 : v.tipo_comprobante === "BOLETA" ? 2 : v.tipo_comprobante === "NOTA DE CREDITO" ? 3 : 0;
      if (!tipoCpe) return json({ error: "Las notas de venta no se envían a SUNAT" }, 400);
      const enviar = async (payload: unknown) => {
        const r = await fetch(cfg.facturador_ruta, { method: "POST", headers: { Authorization: `Token token="${cfg.facturador_token}"`, "Content-Type": "application/json" }, body: JSON.stringify(payload) });
        const t = await r.text();
        try { return { ok: r.ok, d: JSON.parse(t) }; } catch { return { ok: false, d: { errors: t.slice(0, 300) } }; }
      };

      if (body.accion === "anular") {
        const { ok, d } = await enviar({ operacion: "generar_anulacion", tipo_de_comprobante: tipoCpe, serie, numero: Number(correl), motivo: body.motivo || "ERROR EN EL COMPROBANTE", codigo_unico: "" });
        if (!ok || d.errors) return json({ error: String(d.errors ?? "No se pudo comunicar la baja") }, 400);
        await admin.from("ventas").update({ sunat_mensaje: `Baja comunicada: ${d.sunat_description ?? "en proceso"}` }).eq("id", v.id);
        return json({ ok: true, mensaje: d.sunat_description ?? "Baja enviada a SUNAT" });
      }

      // Cliente
      const doc = String(v.cliente_doc ?? "").replace(/\D/g, "");
      let cli: Record<string, string> | null = null;
      if (v.cliente_id) { const { data } = await admin.from("clientes").select("direccion, email").eq("id", v.cliente_id).maybeSingle(); cli = data; }
      const signo = v.tipo_comprobante === "NOTA DE CREDITO" ? -1 : 1;
      const items = (v.items ?? []).map((i: { codigo: string; nombre: string; cantidad: number; precio: number; importe: number }) => {
        const total = r2(Math.abs(i.importe));
        const sub = r2(total / 1.18);
        return { unidad_de_medida: "NIU", codigo: i.codigo, descripcion: i.nombre, cantidad: i.cantidad, valor_unitario: r2(i.precio / 1.18), precio_unitario: r2(i.precio),
          descuento: r2(Math.max(0, i.cantidad * i.precio - total) / 1.18) || "", subtotal: sub, tipo_de_igv: 1, igv: r2(total - sub), total, anticipo_regularizacion: false };
      });
      const payload: Record<string, unknown> = {
        operacion: "generar_comprobante", tipo_de_comprobante: tipoCpe, serie, numero: Number(correl), sunat_transaction: 1,
        cliente_tipo_de_documento: doc.length === 11 ? 6 : doc.length === 8 ? 1 : "-", cliente_numero_de_documento: doc || "-",
        cliente_denominacion: v.cliente_nombre, cliente_direccion: cli?.direccion ?? "", cliente_email: cli?.email ?? "",
        fecha_de_emision: dmy(v.fecha), moneda: v.moneda === "USD" ? 2 : 1, tipo_de_cambio: v.moneda === "USD" ? v.tipo_cambio : "",
        porcentaje_de_igv: 18.0, total_gravada: r2(v.subtotal * signo), total_igv: r2(v.igv * signo), total: r2(v.total * signo),
        enviar_automaticamente_a_la_sunat: true, enviar_automaticamente_al_cliente: !!cli?.email, formato_de_pdf: "", items,
        condiciones_de_pago: v.condicion === "CREDITO" ? "CRÉDITO" : "CONTADO", medio_de_pago: v.metodo_pago ?? "",
      };
      if (v.condicion === "CREDITO" && v.vencimiento && tipoCpe === 1) payload.venta_al_credito = [{ cuota: 1, fecha_de_pago: dmy(v.vencimiento), importe: r2(v.total) }];
      if (tipoCpe === 3) {
        const [rs, rn] = String(v.referencia ?? "").split("-");
        payload.documento_que_se_modifica_tipo = rs?.startsWith("F") ? 1 : 2;
        payload.documento_que_se_modifica_serie = rs; payload.documento_que_se_modifica_numero = Number(rn);
        payload.tipo_de_nota_de_credito = 7; // devolución por ítem
      }
      const { ok, d } = await enviar(payload);
      if (!ok || d.errors) {
        await admin.from("ventas").update({ sunat_estado: "ERROR", sunat_mensaje: String(d.errors ?? "Error al enviar").slice(0, 300) }).eq("id", v.id);
        return json({ error: String(d.errors ?? "No se pudo enviar el comprobante") }, 400);
      }
      const estado = d.aceptada_por_sunat ? "ACEPTADO" : d.sunat_responsecode && d.sunat_responsecode !== "0" ? "RECHAZADO" : "OBSERVADO";
      const patch = { sunat_estado: estado, sunat_mensaje: d.sunat_description ?? d.sunat_note ?? "Enviado, SUNAT aún no responde", sunat_enlace: d.enlace_del_pdf ?? d.enlace ?? null, sunat_hash: d.codigo_hash ?? null };
      await admin.from("ventas").update(patch).eq("id", v.id);
      return json({ ok: true, ...patch });
    }

    if (body.accion === "estado") return json({ consultas: !!cfg?.consulta_token, facturacion: cfg?.facturador === "NUBEFACT" && !!cfg?.facturador_token });
    return json({ error: "Acción no reconocida" }, 400);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
