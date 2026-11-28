import { useEffect, useMemo, useState } from "react";
import { Ban, Eye, HandCoins, PackagePlus, Plus, Printer, ShoppingCart, Truck } from "lucide-react";
import * as db from "../lib/db";
import { leerFacturas, DatosFactura } from "../lib/ocr";
import { CobroModal } from "./Cuentas";
import { DataTable } from "../components/DataTable";
import { ItemsEditor } from "../components/ItemsEditor";
import { Comprobante } from "../components/Comprobante";
import { LineaFactura, lineasDesde, ResumenLectura, TablaLineas, VisorFactura, ZonaSubida } from "../components/LectorFactura";
import { Badge, Field, Modal, PageHeader, StatCard, useUI } from "../components/ui";
import { useTable } from "../lib/hooks";
import { anularCompra, registrarCompra, registrarNotaCredito, saldoDe } from "../lib/ops";
import type { Compra, Item, Producto } from "../lib/types";
import { desglose, fmtDate, fmtMoney, round2, today } from "../lib/utils";

/** Códigos SPOT más usados (porcentajes referenciales; verifica el vigente en SUNAT). */
const SPOT: { codigo: string; nombre: string; pct: number }[] = [
  { codigo: "027", nombre: "Servicio de transporte de bienes", pct: 4 },
  { codigo: "037", nombre: "Demás servicios gravados con el IGV", pct: 12 },
  { codigo: "022", nombre: "Otros servicios empresariales", pct: 12 },
  { codigo: "020", nombre: "Mantenimiento y reparación de bienes muebles", pct: 12 },
  { codigo: "012", nombre: "Intermediación laboral y tercerización", pct: 12 },
  { codigo: "019", nombre: "Arrendamiento de bienes", pct: 10 },
  { codigo: "021", nombre: "Movimiento de carga", pct: 10 },
  { codigo: "025", nombre: "Fabricación de bienes por encargo", pct: 10 },
  { codigo: "030", nombre: "Contratos de construcción", pct: 4 },
  { codigo: "004", nombre: "Recursos hidrobiológicos", pct: 4 },
  { codigo: "001", nombre: "Azúcar y melaza de caña", pct: 10 },
];
const UMBRAL_DETRACCION = 700;

const unidadDe = (u: string) =>
  /^(KGM|KG|KILO)/.test(u) ? "KG" : /^(LTR|LT|LITRO)/.test(u) ? "LT" : /^(CJ|CAJA|BX)/.test(u) ? "CAJ" : /^BOT/.test(u) ? "BOT" : /^LAT/.test(u) ? "LAT" : /^(PAQ|PK)/.test(u) ? "PAQ" : /^(BOL|BG|SAC|BLS|BIS)/.test(u) ? "BOL" : "UND";
const titulo = (s: string) => s.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()).replace(/\b(\d+)\s?(Kg|G|L|Ml|Lt)\b/gi, (_, n, u) => `${n} ${u.toLowerCase()}`);

export default function Compras() {
  const { rows, loading, reload } = useTable("compras");
  const proveedores = useTable("proveedores");
  const productos = useTable("productos");
  const { toast, confirm } = useUI();
  const [nueva, setNueva] = useState(false);
  const [ver, setVer] = useState<Compra | null>(null);
  const [pagar, setPagar] = useState<Compra | null>(null);

  // Formulario
  const [provId, setProvId] = useState("");
  const [fecha, setFecha] = useState(today());
  const [documento, setDocumento] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [condicion, setCondicion] = useState<"CONTADO" | "CREDITO">("CONTADO");
  const [dias, setDias] = useState(30);
  const [saving, setSaving] = useState(false);
  // Lectura de factura
  const [progreso, setProgreso] = useState<{ msg: string; pct: number } | null>(null);
  const [leido, setLeido] = useState<DatosFactura | null>(null);
  const [archivo, setArchivo] = useState("");
  const [lineas, setLineas] = useState<LineaFactura[]>([]);
  const [cola, setCola] = useState<DatosFactura[]>([]); // facturas encontradas en el archivo
  const [actual, setActual] = useState(0);
  const [hechas, setHechas] = useState<number[]>([]);
  // Detracción
  const [detOn, setDetOn] = useState(false);
  const [detCodigo, setDetCodigo] = useState("037");
  const [detPct, setDetPct] = useState(12);
  const [detMonto, setDetMonto] = useState(0);
  const [detManual, setDetManual] = useState(false);
  const [detCuenta, setDetCuenta] = useState("");
  // Nota de crédito
  const [ncRef, setNcRef] = useState("");
  const [ncMotivo, setNcMotivo] = useState("");
  const [ncTotal, setNcTotal] = useState(0);
  const esNC = leido?.tipo === "NOTA_CREDITO";

  useEffect(() => { if (nueva) { productos.reload(); proveedores.reload(); } }, [nueva]); // eslint-disable-line react-hooks/exhaustive-deps

  const totalCompra = round2(lineas.reduce((a, l) => a + l.importe, 0) + items.reduce((a, i) => a + i.importe, 0));
  const tot = desglose(totalCompra);
  const detCalc = Math.round((totalCompra * detPct) / 100); // SUNAT: la detracción se deposita sin decimales
  const detFinal = detOn ? (detManual ? detMonto : detCalc) : 0;

  const reset = () => {
    setProvId(""); setFecha(today()); setDocumento(""); setItems([]); setCondicion("CONTADO"); setDias(30);
    setLeido(null); setArchivo(""); setLineas([]); setCola([]); setActual(0); setHechas([]); setDetOn(false); setDetCodigo("037"); setDetPct(12); setDetMonto(0); setDetManual(false); setDetCuenta("");
  };

  /** Llena el formulario con una factura leída (cada factura empieza limpia). */
  const aplicar = async (d: DatosFactura) => {
    const prods = await db.list("productos");
    setLeido(d);
    setLineas(lineasDesde(d, prods));
    setItems([]);
    setProvId(""); setDocumento(d.numero ?? ""); setFecha(d.fecha ?? today());
    setCondicion("CONTADO"); setDias(30);
    setDetOn(false); setDetCodigo("037"); setDetPct(12); setDetMonto(0); setDetManual(false); setDetCuenta("");
    setNcRef(d.referencia ?? ""); setNcMotivo(d.items[0]?.descripcion ?? ""); setNcTotal(d.total ?? 0);
    // Crédito solo si la factura lo dice (forma de pago o fecha de vencimiento)
    if (d.formaPago === "CREDITO") setCondicion("CREDITO");
    if (d.fecha && d.vencimiento) {
      const dd = Math.round((new Date(d.vencimiento).getTime() - new Date(d.fecha).getTime()) / 86400000);
      if (dd > 0) { setCondicion("CREDITO"); setDias(dd); }
    }
    if (d.detraccion) {
      setDetOn(true);
      const spot = SPOT.find((x) => x.codigo === d.detraccion!.codigo);
      if (d.detraccion.codigo) setDetCodigo(d.detraccion.codigo);
      setDetPct(d.detraccion.porcentaje ?? spot?.pct ?? 12);
      if (d.detraccion.monto != null) { setDetMonto(d.detraccion.monto); setDetManual(true); }
      if (d.detraccion.cuenta) setDetCuenta(d.detraccion.cuenta);
    }
    if (d.ruc) {
      const provs = await db.list("proveedores");
      let prov = provs.find((p) => p.num_doc === d.ruc);
      if (!prov) {
        prov = await db.insert("proveedores", { tipo_doc: "RUC", num_doc: d.ruc, razon_social: d.razonSocial ?? `Proveedor RUC ${d.ruc}`, email: "", telefono: "", direccion: "", cuenta_detraccion: d.detraccion?.cuenta ?? null });
        toast(`Proveedor nuevo registrado: ${prov.razon_social}`);
      } else {
        // Nombre provisional o con símbolos sueltos (lecturas antiguas): se corrige con el leído
        if (d.razonSocial && (/^Proveedor RUC/.test(prov.razon_social) || /^[^A-Za-z0-9ÁÉÍÓÚÑ]/.test(prov.razon_social))) await db.update("proveedores", prov.id, { razon_social: d.razonSocial });
        if (!d.detraccion?.cuenta && prov.cuenta_detraccion) setDetCuenta(prov.cuenta_detraccion);
        if (d.detraccion?.cuenta && !prov.cuenta_detraccion) await db.update("proveedores", prov.id, { cuenta_detraccion: d.detraccion.cuenta });
      }
      await proveedores.reload();
      setProvId(prov.id);
    }
  };

  const leer = async (file: File) => {
    setLeido(null); setArchivo(file.name); setCola([]); setActual(0); setHechas([]);
    try {
      const emp = (await db.list("empresa"))[0];
      const lista = await leerFacturas(file, emp?.ruc, (msg, pct) => setProgreso({ msg, pct }));
      setCola(lista);
      await aplicar(lista[0]);
      if (!lista.some((d) => d.texto.trim())) { toast("No se pudo leer el texto de la factura. Puedes verla al costado e ingresar los datos.", "error"); return; }
      if (lista.length > 1) toast(`El archivo tiene ${lista.length} comprobantes. Regístralos uno por uno con las pestañas de arriba.`);
      else {
        const n = lista[0].items.length;
        toast(n ? `Se leyeron ${n} línea${n > 1 ? "s" : ""} de la factura. Revisa antes de guardar.` : "Se leyó la cabecera, pero no los productos. Agrégalos manualmente.", n ? "ok" : "error");
      }
    } catch (e) {
      toast("No se pudo leer el archivo: " + (e instanceof Error ? e.message : String(e)), "error");
    } finally { setProgreso(null); }
  };

  const irA = async (k: number) => {
    setActual(k); await aplicar(cola[k]);
    document.querySelectorAll(".fixed.inset-0").forEach((el) => el.scrollTo({ top: 0, behavior: "smooth" }));
  };

  const siguienteOCerrar = async () => {
    reload(); productos.reload();
    const listas = [...hechas, actual];
    const siguiente = cola.findIndex((_, k) => !listas.includes(k));
    if (cola.length > 1 && siguiente >= 0) { setHechas(listas); await irA(siguiente); toast(`Ahora el documento ${siguiente + 1} de ${cola.length}`); }
    else { setNueva(false); reset(); }
  };

  const guardar = async () => {
    const prov = proveedores.rows.find((p) => p.id === provId);
    if (!prov) return toast("Selecciona un proveedor", "error");
    if (esNC) {
      if (!(ncTotal > 0)) return toast("Indica el monto de la nota de crédito", "error");
      if (!documento) return toast("Indica el número de la nota de crédito", "error");
      setSaving(true);
      try {
        const r = await registrarNotaCredito({ proveedor_id: prov.id, proveedor_nombre: prov.razon_social, numero: documento, referencia: ncRef, fecha, total: ncTotal, motivo: ncMotivo });
        toast(r.aplicado ? `Nota de crédito registrada: se descontó ${fmtMoney(r.aplicado)} de la factura ${ncRef}` : `Nota de crédito registrada como saldo a favor${ncRef ? ` (no se encontró la factura ${ncRef} con saldo)` : ""}`);
        await siguienteOCerrar();
      } catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
      finally { setSaving(false); }
      return;
    }
    if (!lineas.length && !items.length) return toast("Agrega al menos un producto", "error");
    if (lineas.some((l) => !(l.cantidad > 0))) return toast("Hay líneas con cantidad en cero", "error");
    if (detOn && !(detFinal > 0)) return toast("Indica el monto de la detracción", "error");
    const venc = new Date(new Date(fecha + "T12:00:00").getTime() + dias * 86400000).toISOString().slice(0, 10);
    setSaving(true);
    try {
      // 1. Crear los productos nuevos que vienen en la factura
      let prods = await db.list("productos");
      const finales: Item[] = [];
      let maxCod = prods.reduce((m, p) => Math.max(m, Number(p.codigo.replace(/\D/g, "")) || 0), 0);
      for (const l of lineas) {
        if (l.destino === "gasto") {
          finales.push({ producto_id: "", codigo: "GASTO", nombre: l.descripcion, cantidad: l.cantidad, precio: l.precio, importe: l.importe });
          continue;
        }
        let p: Producto | undefined = prods.find((x) => x.id === l.destino);
        if (l.destino === "nuevo") {
          p = await db.insert("productos", {
            codigo: "P" + String(++maxCod).padStart(4, "0"), nombre: titulo(l.descripcion), categoria: "Otros", unidad: unidadDe(l.unidad),
            precio_compra: round2(l.precio), precio_venta: round2(l.precio * 1.25), stock: 0, stock_minimo: 0,
          });
          prods = [...prods, p];
        }
        if (!p) throw new Error(`Elige un producto para "${l.descripcion}"`);
        finales.push({ producto_id: p.id, codigo: p.codigo, nombre: p.nombre, cantidad: l.cantidad, precio: l.precio, importe: l.importe });
      }
      finales.push(...items);
      // 2. Guardar la cuenta de detracciones del proveedor
      if (detOn && detCuenta && detCuenta !== prov.cuenta_detraccion) await db.update("proveedores", prov.id, { cuenta_detraccion: detCuenta });
      // 3. Registrar la compra (sube stock y registra el pago o la deuda)
      const c = await registrarCompra({
        fecha, proveedor_id: prov.id, proveedor_nombre: prov.razon_social, documento, items: finales, condicion, vencimiento: condicion === "CREDITO" ? venc : null,
        detraccion: detOn ? detFinal : null, detraccion_pct: detOn ? detPct : null, detraccion_codigo: detOn ? detCodigo : null,
      });
      const nuevos = lineas.filter((l) => l.destino === "nuevo").length;
      toast(`Compra ${c.numero} registrada${nuevos ? ` · ${nuevos} producto(s) nuevo(s) creados` : ""}`);
      await siguienteOCerrar();
    } catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
    finally { setSaving(false); }
  };

  const mes = today().slice(0, 7);
  const regs = rows.filter((c) => c.estado === "REGISTRADA");
  const delMes = regs.filter((c) => c.fecha.startsWith(mes));
  const bajos = productos.rows.filter((p) => p.stock <= p.stock_minimo);
  const detPendientes = regs.filter((c) => c.detraccion && !c.detraccion_pagada);

  const reponer = () => setItems(bajos.map((p) => {
    const cantidad = Math.max(p.stock_minimo * 3 - p.stock, 1);
    return { producto_id: p.id, codigo: p.codigo, nombre: p.nombre, cantidad, precio: p.precio_compra, importe: round2(cantidad * p.precio_compra) };
  }));

  const anular = async (c: Compra) => {
    if (!(await confirm(`¿Anular ${c.numero}? Se descontará del stock la mercadería ingresada.`))) return;
    try { await anularCompra(c); toast("Compra anulada"); reload(); setVer(null); }
    catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
  };

  const productosLibres = useMemo(() => productos.rows, [productos.rows]);

  const formulario = (
    <div className="space-y-4">
      <ZonaSubida onFile={leer} progreso={progreso} compacto={!!leido} />
      {cola.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {cola.map((d, k) => (
            <button key={k} onClick={() => irA(k)} disabled={hechas.includes(k)}
              className={`rounded-lg border px-3 py-2 text-left text-xs transition ${k === actual ? "border-brand-500 bg-brand-50 ring-2 ring-brand-500/20 dark:bg-brand-500/10" : "border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"} ${hechas.includes(k) ? "opacity-60" : ""}`}>
              <p className="font-semibold">{d.tipo === "NOTA_CREDITO" ? "Nota de crédito" : "Factura"} {k + 1} de {cola.length} {hechas.includes(k) && "✓ registrada"}</p>
              <p className="text-slate-500">{d.numero ?? "sin número"} · {d.total != null ? fmtMoney(d.total) : "total no leído"}</p>
            </button>
          ))}
        </div>
      )}
      {leido && <ResumenLectura d={leido} sumaLineas={round2(lineas.reduce((a, l) => a + l.importe, 0))} />}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Proveedor *" className="sm:col-span-2">
          <select className="input" value={provId} onChange={(e) => { setProvId(e.target.value); const p = proveedores.rows.find((x) => x.id === e.target.value); if (p?.cuenta_detraccion) setDetCuenta(p.cuenta_detraccion); }}>
            <option value="">Selecciona un proveedor</option>
            {proveedores.rows.map((p) => <option key={p.id} value={p.id}>{p.razon_social} · {p.num_doc}</option>)}
          </select>
        </Field>
        <Field label="N.° factura del proveedor"><input className="input" placeholder="F001-000123" value={documento} onChange={(e) => setDocumento(e.target.value)} /></Field>
        <Field label="Fecha de emisión"><input className="input" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></Field>
        <Field label="Condición">
          <select className="input" value={condicion} onChange={(e) => setCondicion(e.target.value as "CONTADO" | "CREDITO")}><option value="CONTADO">Contado</option><option value="CREDITO">Crédito</option></select>
        </Field>
        {condicion === "CREDITO" && <Field label="Plazo (días)"><input className="input" type="number" min={1} value={dias} onChange={(e) => setDias(Number(e.target.value))} /></Field>}
      </div>

      {esNC ? (
        <div className="space-y-4 rounded-lg border border-violet-300 bg-violet-50/60 p-4 dark:border-violet-500/40 dark:bg-violet-500/5">
          <p className="text-sm font-semibold text-violet-800 dark:text-violet-200">Nota de crédito del proveedor</p>
          <p className="text-xs text-slate-600 dark:text-slate-300">Reduce lo que le debes al proveedor. Si la factura que modifica está registrada y tiene saldo, se descuenta de esa deuda; si no, queda como saldo a favor.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Factura que modifica"><input className="input" placeholder="F001-000123" value={ncRef} onChange={(e) => setNcRef(e.target.value)} /></Field>
            <Field label="Monto total (S/)"><input className="input" type="number" step="0.01" value={ncTotal} onChange={(e) => setNcTotal(Number(e.target.value))} /></Field>
            <Field label="Motivo" className="sm:col-span-3"><input className="input" value={ncMotivo} onChange={(e) => setNcMotivo(e.target.value)} /></Field>
          </div>
        </div>
      ) : <>
      {lineas.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-semibold">Productos leídos de la factura</p>
          <TablaLineas lineas={lineas} setLineas={setLineas} productos={productosLibres} />
          {lineas.some((l) => l.destino === "nuevo") && <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-300">Las líneas resaltadas se crearán como productos nuevos (categoría "Otros", precio de venta +25 %). Puedes asignarlas a un producto existente.</p>}
        </div>
      )}

      <div>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-semibold">{lineas.length ? "Otros productos (opcional)" : "Productos"}</p>
          {bajos.length > 0 && !lineas.length && <button className="text-xs font-medium text-amber-700 underline dark:text-amber-300" onClick={reponer}>Cargar reposición sugerida ({bajos.length})</button>}
        </div>
        <ItemsEditor productos={productos.rows} items={items} setItems={setItems} precio="precio_compra" sinTotales />
      </div>

      {/* Detracción */}
      <div className={`rounded-lg border p-4 ${detOn ? "border-amber-300 bg-amber-50/60 dark:border-amber-500/40 dark:bg-amber-500/5" : "border-slate-200 dark:border-slate-800"}`}>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" className="h-4 w-4" checked={detOn} onChange={(e) => setDetOn(e.target.checked)} />
          Operación sujeta a detracción (SPOT)
          {!detOn && totalCompra > UMBRAL_DETRACCION && lineas.some((l) => l.destino === "gasto") && <span className="text-xs font-normal text-amber-600">· servicio mayor a S/ {UMBRAL_DETRACCION}: revisa si aplica</span>}
        </label>
        {detOn && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Bien o servicio" className="sm:col-span-2">
              <select className="input" value={detCodigo} onChange={(e) => { setDetCodigo(e.target.value); const s = SPOT.find((x) => x.codigo === e.target.value); if (s) { setDetPct(s.pct); setDetManual(false); } }}>
                {!SPOT.some((s) => s.codigo === detCodigo) && <option value={detCodigo}>{detCodigo} · (leído de la factura)</option>}
                {SPOT.map((s) => <option key={s.codigo} value={s.codigo}>{s.codigo} · {s.nombre} ({s.pct} %)</option>)}
              </select>
            </Field>
            <Field label="Porcentaje"><input className="input" type="number" step="0.5" value={detPct} onChange={(e) => { setDetPct(Number(e.target.value)); setDetManual(false); }} /></Field>
            <Field label="Monto (S/)"><input className="input" type="number" step="1" value={detManual ? detMonto : detCalc} onChange={(e) => { setDetMonto(Number(e.target.value)); setDetManual(true); }} /></Field>
            <Field label="Cta. Banco de la Nación del proveedor" className="sm:col-span-2"><input className="input" placeholder="00-000-000000" value={detCuenta} onChange={(e) => setDetCuenta(e.target.value)} /></Field>
            <div className="sm:col-span-2 flex items-end text-xs text-slate-600 dark:text-slate-300">
              {detManual && Math.abs(detMonto - detCalc) > 1 && <span className="text-amber-600">El monto de la factura ({fmtMoney(detMonto)}) difiere del cálculo ({fmtMoney(detCalc)}). </span>}
            </div>
          </div>
        )}
      </div>

      <div className="ml-auto w-full max-w-sm space-y-1 rounded-lg bg-slate-50 p-4 text-sm dark:bg-slate-800/50">
        <div className="flex justify-between text-slate-500"><span>Op. gravada</span><span className="tabular-nums">{fmtMoney(tot.subtotal)}</span></div>
        <div className="flex justify-between text-slate-500"><span>IGV 18 %</span><span className="tabular-nums">{fmtMoney(tot.igv)}</span></div>
        <div className="flex justify-between border-t border-slate-200 pt-1 text-base font-semibold dark:border-slate-700"><span>Total de la factura</span><span className="tabular-nums">{fmtMoney(tot.total)}</span></div>
        {detOn && <>
          <div className="flex justify-between text-amber-700 dark:text-amber-300"><span>Detracción {detPct} % (al Banco de la Nación)</span><span className="tabular-nums">−{fmtMoney(detFinal)}</span></div>
          <div className="flex justify-between font-semibold"><span>Neto a pagar al proveedor</span><span className="tabular-nums">{fmtMoney(round2(tot.total - detFinal))}</span></div>
        </>}
      </div>
      </>}
    </div>
  );

  return (
    <>
      <PageHeader title="Compras" subtitle="Registra las facturas de tus proveedores: mercadería, servicios y detracciones."
        actions={<button className="btn-primary" onClick={() => { reset(); setNueva(true); }}><Plus className="h-4 w-4" /> Nueva compra</button>} />
      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Compras del mes" value={fmtMoney(delMes.reduce((a, c) => a + c.total, 0))} icon={<ShoppingCart className="h-4 w-4" />} hint={`${delMes.length} órdenes`} />
        <StatCard label="Proveedores activos" value={String(new Set(regs.map((c) => c.proveedor_id)).size)} icon={<Truck className="h-4 w-4" />} tone="green" />
        <StatCard label="Productos por reponer" value={String(bajos.length)} icon={<PackagePlus className="h-4 w-4" />} tone={bajos.length ? "amber" : "green"} hint="Stock en o bajo el mínimo" />
        <StatCard label="Detracciones por depositar" value={fmtMoney(detPendientes.reduce((a, c) => a + (c.detraccion ?? 0), 0))} icon={<HandCoins className="h-4 w-4" />} tone={detPendientes.length ? "red" : "green"} hint={`${detPendientes.length} factura(s)`} />
      </div>
      <DataTable rows={rows} loading={loading} exportName="compras" onRowClick={setVer}
        columns={[
          { key: "numero", label: "Número", className: "font-medium tabular-nums" },
          { key: "fecha", label: "Fecha", render: (r) => fmtDate(r.fecha) },
          { key: "proveedor_nombre", label: "Proveedor" },
          { key: "documento", label: "Doc. proveedor", className: "text-slate-500 tabular-nums" },
          { key: "total", label: "Total", align: "right", render: (r) => r.total < 0 ? <span className="font-medium text-violet-600">NC {fmtMoney(r.total)}</span> : <span className="font-medium">{fmtMoney(r.total)}</span> },
          { key: "detraccion", label: "Detracción", align: "right", value: (r) => r.detraccion ?? 0, render: (r) => r.detraccion ? <span className={r.detraccion_pagada ? "text-slate-500" : "font-medium text-amber-600"}>{fmtMoney(r.detraccion)}{r.detraccion_pagada ? " ✓" : ""}</span> : <span className="text-slate-300">—</span> },
          { key: "estado", label: "Estado", value: (r) => (r.estado === "ANULADA" ? "ANULADA" : saldoDe(r) > 0 ? "PENDIENTE" : "PAGADA"), render: (r) =>
            r.estado === "ANULADA" ? <Badge tone="red">ANULADA</Badge> : saldoDe(r) > 0 ? <Badge tone="amber">Debemos {fmtMoney(saldoDe(r))}</Badge> : <Badge tone="green">PAGADA</Badge> },
        ]}
        actions={(r) => (
          <>
            {saldoDe(r) > 0 && <button className="btn-ghost p-1.5 text-emerald-600" title="Registrar pago" onClick={() => setPagar(r)}><HandCoins className="h-4 w-4" /></button>}
            <button className="btn-ghost p-1.5" title="Ver" onClick={() => setVer(r)}><Eye className="h-4 w-4" /></button>
            {r.estado === "REGISTRADA" && <button className="btn-ghost p-1.5 text-red-500" title="Anular" onClick={() => anular(r)}><Ban className="h-4 w-4" /></button>}
          </>
        )} />

      <Modal open={nueva} onClose={() => setNueva(false)} title={leido ? `Nueva compra · ${archivo}${cola.length > 1 ? ` · factura ${actual + 1} de ${cola.length}` : ""}` : "Nueva compra"} size={leido ? "full" : "xl"}
        footer={<><button className="btn-outline" onClick={() => setNueva(false)}>Cancelar</button><button className="btn-primary" onClick={guardar} disabled={saving || !!progreso}>{saving ? "Registrando..." : cola.length > 1 && cola.some((_, k) => k !== actual && !hechas.includes(k)) ? "Registrar y seguir con el siguiente" : esNC ? "Registrar nota de crédito" : "Registrar compra"}</button></>}>
        {leido ? (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <div className="lg:sticky lg:top-0 h-[420px] lg:h-[calc(100vh-210px)]"><VisorFactura key={leido.url + actual} d={leido} nombre={archivo} /></div>
            <div className="min-w-0">{formulario}</div>
          </div>
        ) : formulario}
      </Modal>

      <CobroModal doc={pagar} kind="compra" onClose={() => setPagar(null)} onDone={() => { setPagar(null); reload(); }} />

      <Modal open={!!ver} onClose={() => setVer(null)} title={ver ? `Orden ${ver.numero}` : ""} size="lg"
        footer={ver && <button className="btn-primary" onClick={() => window.print()}><Printer className="h-4 w-4" /> Imprimir / PDF</button>}>
        {ver && <Comprobante doc={ver} kind="compra" />}
      </Modal>
    </>
  );
}
