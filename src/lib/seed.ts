import type { Activo, Adelanto, Asistencia, CuentaBancaria, Lote, MovimientoBanco, Presupuesto, Vacacion, Gasto, Almacen, Auditoria, Caja, OrdenCompra, Traslado, Cliente, Compra, Cotizacion, Empleado, Empresa, Item, Kardex, MovFinanza, Pago, Perfil, Planilla, Producto, Proveedor, Venta } from "./types";
import { calcular, totales } from "./planilla";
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
    id: "principal", razon_social: "Distribuidora Andina S.A.C.", ruc: "20612345679",
    direccion: "Av. Los Próceres 1250, San Juan de Lurigancho, Lima", telefono: "(01) 456-7890", email: "ventas@andina.pe",
    created_at: iso(now),
  }];

  const clientes: Cliente[] = [
    ["RUC", "20501234568", "Minimarket El Sol E.I.R.L.", "Jr. Huancayo 345, Lima"],
    ["RUC", "20487651231", "Bodega Don Lucho S.R.L.", "Av. Perú 1820, SMP"],
    ["RUC", "20600987454", "Restaurante La Esquina S.A.C.", "Calle Real 210, Mala"],
    ["DNI", "45678912", "María Fernández Rojas", "Mz. B Lt. 4, Ate"],
    ["DNI", "71234598", "Carlos Huamán Quispe", "Av. Grau 556, Barranco"],
    ["RUC", "20555123982", "Hotel Miraflores Plaza S.A.", "Av. Larco 900, Miraflores"],
    ["RUC", "20433221100", "Cevichería Mar Azul E.I.R.L.", "Av. Costanera 1450, Chorrillos"],
    ["DNI", "40987123", "Rosa Díaz Paredes", "Jr. Ica 120, Cercado"],
  ].map(([tipo_doc, num_doc, razon_social, direccion]) => ({
    id: id("cli"), tipo_doc: tipo_doc as Cliente["tipo_doc"], num_doc, razon_social, direccion,
    email: razon_social.split(" ")[0].toLowerCase() + "@correo.pe", telefono: "9" + Math.floor(10000000 + rnd() * 89999999),
    created_at: iso(now),
  }));

  const proveedores: Proveedor[] = [
    ["20100055237", "Alicorp S.A.A."], ["20100190797", "Gloria S.A."], ["20330262428", "Molitalia S.A."],
    ["20100123330", "Costeño Alimentos S.A.C."], ["20512345671", "Distribuidora Norte Chico S.A.C."],
    ["20512398767", "Transportes y Servicios Ramírez S.A.C."],
  ].map(([num_doc, razon_social]) => ({
    id: id("prv"), tipo_doc: "RUC" as const, num_doc, razon_social, direccion: "Lima, Perú", cuenta_detraccion: num_doc === "20512398767" ? "00-051-123456" : null,
    email: "compras@" + razon_social.split(" ")[0].toLowerCase().replace(/\W/g, "") + ".pe", telefono: "(01) " + Math.floor(2000000 + rnd() * 7000000),
    created_at: iso(now),
  }));

  const transportista = proveedores[proveedores.length - 1];
  const mercaderia = proveedores.slice(0, -1);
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

  const enDias = (d: number) => ymd(new Date(now.getTime() + d * 86400000));
  const mesHoy = String(now.getMonth() + 1).padStart(2, "0");
  const legajo = (i: number): Partial<Empleado> => ({
    tipo_contrato: (["INDETERMINADO", "INDETERMINADO", "INDETERMINADO", "PLAZO FIJO", "PLAZO FIJO"] as const)[i],
    fin_contrato: [null, null, null, enDias(75), enDias(18)][i],
    fecha_nacimiento: ["1985-07-14", "1991-03-22", `1988-${mesHoy}-${String(Math.min(28, now.getDate() + 6)).padStart(2, "0")}`, "1998-11-03", `2001-${mesHoy}-${String(Math.max(1, now.getDate() - 3)).padStart(2, "0")}`][i],
    telefono: ["987654321", "954123987", "965874123", "912345678", "998877665"][i],
    direccion: ["Av. Los Próceres 456, Santiago de Surco", "Jr. Huáscar 1203, Jesús María", "Calle Las Gardenias 88, San Juan de Lurigancho", "Av. Universitaria 2150, Los Olivos", "Mz. B Lt. 12, Villa El Salvador"][i],
    banco: ["BCP", "BBVA", "Interbank", "BCP", "Scotiabank"][i],
    cuenta_sueldo: ["191-45879632-0-11", "0011-0234-0200123456", "898-3012345678", "191-72345689-0-55", "000-7456123"][i],
    cuspp: ["584631LRVMG7", null, "602119JQMMA4", "694321DFCSO1", null][i],
    contacto_emergencia: ["María Vega (esposa)", "Pedro Torres (padre)", "Rosa Mamani (madre)", "Carlos Flores (hermano)", "Elena Ruiz (madre)"][i],
    telefono_emergencia: ["987000111", "954000222", "965000333", "912000444", "998000555"][i],
  });
  const empleados: Empleado[] = [
    ["45879632", "Luis Alberto Ramos Vega", "Gerente General", "Gerencia", 2800, "2022-03-01"],
    ["70123456", "Ana Lucía Torres Medina", "Contadora", "Finanzas", 2000, "2023-01-16"],
    ["46987123", "Jorge Quispe Mamani", "Jefe de Almacén", "Logística", 1600, "2022-08-01"],
    ["72345689", "Diana Flores Castro", "Vendedora", "Ventas", 1350, "2024-02-05"],
    ["74561238", "Kevin Salazar Ruiz", "Repartidor", "Logística", 1250, "2025-06-10"],
  ].map(([dni, nombres, cargo, area, sueldo, fecha_ingreso], i) => ({
    id: id("emp"), dni: String(dni), nombres: String(nombres), cargo: String(cargo), area: String(area), sueldo: Number(sueldo),
    fecha_ingreso: String(fecha_ingreso), estado: "ACTIVO" as const, created_at: iso(now),
    sistema_pension: (["AFP Integra", "ONP", "AFP Prima", "AFP Habitat", "ONP"] as const)[i],
    asignacion_familiar: (["SI", "SI", "NO", "SI", "NO"] as const)[i],
    email: (["gerencia@nexoerp.pe", "contabilidad@nexoerp.pe", "almacen@nexoerp.pe", "ventas@nexoerp.pe", "caja@nexoerp.pe"] as const)[i], fecha_cese: null,
    ...legajo(i),
  }));

  const kardex: Kardex[] = [];
  const pagos: Pago[] = [];
  const planillas: Planilla[] = [];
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
    const nv = Math.round((265 + Math.floor(rnd() * 30) + (5 - m) * 6) * (days / 30));
    for (let i = 0; i < nv; i++) evs.push({ d: new Date(base.getFullYear(), base.getMonth(), 1 + Math.floor(rnd() * days), 10 + Math.floor(rnd() * 8)), kind: "venta" });
    evs.push({ d: new Date(base.getFullYear(), base.getMonth(), Math.min(5, days), 8), kind: "gasto" });
  }
  evs.sort((a, b) => a.d.getTime() - b.d.getTime());

  let nb = 0, nf = 0, nc = 0;
  for (const ev of evs) {
    if (ev.kind === "compra") {
      // Reposición: lleva cada producto a un nivel objetivo según su rotación
      const items = productos.map((p) => {
        const objetivo = 340 + Math.floor(rnd() * 80);
        const cantidad = Math.max(0, objetivo - p.stock);
        return { producto_id: p.id, codigo: p.codigo, nombre: p.nombre, cantidad, precio: p.precio_compra, importe: round2(cantidad * p.precio_compra) };
      }).filter((i) => i.cantidad >= 20);
      if (!items.length) continue;
      const prov = pick(mercaderia);
      const tot = desglose(items.reduce((a, i) => a + i.importe, 0));
      const numero = "OC-" + String(++nc).padStart(6, "0");
      const credito = ev.d.getDate() >= 10; // la compra de quincena se paga a 30 días
      const venc = new Date(ev.d.getTime() + 30 * 86400000);
      let pagado = credito ? 0 : tot.total;
      if (credito && venc < now) {
        pagado = tot.total;
        pagos.push({ id: id("pag"), fecha: ymd(venc), tipo: "PAGO", documento_id: "", documento_numero: numero, tercero: prov.razon_social, monto: tot.total, metodo: "Transferencia", created_at: iso(venc) });
        finanzas.push({ id: id("fin"), fecha: ymd(venc), tipo: "EGRESO", categoria: "Pago a proveedores", descripcion: `Pago de ${numero} · ${prov.razon_social}`, monto: tot.total, referencia: numero, created_at: iso(venc) });
      }
      const cid = id("cmp");
      if (pagos.length && pagos[pagos.length - 1].documento_numero === numero) pagos[pagos.length - 1].documento_id = cid;
      compras.push({ id: cid, numero, fecha: ymd(ev.d), proveedor_id: prov.id, proveedor_nombre: prov.razon_social, documento: "F001-" + (1000 + nc), items, ...tot, estado: "REGISTRADA", created_at: iso(ev.d),
        condicion: credito ? "CREDITO" : "CONTADO", vencimiento: credito ? ymd(venc) : null, pagado });
      for (const it of items) {
        const p = productos.find((x) => x.id === it.producto_id)!;
        p.stock += it.cantidad;
        kardex.push({ id: id("kdx"), fecha: iso(ev.d), producto_id: p.id, producto_nombre: p.nombre, tipo: "ENTRADA", cantidad: it.cantidad, stock_resultante: p.stock, referencia: numero, created_at: iso(ev.d) });
      }
      if (!credito) finanzas.push({ id: id("fin"), fecha: ymd(ev.d), tipo: "EGRESO", categoria: "Compras", descripcion: "Compra a " + prov.razon_social, monto: tot.total, referencia: numero, created_at: iso(ev.d) });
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
      const credito = factura && rnd() < 0.3;
      const venc = new Date(ev.d.getTime() + 30 * 86400000);
      const vid = id("ven");
      let pagado = credito ? 0 : tot.total;
      if (credito) {
        const pagoFecha = new Date(venc.getTime() - Math.floor(rnd() * 8) * 86400000);
        const r = rnd();
        if (pagoFecha < now && r < 0.85) pagado = tot.total;
        else if (r < 0.95 && ev.d.getTime() + 10 * 86400000 < now.getTime()) pagado = round2(tot.total / 2);
        if (pagado > 0) {
          const f = pagoFecha < now ? pagoFecha : new Date(ev.d.getTime() + 10 * 86400000);
          pagos.push({ id: id("pag"), fecha: ymd(f), tipo: "COBRO", documento_id: vid, documento_numero: numero, tercero: cli!.razon_social, monto: pagado, metodo: "Transferencia", created_at: iso(f) });
          finanzas.push({ id: id("fin"), fecha: ymd(f), tipo: "INGRESO", categoria: "Cobranzas", descripcion: `Cobro de ${numero} · ${cli!.razon_social}`, monto: pagado, referencia: numero, created_at: iso(f) });
        }
      }
      ventas.push({
        id: vid, numero, fecha: ymd(ev.d), tipo_comprobante: factura ? "FACTURA" : "BOLETA",
        cliente_id: cli?.id ?? null, cliente_nombre: cli?.razon_social ?? "Clientes varios", cliente_doc: cli?.num_doc ?? "-",
        metodo_pago: credito ? "Crédito" : pick(["Efectivo", "Yape", "Plin", "Transferencia", "Tarjeta"]), items, ...tot, estado: "EMITIDA", created_at: iso(ev.d),
        condicion: credito ? "CREDITO" : "CONTADO", vencimiento: credito ? ymd(venc) : null, pagado,
      });
      for (const it of items) {
        const p = productos.find((x) => x.id === it.producto_id)!;
        p.stock -= it.cantidad;
        kardex.push({ id: id("kdx"), fecha: iso(ev.d), producto_id: p.id, producto_nombre: p.nombre, tipo: "SALIDA", cantidad: it.cantidad, stock_resultante: p.stock, referencia: numero, created_at: iso(ev.d) });
      }
      if (!credito) finanzas.push({ id: id("fin"), fecha: ymd(ev.d), tipo: "INGRESO", categoria: "Ventas", descripcion: "Venta " + numero, monto: tot.total, referencia: numero, created_at: iso(ev.d) });
    } else {
      for (const [categoria, descripcion, monto] of [["Alquiler", "Alquiler de almacén", 1800], ["Servicios", "Luz, agua e internet", 380 + Math.round(rnd() * 90)]] as const) {
        finanzas.push({ id: id("fin"), fecha: ymd(ev.d), tipo: "EGRESO", categoria, descripcion, monto, created_at: iso(ev.d) });
      }
      // Servicio de transporte con detracción (4 %, código 027)
      {
        const numero = "OC-" + String(++nc).padStart(6, "0");
        const tot = desglose(1298);
        const reciente = now.getTime() - ev.d.getTime() < 20 * 86400000;
        const det = 52;
        const prov = transportista;
        compras.push({
          id: id("cmp"), numero, fecha: ymd(ev.d), proveedor_id: prov.id, proveedor_nombre: prov.razon_social, documento: "F001-" + String(800 + nc).padStart(8, "0"),
          items: [{ producto_id: "", codigo: "GASTO", nombre: "Servicio de transporte de carga Lima - Huacho", cantidad: 1, precio: 1298, importe: 1298 }],
          ...tot, estado: "REGISTRADA", created_at: iso(ev.d), condicion: reciente ? "CREDITO" : "CONTADO", vencimiento: reciente ? ymd(new Date(ev.d.getTime() + 30 * 86400000)) : null,
          pagado: reciente ? 0 : tot.total, detraccion: det, detraccion_pct: 4, detraccion_codigo: "027", detraccion_pagada: !reciente,
        });
        if (!reciente) {
          finanzas.push({ id: id("fin"), fecha: ymd(ev.d), tipo: "EGRESO", categoria: "Compras", descripcion: `Compra a ${prov.razon_social} (neto)`, monto: tot.total - det, referencia: numero, created_at: iso(ev.d) });
          finanzas.push({ id: id("fin"), fecha: ymd(ev.d), tipo: "EGRESO", categoria: "Detracciones", descripcion: `Detracción 4% · ${prov.razon_social}`, monto: det, referencia: numero, created_at: iso(ev.d) });
        }
      }
      // Planilla del mes anterior, calculada con el módulo de planillas y pagada los primeros días
      const prev = new Date(ev.d.getFullYear(), ev.d.getMonth() - 1, 15);
      const periodo = ymd(prev).slice(0, 7);
      const detalle = calcular(empleados, periodo, "MENSUAL");
      const t = totales(detalle);
      planillas.push({ id: id("pla"), periodo, tipo: "MENSUAL", detalle, ...t, estado: "PAGADA", created_at: iso(ev.d) });
      finanzas.push({ id: id("fin"), fecha: ymd(ev.d), tipo: "EGRESO", categoria: "Planilla", descripcion: `Planilla · ${prev.toLocaleDateString("es-PE", { month: "long", year: "numeric" })}`, monto: round2(t.total_bruto + t.total_essalud), referencia: `PLA-${periodo}-MENSUAL`, created_at: iso(ev.d) });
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


  // Cotizaciones de ejemplo
  const cotizaciones: Cotizacion[] = [];
  const estados: Cotizacion["estado"][] = ["PENDIENTE", "PENDIENTE", "ACEPTADA", "RECHAZADA", "FACTURADA", "PENDIENTE"];
  estados.forEach((estado, i) => {
    const cli = clientes.filter((c) => c.tipo_doc === "RUC")[i % 5];
    const d = new Date(now.getTime() - (i * 4 + 1) * 86400000);
    const items = mkItems("precio_venta", 20, 3 + (i % 3))
      .filter((it) => productos.find((p) => p.id === it.producto_id)!.stock > 60)
      .map((it) => ({ ...it, cantidad: it.cantidad + 10, importe: round2((it.cantidad + 10) * it.precio) }));
    const tot = desglose(items.reduce((a, it) => a + it.importe, 0));
    cotizaciones.push({
      id: id("cot"), numero: "COT-" + String(estados.length - i).padStart(6, "0"), fecha: ymd(d), validez: ymd(new Date(d.getTime() + 15 * 86400000)),
      cliente_id: cli.id, cliente_nombre: cli.razon_social, cliente_doc: cli.num_doc, items, ...tot, estado,
      observaciones: "Precios incluyen IGV. Entrega en 48 horas en Lima Metropolitana.", venta_numero: estado === "FACTURADA" ? "F001-" + String(Math.max(1, nf - 3)).padStart(6, "0") : null, created_at: iso(d),
    });
  });

  const perfiles: Perfil[] = [
    ["admin@nexoerp.pe", "Administrador", "Administrador"], ["ventas@nexoerp.pe", "Diana Flores", "Vendedor"],
    ["almacen@nexoerp.pe", "Jorge Quispe", "Almacén"], ["contabilidad@nexoerp.pe", "Ana Lucía Torres", "Contador"],
    ["gerencia@nexoerp.pe", "Luis Ramos", "Gerente"], ["caja@nexoerp.pe", "Kevin Salazar", "Cajero"], ["compras@nexoerp.pe", "Patricia Núñez", "Compras"],
    ["tesoreria@nexoerp.pe", "Ricardo Medina", "Tesorería"], ["rrhh@nexoerp.pe", "Carmen Rojas", "RR.HH."], ["nuevo.usuario@gmail.com", "nuevo.usuario", "Pendiente"],
  ].map(([email, nombre, rol]) => ({ id: id("usr"), email, nombre, rol: rol as Perfil["rol"], activo: true, created_at: iso(now) }));

  // Categorías de gasto: las compras de proveedores de mercadería van a inventario; el transporte, a fletes
  for (const c of compras) c.categoria = c.proveedor_id === transportista.id ? "Transporte y fletes" : "Mercadería";
  for (const c of compras.filter((x) => x.detraccion && x.detraccion_pagada)) { c.detraccion_constancia = String(41000000 + Math.floor(rnd() * 900000)); c.detraccion_fecha = c.fecha; }

  // Almacenes: el principal tiene todo lo que no se trasladó a la tienda
  const almacenes: Almacen[] = [
    { id: "alm-principal", nombre: "Almacén principal", direccion: "Av. Los Próceres 1250, SJL", principal: true, created_at: iso(now) },
    { id: "alm-tienda", nombre: "Tienda Mala", direccion: "Calle Real 180, Mala", principal: false, created_at: iso(now) },
  ];
  const traslados: Traslado[] = [];
  {
    const items = productos.filter((p) => p.stock > 40).slice(0, 4).map((p) => ({ producto_id: p.id, codigo: p.codigo, nombre: p.nombre, cantidad: 12 }));
    for (const it of items) { const p = productos.find((x) => x.id === it.producto_id)!; p.stock_almacenes = { "alm-tienda": it.cantidad }; }
    const d = new Date(now.getTime() - 6 * 86400000);
    traslados.push({ id: id("tra"), numero: "TRA-000001", fecha: ymd(d), origen_id: "alm-principal", origen: "Almacén principal", destino_id: "alm-tienda", destino: "Tienda Mala", items, motivo: "Reposición de tienda", created_at: iso(d) });
  }

  // Órdenes de compra (pedidos a proveedores)
  const ordenes_compra: OrdenCompra[] = [0, 1, 2].map((i) => {
    const prov = mercaderia[i];
    const items = productos.slice(i * 3, i * 3 + 3).map((p) => ({ producto_id: p.id, codigo: p.codigo, nombre: p.nombre, cantidad: 24 + i * 12, precio: p.precio_compra, importe: round2((24 + i * 12) * p.precio_compra) }));
    const tot = desglose(items.reduce((a, it) => a + it.importe, 0));
    const d = new Date(now.getTime() - (i * 3 + 2) * 86400000);
    return { id: id("ped"), numero: "PED-" + String(i + 1).padStart(6, "0"), fecha: ymd(d), fecha_entrega: ymd(new Date(d.getTime() + 5 * 86400000)), proveedor_id: prov.id, proveedor_nombre: prov.razon_social,
      items, ...tot, estado: (["APROBADA", "PENDIENTE", "RECIBIDA"] as const)[i], observaciones: "Entregar en almacén principal de 8:00 a 16:00.", compra_numero: i === 2 ? compras.find((c) => c.proveedor_id === prov.id)?.numero ?? null : null, created_at: iso(d) };
  });

  // Un turno de caja cerrado (punto de venta)
  const ayer = new Date(now.getTime() - 86400000);
  const cajas: Caja[] = [{ id: id("caj"), usuario: "ventas@nexoerp.pe", apertura: new Date(ayer.setHours(8, 0, 0, 0)).toISOString(), monto_inicial: 200, ventas: 845.6, otros_medios: 312.4,
    estado: "CERRADA", cierre: new Date(ayer.setHours(18, 30, 0, 0)).toISOString(), esperado: 1045.6, contado: 1045.6, diferencia: 0, created_at: iso(ayer) }];
  const auditoria: Auditoria[] = [];

  // Gastos rendidos por trabajadores (boletas de movilidad, almuerzos, combustible)
  const g = (dias: number, usuario: string, trabajador: string, tipo_doc: Gasto["tipo_doc"], numero: string | null, ruc: string | null, comercio: string, descripcion: string, categoria: string, total: number, estado: Gasto["estado"], extra: Partial<Gasto> = {}): Gasto => {
    const d = new Date(now.getTime() - dias * 86400000);
    const local = (x: Date) => new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    return { id: id("gas"), fecha: local(d), usuario, trabajador, empleado_id: null, tipo_doc, numero, proveedor_ruc: ruc, proveedor_nombre: comercio, descripcion, categoria, total, igv: tipo_doc === "FACTURA" ? round2(total - total / 1.18) : 0,
      archivo: null, estado, observacion: null, revisado_por: estado === "PENDIENTE" ? null : "Administrador", metodo_reembolso: null, fecha_reembolso: null, created_at: iso(d), ...extra };
  };
  const gastos: Gasto[] = [
    g(0, "ventas@nexoerp.pe", "Diana Flores", "BOLETA", "B002-0045871", "20100070970", "Grifo Primax Mala", "Gasolina para el reparto en moto", "Combustible", 40, "PENDIENTE"),
    g(1, "almacen@nexoerp.pe", "Jorge Quispe", "TICKET", null, null, "Taxi (InDrive)", "Taxi para recoger repuestos urgentes", "Movilidad y taxis", 18.5, "PENDIENTE"),
    g(3, "ventas@nexoerp.pe", "Diana Flores", "BOLETA", "B001-0012034", "20605874411", "Pollería El Rey", "Almuerzo en visita a clientes de Cañete", "Alimentación", 32, "APROBADO"),
    g(9, "almacen@nexoerp.pe", "Jorge Quispe", "BOLETA", "EB01-311", "20512345671", "Ferretería San José", "Candado y cinta para el almacén", "Mantenimiento", 56.9, "REEMBOLSADO", { metodo_reembolso: "Yape", fecha_reembolso: new Date(now.getTime() - 7 * 86400000 - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }),
    g(12, "ventas@nexoerp.pe", "Diana Flores", "OTRO", null, null, "Colectivo", "Pasaje a Mala sin comprobante", "Movilidad y taxis", 8, "RECHAZADO", { observacion: "Sin comprobante: adjunta una foto o declaración jurada de movilidad" }),
  ];

  // Productos con código de barras, precio por mayor y control de lotes
  productos.forEach((p, i) => {
    p.codigo_barras = `7750${String(100000 + i * 7919).slice(-6)}${i % 10}${(i * 3) % 10}`;
    if (i % 3 === 0) { p.precio_mayorista = round2(p.precio_venta * 0.9); p.cantidad_mayorista = 12; }
    p.maneja_lotes = ["Lácteos", "Conservas"].includes(p.categoria);
  });
  const lotes: Lote[] = [];
  productos.filter((p) => p.maneja_lotes && p.stock > 0).forEach((p, i) => {
    const a = Math.ceil(p.stock * 0.4), b = p.stock - a;
    const v1 = new Date(now.getTime() + (i % 3 === 0 ? -5 : 18 + i * 3) * 86400000), v2 = new Date(now.getTime() + (120 + i * 10) * 86400000);
    lotes.push({ id: id("lot"), producto_id: p.id, producto_nombre: p.nombre, lote: `L${2600 + i}A`, vencimiento: ymd(v1), cantidad: a, inicial: a + 10, referencia: "Compra anterior", created_at: iso(now) });
    if (b > 0) lotes.push({ id: id("lot"), producto_id: p.id, producto_nombre: p.nombre, lote: `L${2700 + i}B`, vencimiento: ymd(v2), cantidad: b, inicial: b, referencia: "Compra anterior", created_at: iso(now) });
  });
  const cli0 = clientes.find((c) => c.tipo_doc === "RUC");
  if (cli0) cli0.lista_precio = "MAYORISTA";

  // Bancos: cuenta corriente con movimientos (algunos coinciden con el flujo de caja y otros no)
  const cuentas_bancarias: CuentaBancaria[] = [
    { id: "cta-bcp", banco: "BCP", nombre: "Cta. corriente soles", numero: "191-2345678-0-12", cci: "00219100234567801254", moneda: "PEN", saldo_inicial: 48000, activa: true, created_at: iso(now) },
    { id: "cta-bbva", banco: "BBVA", nombre: "Cta. dólares", numero: "0011-0123-0100045678", cci: null, moneda: "USD", saldo_inicial: 2500, activa: true, created_at: iso(now) },
  ];
  const movimientos_banco: MovimientoBanco[] = finanzas.filter((f) => f.fecha >= ymd(new Date(now.getTime() - 20 * 86400000)) && /Cobranzas|Pago a proveedores/.test(f.categoria)).slice(0, 8)
    .map((f, i) => ({ id: id("mb"), cuenta_id: "cta-bcp", fecha: f.fecha, descripcion: f.tipo === "INGRESO" ? `ABONO TRANSF ${f.descripcion.split("·")[1]?.trim().slice(0, 18).toUpperCase() ?? "CLIENTE"}` : `PAGO PROVEEDOR ${String(400000 + i * 77)}`, monto: f.tipo === "INGRESO" ? f.monto : -f.monto, referencia: String(810000 + i * 13), conciliado: i < 3, finanza_id: i < 3 ? f.id : null, created_at: iso(now) }));
  movimientos_banco.push(
    { id: id("mb"), cuenta_id: "cta-bcp", fecha: ymd(new Date(now.getTime() - 2 * 86400000)), descripcion: "COMISION MANTENIMIENTO", monto: -18, referencia: null, conciliado: false, finanza_id: null, created_at: iso(now) },
    { id: id("mb"), cuenta_id: "cta-bcp", fecha: ymd(new Date(now.getTime() - 2 * 86400000)), descripcion: "ITF", monto: -0.75, referencia: null, conciliado: false, finanza_id: null, created_at: iso(now) },
  );

  // Presupuesto del mes
  const per = ymd(now).slice(0, 7);
  const presupuestos: Presupuesto[] = [["Ventas", "INGRESO", 30000], ["Compras", "EGRESO", 12000], ["Planilla", "EGRESO", 11500], ["Alquiler", "EGRESO", 2500], ["Servicios", "EGRESO", 650], ["Transporte y fletes", "EGRESO", 1500], ["Combustible", "EGRESO", 300], ["Movilidad y taxis", "EGRESO", 150]]
    .map(([categoria, tipo, monto]) => ({ id: id("pre"), periodo: per, categoria: String(categoria), tipo: tipo as "INGRESO" | "EGRESO", monto: Number(monto), created_at: iso(now) }));

  // Activos fijos
  const activos: Activo[] = [
    ["AF-0001", "Laptop Lenovo ThinkPad (gerencia)", "Equipos de cómputo", "2025-03-12", 4200, 25, "Oficina", "Luis Ramos"],
    ["AF-0002", "Moto Honda CGL 125 (reparto)", "Vehículos de transporte", "2024-08-20", 7800, 20, "Almacén", "Kevin Salazar"],
    ["AF-0003", "Estantería metálica industrial", "Muebles y enseres", "2023-11-05", 3600, 10, "Almacén principal", "Jorge Quispe"],
    ["AF-0004", "Impresora térmica de tickets", "Equipos de cómputo", "2026-02-02", 650, 25, "Tienda Mala", "Diana Flores"],
  ].map(([codigo, nombre, tipo, f, costo, tasa, ubicacion, responsable]) => ({ id: id("act"), codigo: String(codigo), nombre: String(nombre), tipo: String(tipo), fecha_adquisicion: String(f), costo: Number(costo), tasa: Number(tasa), valor_residual: 0, ubicacion: String(ubicacion), responsable: String(responsable), estado: "ACTIVO" as const, fecha_baja: null, created_at: iso(now) }));

  // Asistencia de los últimos días hábiles y vacaciones
  const asistencias: Asistencia[] = [];
  for (let d = 1; d <= 12; d++) {
    const f = new Date(now.getTime() - d * 86400000);
    if (f.getDay() === 0) continue;
    empleados.forEach((e, i) => {
      const r = (d * 7 + i * 3) % 13;
      const estado: Asistencia["estado"] = r === 0 ? "FALTA" : r < 3 ? "TARDANZA" : "PRESENTE";
      asistencias.push({ id: id("asi"), empleado_id: e.id, empleado_nombre: e.nombres, fecha: ymd(f), entrada: estado === "FALTA" ? null : estado === "TARDANZA" ? `08:${15 + r * 4}` : `07:${50 + (i % 9)}`, salida: estado === "FALTA" ? null : `17:${String(5 + i * 4).padStart(2, "0")}`, estado, observacion: null, created_at: iso(f) });
    });
  }
  const vacaciones: Vacacion[] = [
    { id: id("vac"), empleado_id: empleados[0].id, empleado_nombre: empleados[0].nombres, desde: "2026-02-02", hasta: "2026-02-16", dias: 15, estado: "APROBADA", motivo: "Vacaciones de verano", solicitado_por: "admin@nexoerp.pe", created_at: iso(now) },
    { id: id("vac"), empleado_id: empleados[3].id, empleado_nombre: empleados[3].nombres, desde: ymd(new Date(now.getTime() + 20 * 86400000)), hasta: ymd(new Date(now.getTime() + 29 * 86400000)), dias: 10, estado: "PENDIENTE", motivo: "Viaje familiar", solicitado_por: "ventas@nexoerp.pe", created_at: iso(now) },
  ];

  const adelantos: Adelanto[] = [
    { id: id("ade"), empleado_id: empleados[4].id, empleado_nombre: empleados[4].nombres, fecha: enDias(-10), tipo: "PRÉSTAMO", monto: 600, cuotas: 3, cuota: 200, saldo: 600, motivo: "Reparación de su moto", estado: "APROBADO", solicitado_por: "admin@nexoerp.pe", descuentos: [], created_at: iso(now) },
    { id: id("ade"), empleado_id: empleados[3].id, empleado_nombre: empleados[3].nombres, fecha: enDias(-1), tipo: "ADELANTO", monto: 300, cuotas: 1, cuota: 300, saldo: 300, motivo: "Gastos escolares", estado: "PENDIENTE", solicitado_por: "ventas@nexoerp.pe", descuentos: [], created_at: iso(now) },
  ];
  vacaciones.push({ id: id("vac"), empleado_id: empleados[2].id, empleado_nombre: empleados[2].nombres, desde: enDias(-2), hasta: enDias(1), dias: 4, estado: "APROBADA", motivo: "Descanso médico con certificado", solicitado_por: "almacen@nexoerp.pe", tipo: "DESCANSO MÉDICO", created_at: iso(now) });

  const byDesc = <T extends { created_at?: string }>(a: T[]) => [...a].sort((x, y) => (y.created_at ?? "").localeCompare(x.created_at ?? ""));
  return {
    empresa, clientes, proveedores, productos, empleados,
    ventas: byDesc(ventas), compras: byDesc(compras), kardex: byDesc(kardex), finanzas: byDesc(finanzas),
    pagos: byDesc(pagos), planillas: byDesc(planillas), cotizaciones: byDesc(cotizaciones), perfiles,
    almacenes, traslados, ordenes_compra: byDesc(ordenes_compra), cajas, auditoria, gastos, lotes, cuentas_bancarias, movimientos_banco, presupuestos, activos, asistencias, vacaciones, adelantos, config_privada: [],
  };
}
