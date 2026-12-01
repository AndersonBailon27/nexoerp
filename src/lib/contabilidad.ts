import type { Activo, Compra, MovFinanza, Pago, Planilla, Producto, Proveedor, Venta } from "./types";
import { enSoles, round2 } from "./utils";

/* ===================================================================== */
/*  PLE de SUNAT: Registro de Ventas (14.1) y Registro de Compras (8.1)   */
/* ===================================================================== */

const f2 = (n: number) => (Math.round((Number(n) || 0) * 100) / 100).toFixed(2);
const dmy = (iso?: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");
const limpia = (s: string) => (s ?? "").replace(/[|\r\n]+/g, " ").trim().slice(0, 100);

export function serieNumero(doc: string): { serie: string; numero: string } {
  const m = (doc ?? "").toUpperCase().match(/([A-Z0-9]{1,4})\s*[-–]\s*0*(\d{1,8})/);
  return m ? { serie: m[1].padStart(4, "0"), numero: m[2] } : { serie: "0000", numero: (doc ?? "").replace(/\D/g, "") || "0" };
}
const tipoDocId = (doc: string) => (/^\d{11}$/.test(doc) ? "6" : /^\d{8}$/.test(doc) ? "1" : "0");

/** Nombre oficial del archivo: LE + RUC + AAAA + MM + 00 + libro + 00 + 1 + (1 con datos | 0 sin datos) + 1 (soles) + 1. */
export const nombrePLE = (ruc: string, periodo: string, libro: "140100" | "080100", conDatos: boolean) =>
  `LE${ruc}${periodo.replace("-", "")}00${libro}001${conDatos ? 1 : 0}11.txt`;

export interface FilaPLE { campos: string[]; doc: string; tercero: string; base: number; igv: number; total: number }

/** Registro de Ventas e Ingresos, formato 14.1 (35 campos). Las notas de venta no son comprobantes de pago y no se incluyen. */
export function registroVentas(ventas: Venta[], periodo: string): FilaPLE[] {
  const per = periodo.replace("-", "") + "00";
  return ventas
    .filter((v) => v.fecha.startsWith(periodo) && v.tipo_comprobante !== "NOTA DE VENTA")
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.numero.localeCompare(b.numero))
    .map((v, k) => {
      const { serie, numero } = serieNumero(v.numero);
      const anulada = v.estado === "ANULADA";
      const docCli = v.cliente_doc && v.cliente_doc !== "-" ? v.cliente_doc : "";
      const base = anulada ? 0 : enSoles(v.subtotal, v), igv = anulada ? 0 : enSoles(v.igv, v), total = anulada ? 0 : enSoles(v.total, v);
      const esNC = v.tipo_comprobante === "NOTA DE CREDITO";
      const ref = esNC && v.referencia ? serieNumero(v.referencia) : null;
      const orig = ref ? ventas.find((x) => x.numero === v.referencia) : undefined;
      const campos = [
        per, v.numero, `M${k + 1}`, dmy(v.fecha), dmy(v.vencimiento), esNC ? "07" : v.tipo_comprobante === "FACTURA" ? "01" : "03", serie, numero, "",
        docCli ? tipoDocId(docCli) : "0", docCli || "0", limpia(v.cliente_nombre || "CLIENTES VARIOS"),
        "0.00", f2(base), "0.00", f2(igv), "0.00", "0.00", "0.00", "0.00", "0.00", "0.00", "0.00", "0.00", f2(total),
        v.moneda === "USD" ? "USD" : "PEN", (v.moneda === "USD" ? v.tipo_cambio ?? 1 : 1).toFixed(3),
        orig ? dmy(orig.fecha) : "", ref ? (v.referencia!.startsWith("F") ? "01" : "03") : "", ref?.serie ?? "", ref?.numero ?? "", "", "", "", anulada ? "2" : "1",
      ];
      return { campos, doc: v.numero, tercero: v.cliente_nombre, base, igv, total };
    });
}

/** Registro de Compras, formato 8.1 (42 campos), con la constancia de detracción cuando existe. */
export function registroCompras(compras: Compra[], proveedores: Proveedor[], periodo: string): FilaPLE[] {
  const per = periodo.replace("-", "") + "00";
  return compras
    .filter((c) => c.fecha.startsWith(periodo) && c.estado === "REGISTRADA")
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.numero.localeCompare(b.numero))
    .map((c, k) => {
      const { serie, numero } = serieNumero(c.documento);
      const prov = proveedores.find((p) => p.id === c.proveedor_id);
      const nc = c.total < 0;
      const ref = nc ? c.items[0]?.nombre.match(/a\s+([A-Z0-9]{1,4}-\d+)/i)?.[1] : undefined;
      const r = ref ? serieNumero(ref) : null;
      const campos = [
        per, c.numero, `M${k + 1}`, dmy(c.fecha), dmy(c.vencimiento), nc ? "07" : serie.startsWith("B") ? "03" : "01", serie, "", numero, "",
        tipoDocId(prov?.num_doc ?? ""), prov?.num_doc ?? "", limpia(c.proveedor_nombre),
        f2(enSoles(c.subtotal, c)), f2(enSoles(c.igv, c)), "0.00", "0.00", "0.00", "0.00", "0.00", "0.00", "0.00", "0.00", f2(enSoles(c.total, c)),
        c.moneda === "USD" ? "USD" : "PEN", (c.moneda === "USD" ? c.tipo_cambio ?? 1 : 1).toFixed(3), "", r ? "01" : "", r?.serie ?? "", "", r?.numero ?? "",
        c.detraccion_constancia && c.detraccion_fecha ? dmy(c.detraccion_fecha) : "", c.detraccion_constancia ?? "", "",
        !c.categoria || c.categoria === "Mercadería" ? "1" : "5", "", "", "", "", "", "", "1",
      ];
      return { campos, doc: c.documento, tercero: c.proveedor_nombre, base: enSoles(c.subtotal, c), igv: enSoles(c.igv, c), total: enSoles(c.total, c) };
    });
}

export const txtPLE = (filas: FilaPLE[]) => filas.map((f) => f.campos.join("|") + "|").join("\r\n") + (filas.length ? "\r\n" : "");

/* ===================================================================== */
/*  Libro diario: asientos automáticos desde los documentos (PCGE)        */
/* ===================================================================== */

export const CUENTAS: Record<string, string> = {
  "1011": "Caja", "1041": "Cuentas corrientes operativas", "1212": "Facturas, boletas y otros comprobantes por cobrar", "20111": "Mercaderías manufacturadas",
  "40111": "IGV - Cuenta propia", "40114": "IGV - Régimen de retenciones", "40113": "IGV - Régimen de percepciones", "33": "Propiedad, planta y equipo", "3391": "Depreciación acumulada", "6814": "Depreciación de inmuebles, maquinaria y equipo", "1042": "Cuentas bancarias", "4031": "EsSalud", "1411": "Préstamos y adelantos al personal", "4111": "Sueldos y salarios por pagar", "4170": "Administradoras de fondos de pensiones / ONP",
  "4212": "Facturas, boletas y otros comprobantes por pagar", "6011": "Compra de mercaderías", "6111": "Variación de mercaderías",
  "6211": "Sueldos y salarios", "6271": "Régimen de prestaciones de salud (EsSalud)", "6311": "Transporte de carga", "6312": "Correos", "6313": "Alojamiento", "6314": "Alimentación", "6315": "Otros gastos de viaje", "632": "Asesoría y consultoría",
  "634": "Mantenimiento y reparaciones", "6352": "Alquiler de edificaciones", "636": "Servicios básicos", "6371": "Publicidad",
  "6391": "Otros servicios prestados por terceros", "6563": "Combustibles", "6564": "Suministros diversos", "6911": "Costo de ventas - mercaderías",
  "6599": "Otros gastos de gestión", "70121": "Venta de mercaderías - terceros", "7599": "Otros ingresos de gestión",
};
const CUENTA_GASTO: Record<string, string> = {
  "Transporte y fletes": "6311", Alquiler: "6352", "Servicios básicos": "636", Mantenimiento: "634", "Servicios profesionales": "632",
  "Vigilancia y seguridad": "6391", "Gestión de residuos": "6391", Combustible: "6563", "Útiles y suministros": "6564", Marketing: "6371", "Otros servicios": "6391",
  "Movilidad y taxis": "6315", Alimentación: "6314", Viáticos: "6313", "Peajes y estacionamiento": "6315", "Courier y envíos": "6312", "Otros gastos": "6599",
};
const caja = (metodo: string) => (/efectivo/i.test(metodo) ? "1011" : "1041");

export interface Linea { cuenta: string; debe: number; haber: number }
export interface Asiento { n: number; fecha: string; glosa: string; doc: string; lineas: Linea[] }

export function libroDiario(periodo: string, d: { ventas: Venta[]; compras: Compra[]; pagos: Pago[]; planillas: Planilla[]; finanzas: MovFinanza[]; productos: Producto[]; activos?: Activo[] }): Asiento[] {
  const res: Omit<Asiento, "n">[] = [];
  const add = (fecha: string, glosa: string, doc: string, lineas: Linea[]) => {
    const l = lineas.filter((x) => Math.abs(x.debe) > 0.004 || Math.abs(x.haber) > 0.004).map((x) => ({ ...x, debe: round2(x.debe), haber: round2(x.haber) }));
    if (l.length) res.push({ fecha, glosa, doc, lineas: l });
  };
  const D = (cuenta: string, m: number): Linea => ({ cuenta, debe: m, haber: 0 });
  const H = (cuenta: string, m: number): Linea => ({ cuenta, debe: 0, haber: m });
  const enMes = (f: string) => f.startsWith(periodo);
  const refs = new Set<string>();

  for (const v0 of d.ventas.filter((x) => enMes(x.fecha) && x.estado === "EMITIDA")) {
    refs.add(v0.numero);
    const v = { ...v0, total: enSoles(v0.total, v0), igv: enSoles(v0.igv, v0), subtotal: enSoles(v0.subtotal, v0) };
    if (v.tipo_comprobante === "NOTA DE CREDITO") {
      add(v.fecha, `Nota de crédito ${v.numero} a ${v.referencia} · ${v.cliente_nombre}`, v.numero, [D("70121", -v.subtotal), D("40111", -v.igv), H("1212", -v.total)]);
      const costo = round2(v.items.reduce((a, i) => a + i.cantidad * (d.productos.find((p) => p.id === i.producto_id)?.precio_compra ?? 0), 0));
      add(v.fecha, `Reingreso al almacén por ${v.numero}`, v.numero, [D("20111", costo), H("6911", costo)]);
      continue;
    }
    add(v.fecha, `Venta ${v.tipo_comprobante.toLowerCase()} a ${v.cliente_nombre}`, v.numero, [D("1212", v.total), H("40111", v.igv), H("70121", v.subtotal)]);
    const costo = round2(v.items.reduce((a, i) => a + i.cantidad * (d.productos.find((p) => p.id === i.producto_id)?.precio_compra ?? 0), 0));
    add(v.fecha, `Costo de venta ${v.numero}`, v.numero, [D("6911", costo), H("20111", costo)]);
    if (v.condicion !== "CREDITO") add(v.fecha, `Cobro al contado ${v.numero} (${v.metodo_pago})`, v.numero, [D(caja(v.metodo_pago), v.total), H("1212", v.total)]);
  }
  for (const c of d.compras.filter((x) => enMes(x.fecha) && x.estado === "REGISTRADA")) {
    refs.add(c.numero);
    if (c.total < 0) { // nota de crédito recibida
      const t = -c.total;
      add(c.fecha, `Nota de crédito ${c.documento} · ${c.proveedor_nombre}`, c.documento, [D("4212", t), H("40111", -c.igv), H("6011", -c.subtotal)]);
      continue;
    }
    const merc = !c.categoria || c.categoria === "Mercadería";
    const gasto = merc ? "6011" : CUENTA_GASTO[c.categoria!] ?? "6391";
    add(c.fecha, `Compra ${c.documento} · ${c.proveedor_nombre}${merc ? "" : ` (${c.categoria})`}`, c.documento, [D(gasto, c.subtotal), D("40111", c.igv), H("4212", c.total)]);
    if (merc) add(c.fecha, `Ingreso al almacén ${c.documento}`, c.documento, [D("20111", c.subtotal), H("6111", c.subtotal)]);
    if (c.condicion !== "CREDITO") {
      const det = c.detraccion ?? 0;
      add(c.fecha, `Pago al contado ${c.documento}${det ? " (neto + detracción)" : ""}`, c.documento, [D("4212", c.total), H("1041", c.total)]);
    }
  }
  for (const p of d.pagos.filter((x) => enMes(x.fecha))) {
    if (/nota de cr[eé]dito/i.test(p.metodo)) continue; // ya está en el asiento de la nota de crédito
    if (/^retenci[oó]n/i.test(p.metodo)) { add(p.fecha, `Retención IGV 3 % · ${p.documento_numero} · ${p.tercero}`, p.documento_numero, [D("4212", p.monto), H("40114", p.monto)]); continue; }
    if (p.tipo === "COBRO") add(p.fecha, `Cobro ${p.documento_numero} · ${p.tercero}`, p.documento_numero, [D(caja(p.metodo), p.monto), H("1212", p.monto)]);
    else add(p.fecha, `${/banco de la naci/i.test(p.metodo) ? "Depósito de detracción" : "Pago"} ${p.documento_numero} · ${p.tercero}`, p.documento_numero, [D("4212", p.monto), H(caja(p.metodo), p.monto)]);
  }
  for (const pl of d.planillas.filter((x) => x.tipo === "MENSUAL" && x.periodo === periodo)) {
    const fin = `${periodo}-${String(new Date(Number(periodo.slice(0, 4)), Number(periodo.slice(5, 7)), 0).getDate()).padStart(2, "0")}`;
    const ade = Math.round(pl.detalle.reduce((a, l) => a + (l.adelantos ?? 0), 0) * 100) / 100;
    add(fin, `Planilla de remuneraciones ${periodo}`, `PLA-${periodo}`, [D("6211", pl.total_bruto), D("6271", pl.total_essalud), H("4031", pl.total_essalud), H("4170", pl.total_descuentos - ade), ...(ade > 0 ? [H("1411", ade)] : []), H("4111", pl.total_neto)]);
  }
  // Pago de planillas y otros movimientos de caja que no vienen de un comprobante
  for (const f of d.finanzas.filter((x) => enMes(x.fecha))) {
    if (f.referencia && (refs.has(f.referencia) || d.pagos.some((p) => p.documento_numero === f.referencia))) continue;
    if (f.categoria === "Devoluciones") { add(f.fecha, f.descripcion, f.referencia ?? "", [D("1212", f.monto), H("1041", f.monto)]); continue; }
    if (f.categoria === "Adelantos al personal") { add(f.fecha, f.descripcion, f.referencia ?? "", [D("1411", f.monto), H("1041", f.monto)]); continue; }
    if (f.categoria === "Planilla") { add(f.fecha, f.descripcion, f.referencia ?? "", [D("4111", f.monto), H("1041", f.monto)]); continue; }
    if (["Compras", "Ventas", "Pago a proveedores", "Cobranzas", "Anulaciones", "Detracciones", "Notas de crédito"].includes(f.categoria)) continue;
    if (f.tipo === "EGRESO") add(f.fecha, f.descripcion, f.referencia ?? "", [D(CUENTA_GASTO[f.categoria] ?? (f.categoria === "Servicios" ? "636" : "6599"), f.monto), H("1041", f.monto)]);
    else add(f.fecha, f.descripcion, f.referencia ?? "", [D("1041", f.monto), H("7599", f.monto)]);
  }
  // Depreciación del mes de los activos fijos
  const finMes = `${periodo}-${String(new Date(Number(periodo.slice(0, 4)), Number(periodo.slice(5, 7)), 0).getDate()).padStart(2, "0")}`;
  const dep = round2((d.activos ?? []).reduce((a, x) => a + depreciacion(x, periodo).delMes, 0));
  if (dep > 0) add(finMes, `Depreciación del mes de activos fijos`, `DEP-${periodo}`, [D("6814", dep), H("3391", dep)]);
  // Compra de activos registrada en el flujo de caja
  for (const a of (d.activos ?? []).filter((x) => x.fecha_adquisicion.startsWith(periodo)))
    add(a.fecha_adquisicion, `Adquisición de activo: ${a.nombre}`, a.codigo, [D("33", a.costo), H("1041", a.costo)]);
  return res.sort((a, b) => a.fecha.localeCompare(b.fecha)).map((a, k) => ({ ...a, n: k + 1 }));
}

/** Balance de comprobación: sumas del debe y del haber por cuenta. */
export function mayor(asientos: Asiento[]) {
  const m = new Map<string, { debe: number; haber: number }>();
  for (const a of asientos) for (const l of a.lineas) {
    const x = m.get(l.cuenta) ?? { debe: 0, haber: 0 };
    x.debe += l.debe; x.haber += l.haber; m.set(l.cuenta, x);
  }
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([cuenta, x]) => ({
    cuenta, nombre: CUENTAS[cuenta] ?? "", debe: round2(x.debe), haber: round2(x.haber), deudor: round2(Math.max(0, x.debe - x.haber)), acreedor: round2(Math.max(0, x.haber - x.debe)),
  }));
}

/* ===================================================================== */
/*  Activos fijos: depreciación lineal (tasas máximas SUNAT)              */
/* ===================================================================== */

export const TIPOS_ACTIVO: { tipo: string; tasa: number }[] = [
  { tipo: "Edificios y construcciones", tasa: 5 },
  { tipo: "Vehículos de transporte", tasa: 20 },
  { tipo: "Maquinaria y equipo", tasa: 10 },
  { tipo: "Equipos de cómputo", tasa: 25 },
  { tipo: "Muebles y enseres", tasa: 10 },
  { tipo: "Herramientas", tasa: 10 },
  { tipo: "Otros activos", tasa: 10 },
];

const mesesEntre = (desde: string, hasta: string) => (Number(hasta.slice(0, 4)) - Number(desde.slice(0, 4))) * 12 + Number(hasta.slice(5, 7)) - Number(desde.slice(5, 7));

/** Depreciación de un activo: cuota mensual, acumulada al cierre del periodo (AAAA-MM), la del mes y el valor en libros. Empieza el mes siguiente a la compra. */
export function depreciacion(a: Activo, periodo: string) {
  const base = Math.max(0, a.costo - (a.valor_residual || 0));
  const mensual = round2((base * a.tasa) / 100 / 12);
  const acum = (p: string) => {
    const fin = a.estado === "BAJA" && a.fecha_baja && a.fecha_baja.slice(0, 7) < p ? a.fecha_baja.slice(0, 7) : p;
    return round2(Math.min(base, mensual * Math.max(0, mesesEntre(a.fecha_adquisicion.slice(0, 7), fin))));
  };
  const y = Number(periodo.slice(0, 4)), m = Number(periodo.slice(5, 7));
  const anterior = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  const acumulada = acum(periodo);
  return { mensual, acumulada, delMes: round2(acumulada - acum(anterior)), neto: round2(a.costo - acumulada), totalmente: acumulada >= base - 0.01 };
}
