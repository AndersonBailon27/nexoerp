import { Asistente } from "./Asistente";
import type { Rol } from "../lib/types";
import { ReactNode, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Eye, ArrowRightLeft, BadgePercent, Banknote, CalendarCheck2, CalendarClock, Download, PiggyBank, UserRound, BarChart3, BookOpen, Boxes, ClipboardCheck, History, Landmark, Store, Building2, Calculator, ClipboardList, Cloud, FileText, HandCoins, HardDrive, LayoutDashboard, LogOut, Menu, Moon, Receipt,
  ChevronDown, Coins, Gauge, Palmtree, UserMinus, Settings, ShieldCheck, ShoppingCart, Sun, Truck, UserCog, Users, Wallet, X,
} from "lucide-react";
import { puede, useAuth } from "../lib/auth";
import { isCloud } from "../lib/supabase";
import { cn } from "../lib/utils";

const nav: { group: string; items: { to: string; label: string; icon: ReactNode }[] }[] = [
  { group: "General", items: [{ to: "/", label: "Panel principal", icon: <LayoutDashboard className="h-4 w-4" /> },
    { to: "/mi-portal", label: "Mi portal", icon: <UserRound className="h-4 w-4" /> },
    { to: "/gastos", label: "Gastos", icon: <Banknote className="h-4 w-4" /> }] },
  { group: "Comercial", items: [
    { to: "/pos", label: "Punto de venta", icon: <Store className="h-4 w-4" /> },
    { to: "/ventas", label: "Ventas", icon: <Receipt className="h-4 w-4" /> },
    { to: "/cotizaciones", label: "Cotizaciones", icon: <FileText className="h-4 w-4" /> },
    { to: "/clientes", label: "Clientes", icon: <Users className="h-4 w-4" /> },
  ] },
  { group: "Abastecimiento", items: [
    { to: "/compras", label: "Compras", icon: <ShoppingCart className="h-4 w-4" /> },
    { to: "/ordenes", label: "Órdenes de compra", icon: <ClipboardCheck className="h-4 w-4" /> },
    { to: "/proveedores", label: "Proveedores", icon: <Truck className="h-4 w-4" /> },
  ] },
  { group: "Logística", items: [
    { to: "/productos", label: "Productos", icon: <Boxes className="h-4 w-4" /> },
    { to: "/almacenes", label: "Almacenes", icon: <ArrowRightLeft className="h-4 w-4" /> },
    { to: "/lotes", label: "Lotes y vencimientos", icon: <CalendarClock className="h-4 w-4" /> },
    { to: "/kardex", label: "Kardex", icon: <ClipboardList className="h-4 w-4" /> },
  ] },
  { group: "Finanzas", items: [
    { to: "/finanzas", label: "Flujo de caja", icon: <Wallet className="h-4 w-4" /> },
    { to: "/cuentas", label: "Cobrar y pagar", icon: <HandCoins className="h-4 w-4" /> },
    { to: "/bancos", label: "Bancos", icon: <Landmark className="h-4 w-4" /> },
    { to: "/detracciones", label: "Detracciones", icon: <BadgePercent className="h-4 w-4" /> },
    { to: "/presupuestos", label: "Presupuestos", icon: <PiggyBank className="h-4 w-4" /> },
  ] },
  { group: "Contabilidad", items: [
    { to: "/contabilidad", label: "Libros y SUNAT", icon: <BookOpen className="h-4 w-4" /> },
    { to: "/activos", label: "Activos fijos", icon: <Building2 className="h-4 w-4" /> },
    { to: "/reportes", label: "Reportes", icon: <BarChart3 className="h-4 w-4" /> },
  ] },
  { group: "Recursos humanos", items: [
    { to: "/rrhh", label: "Panel de RR.HH.", icon: <Gauge className="h-4 w-4" /> },
    { to: "/empleados", label: "Empleados y legajo", icon: <UserCog className="h-4 w-4" /> },
    { to: "/asistencia", label: "Asistencia", icon: <CalendarCheck2 className="h-4 w-4" /> },
    { to: "/vacaciones", label: "Vacaciones y permisos", icon: <Palmtree className="h-4 w-4" /> },
    { to: "/adelantos", label: "Adelantos y préstamos", icon: <Coins className="h-4 w-4" /> },
    { to: "/planillas", label: "Planillas y boletas", icon: <Calculator className="h-4 w-4" /> },
    { to: "/liquidaciones", label: "Liquidaciones", icon: <UserMinus className="h-4 w-4" /> },
  ] },
  { group: "Sistema", items: [
    { to: "/usuarios", label: "Usuarios y roles", icon: <ShieldCheck className="h-4 w-4" /> },
    { to: "/auditoria", label: "Historial de cambios", icon: <History className="h-4 w-4" /> },
    { to: "/configuracion", label: "Configuración", icon: <Settings className="h-4 w-4" /> },
  ] },
];

function useDark() {
  const [dark, setDark] = useState(() => { try { return localStorage.getItem("nexoerp:dark") === "1"; } catch { return false; } });
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    try { localStorage.setItem("nexoerp:dark", dark ? "1" : "0"); } catch { /* */ }
  }, [dark]);
  return [dark, setDark] as const;
}

type PromptInstalar = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
function useInstalar() {
  const [ev, setEv] = useState<PromptInstalar | null>(null);
  useEffect(() => {
    const h = (e: Event) => { e.preventDefault(); setEv(e as PromptInstalar); };
    const ok = () => setEv(null);
    window.addEventListener("beforeinstallprompt", h);
    window.addEventListener("appinstalled", ok);
    return () => { window.removeEventListener("beforeinstallprompt", h); window.removeEventListener("appinstalled", ok); };
  }, []);
  return ev ? async () => { await ev.prompt(); await ev.userChoice; setEv(null); } : null;
}

export function Layout() {
  const instalar = useInstalar();
  const { user, logout, rolReal, verComo } = useAuth();
  const navegar = useNavigate();
  const viendoComo = rolReal === "Administrador" && user?.rol !== "Administrador" ? user?.rol : null;
  const cambiarVista = (r: string) => { verComo(r === "Administrador" ? null : (r as Rol)); navegar("/"); };
  const [dark, setDark] = useDark();
  const [mobile, setMobile] = useState(false);
  const loc = useLocation();
  useEffect(() => setMobile(false), [loc.pathname]);

  const [cerrados, setCerrados] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem("nexoerp:menu-cerrado") ?? "[]"); } catch { return []; } });
  const alternar = (g: string) => setCerrados((c) => { const n = c.includes(g) ? c.filter((x) => x !== g) : [...c, g]; try { localStorage.setItem("nexoerp:menu-cerrado", JSON.stringify(n)); } catch { /* */ } return n; });

  const permitido = puede(user?.rol, "/" + (loc.pathname.split("/")[1] ?? ""));

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-2.5 px-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white"><Building2 className="h-4 w-4" /></div>
        <div>
          <p className="text-sm font-semibold leading-tight text-white">NexoERP</p>
          <p className="text-[11px] leading-tight text-slate-400">Gestión empresarial</p>
        </div>
      </div>
      <nav className="flex-1 space-y-3 overflow-y-auto px-3 py-4">
        {nav.map((g) => ({ ...g, items: g.items.filter((i) => puede(user?.rol, i.to)) })).filter((g) => g.items.length).map((g) => {
          const activo = g.items.some((i) => (i.to === "/" ? loc.pathname === "/" : loc.pathname.startsWith(i.to)));
          const abierto = activo || !cerrados.includes(g.group);
          return (
            <div key={g.group}>
              <button type="button" onClick={() => alternar(g.group)} aria-expanded={abierto}
                className="mb-1 flex w-full items-center justify-between rounded-md px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-300">
                {g.group}<ChevronDown className={cn("h-3.5 w-3.5 transition", !abierto && "-rotate-90")} />
              </button>
              {abierto && g.items.map((i) => (
                <NavLink key={i.to} to={i.to} end={i.to === "/"}
                  className={({ isActive }) => cn("flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition",
                    isActive ? "bg-brand-600 text-white shadow-sm" : "text-slate-300 hover:bg-white/5 hover:text-white")}>
                  {i.icon}{i.label}
                </NavLink>
              ))}
            </div>
          );
        })}
      </nav>
      <div className="border-t border-white/10 p-3">
        <div className={cn("flex items-center gap-2 rounded-lg px-3 py-2 text-xs", isCloud ? "bg-emerald-500/10 text-emerald-300" : "bg-amber-500/10 text-amber-300")}>
          {isCloud ? <Cloud className="h-3.5 w-3.5" /> : <HardDrive className="h-3.5 w-3.5" />}
          {isCloud ? "Conectado a Supabase" : "Modo demo (datos locales)"}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen">
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 bg-slate-900 lg:block dark:bg-slate-900 dark:border-r dark:border-slate-800">{sidebar}</aside>
      {mobile && (
        <div className="no-print fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/60" onClick={() => setMobile(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-slate-900">
            <button className="absolute right-3 top-4 text-slate-400" onClick={() => setMobile(false)} aria-label="Cerrar menú"><X className="h-5 w-5" /></button>
            {sidebar}
          </aside>
        </div>
      )}
      <div className="lg:pl-64">
        <header className="no-print sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/80 px-4 backdrop-blur sm:px-6 dark:border-slate-800 dark:bg-slate-950/80">
          <button className="btn-ghost p-2 lg:hidden" onClick={() => setMobile(true)} aria-label="Abrir menú"><Menu className="h-5 w-5" /></button>
          <div className="flex-1" />
          {rolReal === "Administrador" && (
            <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1 text-xs dark:border-slate-700" title="Ver el sistema como otro rol">
              <Eye className="h-4 w-4 text-brand-600" /><span className="hidden md:inline text-slate-500">Ver como</span>
              <select className="bg-transparent text-xs font-medium outline-none" value={user?.rol} onChange={(e) => cambiarVista(e.target.value)}>
                {(["Administrador", "Vendedor", "Almacén", "Contador"] as const).map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </label>
          )}
          {instalar && <button className="btn-outline py-1.5 text-xs" onClick={instalar} title="Instalar NexoERP como aplicación"><Download className="h-4 w-4" /> Instalar app</button>}
          <button className="btn-ghost p-2" onClick={() => setDark(!dark)} title="Cambiar tema" aria-label="Cambiar tema">{dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}</button>
          <div className="flex items-center gap-3 border-l border-slate-200 pl-3 dark:border-slate-800">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-700 dark:bg-brand-500/20 dark:text-brand-200">
              {user?.nombre.charAt(0)}
            </div>
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium leading-tight">{user?.nombre}</p>
              <p className="text-xs leading-tight text-slate-500">{user?.rol}</p>
            </div>
            <button className="btn-ghost p-2" onClick={logout} title="Cerrar sesión" aria-label="Cerrar sesión"><LogOut className="h-4 w-4" /></button>
          </div>
        </header>
        {viendoComo && (
          <div className="no-print sticky top-16 z-10 flex items-center justify-between gap-3 bg-amber-400 px-4 py-2 text-sm font-medium text-amber-950">
            <span className="flex min-w-0 items-center gap-2"><Eye className="h-4 w-4 shrink-0" /><span className="truncate">Viendo como <b>{viendoComo}</b><span className="hidden sm:inline">: menú y permisos de ese rol</span></span></span>
            <button className="shrink-0 rounded-md bg-amber-950 px-2.5 py-1 text-xs font-semibold text-amber-50" onClick={() => cambiarVista("Administrador")}>Volver a Administrador</button>
          </div>
        )}
        <main className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8">
          {permitido ? <Outlet /> : (
            <div className="card p-10 text-center">
              <ShieldCheck className="mx-auto h-10 w-10 text-slate-300" />
              <h2 className="mt-3 text-lg font-semibold">Sin acceso a este módulo</h2>
              <p className="mt-1 text-sm text-slate-500">Tu rol ({user?.rol}) no tiene permiso para esta sección. Pídele a un administrador que lo cambie.</p>
            </div>
          )}
        </main>
      </div>
      <Asistente />
    </div>
  );
}
