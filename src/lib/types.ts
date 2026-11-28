export interface Base { id: string; created_at?: string }

export interface Cliente extends Base {
  tipo_doc: "DNI" | "RUC" | "CE";
  num_doc: string;
  razon_social: string;
  email?: string;
  telefono?: string;
  direccion?: string;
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
}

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
}
export type TableName = keyof Tables;
