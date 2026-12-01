import React, { lazy, Suspense } from "react";
import ReactDOM from "react-dom/client";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import "./index.css";
import { AuthProvider, useAuth } from "./lib/auth";
import { UIProvider, Spinner } from "./components/ui";
import { Layout } from "./components/Layout";
import Login, { Pendiente } from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import { Clientes, Productos, Proveedores } from "./pages/Maestros";
const Ventas = lazy(() => import("./pages/Ventas"));
const Compras = lazy(() => import("./pages/Compras"));
const Kardex = lazy(() => import("./pages/Kardex"));
const Finanzas = lazy(() => import("./pages/Finanzas"));
const Reportes = lazy(() => import("./pages/Reportes"));
const Configuracion = lazy(() => import("./pages/Configuracion"));
const Cuentas = lazy(() => import("./pages/Cuentas"));
const Cotizaciones = lazy(() => import("./pages/Cotizaciones"));
const Planillas = lazy(() => import("./pages/Planillas"));
const Usuarios = lazy(() => import("./pages/Usuarios"));
const Ordenes = lazy(() => import("./pages/Ordenes"));
const Detracciones = lazy(() => import("./pages/Detracciones"));
const Contabilidad = lazy(() => import("./pages/Contabilidad"));
const Pos = lazy(() => import("./pages/Pos"));
const Almacenes = lazy(() => import("./pages/Almacenes"));
const Auditoria = lazy(() => import("./pages/Auditoria"));
const Gastos = lazy(() => import("./pages/Gastos"));
const Bancos = lazy(() => import("./pages/Bancos"));
const Presupuestos = lazy(() => import("./pages/Presupuestos"));
const Activos = lazy(() => import("./pages/Activos"));
const Lotes = lazy(() => import("./pages/Lotes"));
const Personal = lazy(() => import("./pages/Personal"));
const MiPortal = lazy(() => import("./pages/MiPortal"));
const Empleados = lazy(() => import("./pages/Empleados"));
const PanelRRHH = lazy(() => import("./pages/PanelRRHH"));
const Adelantos = lazy(() => import("./pages/Adelantos"));

try { if (localStorage.getItem("nexoerp:dark") === "1") document.documentElement.classList.add("dark"); } catch { /* */ }

function App() {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return <Login />;
  if (user.rol === "Pendiente" || !user.activo) return <Pendiente />;
  return (
    <Suspense fallback={<Spinner />}>
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="ventas" element={<Ventas />} />
        <Route path="clientes" element={<Clientes />} />
        <Route path="compras" element={<Compras />} />
        <Route path="proveedores" element={<Proveedores />} />
        <Route path="productos" element={<Productos />} />
        <Route path="kardex" element={<Kardex />} />
        <Route path="finanzas" element={<Finanzas />} />
        <Route path="empleados" element={<Empleados />} />
        <Route path="rrhh" element={<PanelRRHH />} />
        <Route path="asistencia" element={<Personal tab="asistencia" />} />
        <Route path="vacaciones" element={<Personal tab="vacaciones" />} />
        <Route path="liquidaciones" element={<Personal tab="liquidacion" />} />
        <Route path="adelantos" element={<Adelantos />} />
        <Route path="cuentas" element={<Cuentas />} />
        <Route path="cotizaciones" element={<Cotizaciones />} />
        <Route path="planillas" element={<Planillas />} />
        <Route path="usuarios" element={<Usuarios />} />
        <Route path="reportes" element={<Reportes />} />
        <Route path="configuracion" element={<Configuracion />} />
        <Route path="ordenes" element={<Ordenes />} />
        <Route path="detracciones" element={<Detracciones />} />
        <Route path="contabilidad" element={<Contabilidad />} />
        <Route path="pos" element={<Pos />} />
        <Route path="almacenes" element={<Almacenes />} />
        <Route path="auditoria" element={<Auditoria />} />
        <Route path="gastos" element={<Gastos />} />
        <Route path="bancos" element={<Bancos />} />
        <Route path="presupuestos" element={<Presupuestos />} />
        <Route path="activos" element={<Activos />} />
        <Route path="lotes" element={<Lotes />} />
        <Route path="personal" element={<Navigate to="/asistencia" replace />} />
        <Route path="mi-portal" element={<MiPortal />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
    </Suspense>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <HashRouter>
      <UIProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </UIProvider>
    </HashRouter>
  </React.StrictMode>
);

// App instalable (PWA): solo en el sitio publicado o en local, no dentro de vistas incrustadas
if ("serviceWorker" in navigator && /(\.github\.io|localhost|127\.0\.0\.1)$/.test(location.hostname) && import.meta.env.PROD) {
  window.addEventListener("load", () => { navigator.serviceWorker.register("./sw.js").catch(() => { /* sin PWA */ }); });
}
