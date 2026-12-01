import type { Rol } from "./types";

/** Roles con acceso (todos menos "Pendiente", que es solo el estado de una cuenta sin aprobar). */
export const ROLES_ACTIVOS = ["Administrador", "Gerente", "Vendedor", "Cajero", "Almacén", "Compras", "Contador", "Tesorería", "RR.HH."] as const satisfies readonly Rol[];
export const ROLES: Rol[] = [...ROLES_ACTIVOS, "Pendiente"];

export const INFO_ROL: Record<Rol, { tono: "blue" | "green" | "amber" | "gray" | "red"; resumen: string; quien: string }> = {
  Administrador: { tono: "blue", quien: "Dueño o responsable del sistema", resumen: "Acceso total: configura la empresa, crea usuarios, asigna roles, ve el historial de cambios y puede ver el sistema como cualquier otro rol." },
  Gerente: { tono: "blue", quien: "Gerente general o de operaciones", resumen: "Ve y gestiona todas las áreas (ventas, compras, inventario, finanzas, contabilidad y RR.HH.) y aprueba gastos, adelantos y vacaciones. No toca usuarios ni configuración." },
  Vendedor: { tono: "green", quien: "Vendedor de mostrador o de campo", resumen: "Vende en el POS, emite comprobantes, hace cotizaciones, registra clientes y cobra. Consulta productos y stock sin poder modificarlos." },
  Cajero: { tono: "green", quien: "Cajero de tienda", resumen: "Abre y cierra caja y cobra en el Punto de venta. Consulta ventas y productos; no anula comprobantes ni cambia precios." },
  "Almacén": { tono: "amber", quien: "Jefe o auxiliar de almacén", resumen: "Controla productos, stock, almacenes, traslados, lotes y vencimientos; recibe la mercadería de las compras y órdenes." },
  Compras: { tono: "amber", quien: "Comprador o jefe de logística", resumen: "Gestiona proveedores, órdenes de compra y facturas de compra, y paga a proveedores. Consulta stock y lotes para saber qué reponer." },
  Contador: { tono: "gray", quien: "Contador interno o externo", resumen: "Libros electrónicos (PLE), asientos, detracciones, activos fijos y reportes. Consulta ventas, compras, empleados y planillas sin modificarlos." },
  "Tesorería": { tono: "gray", quien: "Tesorero o encargado de finanzas", resumen: "Flujo de caja, bancos y conciliación, cobranzas y pagos, detracciones y reembolso de gastos. Consulta ventas, compras y presupuestos." },
  "RR.HH.": { tono: "red", quien: "Encargado de recursos humanos", resumen: "Empleados y legajo, asistencia, vacaciones y permisos, adelantos, planillas, boletas y liquidaciones." },
  Pendiente: { tono: "red", quien: "Usuario recién registrado", resumen: "No es un rol: es una cuenta que espera aprobación del Administrador. No ve ningún módulo." },
};

/** Todos los módulos del sistema, en el orden del menú. */
export const MODULOS: { ruta: string; nombre: string; grupo: string }[] = [
  { ruta: "/", nombre: "Panel principal", grupo: "General" },
  { ruta: "/mi-portal", nombre: "Mi portal", grupo: "General" },
  { ruta: "/gastos", nombre: "Gastos", grupo: "General" },
  { ruta: "/pos", nombre: "Punto de venta", grupo: "Comercial" },
  { ruta: "/ventas", nombre: "Ventas", grupo: "Comercial" },
  { ruta: "/cotizaciones", nombre: "Cotizaciones", grupo: "Comercial" },
  { ruta: "/clientes", nombre: "Clientes", grupo: "Comercial" },
  { ruta: "/compras", nombre: "Compras", grupo: "Abastecimiento" },
  { ruta: "/ordenes", nombre: "Órdenes de compra", grupo: "Abastecimiento" },
  { ruta: "/proveedores", nombre: "Proveedores", grupo: "Abastecimiento" },
  { ruta: "/productos", nombre: "Productos", grupo: "Logística" },
  { ruta: "/almacenes", nombre: "Almacenes", grupo: "Logística" },
  { ruta: "/lotes", nombre: "Lotes y vencimientos", grupo: "Logística" },
  { ruta: "/kardex", nombre: "Kardex", grupo: "Logística" },
  { ruta: "/finanzas", nombre: "Flujo de caja", grupo: "Finanzas" },
  { ruta: "/cuentas", nombre: "Cobrar y pagar", grupo: "Finanzas" },
  { ruta: "/bancos", nombre: "Bancos", grupo: "Finanzas" },
  { ruta: "/detracciones", nombre: "Detracciones", grupo: "Finanzas" },
  { ruta: "/presupuestos", nombre: "Presupuestos", grupo: "Finanzas" },
  { ruta: "/contabilidad", nombre: "Libros y SUNAT", grupo: "Contabilidad" },
  { ruta: "/activos", nombre: "Activos fijos", grupo: "Contabilidad" },
  { ruta: "/reportes", nombre: "Reportes", grupo: "Contabilidad" },
  { ruta: "/rrhh", nombre: "Panel de RR.HH.", grupo: "Recursos humanos" },
  { ruta: "/empleados", nombre: "Empleados y legajo", grupo: "Recursos humanos" },
  { ruta: "/asistencia", nombre: "Asistencia", grupo: "Recursos humanos" },
  { ruta: "/vacaciones", nombre: "Vacaciones y permisos", grupo: "Recursos humanos" },
  { ruta: "/adelantos", nombre: "Adelantos y préstamos", grupo: "Recursos humanos" },
  { ruta: "/planillas", nombre: "Planillas y boletas", grupo: "Recursos humanos" },
  { ruta: "/liquidaciones", nombre: "Liquidaciones", grupo: "Recursos humanos" },
  { ruta: "/usuarios", nombre: "Usuarios y roles", grupo: "Sistema" },
  { ruta: "/auditoria", nombre: "Historial de cambios", grupo: "Sistema" },
  { ruta: "/configuracion", nombre: "Configuración", grupo: "Sistema" },
];
export const NOMBRE_MODULO: Record<string, string> = Object.fromEntries(MODULOS.map((m) => [m.ruta, m.nombre]));

const BASE = ["/", "/mi-portal", "/gastos"];
const SISTEMA = ["/usuarios", "/auditoria", "/configuracion"];

/** Módulos que puede abrir cada rol. */
export const PERMISOS: Record<Rol, string[]> = {
  Administrador: ["*"],
  Gerente: [...MODULOS.map((m) => m.ruta).filter((r) => !SISTEMA.includes(r)), "/auditoria"],
  Vendedor: [...BASE, "/pos", "/ventas", "/cotizaciones", "/clientes", "/cuentas", "/productos", "/kardex"],
  Cajero: [...BASE, "/pos", "/ventas", "/clientes", "/productos"],
  "Almacén": [...BASE, "/compras", "/ordenes", "/proveedores", "/productos", "/almacenes", "/lotes", "/kardex"],
  Compras: [...BASE, "/compras", "/ordenes", "/proveedores", "/productos", "/lotes", "/kardex", "/cuentas", "/presupuestos", "/reportes"],
  Contador: [...BASE, "/ventas", "/compras", "/finanzas", "/cuentas", "/bancos", "/detracciones", "/presupuestos", "/contabilidad", "/activos", "/reportes", "/empleados", "/planillas"],
  "Tesorería": [...BASE, "/ventas", "/compras", "/finanzas", "/cuentas", "/bancos", "/detracciones", "/presupuestos", "/reportes"],
  "RR.HH.": [...BASE, "/rrhh", "/empleados", "/asistencia", "/vacaciones", "/adelantos", "/planillas", "/liquidaciones"],
  Pendiente: [],
};

/** Módulos que el rol abre pero solo puede CONSULTAR (no crear, editar, anular ni eliminar). */
export const SOLO_LECTURA: Partial<Record<Rol, string[]>> = {
  Vendedor: ["/productos", "/kardex"],
  Cajero: ["/ventas", "/productos"],
  "Almacén": ["/proveedores"],
  Compras: ["/productos", "/lotes", "/presupuestos"],
  Contador: ["/ventas", "/compras", "/empleados", "/planillas"],
  "Tesorería": ["/ventas", "/compras", "/presupuestos"],
};

export const puede = (rol: Rol | undefined, ruta: string) => !!rol && (PERMISOS[rol].includes("*") || PERMISOS[rol].includes(ruta));
export const soloLectura = (rol: Rol | undefined, ruta: string) => !!rol && (SOLO_LECTURA[rol]?.includes(ruta) ?? false);
/** Nivel de acceso de un rol a un módulo. */
export const acceso = (rol: Rol, ruta: string): "total" | "consulta" | "no" => !puede(rol, ruta) ? "no" : soloLectura(rol, ruta) ? "consulta" : "total";

/** Quién aprueba y reembolsa gastos del personal. */
export const apruebaGastos = (rol: Rol | undefined) => rol === "Administrador" || rol === "Gerente" || rol === "Contador" || rol === "Tesorería";
/** Quién aprueba vacaciones, permisos y adelantos. */
export const gestionaPersonal = (rol: Rol | undefined) => rol === "Administrador" || rol === "Gerente" || rol === "RR.HH.";
