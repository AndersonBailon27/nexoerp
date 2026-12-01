import { useMemo, useRef, useState } from "react";
import { CheckCircle2, Landmark, Link2, Pencil, Plus, Sparkles, Trash2, Upload, Wand2 } from "lucide-react";
import { Badge, Field, Modal, PageHeader, StatCard, useUI } from "../components/ui";
import * as db from "../lib/db";
import { useTable } from "../lib/hooks";
import type { CuentaBancaria, MovFinanza, MovimientoBanco } from "../lib/types";
import { cn, fmtDate, fmtMoney, round2, today } from "../lib/utils";

const BANCOS = ["BCP", "BBVA", "Interbank", "Scotiabank", "BanBif", "Banco de la Nación", "Pichincha", "Caja Arequipa", "Caja Huancayo", "Caja Piura", "Otro"];
type Fila = { fecha: string; descripcion: string; monto: number; referencia: string | null };

/** Convierte números del extracto: "1,234.50", "1.234,50", "-120", "(120.00)". */
function numero(v: unknown): number {
  if (typeof v === "number") return v;
  let s = String(v ?? "").trim().replace(/[S/$\s]|US/g, "");
  if (!s) return 0;
  const neg = /^\(.*\)$/.test(s) || s.endsWith("-");
  s = s.replace(/[()]/g, "").replace(/-$/, "");
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", "."); else s = s.replace(/,/g, "");
  const n = Number(s);
  return Number.isFinite(n) ? (neg ? -Math.abs(n) : n) : 0;
}
function fechaDe(v: unknown): string | null {
  if (v instanceof Date) return new Date(v.getTime() - v.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const s = String(v ?? "").trim();
  let m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (m) { const y = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** Lee el estado de cuenta (Excel o CSV del banco) detectando las columnas de fecha, descripción y montos. */
async function leerExtracto(f: File): Promise<Fila[]> {
  let filas: unknown[][];
  if (/\.xlsx$/i.test(f.name)) {
    const { readSheet } = await import("read-excel-file/browser");
    filas = (await readSheet(f)) as unknown[][];
  } else {
    const txt = await f.text();
    const sep = (txt.split("\n")[0].match(/;/g)?.length ?? 0) > (txt.split("\n")[0].match(/,/g)?.length ?? 0) ? ";" : txt.includes("\t") ? "\t" : ",";
    filas = txt.split(/\r?\n/).map((l) => l.split(sep).map((c) => c.replace(/^"|"$/g, "").trim()));
  }
  const h = filas.findIndex((r) => r.some((c) => /fecha/i.test(String(c))));
  if (h < 0) throw new Error("No se encontró la fila de títulos (con la columna Fecha)");
  const tit = filas[h].map((c) => String(c ?? "").toLowerCase());
  const col = (re: RegExp) => tit.findIndex((t) => re.test(t));
  const cF = col(/fecha/), cD = col(/descrip|concepto|glosa|detalle|operaci[oó]n|movimiento/), cM = col(/^importe|^monto|importe|monto/);
  const cC = col(/cargo|debe|retiro|egreso|d[eé]bito/), cA = col(/abono|haber|dep[oó]sito|ingreso|cr[eé]dito/), cR = col(/n[uú]mero|nro|referencia|operaci[oó]n n|doc/);
  if (cF < 0 || (cM < 0 && cC < 0 && cA < 0)) throw new Error("No se reconocieron las columnas de fecha y monto");
  const res: Fila[] = [];
  for (const r of filas.slice(h + 1)) {
    const fecha = fechaDe(r[cF]);
    if (!fecha) continue;
    const monto = cM >= 0 ? numero(r[cM]) : round2(numero(r[cA]) - Math.abs(numero(r[cC])));
    if (!monto) continue;
    res.push({ fecha, descripcion: String(r[cD >= 0 ? cD : cF + 1] ?? "").trim() || "Movimiento", monto: round2(monto), referencia: cR >= 0 && cR !== cD ? String(r[cR] ?? "").trim() || null : null });
  }
  return res;
}

const dias = (a: string, b: string) => Math.abs(new Date(a).getTime() - new Date(b).getTime()) / 86400000;

/** Bancos: cuentas, estados de cuenta y conciliación con el flujo de caja. */
export default function Bancos() {
  const cuentas = useTable("cuentas_bancarias");
  const movs = useTable("movimientos_banco");
  const finanzas = useTable("finanzas");
  const { toast, confirm } = useUI();
  const [sel, setSel] = useState("");
  const [edit, setEdit] = useState<Partial<CuentaBancaria> | null>(null);
  const [nuevoMov, setNuevoMov] = useState<Fila | null>(null);
  const [vincular, setVincular] = useState<MovimientoBanco | null>(null);
  const [registrar, setRegistrar] = useState<MovimientoBanco | null>(null);
  const [catReg, setCatReg] = useState("Comisiones bancarias");
  const [filtro, setFiltro] = useState<"TODOS" | "PENDIENTES">("PENDIENTES");
  const archivo = useRef<HTMLInputElement>(null);

  const cuenta = cuentas.rows.find((c) => c.id === sel) ?? cuentas.rows[0];
  const deCuenta = useMemo(() => movs.rows.filter((m) => m.cuenta_id === cuenta?.id).sort((a, b) => b.fecha.localeCompare(a.fecha)), [movs.rows, cuenta]);
  const saldo = (c: CuentaBancaria) => round2(c.saldo_inicial + movs.rows.filter((m) => m.cuenta_id === c.id).reduce((a, m) => a + m.monto, 0));
  const pendientes = deCuenta.filter((m) => !m.conciliado);
  const usados = new Set(movs.rows.map((m) => m.finanza_id).filter(Boolean));
  const candidatos = (m: MovimientoBanco) => finanzas.rows.filter((f) => !usados.has(f.id) && (m.monto > 0 ? f.tipo === "INGRESO" : f.tipo === "EGRESO") && Math.abs(f.monto - Math.abs(m.monto)) < 0.01 && dias(f.fecha, m.fecha) <= 7)
    .sort((a, b) => dias(a.fecha, m.fecha) - dias(b.fecha, m.fecha));

  const guardarCuenta = async () => {
    if (!edit?.banco || !edit.numero) return toast("Indica el banco y el número de cuenta", "error");
    const datos = { banco: edit.banco, nombre: edit.nombre || `${edit.banco} ${edit.moneda === "USD" ? "US$" : "S/"}`, numero: edit.numero, cci: edit.cci || null, moneda: edit.moneda ?? "PEN", saldo_inicial: Number(edit.saldo_inicial) || 0, activa: true };
    if (edit.id) await db.update("cuentas_bancarias", edit.id, datos); else setSel((await db.insert("cuentas_bancarias", datos)).id);
    toast("Cuenta guardada"); setEdit(null); cuentas.reload();
  };

  const importar = async (f: File) => {
    if (!cuenta) return;
    try {
      const filas = await leerExtracto(f);
      const existentes = new Set(deCuenta.map((m) => `${m.fecha}|${m.monto}|${m.descripcion}`));
      const nuevas = filas.filter((r) => !existentes.has(`${r.fecha}|${r.monto}|${r.descripcion}`));
      if (!nuevas.length) return toast("No hay movimientos nuevos en el archivo (ya estaban importados)", "error");
      if (!(await confirm(`Se importarán ${nuevas.length} movimiento(s) del ${fmtDate(nuevas[nuevas.length - 1].fecha)} al ${fmtDate(nuevas[0].fecha)}. ¿Continuar?`, false))) return;
      for (const r of nuevas) await db.insert("movimientos_banco", { cuenta_id: cuenta.id, ...r, conciliado: false, finanza_id: null });
      await movs.reload(); toast(`${nuevas.length} movimiento(s) importados. Ahora usa "Conciliar automáticamente".`);
    } catch (e) { toast(e instanceof Error ? e.message : "No se pudo leer el archivo", "error"); }
  };

  const conciliarAuto = async () => {
    let n = 0;
    const tomados = new Set(usados);
    for (const m of pendientes) {
      const c = candidatos(m).filter((f) => !tomados.has(f.id));
      if (c.length && (c.length === 1 || dias(c[0].fecha, m.fecha) < dias(c[1].fecha, m.fecha))) {
        await db.update("movimientos_banco", m.id, { conciliado: true, finanza_id: c[0].id }); tomados.add(c[0].id); n++;
      }
    }
    await movs.reload();
    toast(n ? `${n} movimiento(s) conciliados con el flujo de caja` : "No se encontraron coincidencias exactas; concilia a mano los que quedan", n ? "ok" : "error");
  };
  const enlazar = async (m: MovimientoBanco, f: MovFinanza) => { await db.update("movimientos_banco", m.id, { conciliado: true, finanza_id: f.id }); setVincular(null); movs.reload(); toast("Conciliado"); };
  const desconciliar = async (m: MovimientoBanco) => { await db.update("movimientos_banco", m.id, { conciliado: false, finanza_id: null }); movs.reload(); };
  const registrarEnCaja = async () => {
    if (!registrar) return;
    const f = await db.insert("finanzas", { fecha: registrar.fecha, tipo: registrar.monto > 0 ? "INGRESO" : "EGRESO", categoria: catReg, descripcion: `${registrar.descripcion} (${cuenta?.banco})`, monto: Math.abs(registrar.monto), referencia: registrar.referencia ?? undefined });
    await db.update("movimientos_banco", registrar.id, { conciliado: true, finanza_id: f.id });
    setRegistrar(null); movs.reload(); finanzas.reload(); toast("Registrado en el flujo de caja y conciliado");
  };
  const guardarMov = async () => {
    if (!cuenta || !nuevoMov || !nuevoMov.monto) return toast("Indica el monto", "error");
    await db.insert("movimientos_banco", { cuenta_id: cuenta.id, ...nuevoMov, conciliado: false, finanza_id: null });
    setNuevoMov(null); movs.reload();
  };
  const lista = filtro === "PENDIENTES" ? pendientes : deCuenta;
  const m$ = cuenta?.moneda ?? "PEN";

  return (
    <>
      <PageHeader title="Bancos y conciliación" subtitle="Saldos por cuenta, estados de cuenta del banco y cruce con tus cobros y pagos."
        actions={<button className="btn-primary" onClick={() => setEdit({ banco: "BCP", moneda: "PEN", saldo_inicial: 0 })}><Plus className="h-4 w-4" /> Cuenta bancaria</button>} />

      {cuentas.rows.length === 0 && !cuentas.loading ? (
        <div className="card p-10 text-center text-sm text-slate-500"><Landmark className="mx-auto mb-3 h-8 w-8 text-slate-300" />Registra tus cuentas bancarias para controlar sus saldos y conciliarlas con el estado de cuenta.</div>
      ) : (
        <>
          <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {cuentas.rows.map((c) => (
              <button key={c.id} onClick={() => setSel(c.id)} className={cn("card p-4 text-left transition", cuenta?.id === c.id ? "ring-2 ring-brand-500" : "hover:border-brand-300")}>
                <div className="flex items-start justify-between"><div><p className="text-xs text-slate-500">{c.banco} · {c.moneda === "USD" ? "Dólares" : "Soles"}</p><p className="font-semibold">{c.nombre}</p></div>
                  <span className="btn-ghost p-1" onClick={(e) => { e.stopPropagation(); setEdit(c); }}><Pencil className="h-3.5 w-3.5" /></span></div>
                <p className="mt-2 text-xl font-semibold tabular-nums">{fmtMoney(saldo(c), c.moneda)}</p>
                <p className="text-xs text-slate-400">Cta. {c.numero}{c.cci ? ` · CCI ${c.cci}` : ""}</p>
              </button>
            ))}
          </div>
          {cuenta && <>
            <div className="mb-4 grid gap-4 sm:grid-cols-3">
              <StatCard label="Movimientos por conciliar" value={String(pendientes.length)} icon={<Link2 className="h-4 w-4" />} tone={pendientes.length ? "amber" : "green"} hint={fmtMoney(round2(pendientes.reduce((a, m) => a + m.monto, 0)), m$)} />
              <StatCard label="Conciliados" value={String(deCuenta.length - pendientes.length)} icon={<CheckCircle2 className="h-4 w-4" />} tone="green" />
              <StatCard label="Saldo según banco" value={fmtMoney(saldo(cuenta), m$)} icon={<Landmark className="h-4 w-4" />} hint={`Saldo inicial ${fmtMoney(cuenta.saldo_inicial, m$)}`} />
            </div>
            <div className="card overflow-hidden">
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-3 dark:border-slate-800">
                <select className="input w-auto" value={filtro} onChange={(e) => setFiltro(e.target.value as typeof filtro)}><option value="PENDIENTES">Por conciliar</option><option value="TODOS">Todos los movimientos</option></select>
                <div className="flex-1" />
                <button className="btn-outline" onClick={() => setNuevoMov({ fecha: today(), descripcion: "", monto: 0, referencia: null })}><Plus className="h-4 w-4" /> Movimiento</button>
                <button className="btn-outline" onClick={() => archivo.current?.click()}><Upload className="h-4 w-4" /> Importar estado de cuenta</button>
                <button className="btn-primary" disabled={!pendientes.length} onClick={conciliarAuto}><Wand2 className="h-4 w-4" /> Conciliar automáticamente</button>
                <input ref={archivo} type="file" accept=".xlsx,.csv,.txt" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importar(f); }} />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left text-xs text-slate-500 dark:bg-slate-800/50"><tr><th className="px-3 py-2">Fecha</th><th>Descripción del banco</th><th className="text-right">Monto</th><th className="px-3">Conciliación</th><th /></tr></thead>
                  <tbody>{lista.map((m) => {
                    const f = finanzas.rows.find((x) => x.id === m.finanza_id);
                    const c = m.conciliado ? [] : candidatos(m);
                    return (
                      <tr key={m.id} className="border-t border-slate-100 dark:border-slate-800">
                        <td className="whitespace-nowrap px-3 py-2">{fmtDate(m.fecha)}</td>
                        <td><p>{m.descripcion}</p>{m.referencia && <p className="text-xs text-slate-400">Op. {m.referencia}</p>}</td>
                        <td className={cn("text-right font-medium tabular-nums", m.monto < 0 ? "text-red-600" : "text-emerald-600")}>{fmtMoney(m.monto, m$)}</td>
                        <td className="px-3 py-2 text-xs">{m.conciliado ? <span><Badge tone="green">Conciliado</Badge> <span className="text-slate-500">{f ? `${f.descripcion} (${fmtDate(f.fecha)})` : ""}</span></span>
                          : c.length ? <button className="text-brand-600 underline" onClick={() => setVincular(m)}><Sparkles className="mr-1 inline h-3 w-3" />{c.length} coincidencia(s) en el flujo de caja</button>
                          : <span className="text-amber-600">Sin registro en el sistema</span>}</td>
                        <td className="whitespace-nowrap pr-3 text-right">
                          {m.conciliado ? <button className="btn-ghost px-2 py-1 text-xs" onClick={() => desconciliar(m)}>Deshacer</button> : <>
                            <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setVincular(m)}>Vincular</button>
                            <button className="btn-ghost px-2 py-1 text-xs" onClick={() => { setRegistrar(m); setCatReg(m.monto < 0 ? (/itf|comisi|mant/i.test(m.descripcion) ? "Comisiones bancarias" : "Otros egresos") : "Otros ingresos"); }}>Registrar</button>
                            <button className="btn-ghost p-1 text-red-500" title="Eliminar" onClick={async () => { if (await confirm("¿Eliminar este movimiento?")) { await db.remove("movimientos_banco", m.id); movs.reload(); } }}><Trash2 className="h-3.5 w-3.5" /></button>
                          </>}
                        </td>
                      </tr>);
                  })}
                    {!lista.length && <tr><td colSpan={5} className="p-8 text-center text-slate-500">{filtro === "PENDIENTES" ? "Todo conciliado 🎉" : "Sin movimientos. Importa el Excel o CSV que descargas de la banca por internet."}</td></tr>}</tbody>
                </table>
              </div>
            </div>
          </>}
        </>
      )}

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Editar cuenta" : "Nueva cuenta bancaria"}
        footer={<>{edit?.id && <button className="btn-outline mr-auto text-red-600" onClick={async () => { if (await confirm("¿Eliminar la cuenta y sus movimientos?")) { for (const m of movs.rows.filter((x) => x.cuenta_id === edit.id)) await db.remove("movimientos_banco", m.id); await db.remove("cuentas_bancarias", edit.id!); setEdit(null); cuentas.reload(); movs.reload(); } }}>Eliminar</button>}
          <button className="btn-outline" onClick={() => setEdit(null)}>Cancelar</button><button className="btn-primary" onClick={guardarCuenta}>Guardar</button></>}>
        {edit && <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Banco"><select className="input" value={edit.banco} onChange={(e) => setEdit({ ...edit, banco: e.target.value })}>{BANCOS.map((b) => <option key={b}>{b}</option>)}</select></Field>
          <Field label="Moneda"><select className="input" value={edit.moneda} onChange={(e) => setEdit({ ...edit, moneda: e.target.value as "PEN" | "USD" })}><option value="PEN">Soles</option><option value="USD">Dólares</option></select></Field>
          <Field label="Nombre (para reconocerla)" className="sm:col-span-2"><input className="input" placeholder="Cuenta corriente principal" value={edit.nombre ?? ""} onChange={(e) => setEdit({ ...edit, nombre: e.target.value })} /></Field>
          <Field label="N.° de cuenta"><input className="input" value={edit.numero ?? ""} onChange={(e) => setEdit({ ...edit, numero: e.target.value })} /></Field>
          <Field label="CCI"><input className="input" value={edit.cci ?? ""} onChange={(e) => setEdit({ ...edit, cci: e.target.value })} /></Field>
          <Field label="Saldo inicial"><input className="input" type="number" step="0.01" value={edit.saldo_inicial ?? 0} onChange={(e) => setEdit({ ...edit, saldo_inicial: Number(e.target.value) })} /></Field>
        </div>}
      </Modal>

      <Modal open={!!nuevoMov} onClose={() => setNuevoMov(null)} title="Movimiento bancario"
        footer={<><button className="btn-outline" onClick={() => setNuevoMov(null)}>Cancelar</button><button className="btn-primary" onClick={guardarMov}>Agregar</button></>}>
        {nuevoMov && <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Fecha"><input className="input" type="date" value={nuevoMov.fecha} onChange={(e) => setNuevoMov({ ...nuevoMov, fecha: e.target.value })} /></Field>
          <Field label="Monto (negativo si es cargo)"><input className="input" type="number" step="0.01" value={nuevoMov.monto || ""} onChange={(e) => setNuevoMov({ ...nuevoMov, monto: Number(e.target.value) })} /></Field>
          <Field label="Descripción" className="sm:col-span-2"><input className="input" value={nuevoMov.descripcion} onChange={(e) => setNuevoMov({ ...nuevoMov, descripcion: e.target.value })} /></Field>
        </div>}
      </Modal>

      <Modal open={!!vincular} onClose={() => setVincular(null)} title="Vincular con el flujo de caja" size="lg">
        {vincular && (() => {
          const sug = candidatos(vincular);
          const otros = finanzas.rows.filter((f) => !usados.has(f.id) && !sug.includes(f) && (vincular.monto > 0 ? f.tipo === "INGRESO" : f.tipo === "EGRESO") && dias(f.fecha, vincular.fecha) <= 31).slice(0, 30);
          return (
            <div className="space-y-3 text-sm">
              <p className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">Banco: <b>{vincular.descripcion}</b> · {fmtDate(vincular.fecha)} · <b>{fmtMoney(vincular.monto, m$)}</b></p>
              {[...sug.map((f) => ({ f, ok: true })), ...otros.map((f) => ({ f, ok: false }))].map(({ f, ok }) => (
                <button key={f.id} onClick={() => enlazar(vincular, f)} className={cn("flex w-full items-center gap-3 rounded-lg border p-2.5 text-left hover:border-brand-400", ok ? "border-emerald-300 bg-emerald-50/50 dark:bg-emerald-500/5" : "border-slate-200 dark:border-slate-700")}>
                  <span className="flex-1"><p>{f.descripcion}</p><p className="text-xs text-slate-500">{fmtDate(f.fecha)} · {f.categoria}</p></span>
                  <span className="font-medium tabular-nums">{fmtMoney(f.monto)}</span>{ok && <Badge tone="green">Mismo monto</Badge>}
                </button>
              ))}
              {!sug.length && !otros.length && <p className="text-slate-500">No hay movimientos del flujo de caja cercanos. Usa "Registrar" para crearlo.</p>}
            </div>
          );
        })()}
      </Modal>

      <Modal open={!!registrar} onClose={() => setRegistrar(null)} title="Registrar en el flujo de caja"
        footer={<><button className="btn-outline" onClick={() => setRegistrar(null)}>Cancelar</button><button className="btn-primary" onClick={registrarEnCaja}>Registrar y conciliar</button></>}>
        {registrar && <div className="space-y-4 text-sm">
          <p>{registrar.descripcion} · {fmtDate(registrar.fecha)} · <b>{fmtMoney(registrar.monto, m$)}</b></p>
          <Field label="Categoría"><input className="input" list="cats-banco" value={catReg} onChange={(e) => setCatReg(e.target.value)} />
            <datalist id="cats-banco">{["Comisiones bancarias", "ITF", "Intereses", "Otros ingresos", "Otros egresos", "Préstamos", "Aporte de socios", ...new Set(finanzas.rows.map((f) => f.categoria))].map((c) => <option key={c} value={c} />)}</datalist></Field>
        </div>}
      </Modal>
    </>
  );
}
