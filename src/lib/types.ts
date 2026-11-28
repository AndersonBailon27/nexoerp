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
}
export type TableName = keyof Tables;
