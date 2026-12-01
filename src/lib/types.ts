export interface Base { id: string; created_at?: string }

export interface Cliente extends Base {
  tipo_doc: "DNI" | "RUC" | "CE";
  num_doc: string;
  razon_social: string;
  email?: string;
  telefono?: string;
  direccion?: string;
  cuenta_detraccion?: string | null; // solo proveedores: cuenta en el Banco de la Nación
  lista_precio?: "MINORISTA" | "MAYORISTA" | null; // solo clientes
  buen_contribuyente?: boolean | null; // solo proveedores: exceptuado de retención del IGV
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
  codigo_barras?: string | null;
  precio_mayorista?: number | null;
  cantidad_mayorista?: number | null; // desde cuántas unidades aplica el precio mayorista
  maneja_lotes?: boolean | null; // productos con lote y fecha de vencimiento
}

export interface Item { producto_id: string; codigo: string; nombre: string; cantidad: number; precio: number; importe: number; descuento?: number; lote?: string | null; vencimiento?: string | null }
export type Moneda = "PEN" | "USD";

export interface Venta extends Base {
  numero: string;
  fecha: string;
  tipo_comprobante: "BOLETA" | "FACTURA" | "NOTA DE VENTA" | "NOTA DE CREDITO";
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
  moneda?: Moneda;
  tipo_cambio?: number | null;
  referencia?: string | null; // nota de crédito: comprobante que modifica
  motivo?: string | null;
  sunat_estado?: "NO ENVIADO" | "ACEPTADO" | "OBSERVADO" | "RECHAZADO" | "ERROR" | null;
  sunat_mensaje?: string | null;
  sunat_enlace?: string | null; // PDF/XML del proveedor de facturación electrónica
  sunat_hash?: string | null;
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
  moneda?: Moneda;
  tipo_cambio?: number | null;
  retencion?: number | null; // retención del IGV (3 %) cuando la empresa es agente de retención
  percepcion?: number | null; // percepción del IGV cobrada por el proveedor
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
  email?: string | null; // para que vea sus boletas, asistencia y vacaciones
  fecha_cese?: string | null;
  // Legajo del trabajador
  tipo_contrato?: TipoContrato | null;
  fin_contrato?: string | null; // vacío = indeterminado
  fecha_nacimiento?: string | null;
  telefono?: string | null;
  direccion?: string | null;
  banco?: string | null;
  cuenta_sueldo?: string | null;
  cci?: string | null;
  cuspp?: string | null;
  contacto_emergencia?: string | null;
  telefono_emergencia?: string | null;
}
export type TipoContrato = "INDETERMINADO" | "PLAZO FIJO" | "PARCIAL" | "PRÁCTICAS" | "LOCACIÓN";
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
  adelantos?: number; // cuota de adelantos/préstamos descontada (incluida en descuentos)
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

export type Rol = "Administrador" | "Gerente" | "Vendedor" | "Cajero" | "Almacén" | "Compras" | "Contador" | "Tesorería" | "RR.HH." | "Pendiente";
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
  agente_retencion?: boolean | null;
  serie_factura?: string | null;
  serie_boleta?: string | null;
}

/** Configuración reservada (tokens de servicios externos). Solo la lee el administrador y el servidor. */
export interface ConfigPrivada extends Base {
  facturador: "NINGUNO" | "NUBEFACT";
  facturador_ruta: string | null;
  facturador_token: string | null;
  consulta_token: string | null; // token de decolecta (consulta RUC/DNI y tipo de cambio)
  envio_automatico: boolean;
}

export interface CuentaBancaria extends Base {
  banco: string;
  nombre: string;
  numero: string;
  cci: string | null;
  moneda: Moneda;
  saldo_inicial: number;
  activa: boolean;
}

export interface MovimientoBanco extends Base {
  cuenta_id: string;
  fecha: string;
  descripcion: string;
  monto: number; // + abono, − cargo
  referencia: string | null;
  conciliado: boolean;
  finanza_id: string | null; // movimiento del flujo de caja con el que se concilió
}

export interface Presupuesto extends Base {
  periodo: string; // AAAA-MM
  categoria: string;
  tipo: "EGRESO" | "INGRESO";
  monto: number;
}

export interface Activo extends Base {
  codigo: string;
  nombre: string;
  tipo: string;
  fecha_adquisicion: string;
  costo: number;
  tasa: number; // % anual de depreciación
  valor_residual: number;
  ubicacion: string | null;
  responsable: string | null;
  estado: "ACTIVO" | "BAJA";
  fecha_baja: string | null;
}

export interface Lote extends Base {
  producto_id: string;
  producto_nombre: string;
  lote: string;
  vencimiento: string;
  cantidad: number;
  inicial: number;
  referencia: string | null;
}

export interface Asistencia extends Base {
  empleado_id: string;
  empleado_nombre: string;
  fecha: string;
  entrada: string | null; // HH:MM
  salida: string | null;
  estado: "PRESENTE" | "TARDANZA" | "FALTA" | "PERMISO" | "VACACIONES";
  observacion: string | null;
}

export interface Vacacion extends Base {
  empleado_id: string;
  empleado_nombre: string;
  desde: string;
  hasta: string;
  dias: number;
  estado: "PENDIENTE" | "APROBADA" | "RECHAZADA";
  motivo: string | null;
  solicitado_por: string;
  tipo?: TipoAusencia; // vacío = VACACIONES
}
export type TipoAusencia = "VACACIONES" | "PERMISO" | "DESCANSO MÉDICO" | "LICENCIA";

/** Adelanto de sueldo o préstamo al trabajador: se descuenta en cuotas en la planilla mensual. */
export interface Adelanto extends Base {
  empleado_id: string;
  empleado_nombre: string;
  fecha: string;
  tipo: "ADELANTO" | "PRÉSTAMO";
  monto: number;
  cuotas: number;
  cuota: number;
  saldo: number;
  motivo: string | null;
  estado: "PENDIENTE" | "APROBADO" | "RECHAZADO" | "CANCELADO";
  solicitado_por: string;
  descuentos: { periodo: string; monto: number; planilla_id: string }[];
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
  config_privada: ConfigPrivada;
  cuentas_bancarias: CuentaBancaria;
  movimientos_banco: MovimientoBanco;
  presupuestos: Presupuesto;
  activos: Activo;
  lotes: Lote;
  asistencias: Asistencia;
  vacaciones: Vacacion;
  adelantos: Adelanto;
}
export type TableName = keyof Tables;
