import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { supabase } from "./supabase";
import * as db from "./db";
import type { Perfil, Rol } from "./types";

export interface User { email: string; nombre: string; rol: Rol; activo: boolean }
interface Ctx {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}
const AuthCtx = createContext<Ctx>(null!);
const KEY = "nexoerp:session";

export const DEMO_PASSWORD = "demo123";
export const DEMO_USERS = ["admin@nexoerp.pe", "ventas@nexoerp.pe", "almacen@nexoerp.pe", "contabilidad@nexoerp.pe"];

/** Qué módulos ve cada rol (las rutas coinciden con el menú). */
export const PERMISOS: Record<Rol, string[]> = {
  Administrador: ["*"],
  Vendedor: ["/", "/mi-portal", "/gastos", "/pos", "/ventas", "/cotizaciones", "/clientes", "/cuentas", "/productos", "/kardex"],
  "Almacén": ["/", "/mi-portal", "/gastos", "/lotes", "/compras", "/ordenes", "/proveedores", "/productos", "/almacenes", "/kardex"],
  Contador: ["/", "/mi-portal", "/gastos", "/bancos", "/presupuestos", "/activos", "/personal", "/ventas", "/compras", "/detracciones", "/finanzas", "/cuentas", "/contabilidad", "/reportes", "/empleados", "/planillas"],
  Pendiente: [],
};
/** Quién aprueba y reembolsa los gastos rendidos por los trabajadores. */
export const apruebaGastos = (rol: Rol | undefined) => rol === "Administrador" || rol === "Contador";
export const puede = (rol: Rol | undefined, ruta: string) => !!rol && (PERMISOS[rol].includes("*") || PERMISOS[rol].includes(ruta));

const toUser = (p: Perfil): User => ({ email: p.email, nombre: p.nombre || p.email.split("@")[0], rol: p.rol, activo: p.activo });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => { db.setUsuarioActual(user?.email ?? "sistema"); }, [user]);

  /** En la nube, crea (si no existe) y lee el perfil del usuario. El primer usuario es Administrador. */
  const cargarPerfil = useCallback(async () => {
    if (!supabase) return;
    const { data: s } = await supabase.auth.getSession();
    if (!s.session) { setUser(null); return; }
    const { data, error } = await supabase.rpc("registrar_perfil");
    if (error || !data) {
      setUser({ email: s.session.user.email ?? "", nombre: s.session.user.email ?? "", rol: "Pendiente", activo: false });
      return;
    }
    setUser(toUser(data as Perfil));
  }, []);

  useEffect(() => {
    if (supabase) {
      cargarPerfil().finally(() => setLoading(false));
      const { data } = supabase.auth.onAuthStateChange((ev) => {
        if (ev === "SIGNED_OUT") setUser(null);
        if (ev === "SIGNED_IN") setTimeout(() => cargarPerfil(), 0);
      });
      return () => data.subscription.unsubscribe();
    }
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setUser(JSON.parse(raw));
    } catch { /* */ }
    setLoading(false);
  }, [cargarPerfil]);

  const login = async (email: string, password: string) => {
    if (supabase) {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message === "Invalid login credentials" ? "Correo o contraseña incorrectos" : error.message === "Email not confirmed" ? "Confirma tu correo antes de ingresar (revisa tu bandeja de entrada)" : error.message);
      await cargarPerfil();
      return;
    }
    const perfiles = await db.list("perfiles");
    const p = perfiles.find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
    if (!p || password !== DEMO_PASSWORD) throw new Error("Correo o contraseña incorrectos");
    const u = toUser(p);
    try { localStorage.setItem(KEY, JSON.stringify(u)); } catch { /* */ }
    setUser(u);
  };

  const register = async (email: string, password: string) => {
    if (!supabase) throw new Error("El registro solo está disponible con Supabase conectado");
    const { error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
    if (error) throw new Error(error.message);
  };

  const logout = async () => {
    if (supabase) await supabase.auth.signOut();
    try { localStorage.removeItem(KEY); } catch { /* */ }
    setUser(null);
  };

  return <AuthCtx.Provider value={{ user, loading, login, register, logout, refresh: cargarPerfil }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
