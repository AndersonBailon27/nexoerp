import { FormEvent, useState } from "react";
import { Building2, CheckCircle2, Lock, Mail } from "lucide-react";
import { DEMO_PASSWORD, DEMO_USERS, useAuth } from "../lib/auth";
import { isCloud } from "../lib/supabase";

export default function Login() {
  const { login, register } = useAuth();
  const [email, setEmail] = useState(isCloud ? "" : DEMO_USERS[0]);
  const [password, setPassword] = useState(isCloud ? "" : DEMO_PASSWORD);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(""); setInfo(""); setBusy(true);
    try {
      if (mode === "login") await login(email, password);
      else { await register(email, password); setInfo("Cuenta creada. Revisa tu correo para confirmarla y luego inicia sesión. Un administrador debe aprobar tu acceso."); setMode("login"); }
    } catch (err) { setError(err instanceof Error ? err.message : "Error"); }
    finally { setBusy(false); }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-slate-900 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="absolute -right-32 -top-32 h-96 w-96 rounded-full bg-brand-600/30 blur-3xl" />
        <div className="absolute -bottom-40 -left-20 h-96 w-96 rounded-full bg-indigo-500/20 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white"><Building2 className="h-5 w-5" /></div>
          <span className="text-lg font-semibold text-white">NexoERP</span>
        </div>
        <div className="relative">
          <h2 className="text-4xl font-semibold leading-tight tracking-tight text-white">Toda tu empresa,<br />en un solo lugar.</h2>
          <p className="mt-4 max-w-md text-slate-400">Ventas, compras, inventario, finanzas y personal conectados entre sí, desde cualquier navegador.</p>
          <ul className="mt-8 space-y-3">
            {["Comprobantes con cálculo automático de IGV", "Stock y kardex actualizados en cada operación", "Indicadores en tiempo real para decidir mejor"].map((t) => (
              <li key={t} className="flex items-center gap-3 text-sm text-slate-300"><CheckCircle2 className="h-4 w-4 text-brand-400" />{t}</li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-slate-500">© {new Date().getFullYear()} NexoERP</p>
      </div>

      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white"><Building2 className="h-5 w-5" /></div>
            <span className="text-lg font-semibold">NexoERP</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">{mode === "login" ? "Inicia sesión" : "Crea tu cuenta"}</h1>
          <p className="mt-1 text-sm text-slate-500">{mode === "login" ? "Ingresa con tu correo y contraseña." : "Registra un usuario para tu empresa."}</p>

          {!isCloud && (
            <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <b>Modo demo</b> · contraseña <b>{DEMO_PASSWORD}</b>. Prueba cada rol:
              <div className="mt-2 flex flex-wrap gap-1.5">
                {DEMO_USERS.map((u) => (
                  <button type="button" key={u} onClick={() => { setEmail(u); setPassword(DEMO_PASSWORD); }}
                    className={`rounded-md border px-2 py-0.5 ${email === u ? "border-amber-500 bg-amber-100 dark:bg-amber-500/20" : "border-amber-300 dark:border-amber-500/30"}`}>{u.split("@")[0]}</button>
                ))}
              </div>
            </div>
          )}

          <form onSubmit={submit} className="mt-6 space-y-4">
            <label className="block">
              <span className="label">Correo electrónico</span>
              <div className="relative"><Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input className="input pl-9" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@empresa.pe" /></div>
            </label>
            <label className="block">
              <span className="label">Contraseña</span>
              <div className="relative"><Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input className="input pl-9" type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" /></div>
            </label>
            {error && <p className="rounded-lg bg-red-50 p-2.5 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p>}
            {info && <p className="rounded-lg bg-emerald-50 p-2.5 text-sm text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">{info}</p>}
            <button className="btn-primary w-full py-2.5" disabled={busy}>{busy ? "Procesando..." : mode === "login" ? "Ingresar" : "Crear cuenta"}</button>
          </form>
          {isCloud && (
            <p className="mt-6 text-center text-sm text-slate-500">
              {mode === "login" ? "¿No tienes cuenta? " : "¿Ya tienes cuenta? "}
              <button className="font-medium text-brand-600 hover:underline" onClick={() => setMode(mode === "login" ? "register" : "login")}>
                {mode === "login" ? "Regístrate" : "Inicia sesión"}
              </button>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export function Pendiente() {
  const { user, logout, refresh } = useAuth();
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="card max-w-md p-8 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-amber-100 text-amber-600 dark:bg-amber-500/10"><Lock className="h-6 w-6" /></div>
        <h1 className="text-xl font-semibold">Tu cuenta está pendiente de aprobación</h1>
        <p className="mt-2 text-sm text-slate-500">Ingresaste como <b>{user?.email}</b>. Un administrador debe asignarte un rol en <b>Usuarios</b> para que puedas usar el sistema.</p>
        <div className="mt-6 flex justify-center gap-2">
          <button className="btn-outline" onClick={logout}>Cerrar sesión</button>
          <button className="btn-primary" onClick={refresh}>Ya me aprobaron</button>
        </div>
      </div>
    </div>
  );
}
