import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import { supabase } from "./supabase";

export interface User { email: string; nombre: string; rol: "Administrador" | "Vendedor" | "Almacén" | "Contador" }
interface Ctx {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}
const AuthCtx = createContext<Ctx>(null!);
const KEY = "nexoerp:session";

export const DEMO_USER = { email: "admin@nexoerp.pe", password: "demo123" };

function nameFrom(email: string) {
  const n = email.split("@")[0].replace(/[._-]/g, " ");
  return n.charAt(0).toUpperCase() + n.slice(1);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (supabase) {
      supabase.auth.getSession().then(({ data }) => {
        const e = data.session?.user.email;
        setUser(e ? { email: e, nombre: nameFrom(e), rol: "Administrador" } : null);
        setLoading(false);
      });
      const { data } = supabase.auth.onAuthStateChange((_ev, session) => {
        const e = session?.user.email;
        setUser(e ? { email: e, nombre: nameFrom(e), rol: "Administrador" } : null);
      });
      return () => data.subscription.unsubscribe();
    }
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setUser(JSON.parse(raw));
    } catch { /* */ }
    setLoading(false);
  }, []);

  const login = async (email: string, password: string) => {
    if (supabase) {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message === "Invalid login credentials" ? "Correo o contraseña incorrectos" : error.message);
      return;
    }
    if (email.trim().toLowerCase() !== DEMO_USER.email || password !== DEMO_USER.password) throw new Error("Correo o contraseña incorrectos");
    const u: User = { email: DEMO_USER.email, nombre: "Administrador", rol: "Administrador" };
    try { localStorage.setItem(KEY, JSON.stringify(u)); } catch { /* */ }
    setUser(u);
  };

  const register = async (email: string, password: string) => {
    if (!supabase) throw new Error("El registro solo está disponible con Supabase conectado");
    const { error } = await supabase.auth.signUp({ email, password });
    if (error) throw new Error(error.message);
  };

  const logout = async () => {
    if (supabase) await supabase.auth.signOut();
    try { localStorage.removeItem(KEY); } catch { /* */ }
    setUser(null);
  };

  return <AuthCtx.Provider value={{ user, loading, login, register, logout }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
