import { Link } from "react-router-dom";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, BellRing, Boxes, CheckCircle2, ChevronRight, HandCoins, Receipt, ShoppingCart, Wallet } from "lucide-react";
import type { ReactNode } from "react";
import { saldoDe } from "../lib/ops";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Badge, PageHeader, Spinner, StatCard } from "../components/ui";
import { useTable } from "../lib/hooks";
import { apruebaGastos, puede, useAuth } from "../lib/auth";
import { enSoles, fmtDate, fmtMoney, today } from "../lib/utils";

const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

function variacion(actual: number, anterior: number) {
  if (!anterior) return null;
  const p = ((actual - anterior) / anterior) * 100;
  return (
    <span className={`inline-flex items-center gap-0.5 font-medium ${p >= 0 ? "text-emerald-600" : "text-red-600"}`}>
      {p >= 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}{Math.abs(p).toFixed(1)} % vs. mes anterior
    </span>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const ventas = useTable("ventas");
  const compras = useTable("compras");
  const productos = useTable("productos");
  const finanzas = useTable("finanzas");
  const cotizaciones = useTable("cotizaciones");
  const ordenes = useTable("ordenes_compra");
  const cajas = useTable("cajas");
  const gastos = useTable("gastos");
  const lotes = useTable("lotes");
  const vacaciones = useTable("vacaciones");

  if (ventas.loading || productos.loading || finanzas.loading || compras.loading) return <Spinner />;

  const now = new Date();
  const mesKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const mes = mesKey(now);
  const mesAnt = mesKey(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const emitidas = ventas.rows.filter((v) => v.estado === "EMITIDA");
  const sumMes = (k: string) => emitidas.filter((v) => v.fecha.startsWith(k)).reduce((a, v) => a + enSoles(v.total, v), 0);
  const comprasMes = compras.rows.filter((c) => c.estado === "REGISTRADA" && c.fecha.startsWith(mes)).reduce((a, c) => a + enSoles(c.total, c), 0);
  const ing = finanzas.rows.filter((f) => f.tipo === "INGRESO" && f.fecha.startsWith(mes)).reduce((a, f) => a + f.monto, 0);
  const egr = finanzas.rows.filter((f) => f.tipo === "EGRESO" && f.fecha.startsWith(mes)).reduce((a, f) => a + f.monto, 0);
  const porCobrar = ventas.rows.reduce((a, v) => a + saldoDe(v), 0);
  const vencido = ventas.rows.filter((v) => saldoDe(v) > 0 && (v.vencimiento ?? "9999") < today()).reduce((a, v) => a + saldoDe(v), 0);
  const bajos = productos.rows.filter((p) => p.stock <= p.stock_minimo).sort((a, b) => a.stock - b.stock);

  const serie = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    const k = mesKey(d);
    return {
      mes: MESES[d.getMonth()],
      Ventas: Math.round(sumMes(k)),
      Compras: Math.round(compras.rows.filter((c) => c.estado === "REGISTRADA" && c.fecha.startsWith(k)).reduce((a, c) => a + enSoles(c.total, c), 0)),
    };
  });

  const top = new Map<string, number>();
  emitidas.filter((v) => v.fecha.startsWith(mes) || v.fecha.startsWith(mesAnt)).forEach((v) => v.items.forEach((i) => top.set(i.nombre, (top.get(i.nombre) ?? 0) + i.importe)));
  const topData = [...top.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([nombre, total]) => ({ nombre: nombre.length > 24 ? nombre.slice(0, 23) + "…" : nombre, total: Math.round(total) }));

  // Alertas: lo que requiere atención hoy
  const en = (d: number) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
  const hoy = today();
  const porPagar = compras.rows.filter((c) => c.estado === "REGISTRADA" && saldoDe(c) > 0 && c.vencimiento);
  const pagoVencido = porPagar.filter((c) => c.vencimiento! < hoy);
  const pagoPronto = porPagar.filter((c) => c.vencimiento! >= hoy && c.vencimiento! <= en(7));
  const cobroVencido = ventas.rows.filter((v) => saldoDe(v) > 0 && (v.vencimiento ?? "9999") < hoy);
  const detPend = compras.rows.filter((c) => c.estado === "REGISTRADA" && (c.detraccion ?? 0) > 0 && !c.detraccion_pagada);
  const cotVence = cotizaciones.rows.filter((c) => c.estado === "PENDIENTE" && c.validez >= hoy && c.validez <= en(3));
  const pedAprobar = ordenes.rows.filter((o) => o.estado === "PENDIENTE");
  const pedAtrasado = ordenes.rows.filter((o) => o.estado === "APROBADA" && o.fecha_entrega && o.fecha_entrega < hoy);
  const gastosPend = gastos.rows.filter((g) => g.estado === "PENDIENTE" || g.estado === "APROBADO");
  const enDias = (f: string) => Math.round((new Date(f + "T12:00:00").getTime() - new Date(today() + "T12:00:00").getTime()) / 86400000);
  const lotesVencidos = lotes.rows.filter((l) => l.cantidad > 0 && enDias(l.vencimiento) < 0);
  const lotesPorVencer = lotes.rows.filter((l) => l.cantidad > 0 && enDias(l.vencimiento) >= 0 && enDias(l.vencimiento) <= 30);
  const vacPend = vacaciones.rows.filter((v) => v.estado === "PENDIENTE");
  const sunatPend = ventas.rows.filter((v) => v.estado === "EMITIDA" && v.tipo_comprobante !== "NOTA DE VENTA" && (v.sunat_estado === "RECHAZADO" || v.sunat_estado === "ERROR"));
  const cajaVieja = cajas.rows.filter((c) => c.estado === "ABIERTA" && c.apertura.slice(0, 10) < hoy);
  const suma = (a: { total: number }[], f: (x: never) => number = saldoDe as never) => a.reduce((s, x) => s + f(x as never), 0);
  const alertas: { ruta: string; tono: "red" | "amber" | "blue"; texto: ReactNode }[] = [
    pagoVencido.length && { ruta: "/cuentas", tono: "red" as const, texto: <><b>{pagoVencido.length}</b> factura(s) de proveedores vencidas por {fmtMoney(suma(pagoVencido))}</> },
    pagoPronto.length && { ruta: "/cuentas", tono: "amber" as const, texto: <><b>{pagoPronto.length}</b> factura(s) por pagar vencen en los próximos 7 días ({fmtMoney(suma(pagoPronto))})</> },
    cobroVencido.length && { ruta: "/cuentas", tono: "red" as const, texto: <><b>{cobroVencido.length}</b> cobro(s) a clientes vencidos por {fmtMoney(suma(cobroVencido))}</> },
    detPend.length && { ruta: "/detracciones", tono: "amber" as const, texto: <><b>{detPend.length}</b> detracción(es) por depositar en el Banco de la Nación ({fmtMoney(detPend.reduce((a, c) => a + (c.detraccion ?? 0), 0))})</> },
    bajos.length && { ruta: "/productos", tono: "amber" as const, texto: <><b>{bajos.length}</b> producto(s) en o bajo el stock mínimo</> },
    cotVence.length && { ruta: "/cotizaciones", tono: "blue" as const, texto: <><b>{cotVence.length}</b> cotización(es) pendientes vencen en 3 días: buen momento para llamar al cliente</> },
    pedAprobar.length && { ruta: "/ordenes", tono: "blue" as const, texto: <><b>{pedAprobar.length}</b> pedido(s) a proveedores esperan aprobación</> },
    pedAtrasado.length && { ruta: "/ordenes", tono: "red" as const, texto: <><b>{pedAtrasado.length}</b> pedido(s) aprobados con la entrega atrasada</> },
    apruebaGastos(user?.rol) && gastosPend.length && { ruta: "/gastos", tono: "amber" as const, texto: <><b>{gastosPend.length}</b> gasto(s) de trabajadores por aprobar o devolver ({fmtMoney(gastosPend.reduce((a, g) => a + g.total, 0))})</> },
    lotesVencidos.length && { ruta: "/lotes", tono: "red" as const, texto: <><b>{lotesVencidos.length}</b> lote(s) vencidos todavía en stock: retíralos para no venderlos</> },
    lotesPorVencer.length && { ruta: "/lotes", tono: "amber" as const, texto: <><b>{lotesPorVencer.length}</b> lote(s) vencen en los próximos 30 días</> },
    vacPend.length && { ruta: "/vacaciones", tono: "blue" as const, texto: <><b>{vacPend.length}</b> solicitud(es) de vacaciones por aprobar</> },
    sunatPend.length && { ruta: "/ventas", tono: "red" as const, texto: <><b>{sunatPend.length}</b> comprobante(s) con error o rechazados por SUNAT</> },
    cajaVieja.length && { ruta: "/pos", tono: "amber" as const, texto: <><b>{cajaVieja.length}</b> caja(s) quedaron abiertas desde un día anterior</> },
  ].filter((a): a is { ruta: string; tono: "red" | "amber" | "blue"; texto: JSX.Element } => !!a && puede(user?.rol, a.ruta));

  const porCliente = new Map<string, number>();
  emitidas.filter((v) => v.fecha >= en(-90) && v.cliente_nombre !== "Clientes varios").forEach((v) => porCliente.set(v.cliente_nombre, (porCliente.get(v.cliente_nombre) ?? 0) + enSoles(v.total, v)));
  const topClientes = [...porCliente.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const maxCli = topClientes[0]?.[1] ?? 1;

  const saludo = now.getHours() < 12 ? "Buenos días" : now.getHours() < 19 ? "Buenas tardes" : "Buenas noches";

  return (
    <>
      <PageHeader title={`${saludo}, ${user?.nombre}`} subtitle={`Resumen de tu negocio al ${fmtDate(today())}`}
        actions={<>
          {puede(user?.rol, "/compras") && <Link to="/compras" className="btn-outline"><ShoppingCart className="h-4 w-4" /> Nueva compra</Link>}
          {puede(user?.rol, "/ventas") && <Link to="/ventas" className="btn-primary"><Receipt className="h-4 w-4" /> Nueva venta</Link>}
        </>} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Ventas del mes" value={fmtMoney(sumMes(mes))} icon={<Receipt className="h-4 w-4" />} tone="green" hint={variacion(sumMes(mes), sumMes(mesAnt))} />
        <StatCard label="Por cobrar a clientes" value={fmtMoney(porCobrar)} icon={<HandCoins className="h-4 w-4" />} tone={vencido ? "amber" : "brand"} hint={vencido ? <Link to="/cuentas" className="font-medium text-red-600 hover:underline">{fmtMoney(vencido)} vencido</Link> : `Compras del mes: ${fmtMoney(comprasMes)}`} />
        <StatCard label="Flujo de caja del mes" value={fmtMoney(ing - egr)} icon={<Wallet className="h-4 w-4" />} tone={ing - egr >= 0 ? "green" : "red"} hint={`Ingresos ${fmtMoney(ing)} · Egresos ${fmtMoney(egr)}`} />
        <StatCard label="Alertas de stock" value={String(bajos.length)} icon={<AlertTriangle className="h-4 w-4" />} tone={bajos.length ? "amber" : "green"} hint={`${productos.rows.length} productos en catálogo`} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <div className="card p-5 xl:col-span-2">
          <div className="mb-3 flex items-center gap-2"><BellRing className="h-4 w-4 text-brand-600" /><h3 className="font-semibold">Requiere tu atención</h3>{alertas.length > 0 && <Badge tone="amber">{alertas.length}</Badge>}</div>
          {alertas.length === 0 ? <p className="flex items-center gap-2 py-6 text-sm text-emerald-600"><CheckCircle2 className="h-4 w-4" /> Todo al día: no hay pendientes urgentes.</p> : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {alertas.map((a, k) => (
                <li key={k}><Link to={a.ruta} className="flex items-center gap-3 py-2.5 text-sm hover:text-brand-700 dark:hover:text-brand-300">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${a.tono === "red" ? "bg-red-500" : a.tono === "amber" ? "bg-amber-500" : "bg-brand-500"}`} />
                  <span className="flex-1">{a.texto}</span><ChevronRight className="h-4 w-4 text-slate-400" />
                </Link></li>
              ))}
            </ul>
          )}
        </div>
        <div className="card p-5">
          <h3 className="font-semibold">Mejores clientes</h3>
          <p className="mb-4 text-xs text-slate-500">Últimos 90 días</p>
          {topClientes.length === 0 ? <p className="py-6 text-center text-sm text-slate-400">Sin ventas identificadas</p> : (
            <ul className="space-y-3">{topClientes.map(([n, t]) => (
              <li key={n}><div className="flex justify-between text-sm"><span className="truncate pr-2">{n}</span><span className="font-medium tabular-nums">{fmtMoney(t)}</span></div>
                <div className="mt-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full rounded-full bg-brand-600" style={{ width: `${(t / maxCli) * 100}%` }} /></div></li>))}</ul>
          )}
        </div>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <div className="card p-5 xl:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div><h3 className="font-semibold">Ventas vs. compras</h3><p className="text-xs text-slate-500">Últimos 6 meses</p></div>
          </div>
          <div className="h-72">
            <ResponsiveContainer>
              <AreaChart data={serie} margin={{ left: 0, right: 8, top: 4 }}>
                <defs>
                  <linearGradient id="gv" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2546ea" stopOpacity={0.25} /><stop offset="100%" stopColor="#2546ea" stopOpacity={0} /></linearGradient>
                  <linearGradient id="gc" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#94a3b8" stopOpacity={0.25} /><stop offset="100%" stopColor="#94a3b8" stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="mes" tickLine={false} axisLine={false} fontSize={12} stroke="#94a3b8" />
                <YAxis tickLine={false} axisLine={false} fontSize={12} stroke="#94a3b8" tickFormatter={(v) => `S/${v >= 1000 ? (v / 1000).toFixed(0) + "k" : v}`} width={52} />
                <Tooltip formatter={(v) => fmtMoney(Number(v))} contentStyle={{ borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12 }} />
                <Area type="monotone" dataKey="Compras" stroke="#94a3b8" strokeWidth={2} fill="url(#gc)" />
                <Area type="monotone" dataKey="Ventas" stroke="#2546ea" strokeWidth={2.5} fill="url(#gv)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-semibold">Stock bajo</h3>
            <Link to="/productos" className="text-xs font-medium text-brand-600 hover:underline">Ver inventario</Link>
          </div>
          {bajos.length === 0 ? <p className="py-10 text-center text-sm text-slate-400">Todo el inventario está en orden</p> : (
            <ul className="space-y-3">
              {bajos.slice(0, 6).map((p) => (
                <li key={p.id} className="flex items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-500/10"><Boxes className="h-4 w-4" /></div>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{p.nombre}</p><p className="text-xs text-slate-500">Mínimo: {p.stock_minimo} {p.unidad}</p></div>
                  <Badge tone={p.stock <= 0 ? "red" : "amber"}>{p.stock} {p.unidad}</Badge>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <div className="card p-5">
          <h3 className="font-semibold">Productos más vendidos</h3>
          <p className="mb-4 text-xs text-slate-500">Últimos 2 meses, en soles</p>
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={topData} layout="vertical" margin={{ left: 0, right: 8 }}>
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="nombre" width={165} tickLine={false} axisLine={false} fontSize={11} stroke="#64748b" />
                <Tooltip formatter={(v) => fmtMoney(Number(v))} contentStyle={{ borderRadius: 8, fontSize: 12 }} cursor={{ fill: "#f1f5f9" }} />
                <Bar dataKey="total" fill="#2546ea" radius={[0, 4, 4, 0]} barSize={16} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card overflow-hidden xl:col-span-2">
          <div className="flex items-center justify-between p-5 pb-3">
            <h3 className="font-semibold">Últimas ventas</h3>
            <Link to="/ventas" className="text-xs font-medium text-brand-600 hover:underline">Ver todas</Link>
          </div>
          <table className="min-w-full">
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {ventas.rows.slice(0, 6).map((v) => (
                <tr key={v.id}>
                  <td className="td font-medium tabular-nums">{v.numero}</td>
                  <td className="td text-slate-500">{v.cliente_nombre}</td>
                  <td className="td text-slate-500">{fmtDate(v.fecha)}</td>
                  <td className="td"><Badge tone={v.estado === "EMITIDA" ? "green" : "red"}>{v.estado}</Badge></td>
                  <td className="td text-right font-medium tabular-nums">{fmtMoney(v.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
