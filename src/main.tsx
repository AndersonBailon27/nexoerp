import React from "react";
import ReactDOM from "react-dom/client";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import "./index.css";
import { AuthProvider, useAuth } from "./lib/auth";
import { UIProvider, Spinner } from "./components/ui";
import { Layout } from "./components/Layout";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Ventas from "./pages/Ventas";
import Compras from "./pages/Compras";
import Kardex from "./pages/Kardex";
import Finanzas from "./pages/Finanzas";
import Reportes from "./pages/Reportes";
import Configuracion from "./pages/Configuracion";
import { Clientes, Productos, Proveedores, RRHH } from "./pages/Maestros";

try { if (localStorage.getItem("nexoerp:dark") === "1") document.documentElement.classList.add("dark"); } catch { /* */ }

function App() {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return <Login />;
  return (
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
        <Route path="rrhh" element={<RRHH />} />
        <Route path="reportes" element={<Reportes />} />
        <Route path="configuracion" element={<Configuracion />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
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
