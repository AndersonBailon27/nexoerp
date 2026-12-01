import { useMemo, useRef, useState } from "react";
import { Ban, Camera, Check, CheckCircle2, Clock, FileText, HandCoins, Trash2, Upload, Wallet } from "lucide-react";
import { DataTable } from "../components/DataTable";
import { ArchivoModal } from "../components/LectorFactura";
import { Badge, Field, Modal, PageHeader, StatCard, useUI } from "../components/ui";
import * as db from "../lib/db";
import { apruebaGastos, useAuth } from "../lib/auth";
import { guardarArchivo } from "../lib/archivos";
import { useTable } from "../lib/hooks";
import { leerFacturas } from "../lib/ocr";
import { CATEGORIAS_REEMBOLSO, categoriaReembolso, reembolsarGasto, tipoComprobante } from "../lib/ops";
import type { Gasto } from "../lib/types";
import { cn, fmtDate, fmtMoney, round2, rucValido, today } from "../lib/utils";

const TONO: Record<Gasto["estado"], string> = { PENDIENTE: "amber", APROBADO: "blue", RECHAZADO: "red", REEMBOLSADO: "green" };
const ESTADOS: (Gasto["estado"] | "TODOS")[] = ["TODOS", "PENDIENTE", "APROBADO", "REEMBOLSADO", "RECHAZADO"];
const METODOS = ["Efectivo", "Yape", "Plin", "Transferencia"];
const YO = "__yo__";

type Form = Omit<Gasto, "id" | "created_at" | "estado" | "observacion" | "revisado_por" | "metodo_reembolso" | "fecha_reembolso" | "archivo" | "usuario">;

/**
 * Gastos de los trabajadores: cada uno toma foto a su boleta o ticket, el lector llena los datos
 * y el administrador o el contador lo aprueba y le devuelve el dinero.
 */
export default function Gastos() {
  const { user } = useAuth();
  const yo = user?.email ?? "sistema";
  const revisa = apruebaGastos(user?.rol);
  const { rows, loading, reload } = useTable("gastos");
  const empleados = useTable("empleados");
  const { toast, confirm } = useUI();
  const camara = useRef<HTMLInputElement>(null);
  const archivoIn = useRef<HTMLInputElement>(null);

  const [estado, setEstado] = useState<(typeof ESTADOS)[number]>("TODOS");
  const [trabFiltro, setTrabFiltro] = useState("");
  const [abierto, setAbierto] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [progreso, setProgreso] = useState<{ msg: string; pct: number } | null>(null);
  const [quien, setQuien] = useState(YO);
  const [f, setF] = useState<Form>(vacio(user?.nombre ?? yo));
  const [busy, setBusy] = useState(false);
  const [rechazar, setRechazar] = useState<Gasto | null>(null);
  const [motivo, setMotivo] = useState("");
  const [pagar, setPagar] = useState<Gasto | null>(null);
  const [metodo, setMetodo] = useState("Yape");
  const [fechaPago, setFechaPago] = useState(today());
  const [verArchivo, setVerArchivo] = useState<Gasto | null>(null);

  // Cada trabajador ve sus gastos; el administrador y el contador ven los de todos
  const visibles = useMemo(() => (revisa ? rows : rows.filter((g) => g.usuario === yo)).slice().sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? "")), [rows, revisa, yo]);
  const trabajadores = useMemo(() => [...new Set(visibles.map((g) => g.trabajador))].sort(), [visibles]);
  const lista = visibles.filter((g) => (estado === "TODOS" || g.estado === estado) && (!trabFiltro || g.trabajador === trabFiltro));
  const suma = (e: Gasto["estado"]) => visibles.filter((g) => g.estado === e);
  const total = (a: Gasto[]) => fmtMoney(round2(a.reduce((s, g) => s + g.total, 0)));
  const mes = today().slice(0, 7);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));

  const nuevo = async (archivo: File | null) => {
    setF(vacio(user?.nombre ?? yo)); setQuien(YO); setFile(archivo); setAbierto(true);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(archivo ? URL.createObjectURL(archivo) : null);
    if (!archivo) return;
    try {
      const emp = (await db.list("empresa"))[0];
      const [d] = await leerFacturas(archivo, emp?.ruc, (msg, pct) => setProgreso({ msg, pct }));
      if (!d || !d.texto.trim()) { toast("No se pudo leer la foto. Completa los datos a mano.", "error"); return; }
      setF((x) => ({
        ...x,
        fecha: d.fecha ?? x.fecha,
        tipo_doc: tipoComprobante(d.texto),
        numero: d.numero ?? null,
        proveedor_ruc: d.ruc ?? null,
        proveedor_nombre: d.razonSocial ?? "",
        total: d.total ?? 0,
        igv: d.igv ?? 0,
        categoria: categoriaReembolso(d.texto),
        descripcion: d.items.slice(0, 3).map((i) => i.descripcion).join(", ").slice(0, 120),
      }));
      if (d.total == null) toast("No se encontró el total en la foto: escríbelo a mano.", "error");
    } catch (e) { toast(`No se pudo leer: ${e instanceof Error ? e.message : e}`, "error"); }
    finally { setProgreso(null); }
  };

  const guardar = async () => {
    if (!(f.total > 0)) return toast("Escribe el monto total del gasto", "error");
    if (!f.proveedor_nombre.trim()) return toast("Escribe dónde se hizo el gasto (comercio o empresa)", "error");
    if (!f.descripcion.trim()) return toast("Cuenta en qué se gastó", "error");
    const dup = f.numero && rows.find((g) => g.numero === f.numero && (g.proveedor_ruc ?? "") === (f.proveedor_ruc ?? "") && g.estado !== "RECHAZADO");
    if (dup && !(await confirm(`Ya existe un gasto con el comprobante ${f.numero} (${dup.trabajador}, ${fmtMoney(dup.total)}). ¿Registrarlo igual?`, false))) return;
    setBusy(true);
    try {
      const archivo = file ? await guardarArchivo(file, "gastos").catch(() => { toast("El gasto se guarda, pero la foto no se pudo subir", "error"); return null; }) : null;
      const emp = quien !== YO ? empleados.rows.find((e) => e.id === quien) : null;
      await db.insert("gastos", {
        ...f, trabajador: emp?.nombres ?? f.trabajador, empleado_id: emp?.id ?? null, usuario: yo, archivo,
        total: round2(f.total), igv: round2(f.igv || 0), estado: "PENDIENTE", observacion: null, revisado_por: null, metodo_reembolso: null, fecha_reembolso: null,
      });
      toast(revisa ? "Gasto registrado" : "Gasto enviado. Te avisaremos cuando se apruebe."); setAbierto(false); reload();
    } catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
    finally { setBusy(false); }
  };

  const aprobar = async (g: Gasto) => { await db.update("gastos", g.id, { estado: "APROBADO", revisado_por: user?.nombre ?? yo, observacion: null }); toast(`Gasto de ${g.trabajador} aprobado`); reload(); };
  const confirmarRechazo = async () => {
    if (!rechazar) return;
    if (!motivo.trim()) return toast("Escribe el motivo para que el trabajador sepa qué corregir", "error");
    await db.update("gastos", rechazar.id, { estado: "RECHAZADO", observacion: motivo.trim(), revisado_por: user?.nombre ?? yo });
    toast("Gasto rechazado"); setRechazar(null); reload();
  };
  const confirmarPago = async () => {
    if (!pagar) return;
    try { await reembolsarGasto(pagar, metodo, fechaPago, user?.nombre ?? yo); toast(`Reembolso de ${fmtMoney(pagar.total)} a ${pagar.trabajador} registrado`); setPagar(null); reload(); }
    catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
  };
  const eliminar = async (g: Gasto) => { if (await confirm("¿Eliminar este gasto?")) { await db.remove("gastos", g.id); reload(); } };

  const elegir = (e: React.ChangeEvent<HTMLInputElement>) => { const x = e.target.files?.[0]; e.target.value = ""; if (x) nuevo(x); };

  return (
    <>
      <PageHeader title="Gastos" subtitle={revisa ? "Gastos de los trabajadores: revisa las boletas, aprueba y devuelve el dinero." : "Toma foto a tu boleta o ticket y la empresa te devuelve lo que gastaste."}
        actions={<>
          <button className="btn-primary" onClick={() => camara.current?.click()}><Camera className="h-4 w-4" /> Tomar foto</button>
          <button className="btn-outline" onClick={() => archivoIn.current?.click()}><Upload className="h-4 w-4" /> Subir archivo</button>
          <button className="btn-ghost text-sm" onClick={() => nuevo(null)}>Sin comprobante</button>
        </>} />
      <input ref={camara} type="file" accept="image/*" capture="environment" className="hidden" onChange={elegir} />
      <input ref={archivoIn} type="file" accept="image/*,application/pdf" className="hidden" onChange={elegir} />

      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={revisa ? "Por aprobar" : "En revisión"} value={total(suma("PENDIENTE"))} hint={`${suma("PENDIENTE").length} gasto(s)`} icon={<Clock className="h-4 w-4" />} tone="amber" />
        <StatCard label={revisa ? "Aprobados por devolver" : "Aprobados, por cobrar"} value={total(suma("APROBADO"))} hint={`${suma("APROBADO").length} gasto(s)`} icon={<HandCoins className="h-4 w-4" />} />
        <StatCard label="Devuelto este mes" value={total(suma("REEMBOLSADO").filter((g) => (g.fecha_reembolso ?? "").startsWith(mes)))} icon={<CheckCircle2 className="h-4 w-4" />} tone="green" />
        <StatCard label="Rechazados" value={String(suma("RECHAZADO").length)} hint="Revisa el motivo" icon={<Ban className="h-4 w-4" />} tone={suma("RECHAZADO").length ? "red" : "green"} />
      </div>

      <DataTable rows={lista} loading={loading} exportName="gastos" searchPlaceholder="Buscar gasto..."
        toolbar={<>
          <select className="input w-auto" value={estado} onChange={(e) => setEstado(e.target.value as typeof estado)}>{ESTADOS.map((s) => <option key={s} value={s}>{s === "TODOS" ? "Todos los estados" : s.charAt(0) + s.slice(1).toLowerCase()}</option>)}</select>
          {revisa && <select className="input w-auto" value={trabFiltro} onChange={(e) => setTrabFiltro(e.target.value)}><option value="">Todos los trabajadores</option>{trabajadores.map((t) => <option key={t}>{t}</option>)}</select>}
        </>}
        columns={[
          { key: "fecha", label: "Fecha", render: (g) => fmtDate(g.fecha) },
          { key: "trabajador", label: "Trabajador", render: (g) => <span className="font-medium">{g.trabajador}</span> },
          { key: "proveedor_nombre", label: "Comprobante", render: (g) => <div><p>{g.proveedor_nombre}</p><p className="text-xs text-slate-500">{g.tipo_doc.toLowerCase()} {g.numero ?? "sin número"}</p></div> },
          { key: "descripcion", label: "En qué se gastó", render: (g) => <div><p className="line-clamp-1">{g.descripcion}</p><p className="text-xs text-slate-500">{g.categoria}</p></div> },
          { key: "total", label: "Monto", align: "right", render: (g) => <span className="font-semibold">{fmtMoney(g.total)}</span> },
          { key: "estado", label: "Estado", render: (g) => <div><Badge tone={TONO[g.estado]}>{g.estado}</Badge>
            {g.estado === "RECHAZADO" && g.observacion && <p className="mt-0.5 max-w-[180px] text-xs text-red-600">{g.observacion}</p>}
            {g.estado === "REEMBOLSADO" && <p className="mt-0.5 text-xs text-slate-500">{g.metodo_reembolso} · {fmtDate(g.fecha_reembolso ?? g.fecha)}</p>}</div> },
        ]}
        actions={(g) => (
          <>
            {g.archivo && <button className="btn-ghost p-1.5 text-brand-600" title="Ver foto del comprobante" onClick={() => setVerArchivo(g)}><FileText className="h-4 w-4" /></button>}
            {revisa && g.estado === "PENDIENTE" && <button className="btn-ghost p-1.5 text-emerald-600" title="Aprobar" onClick={() => aprobar(g)}><Check className="h-4 w-4" /></button>}
            {revisa && (g.estado === "PENDIENTE" || g.estado === "APROBADO") && <button className="btn-ghost p-1.5 text-brand-600" title="Devolver el dinero" onClick={() => { setPagar(g); setMetodo("Yape"); setFechaPago(today()); }}><Wallet className="h-4 w-4" /></button>}
            {revisa && g.estado === "PENDIENTE" && <button className="btn-ghost p-1.5 text-red-500" title="Rechazar" onClick={() => { setRechazar(g); setMotivo(""); }}><Ban className="h-4 w-4" /></button>}
            {g.estado === "PENDIENTE" && (g.usuario === yo || user?.rol === "Administrador") && <button className="btn-ghost p-1.5 text-red-500" title="Eliminar" onClick={() => eliminar(g)}><Trash2 className="h-4 w-4" /></button>}
          </>
        )} />

      <Modal open={abierto} onClose={() => !busy && setAbierto(false)} title="Registrar gasto" size={preview ? "xl" : "lg"}
        footer={<><button className="btn-outline" onClick={() => setAbierto(false)}>Cancelar</button><button className="btn-primary" disabled={busy || !!progreso} onClick={guardar}>{busy ? "Guardando..." : revisa ? "Registrar gasto" : "Enviar para reembolso"}</button></>}>
        <div className={cn("grid gap-5", preview && "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]")}>
          {preview && (
            <div className="space-y-2">
              {file?.type === "application/pdf" ? <iframe src={preview} title="Comprobante" className="h-[55vh] w-full rounded-lg border border-slate-200 dark:border-slate-800" />
                : <img src={preview} alt="Comprobante" className="max-h-[55vh] w-full rounded-lg border border-slate-200 object-contain dark:border-slate-800" />}
              <button className="text-xs text-brand-600 underline" onClick={() => camara.current?.click()}>Tomar otra foto</button>
            </div>
          )}
          <div className="space-y-4">
            {progreso && (
              <div className="rounded-lg bg-brand-50 p-3 text-sm dark:bg-brand-500/10">
                <p className="mb-1.5 text-brand-700 dark:text-brand-300">Leyendo el comprobante… {progreso.msg}</p>
                <div className="h-1.5 rounded-full bg-white dark:bg-slate-800"><div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${progreso.pct}%` }} /></div>
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="¿Quién hizo el gasto?" className="sm:col-span-2">
                {revisa ? (
                  <select className="input" value={quien} onChange={(e) => setQuien(e.target.value)}>
                    <option value={YO}>Yo ({user?.nombre ?? yo})</option>
                    {empleados.rows.filter((e) => e.estado === "ACTIVO").map((e) => <option key={e.id} value={e.id}>{e.nombres} · {e.cargo}</option>)}
                  </select>
                ) : <input className="input" value={f.trabajador} onChange={(e) => set("trabajador", e.target.value)} />}
              </Field>
              <Field label="¿En qué se gastó? *" className="sm:col-span-2"><input className="input" placeholder="Ej. Taxi para entregar pedido a cliente" value={f.descripcion} onChange={(e) => set("descripcion", e.target.value)} /></Field>
              <Field label="Monto total (S/) *"><input className="input text-lg font-semibold" type="number" step="0.01" min={0} value={f.total || ""} onChange={(e) => set("total", Number(e.target.value))} /></Field>
              <Field label="Categoría"><select className="input" value={f.categoria} onChange={(e) => set("categoria", e.target.value)}>{CATEGORIAS_REEMBOLSO.map((c) => <option key={c}>{c}</option>)}</select></Field>
              <Field label="Comercio o empresa *" className="sm:col-span-2"><input className="input" placeholder="Ej. Grifo Primax, Pollería El Rey" value={f.proveedor_nombre} onChange={(e) => set("proveedor_nombre", e.target.value)} /></Field>
              <Field label="Fecha"><input className="input" type="date" value={f.fecha} onChange={(e) => set("fecha", e.target.value)} /></Field>
              <Field label="Comprobante"><select className="input" value={f.tipo_doc} onChange={(e) => set("tipo_doc", e.target.value as Gasto["tipo_doc"])}>{(["BOLETA", "FACTURA", "TICKET", "RECIBO", "OTRO"] as const).map((t) => <option key={t} value={t}>{t === "OTRO" ? "Sin comprobante / otro" : t.charAt(0) + t.slice(1).toLowerCase()}</option>)}</select></Field>
              <Field label="N.° de comprobante"><input className="input" placeholder="B001-000123" value={f.numero ?? ""} onChange={(e) => set("numero", e.target.value || null)} /></Field>
              <Field label="RUC del comercio"><input className="input" inputMode="numeric" maxLength={11} value={f.proveedor_ruc ?? ""} onChange={(e) => set("proveedor_ruc", e.target.value.replace(/\D/g, "") || null)} /></Field>
            </div>
            {f.proveedor_ruc && f.proveedor_ruc.length === 11 && !rucValido(f.proveedor_ruc) && <p className="text-xs text-amber-700">Ese RUC no parece válido; revisa que esté bien escrito.</p>}
            {f.tipo_doc === "FACTURA" && <p className="text-xs text-slate-500">Si es factura a nombre de la empresa, el contador también puede registrarla en Compras para usar el IGV.</p>}
          </div>
        </div>
      </Modal>

      <Modal open={!!rechazar} onClose={() => setRechazar(null)} title="Rechazar gasto"
        footer={<><button className="btn-outline" onClick={() => setRechazar(null)}>Cancelar</button><button className="btn-danger" onClick={confirmarRechazo}>Rechazar</button></>}>
        <Field label="Motivo (lo verá el trabajador)"><input className="input" autoFocus placeholder="Ej. La boleta no se lee, toma otra foto" value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Field>
      </Modal>

      <Modal open={!!pagar} onClose={() => setPagar(null)} title={pagar ? `Devolver ${fmtMoney(pagar.total)} a ${pagar.trabajador}` : ""}
        footer={<><button className="btn-outline" onClick={() => setPagar(null)}>Cancelar</button><button className="btn-primary" onClick={confirmarPago}>Registrar reembolso</button></>}>
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">{METODOS.map((m) => <button key={m} onClick={() => setMetodo(m)} className={cn("rounded-lg border px-3 py-1.5 text-sm", metodo === m ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 dark:border-slate-700")}>{m}</button>)}</div>
          <Field label="Fecha del reembolso"><input className="input" type="date" value={fechaPago} onChange={(e) => setFechaPago(e.target.value)} /></Field>
          <p className="text-xs text-slate-500">Se registra como egreso en el flujo de caja, en la categoría {pagar?.categoria}.</p>
        </div>
      </Modal>

      <ArchivoModal ref_={verArchivo?.archivo ?? null} titulo={verArchivo ? `${verArchivo.trabajador} · ${verArchivo.proveedor_nombre}` : ""} onClose={() => setVerArchivo(null)} />
    </>
  );
}

function vacio(nombre: string): Form {
  return { fecha: today(), trabajador: nombre, empleado_id: null, tipo_doc: "BOLETA", numero: null, proveedor_ruc: null, proveedor_nombre: "", descripcion: "", categoria: "Movilidad y taxis", total: 0, igv: 0 };
}
