import * as db from "./db";
import type { Compra, Item, Producto, Venta } from "./types";
import { desglose, today } from "./utils";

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

export async function registrarVenta(data: Omit<Venta, "id" | "numero" | "subtotal" | "igv" | "total" | "estado" | "created_at">) {
  const productos = await db.list("productos");
  for (const it of data.items) {
    const p = productos.find((x) => x.id === it.producto_id);
    if (!p) throw new Error(`Producto no encontrado: ${it.nombre}`);
    if (p.stock < it.cantidad) throw new Error(`Stock insuficiente de "${p.nombre}" (disponible: ${p.stock})`);
  }
  const numero = await siguienteNumero(data.tipo_comprobante);
  const tot = desglose(data.items.reduce((a, i) => a + i.importe, 0));
  const venta = await db.insert("ventas", { ...data, numero, ...tot, estado: "EMITIDA" });
  for (const it of data.items) await moverStock(productos.find((x) => x.id === it.producto_id)!, -it.cantidad, "SALIDA", numero);
  await db.insert("finanzas", { fecha: data.fecha, tipo: "INGRESO", categoria: "Ventas", descripcion: `Venta ${numero}`, monto: tot.total, referencia: numero });
  return venta;
}

export async function anularVenta(v: Venta) {
  const productos = await db.list("productos");
  await db.update("ventas", v.id, { estado: "ANULADA" });
  for (const it of v.items) {
    const p = productos.find((x) => x.id === it.producto_id);
    if (p) await moverStock(p, it.cantidad, "ENTRADA", `Anulación ${v.numero}`);
  }
  await db.insert("finanzas", { fecha: today(), tipo: "EGRESO", categoria: "Anulaciones", descripcion: `Anulación de ${v.numero}`, monto: v.total, referencia: v.numero });
}

export async function registrarCompra(data: Omit<Compra, "id" | "numero" | "subtotal" | "igv" | "total" | "estado" | "created_at">) {
  const productos = await db.list("productos");
  const compras = await db.list("compras");
  const max = compras.reduce((m, c) => Math.max(m, Number(c.numero.split("-")[1]) || 0), 0);
  const numero = `OC-${String(max + 1).padStart(6, "0")}`;
  const tot = desglose(data.items.reduce((a, i) => a + i.importe, 0));
  const compra = await db.insert("compras", { ...data, numero, ...tot, estado: "REGISTRADA" });
  for (const it of data.items) {
    const p = productos.find((x) => x.id === it.producto_id);
    if (!p) continue;
    await moverStock(p, it.cantidad, "ENTRADA", numero);
    if (p.precio_compra !== it.precio) await db.update("productos", p.id, { precio_compra: it.precio });
  }
  await db.insert("finanzas", { fecha: data.fecha, tipo: "EGRESO", categoria: "Compras", descripcion: `Compra a ${data.proveedor_nombre}`, monto: tot.total, referencia: numero });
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
  await db.insert("finanzas", { fecha: today(), tipo: "INGRESO", categoria: "Anulaciones", descripcion: `Anulación de ${c.numero}`, monto: c.total, referencia: c.numero });
}

export async function ajustarStock(p: Producto, nuevoStock: number, motivo: string) {
  const delta = nuevoStock - p.stock;
  if (delta === 0) return;
  await moverStock({ ...p }, delta, "AJUSTE", motivo || "Ajuste manual");
}

export function itemDe(p: Producto, cantidad: number, precio: number): Item {
  return { producto_id: p.id, codigo: p.codigo, nombre: p.nombre, cantidad, precio, importe: Math.round(cantidad * precio * 100) / 100 };
}
