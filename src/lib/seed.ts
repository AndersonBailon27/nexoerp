import type { Cliente, Compra, Empleado, Empresa, Item, Kardex, MovFinanza, Producto, Proveedor, Venta } from "./types";
import { desglose, round2 } from "./utils";

// Datos de ejemplo para el modo demo (una distribuidora de abarrotes ficticia).
let s = 42;
const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
let n = 0;
const id = (p: string) => `${p}-${(++n).toString().padStart(4, "0")}`;
const iso = (d: Date) => d.toISOString();
const ymd = (d: Date) => d.toISOString().slice(0, 10);

export function buildSeed() {
  s = 42; n = 0;
  const now = new Date();

  const empresa: Empresa[] = [{
    id: "principal", razon_social: "Distribuidora Andina S.A.C.", ruc: "20612345678",
    direccion: "Av. Los Próceres 1250, San Juan de Lurigancho, Lima", telefono: "(01) 456-7890", email: "ventas@andina.pe",
    created_at: iso(now),
  }];

  const clientes: Cliente[] = [
    ["RUC", "20501234561", "Minimarket El Sol E.I.R.L.", "Jr. Huancayo 345, Lima"],
    ["RUC", "20487651239", "Bodega Don Lucho S.R.L.", "Av. Perú 1820, SMP"],
    ["RUC", "20600987452", "Restaurante La Esquina S.A.C.", "Calle Real 210, Mala"],
    ["DNI", "45678912", "María Fernández Rojas", "Mz. B Lt. 4, Ate"],
    ["DNI", "71234598", "Carlos Huamán Quispe", "Av. Grau 556, Barranco"],
    ["RUC", "20555123987", "Hotel Miraflores Plaza S.A.", "Av. Larco 900, Miraflores"],
    ["RUC", "20433221109", "Cevichería Mar Azul E.I.R.L.", "Av. Costanera 1450, Chorrillos"],
    ["DNI", "40987123", "Rosa Díaz Paredes", "Jr. Ica 120, Cercado"],
  ].map(([tipo_doc, num_doc, razon_social, direccion]) => ({
    id: id("cli"), tipo_doc: tipo_doc as Cliente["tipo_doc"], num_doc, razon_social, direccion,
    email: razon_social.split(" ")[0].toLowerCase() + "@correo.pe", telefono: "9" + Math.floor(10000000 + rnd() * 89999999),
    created_at: iso(now),
  }));

  const proveedores: Proveedor[] = [
    ["20100055237", "Alicorp S.A.A."], ["20100190797", "Gloria S.A."], ["20330262428", "Molitalia S.A."],
    ["20100123330", "Costeño Alimentos S.A.C."], ["20512345670", "Distribuidora Norte Chico S.A.C."],
  ].map(([num_doc, razon_social]) => ({
    id: id("prv"), tipo_doc: "RUC" as const, num_doc, razon_social, direccion: "Lima, Perú",
    email: "compras@" + razon_social.split(" ")[0].toLowerCase().replace(/\W/g, "") + ".pe", telefono: "(01) " + Math.floor(2000000 + rnd() * 7000000),
    created_at: iso(now),
  }));

  const catalog: [string, string, string, number, number, number][] = [
    ["Arroz Extra Costeño 5 kg", "Abarrotes", "BOL", 17.5, 22.9, 8],
    ["Azúcar Rubia 1 kg", "Abarrotes", "BOL", 3.2, 4.2, 20],
    ["Aceite Primor 1 L", "Abarrotes", "BOT", 7.9, 10.5, 15],
    ["Fideo Spaghetti Don Vittorio 500 g", "Abarrotes", "PAQ", 2.4, 3.5, 25],
    ["Leche Gloria Evaporada 400 g", "Lácteos", "LAT", 3.1, 4.2, 48],
    ["Yogurt Gloria Fresa 1 L", "Lácteos", "BOT", 5.2, 7.0, 12],
    ["Mantequilla Laive 200 g", "Lácteos", "UND", 6.8, 9.2, 10],
    ["Atún Florida 170 g", "Conservas", "LAT", 4.5, 6.3, 24],
    ["Frejol Canario 1 kg", "Menestras", "BOL", 7.2, 9.8, 10],
    ["Lenteja 500 g", "Menestras", "BOL", 3.4, 4.9, 12],
    ["Detergente Bolívar 2 kg", "Limpieza", "BOL", 18.9, 24.5, 6],
    ["Lejía Clorox 1 L", "Limpieza", "BOT", 3.0, 4.3, 15],
    ["Papel Higiénico Elite x4", "Limpieza", "PAQ", 4.6, 6.5, 20],
    ["Gaseosa Inca Kola 3 L", "Bebidas", "BOT", 8.4, 11.5, 18],
    ["Agua San Luis 625 ml x15", "Bebidas", "PAQ", 12.0, 16.9, 8],
  ];
  const productos: Producto[] = catalog.map(([nombre, categoria, unidad, pc, pv, min], i) => ({
    id: id("prd"), codigo: "P" + String(i + 1).padStart(4, "0"), nombre, categoria, unidad,
    precio_compra: pc, precio_venta: Math.round(pv * 1.1 * 10) / 10, stock: 0, stock_minimo: min, created_at: iso(now),
  }));

  const kardex: Kardex[] = [];
  const finanzas: MovFinanza[] = [];
  const compras: Compra[] = [];
  const ventas: Venta[] = [];

  const mkItems = (precioKey: "precio_compra" | "precio_venta", qtyMax: number, count: number): Item[] => {
    const used = new Set<string>();
    const items: Item[] = [];
    for (let i = 0; i < count; i++) {
      const p = pick(productos);
      if (used.has(p.id)) continue;
      used.add(p.id);
      const cantidad = 1 + Math.floor(rnd() * qtyMax);
      items.push({ producto_id: p.id, codigo: p.codigo, nombre: p.nombre, cantidad, precio: p[precioKey], importe: round2(cantidad * p[precioKey]) });
    }
    return items;
  };

  // Eventos de los últimos 6 meses, ordenados en el tiempo
  type Ev = { d: Date; kind: "compra" | "venta" | "gasto" };
  const evs: Ev[] = [];
  for (let m = 5; m >= 0; m--) {
    const base = new Date(now.getFullYear(), now.getMonth() - m, 1);
    const days = m === 0 ? now.getDate() : new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
    // compra inicial grande
    evs.push({ d: new Date(base.getFullYear(), base.getMonth(), 1, 9), kind: "compra" });
    evs.push({ d: new Date(base.getFullYear(), base.getMonth(), Math.min(15, days), 9), kind: "compra" });
    const nv = Math.round((125 + Math.floor(rnd() * 20) + (5 - m) * 4) * (days / 30));
    for (let i = 0; i < nv; i++) evs.push({ d: new Date(base.getFullYear(), base.getMonth(), 1 + Math.floor(rnd() * days), 10 + Math.floor(rnd() * 8)), kind: "venta" });
    evs.push({ d: new Date(base.getFullYear(), base.getMonth(), Math.min(5, days), 8), kind: "gasto" });
  }
  evs.sort((a, b) => a.d.getTime() - b.d.getTime());

  let nb = 0, nf = 0, nc = 0;
  for (const ev of evs) {
    if (ev.kind === "compra") {
      // Reposición: lleva cada producto a un nivel objetivo según su rotación
      const items = productos.map((p) => {
        const objetivo = 160 + Math.floor(rnd() * 60);
        const cantidad = Math.max(0, objetivo - p.stock);
        return { producto_id: p.id, codigo: p.codigo, nombre: p.nombre, cantidad, precio: p.precio_compra, importe: round2(cantidad * p.precio_compra) };
      }).filter((i) => i.cantidad >= 20);
      if (!items.length) continue;
      const prov = pick(proveedores);
      const tot = desglose(items.reduce((a, i) => a + i.importe, 0));
      const numero = "OC-" + String(++nc).padStart(6, "0");
      compras.push({ id: id("cmp"), numero, fecha: ymd(ev.d), proveedor_id: prov.id, proveedor_nombre: prov.razon_social, documento: "F001-" + (1000 + nc), items, ...tot, estado: "REGISTRADA", created_at: iso(ev.d) });
      for (const it of items) {
        const p = productos.find((x) => x.id === it.producto_id)!;
        p.stock += it.cantidad;
        kardex.push({ id: id("kdx"), fecha: iso(ev.d), producto_id: p.id, producto_nombre: p.nombre, tipo: "ENTRADA", cantidad: it.cantidad, stock_resultante: p.stock, referencia: numero, created_at: iso(ev.d) });
      }
      finanzas.push({ id: id("fin"), fecha: ymd(ev.d), tipo: "EGRESO", categoria: "Compras", descripcion: "Compra a " + prov.razon_social, monto: tot.total, referencia: numero, created_at: iso(ev.d) });
    } else if (ev.kind === "venta") {
      const cli = rnd() > 0.2 ? pick(clientes) : null;
      const factura = cli?.tipo_doc === "RUC";
      const items = mkItems("precio_venta", factura ? 14 : 4, 2 + Math.floor(rnd() * 4)).filter((it) => {
        const p = productos.find((x) => x.id === it.producto_id)!;
        return p.stock >= it.cantidad;
      });
      if (!items.length) continue;
      const tot = desglose(items.reduce((a, i) => a + i.importe, 0));
      const numero = factura ? "F001-" + String(++nf).padStart(6, "0") : "B001-" + String(++nb).padStart(6, "0");
      ventas.push({
        id: id("ven"), numero, fecha: ymd(ev.d), tipo_comprobante: factura ? "FACTURA" : "BOLETA",
        cliente_id: cli?.id ?? null, cliente_nombre: cli?.razon_social ?? "Clientes varios", cliente_doc: cli?.num_doc ?? "-",
        metodo_pago: pick(["Efectivo", "Yape", "Plin", "Transferencia", "Tarjeta"]), items, ...tot, estado: "EMITIDA", created_at: iso(ev.d),
      });
      for (const it of items) {
        const p = productos.find((x) => x.id === it.producto_id)!;
        p.stock -= it.cantidad;
        kardex.push({ id: id("kdx"), fecha: iso(ev.d), producto_id: p.id, producto_nombre: p.nombre, tipo: "SALIDA", cantidad: it.cantidad, stock_resultante: p.stock, referencia: numero, created_at: iso(ev.d) });
      }
      finanzas.push({ id: id("fin"), fecha: ymd(ev.d), tipo: "INGRESO", categoria: "Ventas", descripcion: "Venta " + numero, monto: tot.total, referencia: numero, created_at: iso(ev.d) });
    } else {
      for (const [categoria, descripcion, monto] of [["Alquiler", "Alquiler de almacén", 1800], ["Servicios", "Luz, agua e internet", 380 + Math.round(rnd() * 90)], ["Planilla", "Pago de planilla", 4200]] as const) {
        finanzas.push({ id: id("fin"), fecha: ymd(ev.d), tipo: "EGRESO", categoria, descripcion, monto, created_at: iso(ev.d) });
      }
    }
  }
  // Algunos productos con stock bajo para que el panel muestre alertas
  for (const p of productos.slice(-3)) {
    const diff = p.stock - Math.max(0, p.stock_minimo - 3);
    if (diff > 0) {
      p.stock -= diff;
      kardex.push({ id: id("kdx"), fecha: iso(now), producto_id: p.id, producto_nombre: p.nombre, tipo: "AJUSTE", cantidad: -diff, stock_resultante: p.stock, referencia: "Inventario físico", created_at: iso(now) });
    }
  }

  const empleados: Empleado[] = [
    ["45879632", "Luis Alberto Ramos Vega", "Gerente General", "Gerencia", 4500, "2022-03-01"],
    ["70123456", "Ana Lucía Torres Medina", "Contadora", "Finanzas", 3200, "2023-01-16"],
    ["46987123", "Jorge Quispe Mamani", "Jefe de Almacén", "Logística", 2400, "2022-08-01"],
    ["72345689", "Diana Flores Castro", "Vendedora", "Ventas", 1500, "2024-02-05"],
    ["74561238", "Kevin Salazar Ruiz", "Repartidor", "Logística", 1300, "2025-06-10"],
  ].map(([dni, nombres, cargo, area, sueldo, fecha_ingreso]) => ({
    id: id("emp"), dni: String(dni), nombres: String(nombres), cargo: String(cargo), area: String(area), sueldo: Number(sueldo),
    fecha_ingreso: String(fecha_ingreso), estado: "ACTIVO" as const, created_at: iso(now),
  }));

  const byDesc = <T extends { created_at?: string }>(a: T[]) => [...a].sort((x, y) => (y.created_at ?? "").localeCompare(x.created_at ?? ""));
  return {
    empresa, clientes, proveedores, productos, empleados,
    ventas: byDesc(ventas), compras: byDesc(compras), kardex: byDesc(kardex), finanzas: byDesc(finanzas),
  };
}
