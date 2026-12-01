import * as db from "./db";
import type { Adelanto, Gasto, Almacen, Caja, Compra, Cotizacion, Empleado, Item, OrdenCompra, Planilla, Producto, Traslado, Venta } from "./types";
import { desglose, enSoles, round2, today } from "./utils";
import { aplicarAdelantos, calcular, cuotasDelPeriodo, semestre, totalAdelantos, totales } from "./planilla";

/** Operaciones de negocio: cada una mueve stock, kardex y finanzas de forma coherente. */

async function moverStock(p: Producto, delta: number, tipo: "ENTRADA" | "SALIDA" | "AJUSTE", referencia: string) {
  const nuevo = p.stock + delta;
  await db.update("productos", p.id, { stock: nuevo });
  await db.insert("kardex", {
    fecha: new Date().toISOString(), producto_id: p.id, producto_nombre: p.nombre, tipo,
    cantidad: tipo === "AJUSTE" ? delta : Math.abs(delta), stock_resultante: nuevo, referencia,
  });
  p.stock = nuevo;
}

export async function siguienteNumero(tipo: Venta["tipo_comprobante"], deFactura = true) {
  const emp = (await db.list("empresa"))[0];
  const serie = tipo === "FACTURA" ? emp?.serie_factura || "F001" : tipo === "BOLETA" ? emp?.serie_boleta || "B001" : tipo === "NOTA DE CREDITO" ? (deFactura ? "FC01" : "BC01") : "NV01";
  const ventas = await db.list("ventas");
  const max = ventas.filter((v) => v.numero.startsWith(serie)).reduce((m, v) => Math.max(m, Number(v.numero.split("-")[1]) || 0), 0);
  return `${serie}-${String(max + 1).padStart(6, "0")}`;
}

export async function registrarVenta(data: Omit<Venta, "id" | "numero" | "subtotal" | "igv" | "total" | "estado" | "created_at" | "pagado">) {
  const productos = await db.list("productos");
  for (const it of data.items) {
    const p = productos.find((x) => x.id === it.producto_id);
    if (!p) throw new Error(`Producto no encontrado: ${it.nombre}`);
    if (p.stock < it.cantidad) throw new Error(`Stock insuficiente de "${p.nombre}" (disponible: ${p.stock})`);
  }
  const numero = await siguienteNumero(data.tipo_comprobante);
  const tot = desglose(data.items.reduce((a, i) => a + i.importe, 0));
  const credito = data.condicion === "CREDITO";
  const items = await consumirLotes(data.items, productos);
  const venta = await db.insert("ventas", { ...data, items, moneda: data.moneda ?? "PEN", condicion: data.condicion ?? "CONTADO", numero, ...tot, estado: "EMITIDA", pagado: credito ? 0 : tot.total, sunat_estado: data.tipo_comprobante === "NOTA DE VENTA" ? null : "NO ENVIADO" });
  for (const it of data.items) await moverStock(productos.find((x) => x.id === it.producto_id)!, -it.cantidad, "SALIDA", numero);
  if (!credito) await db.insert("finanzas", { fecha: data.fecha, tipo: "INGRESO", categoria: "Ventas", descripcion: `Venta ${numero}${data.moneda === "USD" ? ` (US$ ${tot.total} × ${data.tipo_cambio})` : ""}`, monto: enSoles(tot.total, data), referencia: numero });
  return venta;
}

/**
 * Nota de crédito por devolución o descuento: reingresa al stock lo devuelto y, si la venta ya estaba pagada,
 * registra la salida del dinero devuelto; si estaba al crédito, rebaja la deuda del cliente.
 */
export async function registrarNotaCreditoVenta(v: Venta, items: Item[], motivo: string, reingresar: boolean, metodoDevolucion = "Efectivo") {
  if (v.estado !== "EMITIDA" || v.tipo_comprobante === "NOTA DE CREDITO") throw new Error("Solo se emiten notas de crédito sobre comprobantes emitidos");
  if (v.tipo_comprobante === "NOTA DE VENTA") throw new Error("Las notas de venta no admiten nota de crédito: anúlala");
  if (!items.length) throw new Error("Indica qué se devuelve");
  const previas = (await db.list("ventas")).filter((x) => x.tipo_comprobante === "NOTA DE CREDITO" && x.referencia === v.numero && x.estado === "EMITIDA");
  for (const it of items) {
    const orig = v.items.find((i) => i.producto_id === it.producto_id);
    const yaDevuelto = previas.reduce((a, n) => a + (n.items.find((i) => i.producto_id === it.producto_id)?.cantidad ?? 0), 0);
    if (!orig || it.cantidad > orig.cantidad - yaDevuelto + 0.0001) throw new Error(`No se puede devolver más de lo vendido de "${it.nombre}"`);
  }
  const numero = await siguienteNumero("NOTA DE CREDITO", v.tipo_comprobante === "FACTURA");
  const tot = desglose(items.reduce((a, i) => a + i.importe, 0));
  const tope = round2(v.total + previas.reduce((a, n) => a + n.total, 0));
  if (tot.total > tope + 0.01) throw new Error(`La nota de crédito no puede superar ${tope}`);
  const nc = await db.insert("ventas", {
    numero, fecha: today(), tipo_comprobante: "NOTA DE CREDITO", cliente_id: v.cliente_id, cliente_nombre: v.cliente_nombre, cliente_doc: v.cliente_doc,
    metodo_pago: metodoDevolucion, items, subtotal: -tot.subtotal, igv: -tot.igv, total: -tot.total, estado: "EMITIDA", condicion: "CONTADO", vencimiento: null,
    pagado: -tot.total, moneda: v.moneda ?? "PEN", tipo_cambio: v.tipo_cambio ?? null, referencia: v.numero, motivo, sunat_estado: "NO ENVIADO",
  });
  if (reingresar) {
    const productos = await db.list("productos");
    for (const it of items) { const p = productos.find((x) => x.id === it.producto_id); if (p) await moverStock(p, it.cantidad, "ENTRADA", `Devolución ${numero}`); }
  }
  const saldo = saldoDe(v);
  const aDeuda = Math.min(saldo, tot.total);
  if (aDeuda > 0) {
    await db.update("ventas", v.id, { pagado: round2(pagadoDe(v) + aDeuda) });
    await db.insert("pagos", { fecha: today(), tipo: "COBRO", documento_id: v.id, documento_numero: v.numero, tercero: v.cliente_nombre, monto: aDeuda, metodo: `Nota de crédito ${numero}` });
  }
  const aDevolver = round2(tot.total - aDeuda);
  if (aDevolver > 0) await db.insert("finanzas", { fecha: today(), tipo: "EGRESO", categoria: "Devoluciones", descripcion: `Devolución al cliente · ${numero} (${v.numero})`, monto: enSoles(aDevolver, v), referencia: numero });
  return nc;
}

/** Precio que corresponde según la lista del cliente o la cantidad (mayorista desde N unidades). */
export function precioPara(p: Producto, cantidad: number, lista?: string | null) {
  if (p.precio_mayorista && (lista === "MAYORISTA" || (p.cantidad_mayorista && cantidad >= p.cantidad_mayorista))) return p.precio_mayorista;
  return p.precio_venta;
}

/* ---------------- Lotes y vencimientos ---------------- */

/** Descuenta las unidades vendidas de los lotes que vencen primero (FEFO) y anota el lote en la línea. */
async function consumirLotes(items: Item[], productos: Producto[]): Promise<Item[]> {
  if (!productos.some((p) => p.maneja_lotes)) return items;
  const lotes = (await db.list("lotes")).filter((l) => l.cantidad > 0).sort((a, b) => a.vencimiento.localeCompare(b.vencimiento));
  const res: Item[] = [];
  for (const it of items) {
    const p = productos.find((x) => x.id === it.producto_id);
    if (!p?.maneja_lotes) { res.push(it); continue; }
    let falta = it.cantidad;
    const usados: string[] = [];
    for (const l of lotes.filter((x) => x.producto_id === p.id)) {
      if (falta <= 0) break;
      const toma = Math.min(l.cantidad, falta);
      l.cantidad = round2(l.cantidad - toma); falta = round2(falta - toma);
      await db.update("lotes", l.id, { cantidad: l.cantidad });
      usados.push(`${l.lote} (${toma})`);
    }
    const primero = lotes.find((x) => x.producto_id === p.id && usados[0]?.startsWith(x.lote));
    res.push({ ...it, lote: usados.join(", ") || null, vencimiento: primero?.vencimiento ?? null });
  }
  return res;
}

export async function registrarLotes(items: Item[], referencia: string) {
  for (const it of items) if (it.lote && it.vencimiento)
    await db.insert("lotes", { producto_id: it.producto_id, producto_nombre: it.nombre, lote: it.lote, vencimiento: it.vencimiento, cantidad: it.cantidad, inicial: it.cantidad, referencia });
}

export async function anularVenta(v: Venta) {
  const productos = await db.list("productos");
  await db.update("ventas", v.id, { estado: "ANULADA" });
  for (const it of v.items) {
    const p = productos.find((x) => x.id === it.producto_id);
    if (p) await moverStock(p, it.cantidad, "ENTRADA", `Anulación ${v.numero}`);
  }
  const devuelto = pagadoDe(v);
  if (devuelto > 0) await db.insert("finanzas", { fecha: today(), tipo: "EGRESO", categoria: "Anulaciones", descripcion: `Anulación de ${v.numero}`, monto: devuelto, referencia: v.numero });
}

export async function registrarCompra(data: Omit<Compra, "id" | "numero" | "subtotal" | "igv" | "total" | "estado" | "created_at" | "pagado">) {
  const productos = await db.list("productos");
  const compras = await db.list("compras");
  const max = compras.reduce((m, c) => Math.max(m, Number(c.numero.split("-")[1]) || 0), 0);
  const numero = `OC-${String(max + 1).padStart(6, "0")}`;
  const tot = desglose(data.items.reduce((a, i) => a + i.importe, 0));
  const credito = data.condicion === "CREDITO";
  await registrarLotes(data.items, numero);
  const compra = await db.insert("compras", { ...data, condicion: data.condicion ?? "CONTADO", numero, ...tot, estado: "REGISTRADA", pagado: credito ? 0 : tot.total });
  for (const it of data.items) {
    const p = productos.find((x) => x.id === it.producto_id);
    if (!p) continue;
    await moverStock(p, it.cantidad, "ENTRADA", numero);
    if (p.precio_compra !== it.precio) await db.update("productos", p.id, { precio_compra: it.precio });
  }
  if (!credito) {
    const det = round2(data.detraccion ?? 0);
    await db.insert("finanzas", { fecha: data.fecha, tipo: "EGRESO", categoria: categoriaFinanzas(data.categoria), descripcion: `Compra a ${data.proveedor_nombre}${det ? " (neto)" : ""}`, monto: enSoles(round2(tot.total - det), data), referencia: numero });
    if (data.percepcion) await db.insert("finanzas", { fecha: data.fecha, tipo: "EGRESO", categoria: "Percepciones IGV", descripcion: `Percepción ${data.documento || numero} · ${data.proveedor_nombre}`, monto: round2(data.percepcion), referencia: numero });
    if (det) {
      await db.insert("finanzas", { fecha: data.fecha, tipo: "EGRESO", categoria: "Detracciones", descripcion: `Detracción ${data.detraccion_pct ?? ""}% · ${data.documento || numero} · ${data.proveedor_nombre}`, monto: enSoles(det, data), referencia: numero });
      await db.update("compras", compra.id, { detraccion_pagada: true });
    }
  }
  return compra;
}

export async function anularCompra(c: Compra) {
  const productos = await db.list("productos");
  for (const it of c.items) {
    const p = productos.find((x) => x.id === it.producto_id);
    if (p && p.stock < it.cantidad) throw new Error(`No se puede anular: ya se vendió parte de "${p.nombre}"`);
  }
  await db.update("compras", c.id, { estado: "ANULADA" });
  for (const it of c.items) {
    const p = productos.find((x) => x.id === it.producto_id);
    if (p) await moverStock(p, -it.cantidad, "SALIDA", `Anulación ${c.numero}`);
  }
  const devuelto = pagadoDe(c);
  if (devuelto > 0) await db.insert("finanzas", { fecha: today(), tipo: "INGRESO", categoria: "Anulaciones", descripcion: `Anulación de ${c.numero}`, monto: devuelto, referencia: c.numero });
}

export async function ajustarStock(p: Producto, nuevoStock: number, motivo: string) {
  const delta = nuevoStock - p.stock;
  if (delta === 0) return;
  await moverStock({ ...p }, delta, "AJUSTE", motivo || "Ajuste manual");
}

export function itemDe(p: Producto, cantidad: number, precio: number): Item {
  return { producto_id: p.id, codigo: p.codigo, nombre: p.nombre, cantidad, precio, importe: Math.round(cantidad * precio * 100) / 100 };
}

/* ---------------- Cuentas por cobrar y por pagar ---------------- */

/** Documentos antiguos (sin campo "pagado") se consideran cancelados al contado. */
export const pagadoDe = (d: Venta | Compra) => (d.pagado ?? (d.condicion === "CREDITO" ? 0 : d.total));
export const saldoDe = (d: Venta | Compra) => (d.estado === "ANULADA" ? 0 : round2(d.total - pagadoDe(d)));

export async function registrarCobro(v: Venta, monto: number, metodo: string, fecha = today()) {
  const saldo = saldoDe(v);
  if (monto <= 0 || monto > saldo + 0.001) throw new Error(`El monto debe estar entre S/ 0.01 y el saldo (S/ ${saldo.toFixed(2)})`);
  await db.insert("pagos", { fecha, tipo: "COBRO", documento_id: v.id, documento_numero: v.numero, tercero: v.cliente_nombre, monto: round2(monto), metodo });
  await db.update("ventas", v.id, { pagado: round2(pagadoDe(v) + monto) });
  await db.insert("finanzas", { fecha, tipo: "INGRESO", categoria: "Cobranzas", descripcion: `Cobro de ${v.numero} · ${v.cliente_nombre}`, monto: enSoles(round2(monto), v), referencia: v.numero });
}

/** Categoría con la que la compra aparece en el flujo de caja. */
export const categoriaFinanzas = (cat?: string | null) => (!cat || cat === "Mercadería" ? "Compras" : cat);

/** ¿Corresponde retener el 3 % del IGV al pagar esta compra? (empresa agente, proveedor no exceptuado, sin detracción, comprobante > S/ 700). */
export function aplicaRetencion(c: Compra, agente: boolean | null | undefined, buenContribuyente: boolean | null | undefined) {
  return !!agente && !buenContribuyente && !c.detraccion && enSoles(c.total, c) > 700 && c.total > 0 && /^F/i.test(c.documento || "F");
}

export async function registrarPagoProveedor(c: Compra, monto: number, metodo: string, fecha = today(), esDetraccion = false, constancia = "", retener = false) {
  const saldo = saldoDe(c);
  if (monto <= 0 || monto > saldo + 0.001) throw new Error(`El monto debe estar entre S/ 0.01 y el saldo (S/ ${saldo.toFixed(2)})`);
  if (esDetraccion && c.detraccion_pagada) throw new Error("La detracción de esta compra ya fue depositada");
  const ret = retener && !esDetraccion ? round2(monto * 0.03) : 0;
  await db.insert("pagos", { fecha, tipo: "PAGO", documento_id: c.id, documento_numero: c.numero, tercero: esDetraccion ? `Detracción · ${c.proveedor_nombre}` : c.proveedor_nombre, monto: round2(monto - ret), metodo });
  if (ret) await db.insert("pagos", { fecha, tipo: "PAGO", documento_id: c.id, documento_numero: c.numero, tercero: c.proveedor_nombre, monto: ret, metodo: "Retención IGV 3 %" });
  await db.update("compras", c.id, { pagado: round2(pagadoDe(c) + monto), ...(esDetraccion ? { detraccion_pagada: true, detraccion_constancia: constancia || null, detraccion_fecha: fecha } : {}) });
  await db.insert("finanzas", esDetraccion
    ? { fecha, tipo: "EGRESO", categoria: "Detracciones", descripcion: `Detracción de ${c.documento || c.numero} · ${c.proveedor_nombre}`, monto: round2(monto), referencia: c.numero }
    : { fecha, tipo: "EGRESO", categoria: categoriaFinanzas(c.categoria) === "Compras" ? "Pago a proveedores" : categoriaFinanzas(c.categoria), descripcion: `Pago de ${c.numero} · ${c.proveedor_nombre}${retener ? " (neto de retención 3 %)" : ""}`, monto: enSoles(round2(monto - ret), c), referencia: c.numero });
  if (ret) await db.update("compras", c.id, { retencion: round2((c.retencion ?? 0) + ret) }); // se declara y paga a SUNAT (PDT 626)
}

/* ---------------- Cotizaciones ---------------- */

export async function guardarCotizacion(data: Omit<Cotizacion, "id" | "numero" | "subtotal" | "igv" | "total" | "estado" | "created_at" | "venta_numero">, id?: string) {
  const tot = desglose(data.items.reduce((a, i) => a + i.importe, 0));
  if (id) { await db.update("cotizaciones", id, { ...data, ...tot }); return; }
  const prev = await db.list("cotizaciones");
  const max = prev.reduce((m, c) => Math.max(m, Number(c.numero.split("-")[1]) || 0), 0);
  return db.insert("cotizaciones", { ...data, ...tot, numero: `COT-${String(max + 1).padStart(6, "0")}`, estado: "PENDIENTE", venta_numero: null });
}

export async function facturarCotizacion(c: Cotizacion, tipo: Venta["tipo_comprobante"], condicion: Venta["condicion"], metodo: string, dias: number) {
  const fecha = today();
  const venc = new Date(Date.now() + dias * 86400000).toISOString().slice(0, 10);
  const v = await registrarVenta({
    fecha, tipo_comprobante: tipo, cliente_id: c.cliente_id, cliente_nombre: c.cliente_nombre, cliente_doc: c.cliente_doc,
    metodo_pago: condicion === "CREDITO" ? "Crédito" : metodo, items: c.items, condicion, vencimiento: condicion === "CREDITO" ? venc : null, cotizacion_numero: c.numero,
  });
  await db.update("cotizaciones", c.id, { estado: "FACTURADA", venta_numero: v.numero });
  return v;
}

/* ---------------- Planillas ---------------- */

/** Adelantos registrados (si la tabla aún no existe en la nube, se asume que no hay). */
export async function listarAdelantos(): Promise<Adelanto[]> {
  try { return await db.list("adelantos"); } catch { return []; }
}

export async function generarPlanilla(empleados: Empleado[], periodo: string, tipo: Planilla["tipo"]) {
  const existentes = await db.list("planillas");
  if (existentes.some((p) => p.periodo === periodo && p.tipo === tipo)) throw new Error("Ya existe una planilla de ese tipo para el período");
  const adelantos = tipo === "MENSUAL" ? await listarAdelantos() : [];
  const detalle = aplicarAdelantos(calcular(empleados, periodo, tipo), adelantos, periodo, tipo);
  if (!detalle.length) throw new Error("No hay empleados activos con derecho a pago en ese período");
  const pl = await db.insert("planillas", { periodo, tipo, detalle, ...totales(detalle), estado: "CALCULADA" });
  // Registra la cuota descontada en cada adelanto / préstamo y baja su saldo
  const fin = new Date(Number(periodo.slice(0, 4)), Number(periodo.slice(5, 7)), 0).toISOString().slice(0, 10);
  for (const l of detalle) {
    let resto = l.adelantos ?? 0;
    for (const a of cuotasDelPeriodo(adelantos, l.empleado_id, periodo, fin)) {
      const c = round2(Math.min(a.cuota, a.saldo, resto));
      if (c <= 0) break;
      resto = round2(resto - c);
      const saldo = round2(a.saldo - c);
      await db.update("adelantos", a.id, { saldo, estado: saldo <= 0 ? "CANCELADO" : "APROBADO", descuentos: [...(a.descuentos ?? []), { periodo, monto: c, planilla_id: pl.id }] });
    }
  }
  return pl;
}

/** Elimina una planilla aún no pagada y devuelve a los adelantos las cuotas que se le habían descontado. */
export async function eliminarPlanilla(p: Planilla) {
  if (p.tipo === "MENSUAL" && totalAdelantos(p.detalle) > 0) {
    for (const a of await listarAdelantos()) {
      const d = (a.descuentos ?? []).filter((x) => x.planilla_id === p.id);
      if (!d.length) continue;
      const saldo = round2(a.saldo + d.reduce((s, x) => s + x.monto, 0));
      await db.update("adelantos", a.id, { saldo, estado: "APROBADO", descuentos: a.descuentos.filter((x) => x.planilla_id !== p.id) });
    }
  }
  await db.remove("planillas", p.id);
}

export async function pagarPlanilla(p: Planilla) {
  const nombre = p.tipo === "MENSUAL" ? "Planilla" : p.tipo === "GRATIFICACION" ? "Gratificaciones" : "CTS";
  const desc = `${nombre} · ${semestre(p.periodo, p.tipo).nombre}`;
  await db.update("planillas", p.id, { estado: "PAGADA" });
  // Lo que sale de caja = remuneración bruta (neto + retenciones AFP/ONP) + EsSalud, menos los adelantos que ya se entregaron antes
  await db.insert("finanzas", { fecha: today(), tipo: "EGRESO", categoria: "Planilla", descripcion: desc, monto: round2(p.total_bruto + p.total_essalud - totalAdelantos(p.detalle)), referencia: `PLA-${p.periodo}-${p.tipo}` });
}

/** Aprueba un adelanto o préstamo: se entrega el dinero (egreso en caja) y empieza a descontarse en la planilla. */
export async function aprobarAdelanto(a: Adelanto, metodo: string) {
  await db.update("adelantos", a.id, { estado: "APROBADO", saldo: a.monto });
  await db.insert("finanzas", { fecha: today(), tipo: "EGRESO", categoria: "Adelantos al personal", descripcion: `${a.tipo === "PRÉSTAMO" ? "Préstamo" : "Adelanto de sueldo"} · ${a.empleado_nombre} (${metodo})`, monto: a.monto, referencia: `ADE-${a.id.slice(-6).toUpperCase()}` });
}

/* ---------------- Notas de crédito de proveedores ---------------- */

const mismoDoc = (a: string, b: string) => {
  const pa = a.toUpperCase().match(/([A-Z0-9]{4})\D*(\d+)/), pb = b.toUpperCase().match(/([A-Z0-9]{4})\D*(\d+)/);
  return !!pa && !!pb && pa[1] === pb[1] && Number(pa[2]) === Number(pb[2]);
};

/**
 * Registra una nota de crédito del proveedor. Si la factura que modifica tiene saldo pendiente,
 * se descuenta de la deuda; lo que sobre queda como saldo a favor. Aparece en Compras con monto negativo.
 */
export async function registrarNotaCredito(d: { proveedor_id: string; proveedor_nombre: string; numero: string; referencia: string; fecha: string; total: number; motivo: string; archivo?: string | null }) {
  const compras = await db.list("compras");
  if (compras.some((c) => c.proveedor_id === d.proveedor_id && mismoDoc(c.documento, d.numero))) throw new Error(`La nota de crédito ${d.numero} ya fue registrada`);
  const delProveedor = compras.filter((c) => c.proveedor_id === d.proveedor_id && c.estado === "REGISTRADA" && c.total > 0);
  const nRef = Number(d.referencia.match(/(\d+)\s*$/)?.[1] ?? NaN);
  // Coincidencia exacta de serie y número; si no, solo por número (el OCR a veces confunde la serie: E001 / E004)
  const factura = d.referencia ? delProveedor.find((c) => mismoDoc(c.documento, d.referencia)) ?? delProveedor.find((c) => Number(c.documento.match(/(\d+)\s*$/)?.[1] ?? NaN) === nRef) : undefined;
  const max = compras.reduce((m, c) => Math.max(m, Number(c.numero.split("-")[1]) || 0), 0);
  const numero = `OC-${String(max + 1).padStart(6, "0")}`;
  const tot = desglose(d.total);
  const nc = await db.insert("compras", {
    numero, fecha: d.fecha, proveedor_id: d.proveedor_id, proveedor_nombre: d.proveedor_nombre, documento: d.numero,
    items: [{ producto_id: "", codigo: "NC", nombre: `Nota de crédito${d.referencia ? ` a ${d.referencia}` : ""}: ${d.motivo}`, cantidad: 1, precio: -tot.total, importe: -tot.total }],
    subtotal: -tot.subtotal, igv: -tot.igv, total: -tot.total, estado: "REGISTRADA", condicion: "CONTADO", vencimiento: null, pagado: -tot.total, archivo: d.archivo ?? null, categoria: "Notas de crédito",
  });
  let aplicado = 0;
  if (factura && saldoDe(factura) > 0) {
    aplicado = round2(Math.min(d.total, saldoDe(factura)));
    await db.insert("pagos", { fecha: d.fecha, tipo: "PAGO", documento_id: factura.id, documento_numero: factura.numero, tercero: d.proveedor_nombre, monto: aplicado, metodo: `Nota de crédito ${d.numero}` });
    await db.update("compras", factura.id, { pagado: round2(pagadoDe(factura) + aplicado) });
  }
  const sobra = round2(d.total - aplicado);
  if (sobra > 0) await db.insert("finanzas", { fecha: d.fecha, tipo: "INGRESO", categoria: "Notas de crédito", descripcion: `Nota de crédito ${d.numero} · ${d.proveedor_nombre}${d.referencia ? ` (modifica ${d.referencia})` : ""}`, monto: sobra, referencia: numero });
  return { nc, aplicado, factura };
}

/* ---------------- Clasificación automática de gastos ---------------- */

export const CATEGORIAS_GASTO = [
  "Mercadería", "Transporte y fletes", "Gestión de residuos", "Vigilancia y seguridad", "Alquiler", "Servicios básicos", "Mantenimiento",
  "Servicios profesionales", "Combustible", "Útiles y suministros", "Marketing", "Otros servicios",
];
const REGLAS: [RegExp, string][] = [
  [/residuo|reciclaj|desecho/i, "Gestión de residuos"],
  [/transport|flete|carga|traslado|courier|env[ií]o/i, "Transporte y fletes"],
  [/vigilan|seguridad|resguardo|custodia|guardian/i, "Vigilancia y seguridad"],
  [/alquiler|arrendamiento|arriendo/i, "Alquiler"],
  [/luz|energ[ií]a|agua|internet|telefon|celular|cable|sedapal|enel|luz del sur|claro|movistar|entel/i, "Servicios básicos"],
  [/mantenimiento|reparaci|instalaci|soporte t[eé]cnico/i, "Mantenimiento"],
  [/honorario|asesor|consultor|contab|legal|auditor/i, "Servicios profesionales"],
  [/combustible|gasolina|diesel|petr[oó]leo|gnv|glp/i, "Combustible"],
  [/papel|[uú]tiles|tinta|t[oó]ner|limpieza|suministro/i, "Útiles y suministros"],
  [/publicidad|marketing|anuncio|imprenta|volante/i, "Marketing"],
];

/**
 * Sugiere la categoría del gasto: 1) la que se usó la última vez con ese proveedor (aprende de lo registrado),
 * 2) palabras clave de las líneas y del nombre del proveedor, 3) Mercadería si todas las líneas van a inventario.
 */
export function sugerirCategoria(proveedorId: string, proveedorNombre: string, descripciones: string[], todoInventario: boolean, historial: Compra[]): string {
  const previa = historial.filter((c) => c.proveedor_id === proveedorId && c.categoria && c.total > 0).sort((a, b) => (b.fecha ?? "").localeCompare(a.fecha ?? ""))[0];
  if (previa?.categoria) return previa.categoria;
  const texto = [...descripciones, proveedorNombre].join(" ");
  for (const [re, cat] of REGLAS) if (re.test(texto)) return cat;
  return todoInventario ? "Mercadería" : "Otros servicios";
}

/* ---------------- Órdenes de compra ---------------- */

export async function guardarOrden(data: Omit<OrdenCompra, "id" | "numero" | "subtotal" | "igv" | "total" | "estado" | "created_at" | "compra_numero">, id?: string) {
  const tot = desglose(data.items.reduce((a, i) => a + i.importe, 0));
  if (id) { await db.update("ordenes_compra", id, { ...data, ...tot }); return; }
  const prev = await db.list("ordenes_compra");
  const max = prev.reduce((m, o) => Math.max(m, Number(o.numero.split("-")[1]) || 0), 0);
  return db.insert("ordenes_compra", { ...data, ...tot, numero: `PED-${String(max + 1).padStart(6, "0")}`, estado: "PENDIENTE", compra_numero: null });
}

/** Compara lo pedido en la orden con lo facturado: diferencias de cantidad y precio por producto. */
export function compararOrden(orden: OrdenCompra, facturado: { producto_id: string; nombre: string; cantidad: number; precio: number }[]) {
  const filas: { nombre: string; pedido: number; facturado: number; precioPedido: number | null; precioFacturado: number | null; estado: "OK" | "DIFERENCIA" | "NO PEDIDO" | "FALTA" }[] = [];
  for (const o of orden.items) {
    const f = facturado.filter((x) => x.producto_id === o.producto_id);
    const cant = f.reduce((a, x) => a + x.cantidad, 0);
    const precio = f.length ? f[0].precio : null;
    filas.push({ nombre: o.nombre, pedido: o.cantidad, facturado: cant, precioPedido: o.precio, precioFacturado: precio,
      estado: !f.length ? "FALTA" : Math.abs(cant - o.cantidad) > 0.001 || (precio != null && Math.abs(precio - o.precio) > 0.01) ? "DIFERENCIA" : "OK" });
  }
  for (const f of facturado) if (!orden.items.some((o) => o.producto_id === f.producto_id))
    filas.push({ nombre: f.nombre, pedido: 0, facturado: f.cantidad, precioPedido: null, precioFacturado: f.precio, estado: "NO PEDIDO" });
  return filas;
}

/* ---------------- Almacenes y traslados ---------------- */

/** Stock de un producto en cada almacén. El principal tiene todo lo que no se trasladó a otros. */
export function stockPorAlmacen(p: Producto, almacenes: Almacen[]): Record<string, number> {
  const otros = p.stock_almacenes ?? {};
  const principal = almacenes.find((a) => a.principal) ?? almacenes[0];
  const res: Record<string, number> = {};
  let enOtros = 0;
  for (const a of almacenes) if (a.id !== principal?.id) { res[a.id] = otros[a.id] ?? 0; enOtros += res[a.id]; }
  if (principal) res[principal.id] = round2(p.stock - enOtros);
  return res;
}

export async function registrarTraslado(t: Omit<Traslado, "id" | "numero" | "created_at">) {
  if (t.origen_id === t.destino_id) throw new Error("El almacén de origen y destino deben ser distintos");
  const [productos, almacenes, previos] = await Promise.all([db.list("productos"), db.list("almacenes"), db.list("traslados")]);
  const principal = almacenes.find((a) => a.principal) ?? almacenes[0];
  for (const it of t.items) {
    const p = productos.find((x) => x.id === it.producto_id);
    if (!p) throw new Error(`Producto no encontrado: ${it.nombre}`);
    const disp = stockPorAlmacen(p, almacenes)[t.origen_id] ?? 0;
    if (it.cantidad > disp + 0.0001) throw new Error(`Stock insuficiente de "${p.nombre}" en ${t.origen} (hay ${disp})`);
  }
  const max = previos.reduce((m, x) => Math.max(m, Number(x.numero.split("-")[1]) || 0), 0);
  const numero = `TRA-${String(max + 1).padStart(6, "0")}`;
  for (const it of t.items) {
    const p = productos.find((x) => x.id === it.producto_id)!;
    const mapa = { ...(p.stock_almacenes ?? {}) };
    if (t.origen_id !== principal?.id) mapa[t.origen_id] = round2((mapa[t.origen_id] ?? 0) - it.cantidad);
    if (t.destino_id !== principal?.id) mapa[t.destino_id] = round2((mapa[t.destino_id] ?? 0) + it.cantidad);
    await db.update("productos", p.id, { stock_almacenes: mapa });
    await db.insert("kardex", { fecha: new Date().toISOString(), producto_id: p.id, producto_nombre: p.nombre, tipo: "AJUSTE", cantidad: 0, stock_resultante: p.stock, referencia: `${numero}: ${it.cantidad} de ${t.origen} a ${t.destino}` });
  }
  return db.insert("traslados", { ...t, numero });
}

/* ---------------- Caja (punto de venta) ---------------- */

export async function cajaAbierta(usuario: string) {
  return (await db.list("cajas")).find((c) => c.estado === "ABIERTA" && c.usuario === usuario) ?? null;
}
export async function abrirCaja(usuario: string, monto: number) {
  if (await cajaAbierta(usuario)) throw new Error("Ya tienes una caja abierta");
  return db.insert("cajas", { usuario, apertura: new Date().toISOString(), monto_inicial: round2(monto), ventas: 0, otros_medios: 0, estado: "ABIERTA", cierre: null, esperado: null, contado: null, diferencia: null });
}
export async function sumarACaja(caja: Caja, monto: number, efectivo: boolean) {
  const c = (await db.list("cajas")).find((x) => x.id === caja.id) ?? caja; // lectura fresca: ventas seguidas no se pisan
  await db.update("cajas", c.id, efectivo ? { ventas: round2(c.ventas + monto) } : { otros_medios: round2(c.otros_medios + monto) });
}
export async function cerrarCaja(c: Caja, contado: number) {
  const esperado = round2(c.monto_inicial + c.ventas);
  await db.update("cajas", c.id, { estado: "CERRADA", cierre: new Date().toISOString(), esperado, contado: round2(contado), diferencia: round2(contado - esperado) });
  return { esperado, diferencia: round2(contado - esperado) };
}

/* ---------------- Gastos de trabajadores (reembolsos) ---------------- */

export const CATEGORIAS_REEMBOLSO = ["Movilidad y taxis", "Alimentación", "Viáticos", "Combustible", "Útiles y suministros", "Peajes y estacionamiento", "Courier y envíos", "Mantenimiento", "Otros gastos"];

/** Tipo de comprobante según el texto leído de la foto. */
export function tipoComprobante(texto: string): Gasto["tipo_doc"] {
  const t = texto.slice(0, 600);
  if (/boleta/i.test(t) || /\bB[A-Z0-9]{3}\s*-\s*\d/.test(t)) return "BOLETA";
  if (/factura/i.test(t)) return "FACTURA";
  if (/ticket|m[aá]quina registradora|serie\s*n?[°º]?\s*:?\s*[A-Z0-9]{8,}/i.test(t)) return "TICKET";
  if (/recibo/i.test(t)) return "RECIBO";
  return "OTRO";
}

/** Sugiere la categoría del gasto por las palabras del comprobante. */
export function categoriaReembolso(texto: string): string {
  const t = texto.toLowerCase();
  if (/taxi|uber|cabify|indriver|didi|movilidad|pasaje|bus\b|colectivo/.test(t)) return "Movilidad y taxis";
  if (/peaje|estacionamiento|parking|playa de/.test(t)) return "Peajes y estacionamiento";
  if (/grifo|gasolina|diesel|gnv|glp|combustible|primax|repsol|pecsa|petroper/.test(t)) return "Combustible";
  if (/hotel|hospedaje|hostal|alojamiento/.test(t)) return "Viáticos";
  if (/restaurant|pollo|chifa|men[uú]|almuerzo|cena|desayuno|caf[eé]|bebida|gaseosa|comida|sanguch|pizza|kfc|bembos|norky/.test(t)) return "Alimentación";
  if (/olva|shalom|serpost|courier|env[ií]o|encomienda/.test(t)) return "Courier y envíos";
  if (/papel|lapicero|tinta|t[oó]ner|[uú]tiles|librer[ií]a|tai loy|cuaderno/.test(t)) return "Útiles y suministros";
  if (/ferreter|repuesto|reparaci|mantenimiento|sodimac|promart/.test(t)) return "Mantenimiento";
  return "Otros gastos";
}

/** Paga al trabajador lo que gastó: queda como egreso en el flujo de caja con su categoría. */
export async function reembolsarGasto(g: Gasto, metodo: string, fecha: string, revisor: string) {
  if (g.estado === "REEMBOLSADO") throw new Error("Este gasto ya fue reembolsado");
  if (g.estado === "RECHAZADO") throw new Error("No se puede reembolsar un gasto rechazado");
  await db.update("gastos", g.id, { estado: "REEMBOLSADO", metodo_reembolso: metodo, fecha_reembolso: fecha, revisado_por: g.revisado_por ?? revisor });
  await db.insert("finanzas", { fecha, tipo: "EGRESO", categoria: g.categoria, descripcion: `Reembolso a ${g.trabajador}: ${g.descripcion || g.proveedor_nombre}`, monto: round2(g.total), referencia: g.numero ?? undefined });
}
