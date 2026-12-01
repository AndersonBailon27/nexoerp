export interface Base { id: string; created_at?: string }

export interface Cliente extends Base {
  tipo_doc: "DNI" | "RUC" | "CE";
  num_doc: string;
  razon_social: string;
  email?: string;
  telefono?: string;
  direccion?: string;
  cuenta_detraccion?: string | null; // solo proveedores: cuenta en el Banco de la Nación
}
export type Proveedor = Cliente;

export interface Producto extends Base {
  codigo: string;
  nombre: string;
  categoria: string;
  unidad: string;
  precio_compra: number;
  precio_venta: number;
  stock: number;
  stock_minimo: number;
  stock_almacenes?: Record<string, number> | null; // stock por almacén (id → cantidad)
}

export interface Item { producto_id: string; codigo: string; nombre: string; cantidad: number; precio: number; importe: number }

export interface Venta extends Base {
  numero: string;
  fecha: string;
  tipo_comprobante: "BOLETA" | "FACTURA" | "NOTA DE VENTA";
  cliente_id: string | null;
  cliente_nombre: string;
  cliente_doc: string;
  metodo_pago: string;
  items: Item[];
  subtotal: number;
  igv: number;
  total: number;
  estado: "EMITIDA" | "ANULADA";
  condicion?: Condicion;
  vencimiento?: string | null;
  pagado?: number;
  cotizacion_numero?: string | null;
}
export type Condicion = "CONTADO" | "CREDITO";

export interface Compra extends Base {
  numero: string;
  fecha: string;
  proveedor_id: string | null;
  proveedor_nombre: string;
  documento: string;
  items: Item[];
  subtotal: number;
  igv: number;
  total: number;
  estado: "REGISTRADA" | "ANULADA";
  condicion?: Condicion;
  vencimiento?: string | null;
  pagado?: number;
  detraccion?: number | null; // monto de la detracción (SPOT)
  detraccion_pct?: number | null;
  detraccion_codigo?: string | null;
  detraccion_pagada?: boolean;
  detraccion_constancia?: string | null; // N.° de constancia de depósito del Banco de la Nación
  detraccion_fecha?: string | null;
  categoria?: string | null; // clasificación del gasto (Mercadería, Transporte, Vigilancia...)
  archivo?: string | null; // ruta del PDF/imagen original guardado
  guias?: string[] | null; // guías de remisión relacionadas
  orden_id?: string | null; // orden de compra que atiende
}

export interface Kardex extends Base {
  fecha: string;
  producto_id: string;
  producto_nombre: string;
  tipo: "ENTRADA" | "SALIDA" | "AJUSTE";
  cantidad: number;
  stock_resultante: number;
  referencia: string;
}

export interface MovFinanza extends Base {
  fecha: string;
  tipo: "INGRESO" | "EGRESO";
  categoria: string;
  descripcion: string;
  monto: number;
  referencia?: string;
}

export interface Empleado extends Base {
  dni: string;
  nombres: string;
  cargo: string;
  area: string;
  sueldo: number;
  fecha_ingreso: string;
  estado: "ACTIVO" | "CESADO";
  sistema_pension?: SistemaPension;
  asignacion_familiar?: "SI" | "NO";
}
export type SistemaPension = "ONP" | "AFP Habitat" | "AFP Integra" | "AFP Prima" | "AFP Profuturo";

export interface Pago extends Base {
  fecha: string;
  tipo: "COBRO" | "PAGO";
  documento_id: string;
  documento_numero: string;
  tercero: string;
  monto: number;
  metodo: string;
}

export interface Cotizacion extends Base {
  numero: string;
  fecha: string;
  validez: string;
  cliente_id: string | null;
  cliente_nombre: string;
  cliente_doc: string;
  items: Item[];
  subtotal: number;
  igv: number;
  total: number;
  estado: "PENDIENTE" | "ACEPTADA" | "RECHAZADA" | "FACTURADA";
  observaciones: string;
  venta_numero?: string | null;
}

export interface LineaPlanilla {
  empleado_id: string;
  dni: string;
  nombres: string;
  cargo: string;
  sistema_pension: SistemaPension;
  dias: number;
  meses: number;
  basico: number;
  asignacion: number;
  bonificacion: number;
  bruto: number;
  aporte: number;
  prima: number;
  comision: number;
  descuentos: number;
  neto: number;
  essalud: number;
}

export interface Planilla extends Base {
  periodo: string;
  tipo: "MENSUAL" | "GRATIFICACION" | "CTS";
  detalle: LineaPlanilla[];
  total_bruto: number;
  total_descuentos: number;
  total_neto: number;
  total_essalud: number;
  estado: "CALCULADA" | "PAGADA";
}

export interface OrdenCompra extends Base {
  numero: string;
  fecha: string;
  fecha_entrega: string;
  proveedor_id: string;
  proveedor_nombre: string;
  items: Item[];
  subtotal: number;
  igv: number;
  total: number;
  estado: "PENDIENTE" | "APROBADA" | "RECIBIDA" | "ANULADA";
  observaciones: string;
  compra_numero?: string | null;
}

export interface Almacen extends Base { nombre: string; direccion: string; principal: boolean }

export interface Traslado extends Base {
  numero: string;
  fecha: string;
  origen_id: string;
  origen: string;
  destino_id: string;
  destino: string;
  items: { producto_id: string; codigo: string; nombre: string; cantidad: number }[];
  motivo: string;
}

export interface Caja extends Base {
  usuario: string;
  apertura: string; // fecha y hora
  monto_inicial: number;
  cierre?: string | null;
  ventas: number; // total vendido en efectivo durante el turno
  otros_medios: number; // Yape, tarjeta, etc.
  esperado?: number | null;
  contado?: number | null;
  diferencia?: number | null;
  estado: "ABIERTA" | "CERRADA";
}

/** Gasto rendido por un trabajador (boleta, ticket, recibo) que la empresa le reembolsa. */
export interface Gasto extends Base {
  fecha: string;
  usuario: string; // correo de quien lo registró en el sistema
  trabajador: string; // a quién se le devuelve el dinero
  empleado_id: string | null;
  tipo_doc: "BOLETA" | "FACTURA" | "TICKET" | "RECIBO" | "OTRO";
  numero: string | null;
  proveedor_ruc: string | null;
  proveedor_nombre: string;
  descripcion: string;
  categoria: string;
  total: number;
  igv: number;
  archivo: string | null;
  estado: "PENDIENTE" | "APROBADO" | "RECHAZADO" | "REEMBOLSADO";
  observacion: string | null;
  revisado_por: string | null;
  metodo_reembolso: string | null;
  fecha_reembolso: string | null;
}

export interface Auditoria extends Base {
  fecha: string;
  usuario: string;
  accion: "CREAR" | "EDITAR" | "ELIMINAR";
  tabla: string;
  registro_id: string;
  resumen: string;
}

export type Rol = "Administrador" | "Vendedor" | "Almacén" | "Contador" | "Pendiente";
export interface Perfil extends Base {
  email: string;
  nombre: string;
  rol: Rol;
  activo: boolean;
}

export interface Empresa extends Base {
  razon_social: string;
  ruc: string;
  direccion: string;
  telefono: string;
  email: string;
}

export interface Tables {
  clientes: Cliente;
  proveedores: Proveedor;
  productos: Producto;
  ventas: Venta;
  compras: Compra;
  kardex: Kardex;
  finanzas: MovFinanza;
  empleados: Empleado;
  empresa: Empresa;
  pagos: Pago;
  cotizaciones: Cotizacion;
  planillas: Planilla;
  perfiles: Perfil;
  ordenes_compra: OrdenCompra;
  almacenes: Almacen;
  traslados: Traslado;
  cajas: Caja;
  auditoria: Auditoria;
  gastos: Gasto;
}
export type TableName = keyof Tables;
