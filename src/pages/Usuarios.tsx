import { useState } from "react";
import { Pencil, ShieldCheck, UserCheck, UserPlus, Users } from "lucide-react";
import { DataTable } from "../components/DataTable";
import { Badge, Field, Modal, PageHeader, StatCard, useUI } from "../components/ui";
import * as db from "../lib/db";
import { useTable } from "../lib/hooks";
import { PERMISOS, useAuth } from "../lib/auth";
import { isCloud } from "../lib/supabase";
import type { Perfil, Rol } from "../lib/types";

const ROLES: Rol[] = ["Administrador", "Vendedor", "Almacén", "Contador", "Pendiente"];
const TONO: Record<Rol, string> = { Administrador: "blue", Vendedor: "green", "Almacén": "amber", Contador: "gray", Pendiente: "red" };
const MODULOS: Record<string, string> = {
  "/": "Panel", "/ventas": "Ventas", "/cotizaciones": "Cotizaciones", "/clientes": "Clientes", "/compras": "Compras", "/proveedores": "Proveedores",
  "/productos": "Productos", "/kardex": "Kardex", "/finanzas": "Flujo de caja", "/cuentas": "Cobrar y pagar", "/reportes": "Reportes",
  "/empleados": "Empleados", "/planillas": "Planillas", "/mi-portal": "Mi portal", "/gastos": "Gastos", "/pos": "Punto de venta",
  "/ordenes": "Órdenes de compra", "/almacenes": "Almacenes", "/lotes": "Lotes y vencimientos", "/detracciones": "Detracciones",
  "/contabilidad": "Contabilidad", "/bancos": "Bancos", "/presupuestos": "Presupuestos", "/activos": "Activos fijos", "/rrhh": "Panel RR.HH.", "/asistencia": "Asistencia", "/vacaciones": "Vacaciones y permisos", "/adelantos": "Adelantos", "/liquidaciones": "Liquidaciones",
};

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

      <div className="card mt-6 overflow-x-auto">
        <div className="p-5 pb-2"><h3 className="font-semibold">Permisos por rol</h3><p className="text-xs text-slate-500">Módulos que ve cada rol en el menú</p></div>
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-900/60"><tr><th className="th">Módulo</th>{ROLES.slice(0, 4).map((r) => <th key={r} className="th text-center">{r}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {Object.entries(MODULOS).map(([ruta, nombre]) => (
              <tr key={ruta}><td className="td">{nombre}</td>
                {ROLES.slice(0, 4).map((r) => <td key={r} className="td text-center">{PERMISOS[r].includes("*") || PERMISOS[r].includes(ruta) ? <span className="text-emerald-600">●</span> : <span className="text-slate-300">—</span>}</td>)}
              </tr>
            ))}
            <tr><td className="td">Usuarios y Configuración</td><td className="td text-center text-emerald-600">●</td>{[1, 2, 3].map((i) => <td key={i} className="td text-center text-slate-300">—</td>)}</tr>
          </tbody>
        </table>
      </div>

      <Modal open={!!edit} onClose={() => setEdit(null)} title="Editar usuario"
        footer={<><button className="btn-outline" onClick={() => setEdit(null)}>Cancelar</button><button className="btn-primary" onClick={guardar}>Guardar</button></>}>
        <div className="space-y-4">
          <Field label="Nombre que se muestra en el sistema"><input className="input" autoFocus placeholder="Ej. Jhon Bailón" value={nombre} onChange={(e) => setNombre(e.target.value)} /></Field>
          <p className="-mt-2 text-xs text-slate-500">{edit?.email}</p>
          <Field label="Rol"><select className="input" value={rol} onChange={(e) => setRol(e.target.value as Rol)}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={activo} onChange={(e) => setActivo(e.target.checked)} /> Cuenta activa (desmarca para bloquear el acceso)</label>
          <p className="text-xs text-slate-500">Puede ver: {rol === "Administrador" ? "todo el sistema" : PERMISOS[rol].map((r) => MODULOS[r]).join(", ") || "nada (pendiente)"}.</p>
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
