import { Fragment, useState } from "react";
import { Check, Eye, Pencil, ShieldCheck, UserCheck, UserPlus, Users } from "lucide-react";
import { DataTable } from "../components/DataTable";
import { Badge, Field, Modal, PageHeader, StatCard, useUI } from "../components/ui";
import * as db from "../lib/db";
import { useTable } from "../lib/hooks";
import { acceso, INFO_ROL, MODULOS, ROLES, ROLES_ACTIVOS, useAuth } from "../lib/auth";
import { cn } from "../lib/utils";
import { isCloud } from "../lib/supabase";
import type { Perfil, Rol } from "../lib/types";

const TONO = Object.fromEntries(ROLES.map((r) => [r, INFO_ROL[r].tono])) as Record<Rol, string>;
const ICONO = { total: <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" title="Acceso total"><Check className="h-3.5 w-3.5" /></span>,
  consulta: <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300" title="Solo consulta"><Eye className="h-3.5 w-3.5" /></span>,
  no: <span className="text-slate-300 dark:text-slate-600">—</span> };

/** Lo que puede hacer un rol, agrupado por área. */
function DetalleRol({ rol }: { rol: Rol }) {
  const grupos = [...new Set(MODULOS.map((m) => m.grupo))];
  return (
    <div className="space-y-2">
      <p className="text-sm text-slate-600 dark:text-slate-300">{INFO_ROL[rol].resumen}</p>
      {rol !== "Pendiente" && <div className="grid gap-2 sm:grid-cols-2">
        {grupos.map((g) => {
          const mods = MODULOS.filter((m) => m.grupo === g && acceso(rol, m.ruta) !== "no");
          return mods.length ? <div key={g} className="rounded-lg border border-slate-200 p-2 dark:border-slate-800">
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{g}</p>
            {mods.map((m) => <p key={m.ruta} className="flex items-center justify-between gap-2 text-xs"><span>{m.nombre}</span>{acceso(rol, m.ruta) === "consulta" ? <span className="text-sky-600">solo consulta</span> : <span className="text-emerald-600">total</span>}</p>)}
          </div> : null;
        })}
      </div>}
    </div>
  );
}

export default function Usuarios() {
  const { rows, loading, reload } = useTable("perfiles");
  const { user, refresh } = useAuth();
  const [nombre, setNombre] = useState("");
  const { toast } = useUI();
  const [edit, setEdit] = useState<Perfil | null>(null);
  const [rol, setRol] = useState<Rol>("Vendedor");
  const [activo, setActivo] = useState(true);
  const [nuevo, setNuevo] = useState(false);
  const [email, setEmail] = useState("");

  const abrir = (p: Perfil) => { setEdit(p); setRol(p.rol); setActivo(p.activo); setNombre(p.nombre || ""); };
  const guardar = async () => {
    if (!edit) return;
    if (edit.email === user?.email && (rol !== "Administrador" || !activo)) return toast("No puedes quitarte tu propio rol de administrador", "error");
    const limpio = nombre.trim().replace(/\s+/g, " ");
    if (limpio.length < 2) return toast("Escribe el nombre de la persona", "error");
    try {
      await db.update("perfiles", edit.id, { rol, activo, nombre: limpio });
      // Los gastos que esa persona ya registró pasan a mostrar su nuevo nombre
      if (limpio !== edit.nombre) {
        const anteriores = [edit.nombre, edit.email.split("@")[0], edit.email].filter(Boolean);
        const suyos = (await db.list("gastos").catch(() => [])).filter((g) => g.usuario === edit.email && anteriores.includes(g.trabajador));
        for (const g of suyos) await db.update("gastos", g.id, { trabajador: limpio });
      }
      toast("Usuario actualizado"); setEdit(null); reload();
      if (edit.email === user?.email) refresh?.();
    }
    catch (e) { toast(e instanceof Error ? e.message : "Error", "error"); }
  };
  const crear = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email)) return toast("Correo inválido", "error");
    if (rows.some((r) => r.email === email.toLowerCase())) return toast("Ese usuario ya existe", "error");
    await db.insert("perfiles", { email: email.toLowerCase(), nombre: email.split("@")[0], rol: "Vendedor", activo: true });
    toast("Usuario agregado (demo)"); setNuevo(false); setEmail(""); reload();
  };

  const pend = rows.filter((r) => r.rol === "Pendiente" && r.activo);
  const [rolVer, setRolVer] = useState<Rol>("Gerente");
  const [grupo, setGrupo] = useState("Todos");
  const grupos = ["Todos", ...new Set(MODULOS.map((m) => m.grupo))];

  return (
    <>
      <PageHeader title="Usuarios y roles" subtitle="Quién entra al sistema y qué módulos puede usar."
        actions={!isCloud ? <button className="btn-primary" onClick={() => setNuevo(true)}><UserPlus className="h-4 w-4" /> Agregar usuario</button> : undefined} />
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <StatCard label="Usuarios" value={String(rows.length)} icon={<Users className="h-4 w-4" />} />
        <StatCard label="Esperando aprobación" value={String(pend.length)} icon={<UserCheck className="h-4 w-4" />} tone={pend.length ? "amber" : "green"} hint={pend.length ? "Asígnales un rol para que puedan entrar" : "Nadie pendiente"} />
        <StatCard label="Administradores" value={String(rows.filter((r) => r.rol === "Administrador").length)} icon={<ShieldCheck className="h-4 w-4" />} tone="green" />
      </div>
      {isCloud && (
        <div className="mb-4 rounded-lg border border-brand-200 bg-brand-50 p-3 text-sm text-brand-800 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-200">
          Para sumar a alguien: pídele que se registre en la pantalla de inicio de sesión. Aparecerá aquí como <b>Pendiente</b> y tú le asignas un rol.
        </div>
      )}
      <DataTable rows={rows} loading={loading} onRowClick={abrir}
        columns={[
          { key: "nombre", label: "Nombre", className: "font-medium" },
          { key: "email", label: "Correo", className: "text-slate-500" },
          { key: "rol", label: "Rol", render: (r) => <Badge tone={TONO[r.rol]}>{r.rol}</Badge> },
          { key: "activo", label: "Estado", value: (r) => (r.activo ? "Activo" : "Bloqueado"), render: (r) => <Badge tone={r.activo ? "green" : "gray"}>{r.activo ? "Activo" : "Bloqueado"}</Badge> },
        ]}
        actions={(r) => <button className="btn-outline py-1 text-xs" onClick={() => abrir(r)}>{r.rol === "Pendiente" ? "Aprobar" : <><Pencil className="h-3.5 w-3.5" /> Editar</>}</button>} />

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <div className="card min-w-0 p-5">
          <h3 className="font-semibold">Roles del sistema</h3>
          <p className="mb-3 text-xs text-slate-500">Toca un rol para ver qué puede hacer.</p>
          <div className="space-y-1.5">
            {ROLES.map((r) => (
              <button key={r} onClick={() => setRolVer(r)} className={cn("flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm transition",
                rolVer === r ? "border-brand-400 bg-brand-50 dark:border-brand-600 dark:bg-brand-500/10" : "border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50")}>
                <span className="min-w-0"><span className="block font-medium">{r}</span><span className="block truncate text-xs text-slate-500">{INFO_ROL[r].quien}</span></span>
                <Badge tone={INFO_ROL[r].tono}>{rows.filter((u) => u.rol === r).length}</Badge>
              </button>
            ))}
          </div>
        </div>
        <div className="card min-w-0 p-5 xl:col-span-2">
          <div className="mb-3 flex flex-wrap items-center gap-2"><h3 className="font-semibold">{rolVer}</h3><Badge tone={INFO_ROL[rolVer].tono}>{rolVer === "Pendiente" ? "sin acceso" : `${MODULOS.filter((m) => acceso(rolVer, m.ruta) !== "no").length} módulos`}</Badge></div>
          <DetalleRol rol={rolVer} />
        </div>
      </div>

      <div className="card mt-6 min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-3 p-5 pb-3">
          <div><h3 className="font-semibold">Matriz de permisos</h3>
            <p className="flex flex-wrap items-center gap-3 text-xs text-slate-500"><span className="inline-flex items-center gap-1">{ICONO.total} acceso total</span><span className="inline-flex items-center gap-1">{ICONO.consulta} solo consulta</span><span className="inline-flex items-center gap-1">{ICONO.no} sin acceso</span></p></div>
          <select className="input w-auto py-1.5 text-sm" value={grupo} onChange={(e) => setGrupo(e.target.value)}>{grupos.map((g) => <option key={g}>{g}</option>)}</select>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-[900px] w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-900/60"><tr><th className="th sticky left-0 z-10 bg-slate-50 dark:bg-slate-900">Módulo</th>{ROLES_ACTIVOS.map((r) => <th key={r} className="th text-center">{r}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {MODULOS.filter((m) => grupo === "Todos" || m.grupo === grupo).map((m, i, arr) => (<Fragment key={m.ruta}>
                {grupo === "Todos" && (i === 0 || arr[i - 1].grupo !== m.grupo) && <tr key={m.grupo} className="bg-slate-50/60 dark:bg-slate-900/30"><td colSpan={ROLES_ACTIVOS.length + 1} className="px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-300">{m.grupo}</td></tr>}
                <tr><td className="td sticky left-0 bg-white font-medium dark:bg-slate-900">{m.nombre}</td>
                  {ROLES_ACTIVOS.map((r) => <td key={r} className="td text-center">{ICONO[acceso(r, m.ruta)]}</td>)}
                </tr>
              </Fragment>))}
            </tbody>
          </table>
        </div>
        <p className="border-t border-slate-100 p-4 text-xs text-slate-500 dark:border-slate-800">Los datos son los mismos para todos (un producto, una venta o un cliente es uno solo en la empresa); el rol define qué módulos ve cada persona y si puede modificarlos o solo consultarlos. En la nube, además, la base de datos protege planillas, bancos, gastos y la configuración según el rol.</p>
      </div>

      <Modal open={!!edit} onClose={() => setEdit(null)} title="Editar usuario" size="lg"
        footer={<><button className="btn-outline" onClick={() => setEdit(null)}>Cancelar</button><button className="btn-primary" onClick={guardar}>Guardar</button></>}>
        <div className="space-y-4">
          <Field label="Nombre que se muestra en el sistema"><input className="input" autoFocus placeholder="Ej. Jhon Bailón" value={nombre} onChange={(e) => setNombre(e.target.value)} /></Field>
          <p className="-mt-2 text-xs text-slate-500">{edit?.email}</p>
          <Field label="Rol"><select className="input" value={rol} onChange={(e) => setRol(e.target.value as Rol)}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={activo} onChange={(e) => setActivo(e.target.checked)} /> Cuenta activa (desmarca para bloquear el acceso)</label>
          <div className="max-h-72 overflow-y-auto rounded-lg bg-slate-50 p-3 dark:bg-slate-800/40"><DetalleRol rol={rol} /></div>
        </div>
      </Modal>
      <Modal open={nuevo} onClose={() => setNuevo(false)} title="Agregar usuario (modo demo)"
        footer={<><button className="btn-outline" onClick={() => setNuevo(false)}>Cancelar</button><button className="btn-primary" onClick={crear}>Agregar</button></>}>
        <Field label="Correo"><input className="input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="persona@empresa.pe" /></Field>
        <p className="mt-2 text-xs text-slate-500">En modo demo entrará con la contraseña demo123.</p>
      </Modal>
    </>
  );
}
