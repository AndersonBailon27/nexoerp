import { FormEvent, useEffect, useRef, useState } from "react";
import { Cloud, Database, FlaskConical, Trash2, Download, HardDrive, KeyRound, PlugZap, RotateCcw, Save, Upload } from "lucide-react";
import { Field, PageHeader, useUI } from "../components/ui";
import * as db from "../lib/db";
import { useAuth } from "../lib/auth";
import { isCloud } from "../lib/supabase";
import { consultarDocumento } from "../lib/sunat";
import { borrarDatosPrueba, cargarDatosPrueba, hayDatosPrueba } from "../lib/datosPrueba";
import type { ConfigPrivada, Empresa, TableName } from "../lib/types";
import { PARAMS } from "../lib/planilla";
import { descargarTexto, rucValido, today } from "../lib/utils";

/** Tablas incluidas en la copia de seguridad (la configuración con tokens nunca sale del servidor). */
const TABLAS: TableName[] = ["empresa", "clientes", "proveedores", "productos", "almacenes", "lotes", "ventas", "compras", "ordenes_compra", "cotizaciones", "pagos", "finanzas", "kardex",
  "traslados", "cajas", "gastos", "cuentas_bancarias", "movimientos_banco", "presupuestos", "activos", "empleados", "planillas", "asistencias", "vacaciones", "perfiles", "auditoria"];

const vacioCfg: Omit<ConfigPrivada, "id" | "created_at"> = { facturador: "NINGUNO", facturador_ruta: "", facturador_token: "", consulta_token: "", envio_automatico: true };

export default function Configuracion() {
  const { toast, confirm } = useUI();
  const { user } = useAuth();
  const admin = user?.rol === "Administrador";
  const [emp, setEmp] = useState<Empresa | null>(null);
  const [form, setForm] = useState({ razon_social: "", ruc: "", direccion: "", telefono: "", email: "", agente_retencion: false, serie_factura: "F001", serie_boleta: "B001" });
  const [cfg, setCfg] = useState(vacioCfg);
  const [cfgId, setCfgId] = useState<string | null>(null);
  const [probando, setProbando] = useState(false);
  const [copia, setCopia] = useState<string | null>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const [prueba, setPrueba] = useState<boolean | null>(null);
  const [avance, setAvance] = useState<string | null>(null);
  useEffect(() => { if (admin) hayDatosPrueba().then(setPrueba).catch(() => setPrueba(false)); }, [admin]);
  const cargarPrueba = async () => {
    if (!(await confirm("Se cargarán datos de prueba (clientes, productos, ventas de los últimos 2 meses, compras, planillas, bancos, etc.) marcados como \"prueba\". Tus datos reales no se modifican y luego podrás borrarlos todos de un clic. ¿Continuar?", false))) return;
    try { const n = await cargarDatosPrueba(user?.email ?? "", user?.nombre ?? "Administrador", setAvance); toast(`Listo: ${n} registros de prueba cargados`); setPrueba(true); }
    catch (e) { toast(e instanceof Error ? e.message : "Error al cargar", "error"); }
    finally { setAvance(null); }
  };
  const borrarPrueba = async () => {
    if (!(await confirm("Se borrarán TODOS los datos de prueba (los que se cargaron con este botón). Lo que registraste de verdad se queda. ¿Continuar?"))) return;
    try { const n = await borrarDatosPrueba(setAvance); toast(`Se borraron ${n} registros de prueba`); setPrueba(false); }
    catch (e) { toast(e instanceof Error ? e.message : "Error al borrar", "error"); }
    finally { setAvance(null); }
  };

  useEffect(() => {
    db.list("empresa").then((r) => {
      const e = r[0];
      if (e) { setEmp(e); setForm({ razon_social: e.razon_social, ruc: e.ruc, direccion: e.direccion, telefono: e.telefono, email: e.email, agente_retencion: !!e.agente_retencion, serie_factura: e.serie_factura || "F001", serie_boleta: e.serie_boleta || "B001" }); }
    }).catch(() => {});
    if (admin) db.list("config_privada").then((r) => { const c = r[0]; if (c) { setCfgId(c.id); setCfg({ facturador: c.facturador, facturador_ruta: c.facturador_ruta ?? "", facturador_token: c.facturador_token ?? "", consulta_token: c.consulta_token ?? "", envio_automatico: c.envio_automatico }); } }).catch(() => {});
  }, [admin]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^(10|20)\d{9}$/.test(form.ruc) || !rucValido(form.ruc)) return toast("RUC inválido", "error");
    if (!/^F[A-Z0-9]{3}$/.test(form.serie_factura) || !/^B[A-Z0-9]{3}$/.test(form.serie_boleta)) return toast("Las series son de 4 caracteres: F001 para facturas y B001 para boletas", "error");
    try {
      if (emp) await db.update("empresa", emp.id, form);
      else setEmp(await db.insert("empresa", form));
      toast("Datos de la empresa guardados");
    } catch (err) { toast(err instanceof Error ? err.message : "Error", "error"); }
  };

  const guardarCfg = async () => {
    if (cfg.facturador === "NUBEFACT" && (!/^https:\/\//.test(cfg.facturador_ruta ?? "") || !cfg.facturador_token)) return toast("Copia la RUTA (empieza con https://) y el TOKEN desde tu cuenta de Nubefact → API", "error");
    try {
      const datos = { ...cfg, facturador_ruta: cfg.facturador_ruta?.trim() || null, facturador_token: cfg.facturador_token?.trim() || null, consulta_token: cfg.consulta_token?.trim() || null };
      if (cfgId) await db.update("config_privada", cfgId, datos);
      else if (isCloud) { await db.restaurar("config_privada", [{ ...datos, id: "principal", created_at: new Date().toISOString() }]); setCfgId("principal"); }
      else setCfgId((await db.insert("config_privada", datos)).id);
      toast("Integraciones guardadas");
    } catch (err) { toast(err instanceof Error ? err.message : "Error", "error"); }
  };
  const probar = async () => {
    setProbando(true);
    try { const d = await consultarDocumento(form.ruc); toast(`Conexión correcta: ${d.nombre} (${d.estado ?? "ok"})`); }
    catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
    finally { setProbando(false); }
  };

  const exportar = async () => {
    setCopia("Preparando copia...");
    try {
      const datos: Record<string, unknown[]> = {};
      for (const t of TABLAS) { setCopia(`Copiando ${t}...`); datos[t] = await db.list(t).catch(() => []); }
      descargarTexto(`nexoerp-copia-${today()}.json`, JSON.stringify({ sistema: "NexoERP", version: 6, fecha: new Date().toISOString(), empresa: form.razon_social, tablas: datos }));
      toast(`Copia descargada: ${Object.values(datos).reduce((a, r) => a + r.length, 0)} registros`);
    } finally { setCopia(null); }
  };
  const importar = async (f: File) => {
    let json: { sistema?: string; fecha?: string; tablas?: Record<string, unknown[]> };
    try { json = JSON.parse(await f.text()); } catch { return toast("El archivo no es una copia válida de NexoERP", "error"); }
    if (json.sistema !== "NexoERP" || !json.tablas) return toast("El archivo no es una copia válida de NexoERP", "error");
    if (!(await confirm(`¿Restaurar la copia del ${new Date(json.fecha ?? "").toLocaleString("es-PE")}? Los registros de la copia reemplazan a los que tengan el mismo identificador; lo demás se conserva.`))) return;
    let n = 0;
    try {
      for (const t of TABLAS) { const rows = json.tablas[t]; if (Array.isArray(rows) && rows.length) { setCopia(`Restaurando ${t}...`); n += await db.restaurar(t, rows as never); } }
      toast(`Copia restaurada: ${n} registros`); setTimeout(() => location.reload(), 900);
    } catch (e) { toast(e instanceof Error ? e.message : "Error al restaurar", "error"); }
    finally { setCopia(null); }
  };

  const reset = async () => {
    if (!(await confirm("Se borrarán todos los datos del modo demo y se cargarán los datos de ejemplo nuevamente."))) return;
    db.resetDemo();
    toast("Datos de demo restablecidos");
    setTimeout(() => location.reload(), 600);
  };

  return (
    <>
      <PageHeader title="Configuración" subtitle="Datos de tu empresa, integraciones con SUNAT y copias de seguridad." />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <form onSubmit={save} className="card p-6">
            <h3 className="font-semibold">Datos de la empresa</h3>
            <p className="mb-5 text-sm text-slate-500">Aparecen en los comprobantes y órdenes de compra.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Razón social" className="sm:col-span-2"><input className="input" required value={form.razon_social} onChange={(e) => setForm({ ...form, razon_social: e.target.value })} /></Field>
              <Field label="RUC"><input className="input" required value={form.ruc} onChange={(e) => setForm({ ...form, ruc: e.target.value })} /></Field>
              <Field label="Teléfono"><input className="input" value={form.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} /></Field>
              <Field label="Dirección fiscal" className="sm:col-span-2"><input className="input" value={form.direccion} onChange={(e) => setForm({ ...form, direccion: e.target.value })} /></Field>
              <Field label="Correo" className="sm:col-span-2"><input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
              <Field label="Serie de facturas"><input className="input uppercase" maxLength={4} value={form.serie_factura} onChange={(e) => setForm({ ...form, serie_factura: e.target.value.toUpperCase() })} /></Field>
              <Field label="Serie de boletas"><input className="input uppercase" maxLength={4} value={form.serie_boleta} onChange={(e) => setForm({ ...form, serie_boleta: e.target.value.toUpperCase() })} /></Field>
              <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" className="mt-1" checked={form.agente_retencion} onChange={(e) => setForm({ ...form, agente_retencion: e.target.checked })} />
                <span>La empresa es <b>agente de retención del IGV</b> (SUNAT la designó). Al pagar facturas mayores a S/ 700 se propone retener el 3 %.</span></label>
            </div>
            <div className="mt-6 flex justify-end"><button className="btn-primary"><Save className="h-4 w-4" /> Guardar cambios</button></div>
          </form>

          {admin && (
            <div className="card p-6">
              <div className="mb-1 flex items-center gap-2"><PlugZap className="h-5 w-5 text-brand-600" /><h3 className="font-semibold">Integraciones con SUNAT</h3></div>
              <p className="mb-5 text-sm text-slate-500">Los tokens se guardan en el servidor y solo los ve el administrador.</p>
              <div className="space-y-6">
                <div>
                  <p className="text-sm font-semibold">1. Consulta de RUC, DNI y tipo de cambio</p>
                  <p className="mb-3 text-xs text-slate-500">Regístrate gratis en <a className="text-brand-600 underline" href="https://decolecta.com" target="_blank" rel="noreferrer">decolecta.com</a>, entra a tu perfil, copia tu token y pégalo aquí. Sirve para autocompletar clientes y proveedores y para el tipo de cambio de SUNAT.</p>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input className="input font-mono text-xs" type="password" autoComplete="off" placeholder="Token de decolecta" value={cfg.consulta_token ?? ""} onChange={(e) => setCfg({ ...cfg, consulta_token: e.target.value })} />
                    <button type="button" className="btn-outline shrink-0" disabled={probando || !isCloud} onClick={probar}>{probando ? "Probando..." : "Probar con mi RUC"}</button>
                  </div>
                </div>
                <div>
                  <p className="text-sm font-semibold">2. Facturación electrónica</p>
                  <p className="mb-3 text-xs text-slate-500">Para que tus facturas, boletas y notas de crédito tengan validez ante SUNAT se envían por un proveedor autorizado (OSE/PSE). Crea tu cuenta en <a className="text-brand-600 underline" href="https://www.nubefact.com" target="_blank" rel="noreferrer">nubefact.com</a>, ve a la opción <b>API (Integración)</b> y copia la RUTA y el TOKEN. Usa las mismas series (F001, B001) que configuraste allá.</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Proveedor"><select className="input" value={cfg.facturador} onChange={(e) => setCfg({ ...cfg, facturador: e.target.value as ConfigPrivada["facturador"] })}><option value="NINGUNO">Sin facturación electrónica</option><option value="NUBEFACT">Nubefact (OSE/PSE)</option></select></Field>
                    <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={cfg.envio_automatico} onChange={(e) => setCfg({ ...cfg, envio_automatico: e.target.checked })} /> Enviar a SUNAT al emitir</label>
                    {cfg.facturador === "NUBEFACT" && <>
                      <Field label="RUTA" className="sm:col-span-2"><input className="input font-mono text-xs" placeholder="https://api.nubefact.com/api/v1/..." value={cfg.facturador_ruta ?? ""} onChange={(e) => setCfg({ ...cfg, facturador_ruta: e.target.value })} /></Field>
                      <Field label="TOKEN" className="sm:col-span-2"><input className="input font-mono text-xs" type="password" autoComplete="off" value={cfg.facturador_token ?? ""} onChange={(e) => setCfg({ ...cfg, facturador_token: e.target.value })} /></Field>
                    </>}
                  </div>
                </div>
                <div className="flex justify-end"><button type="button" className="btn-primary" onClick={guardarCfg}><KeyRound className="h-4 w-4" /> Guardar integraciones</button></div>
              </div>
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div className="card p-6">
            <div className="flex items-center gap-3">
              <div className={`rounded-lg p-2 ${isCloud ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10" : "bg-amber-50 text-amber-600 dark:bg-amber-500/10"}`}>{isCloud ? <Cloud className="h-5 w-5" /> : <HardDrive className="h-5 w-5" />}</div>
              <div><h3 className="font-semibold">Base de datos</h3><p className="text-sm text-slate-500">{isCloud ? "Supabase (PostgreSQL en la nube)" : "Modo demo · navegador"}</p></div>
            </div>
            {isCloud ? (
              <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">Tus datos se guardan en la nube y se comparten entre todos los usuarios de la empresa. En el plan gratuito, Supabase pausa el proyecto tras unos días sin uso; tus datos no se pierden y se reactiva desde supabase.com.</p>
            ) : (
              <div className="mt-4 space-y-3 text-sm text-slate-600 dark:text-slate-300">
                <p>Los datos solo existen en este navegador.</p>
                <button className="btn-outline w-full" onClick={reset}><RotateCcw className="h-4 w-4" /> Restablecer datos de demo</button>
              </div>
            )}
          </div>
          {admin && (isCloud || import.meta.env.VITE_PRUEBA) && (
            <div className="card border-amber-300 p-6 dark:border-amber-500/40">
              <div className="flex items-center gap-3"><div className="rounded-lg bg-amber-50 p-2 text-amber-600 dark:bg-amber-500/10"><FlaskConical className="h-5 w-5" /></div><h3 className="font-semibold">Datos de prueba</h3></div>
              <p className="mt-3 text-sm text-slate-500">Llena el sistema con una empresa de ejemplo para practicar: clientes, productos, ventas, compras, planillas, bancos, gastos y más. Quedan marcados y se borran todos juntos cuando quieras.</p>
              <div className="mt-4 space-y-2">
                <button className="btn-primary w-full" disabled={!!avance || prueba === true} onClick={cargarPrueba}><FlaskConical className="h-4 w-4" /> {prueba ? "Datos de prueba ya cargados" : "Cargar datos de prueba"}</button>
                <button className="btn-outline w-full text-red-600" disabled={!!avance || prueba === false} onClick={borrarPrueba}><Trash2 className="h-4 w-4" /> Borrar datos de prueba</button>
                {avance && <p className="text-xs text-slate-500">{avance}</p>}
              </div>
            </div>
          )}
          {admin && (
            <div className="card p-6">
              <div className="flex items-center gap-3"><div className="rounded-lg bg-brand-50 p-2 text-brand-600 dark:bg-brand-500/10"><Download className="h-5 w-5" /></div><h3 className="font-semibold">Copia de seguridad</h3></div>
              <p className="mt-3 text-sm text-slate-500">Descarga toda la información del ERP en un archivo. Guárdalo en tu Drive o USB; recomendamos hacerlo cada semana.</p>
              <div className="mt-4 space-y-2">
                <button className="btn-primary w-full" disabled={!!copia} onClick={exportar}><Download className="h-4 w-4" /> Descargar copia completa</button>
                <button className="btn-outline w-full" disabled={!!copia} onClick={() => archivo.current?.click()}><Upload className="h-4 w-4" /> Restaurar una copia</button>
                <input ref={archivo} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importar(f); }} />
                {copia && <p className="text-xs text-slate-500">{copia}</p>}
              </div>
            </div>
          )}
          <div className="card p-6">
            <div className="flex items-center gap-3"><div className="rounded-lg bg-brand-50 p-2 text-brand-600 dark:bg-brand-500/10"><Database className="h-5 w-5" /></div><h3 className="font-semibold">Acerca de</h3></div>
            <p className="mt-3 text-sm text-slate-500">NexoERP v6 · React + TypeScript + Tailwind CSS + Supabase.</p>
            <p className="mt-2 text-xs text-slate-500">Parámetros laborales: RMV S/ {PARAMS.RMV.toLocaleString("es-PE")} · ONP 13 % · AFP 10 % + prima 1.37 % + comisión · EsSalud 9 %.</p>
          </div>
        </div>
      </div>
    </>
  );
}
