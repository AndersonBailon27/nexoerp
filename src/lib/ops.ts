import * as db from "./db";
import type { Compra, Cotizacion, Empleado, Item, Planilla, Producto, Venta } from "./types";
import { desglose, round2, today } from "./utils";
import { calcular, semestre, totales } from "./planilla";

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

export async function siguienteNumero(tipo: Venta["tipo_comprobante"]) {
  const serie = tipo === "FACTURA" ? "F001" : tipo === "BOLETA" ? "B001" : "NV01";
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
  const venta = await db.insert("ventas", { ...data, condicion: data.condicion ?? "CONTADO", numero, ...tot, estado: "EMITIDA", pagado: credito ? 0 : tot.total });
  for (const it of data.items) await moverStock(productos.find((x) => x.id === it.producto_id)!, -it.cantidad, "SALIDA", numero);
  if (!credito) await db.insert("finanzas", { fecha: data.fecha, tipo: "INGRESO", categoria: "Ventas", descripcion: `Venta ${numero}`, monto: tot.total, referencia: numero });
  return venta;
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
  const compra = await db.insert("compras", { ...data, condicion: data.condicion ?? "CONTADO", numero, ...tot, estado: "REGISTRADA", pagado: credito ? 0 : tot.total });
  for (const it of data.items) {
    const p = productos.find((x) => x.id === it.producto_id);
    if (!p) continue;
    await moverStock(p, it.cantidad, "ENTRADA", numero);
    if (p.precio_compra !== it.precio) await db.update("productos", p.id, { precio_compra: it.precio });
  }
  if (!credito) {
    const det = round2(data.detraccion ?? 0);
    await db.insert("finanzas", { fecha: data.fecha, tipo: "EGRESO", categoria: "Compras", descripcion: `Compra a ${data.proveedor_nombre}${det ? " (neto)" : ""}`, monto: round2(tot.total - det), referencia: numero });
    if (det) {
      await db.insert("finanzas", { fecha: data.fecha, tipo: "EGRESO", categoria: "Detracciones", descripcion: `Detracción ${data.detraccion_pct ?? ""}% · ${data.documento || numero} · ${data.proveedor_nombre}`, monto: det, referencia: numero });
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
  await db.insert("finanzas", { fecha, tipo: "INGRESO", categoria: "Cobranzas", descripcion: `Cobro de ${v.numero} · ${v.cliente_nombre}`, monto: round2(monto), referencia: v.numero });
}

export async function registrarPagoProveedor(c: Compra, monto: number, metodo: string, fecha = today(), esDetraccion = false) {
  const saldo = saldoDe(c);
  if (monto <= 0 || monto > saldo + 0.001) throw new Error(`El monto debe estar entre S/ 0.01 y el saldo (S/ ${saldo.toFixed(2)})`);
  if (esDetraccion && c.detraccion_pagada) throw new Error("La detracción de esta compra ya fue depositada");
  await db.insert("pagos", { fecha, tipo: "PAGO", documento_id: c.id, documento_numero: c.numero, tercero: esDetraccion ? `Detracción · ${c.proveedor_nombre}` : c.proveedor_nombre, monto: round2(monto), metodo });
  await db.update("compras", c.id, { pagado: round2(pagadoDe(c) + monto), ...(esDetraccion ? { detraccion_pagada: true } : {}) });
  await db.insert("finanzas", esDetraccion
    ? { fecha, tipo: "EGRESO", categoria: "Detracciones", descripcion: `Detracción de ${c.documento || c.numero} · ${c.proveedor_nombre}`, monto: round2(monto), referencia: c.numero }
    : { fecha, tipo: "EGRESO", categoria: "Pago a proveedores", descripcion: `Pago de ${c.numero} · ${c.proveedor_nombre}`, monto: round2(monto), referencia: c.numero });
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

export async function generarPlanilla(empleados: Empleado[], periodo: string, tipo: Planilla["tipo"]) {
  const existentes = await db.list("planillas");
  if (existentes.some((p) => p.periodo === periodo && p.tipo === tipo)) throw new Error("Ya existe una planilla de ese tipo para el período");
  const detalle = calcular(empleados, periodo, tipo);
  if (!detalle.length) throw new Error("No hay empleados activos con derecho a pago en ese período");
  return db.insert("planillas", { periodo, tipo, detalle, ...totales(detalle), estado: "CALCULADA" });
}

export async function pagarPlanilla(p: Planilla) {
  const nombre = p.tipo === "MENSUAL" ? "Planilla" : p.tipo === "GRATIFICACION" ? "Gratificaciones" : "CTS";
  const desc = `${nombre} · ${semestre(p.periodo, p.tipo).nombre}`;
  await db.update("planillas", p.id, { estado: "PAGADA" });
  // El costo para la empresa = remuneración bruta (neto al trabajador + retenciones a AFP/ONP) + EsSalud
  await db.insert("finanzas", { fecha: today(), tipo: "EGRESO", categoria: "Planilla", descripcion: desc, monto: round2(p.total_bruto + p.total_essalud), referencia: `PLA-${p.periodo}-${p.tipo}` });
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
export async function registrarNotaCredito(d: { proveedor_id: string; proveedor_nombre: string; numero: string; referencia: string; fecha: string; total: number; motivo: string }) {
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
    subtotal: -tot.subtotal, igv: -tot.igv, total: -tot.total, estado: "REGISTRADA", condicion: "CONTADO", vencimiento: null, pagado: -tot.total,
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
