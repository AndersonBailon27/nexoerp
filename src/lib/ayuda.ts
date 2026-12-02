import { PERMISOS } from "./auth";
import type { Rol } from "./types";

/**
 * Base de conocimiento del Asistente de NexoERP. Todo vive dentro de la app: las preguntas no se envían
 * a ningún servicio externo ni se mezclan con los datos de la empresa.
 * Formato de las respuestas: líneas; "- " viñeta, "1. " paso, **negrita**.
 */
export interface Tema { id: string; titulo: string; ruta?: string; claves: string; texto: string }

export const NOMBRES: Record<string, string> = {
  "/": "Panel principal", "/mi-portal": "Mi portal", "/gastos": "Gastos", "/pos": "Punto de venta", "/ventas": "Ventas", "/cotizaciones": "Cotizaciones",
  "/clientes": "Clientes", "/cuentas": "Cobrar y pagar", "/productos": "Productos", "/kardex": "Kardex", "/compras": "Compras", "/ordenes": "Órdenes de compra",
  "/proveedores": "Proveedores", "/almacenes": "Almacenes", "/lotes": "Lotes y vencimientos", "/finanzas": "Flujo de caja", "/bancos": "Bancos",
  "/detracciones": "Detracciones", "/presupuestos": "Presupuestos", "/activos": "Activos fijos", "/contabilidad": "Contabilidad", "/reportes": "Reportes",
  "/rrhh": "Panel de RR.HH.", "/empleados": "Empleados y legajo", "/planillas": "Planillas y boletas", "/asistencia": "Asistencia", "/vacaciones": "Vacaciones y permisos", "/adelantos": "Adelantos y préstamos", "/liquidaciones": "Liquidaciones", "/usuarios": "Usuarios y roles", "/auditoria": "Historial de cambios", "/configuracion": "Configuración",
};

export const TEMAS: Tema[] = [
  // ---------------- Ventas ----------------
  { id: "venta", titulo: "Registrar una venta (boleta o factura)", ruta: "/ventas", claves: "vender venta boleta factura emitir comprobante nueva venta cliente",
    texto: `En **Ventas** emites boletas, facturas y notas de venta:
1. Toca **Nueva venta**.
2. Elige el comprobante: **Boleta** (personas), **Factura** (empresas con RUC) o **Nota de venta** (interna, no es comprobante de pago).
3. Elige el cliente. Si es nuevo, escribe su RUC o DNI en "¿Cliente nuevo?" y toca la lupa: se crea solo con los datos de SUNAT/RENIEC (si está activada la consulta).
4. Agrega los productos con el buscador o con **Escanear** (código de barras). Puedes cambiar cantidad, precio y descuento %.
5. Elige **Contado** (y el método: efectivo, Yape, Plin…) o **Crédito** (y el plazo).
6. Toca **Emitir comprobante**. El stock baja solo y, si es al contado, el dinero entra al flujo de caja.
Después puedes imprimirlo, mandarlo por **WhatsApp** o **Correo** desde el botón del ojo 👁.
- Boletas de más de S/ 700 necesitan identificar al cliente.
- Si el cliente es mayorista, se aplican solos los precios por mayor.` },
  { id: "pos", titulo: "Vender en el Punto de venta (caja)", ruta: "/pos", claves: "punto de venta pos caja mostrador cobrar ticket vuelto abrir caja cerrar caja turno",
    texto: `El **Punto de venta** es para vender rápido en mostrador:
1. Al iniciar tu turno toca **Abrir caja** y escribe con cuánto sencillo empiezas.
2. Toca los productos (o búscalos / **Escanear** con la cámara) para armar la venta.
3. Elige el método de pago. En efectivo escribe cuánto te dieron y el sistema calcula el **vuelto**.
4. Toca **Cobrar** y luego **Imprimir ticket** si lo necesitas.
5. Al terminar el turno toca **Cerrar caja**, cuenta el efectivo y escríbelo: te dirá si cuadra, sobra o falta.
- Si se va el internet puedes seguir vendiendo: las ventas se guardan en el equipo y se suben solas al volver la conexión.` },
  { id: "devolucion", titulo: "Devolución o nota de crédito", ruta: "/ventas", claves: "devolucion devolver devolvieron devolvio devuelve devuelto nota de credito cliente producto cambio anular parcial",
    texto: `Cuando un cliente devuelve mercadería:
1. Ve a **Ventas** y busca el comprobante.
2. Toca el ícono de flecha circular **Devolución / nota de crédito**.
3. Indica cuántas unidades devuelve de cada producto y el motivo.
4. Marca si los productos **vuelven al stock**.
5. Toca **Emitir nota de crédito**.
- Si la venta estaba al crédito, se descuenta de la deuda del cliente; si ya estaba pagada, se registra la devolución del dinero.
- **Anular** es para errores de emisión del mismo día; para devoluciones usa la nota de crédito.` },
  { id: "cotizacion", titulo: "Hacer una cotización", ruta: "/cotizaciones", claves: "cotizacion cotizar proforma presupuesto cliente precio oferta",
    texto: `En **Cotizaciones**:
1. Toca **Nueva cotización**, elige el cliente, la validez y los productos.
2. Guárdala e imprímela o envíala en PDF.
3. Cuando el cliente acepte, toca **Facturar**: se convierte en venta sin volver a escribir nada.
- El panel principal te avisa de las cotizaciones que están por vencer.` },
  { id: "clientes", titulo: "Registrar clientes", ruta: "/clientes", claves: "cliente clientes registrar ruc dni nuevo cliente mayorista lista de precios",
    texto: `En **Clientes** toca **Nuevo**:
1. Escribe el RUC o DNI y toca **Autocompletar desde SUNAT / RENIEC** para llenar nombre y dirección.
2. Completa teléfono y correo (sirven para enviarle comprobantes y recordatorios por WhatsApp).
3. En **Lista de precios** elige **Mayorista** si le vendes al por mayor.` },
  { id: "cobrar", titulo: "Cobrar a clientes y pagar a proveedores", ruta: "/cuentas", claves: "cobrar cobro deuda debe paga moroso credito pagar proveedor saldo vencido cuentas por cobrar por pagar recordatorio whatsapp",
    texto: `En **Cobrar y pagar** ves quién te debe y a quién le debes:
1. En la pestaña de **cobrar** toca **Cobrar** en la venta, escribe el monto (puede ser parcial) y el método.
2. Con el ícono de WhatsApp le mandas al cliente un **recordatorio de pago** ya redactado.
3. En la pestaña de **pagar** toca **Pagar** en la compra del proveedor.
- Si la compra tiene detracción, el sistema te propone pagar primero la detracción al Banco de la Nación.
- Si tu empresa es agente de retención, te propone retener el 3 %.` },

  // ---------------- Compras / almacén ----------------
  { id: "compra", titulo: "Registrar una compra con la factura en PDF o foto", ruta: "/compras", claves: "compra comprar factura proveedor pdf foto leer subir registrar compra ocr igv detraccion",
    texto: `En **Compras** el sistema lee la factura por ti:
1. Toca **Nueva compra** y luego **Subir facturas** (o **Tomar foto** en el celular). Puedes subir varios PDF a la vez.
2. El lector llena proveedor, número, fecha, productos, IGV, total y detracción. Revisa con el PDF que se muestra al costado.
3. En cada línea elige a qué producto corresponde, si es **producto nuevo** o si es **gasto** (servicio).
4. Revisa la **categoría** sugerida, las **guías** y, si hubo pedido, la **orden de compra**: verás si lo facturado coincide con lo pedido.
5. Toca **Registrar**. El stock sube y queda la deuda o el pago. El PDF original queda guardado (botón 📄).` },
  { id: "orden", titulo: "Órdenes de compra (pedidos a proveedores)", ruta: "/ordenes", claves: "orden de compra pedido proveedor aprobar recibir mercaderia pedir",
    texto: `En **Órdenes de compra**:
1. Toca **Nuevo pedido**, elige el proveedor y los productos (el botón "Cargar productos con stock bajo" los propone solo).
2. El administrador o encargado la **aprueba** (✔).
3. Cuando llegue la mercadería toca **Recibir**: se abre Compras con el pedido cargado; sube la factura y registra.
- El panel te avisa de pedidos por aprobar y entregas atrasadas.` },
  { id: "productos", titulo: "Productos, precios y stock", ruta: "/productos", claves: "producto productos precio stock minimo codigo de barras mayorista agregar producto inventario ajustar",
    texto: `En **Productos** registras lo que vendes:
1. Toca **Nuevo** y llena código, nombre, categoría, unidad, precio de compra y de venta.
2. Opcional: **precio por mayor** y desde cuántas unidades aplica, **código de barras** (para escanear) y **controlar lotes** si tiene vencimiento.
3. Define el **stock mínimo**: el sistema te avisa cuando quede poco.
- Para corregir el stock por un conteo físico usa **Ajustar stock**; queda registrado en el Kardex.` },
  { id: "kardex", titulo: "Ver el Kardex (movimientos de un producto)", ruta: "/kardex", claves: "kardex movimientos entradas salidas historial producto inventario valorizado",
    texto: `El **Kardex** muestra cada entrada y salida de un producto: compras, ventas, devoluciones, ajustes y traslados, con el stock que quedó después de cada movimiento. Filtra por producto y fechas, y expórtalo a Excel.` },
  { id: "almacenes", titulo: "Almacenes y traslados", ruta: "/almacenes", claves: "almacen almacenes tienda traslado trasladar mover mercaderia sucursal",
    texto: `En **Almacenes**:
1. Crea tus locales con **+ Almacén** (por ejemplo "Tienda Mala").
2. Para mover mercadería toca **Nuevo traslado**, elige desde y hacia, agrega productos y cantidades.
- La tabla muestra el stock de cada producto por almacén. El total no cambia: solo se mueve de un lugar a otro.` },
  { id: "lotes", titulo: "Lotes y fechas de vencimiento", ruta: "/lotes", claves: "lote lotes vencimiento vence vencido caducidad fefo merma",
    texto: `Para productos que vencen:
1. En **Productos** activa **Controlar lotes y vencimiento**.
2. Al registrar la compra, escribe el lote y la fecha de vencimiento en cada línea.
3. Al vender, el sistema descuenta primero el lote que vence antes.
4. En **Lotes y vencimientos** ves lo que vence en 30 días y lo vencido; con el botón 🚫 lo retiras del stock como merma.` },
  { id: "proveedores", titulo: "Registrar proveedores", ruta: "/proveedores", claves: "proveedor proveedores registrar ruc cuenta detraccion banco de la nacion buen contribuyente",
    texto: `En **Proveedores** toca **Nuevo**, escribe el RUC y usa **Autocompletar desde SUNAT**. Agrega su cuenta de detracciones del Banco de la Nación si le haces depósitos. Al leer una factura nueva, el proveedor se crea solo.` },

  // ---------------- Finanzas ----------------
  { id: "finanzas", titulo: "Flujo de caja (ingresos y egresos)", ruta: "/finanzas", claves: "flujo de caja ingresos egresos dinero movimiento gasto ingreso efectivo",
    texto: `El **Flujo de caja** junta todo el dinero que entra y sale. Las ventas, cobros, compras, pagos y planillas se registran solos. Para otros movimientos (alquiler, luz, préstamos) toca **Registrar movimiento**, elige ingreso o egreso, la categoría y el monto.` },
  { id: "bancos", titulo: "Bancos y conciliación", ruta: "/bancos", claves: "banco bancos conciliar conciliacion estado de cuenta extracto bcp bbva interbank saldo",
    texto: `En **Bancos**:
1. Registra tus cuentas con **+ Cuenta bancaria** (banco, número y saldo inicial).
2. Descarga el estado de cuenta de tu banca por internet (Excel o CSV) y súbelo con **Importar estado de cuenta**.
3. Toca **Conciliar automáticamente**: cruza cada movimiento del banco con los cobros y pagos del sistema.
4. Lo que quede sin cruzar: **Vincular** a mano o **Registrar** (comisiones, ITF…).` },
  { id: "detracciones", titulo: "Detracciones (SPOT)", ruta: "/detracciones", claves: "detraccion detracciones spot banco de la nacion constancia deposito depositar pagar pago",
    texto: `En **Detracciones** ves lo pendiente de depositar al Banco de la Nación:
1. Toca el ícono de pago en la factura para registrar el depósito y escribe el **número de constancia**.
2. Con **Reporte del mes** descargas el resumen en Excel para tu contador.` },
  { id: "presupuestos", titulo: "Presupuestos", ruta: "/presupuestos", claves: "presupuesto presupuestos meta ventas gasto planificado excedido",
    texto: `En **Presupuestos** escribes cuánto planeas gastar en cada categoría y tu meta de ventas del mes, y toca **Guardar**. Las barras muestran cuánto se ejecutó: verde bien, amarillo cerca del límite, rojo excedido. **Copiar mes anterior** te ahorra volver a escribirlo.` },
  { id: "activos", titulo: "Activos fijos y depreciación", ruta: "/activos", claves: "activo activos fijos depreciacion laptop vehiculo maquinaria muebles",
    texto: `En **Activos fijos** registras computadoras, vehículos, maquinaria y muebles con su costo y fecha. La tasa de depreciación se propone según SUNAT. Cada mes la depreciación pasa sola al libro diario. Toca un activo para ver su cuadro de depreciación.` },
  { id: "contabilidad", titulo: "Contabilidad, PLE e IGV", ruta: "/contabilidad", claves: "contabilidad ple sunat registro de ventas registro de compras libro diario igv balance retenciones percepciones txt",
    texto: `En **Contabilidad** eliges el mes y tienes:
- **Registro de Ventas 14.1** y **Registro de Compras 8.1**: botón para descargar el TXT del PLE.
- **Libro diario** armado solo con los asientos del mes, y **Balance de comprobación**.
- **Retenciones y percepciones** del mes.
- Arriba ves el **IGV por pagar** referencial.
Valida siempre los TXT con el programa PLE o el SIRE antes de presentarlos.` },
  { id: "reportes", titulo: "Reportes", ruta: "/reportes", claves: "reporte reportes ventas por producto utilidad ganancia margen mas vendidos",
    texto: `En **Reportes** ves ventas por producto, cliente y periodo, con la utilidad y el margen. Puedes exportar cada tabla a Excel.` },
  { id: "gastos", titulo: "Rendir un gasto (boleta para reembolso)", ruta: "/gastos", claves: "gasto gastos reembolso devolver dinero boleta taxi movilidad viatico rendir foto",
    texto: `Si gastaste de tu dinero en algo de la empresa:
1. Ve a **Gastos** y toca **Tomar foto** a la boleta o ticket.
2. El lector llena comercio, RUC, número, fecha y monto. Escribe **en qué se gastó**.
3. Toca **Enviar para reembolso**.
4. El administrador o el contador lo **aprueba** y te **devuelve el dinero** (Yape, efectivo…). Ves el estado en la misma pantalla.
- Si lo rechazan, verás el motivo (por ejemplo "la foto no se lee").` },

  // ---------------- Personal ----------------
  { id: "portal", titulo: "Mi portal: asistencia, boletas y vacaciones", ruta: "/mi-portal", claves: "mi portal marcar asistencia entrada salida mis boletas boleta de pago vacaciones solicitar",
    texto: `En **Mi portal** cada trabajador:
1. **Marca su entrada y salida** con un botón (después de las 08:10 cuenta como tardanza).
2. Ve y descarga sus **boletas de pago**.
3. **Solicita vacaciones** y ve si se aprobaron, y cuántos días le quedan.
- Para usarlo, el administrador debe escribir tu correo en tu ficha de **Empleados**.` },
  { id: "planillas", titulo: "Planillas, gratificación y CTS", ruta: "/planillas", claves: "planilla planillas sueldo pago trabajadores gratificacion cts boleta de pago afp onp essalud",
    texto: `En **Planillas**:
1. Elige el periodo y el tipo (**Mensual**, **Gratificación** o **CTS**) y toca **Generar**. Se calculan AFP/ONP, EsSalud y el neto de cada trabajador.
2. Revisa y toca **Marcar como pagada**: el pago entra al flujo de caja.
3. Con el ícono de documento ves e imprimes la **boleta de pago** de cada trabajador.` },
  { id: "rrhh", titulo: "Recursos humanos (RR.HH.)", ruta: "/rrhh", claves: "recursos humanos rrhh personal panel rrhh contratos por vencer cumpleanos legajo",
    texto: `Todo lo del personal está en el grupo **Recursos humanos** del menú:
- **Panel de RR.HH.**: trabajadores activos, costo de planilla, asistencia de hoy, contratos por vencer, cumpleaños y solicitudes por aprobar.
- **Empleados y legajo** · **Asistencia** · **Vacaciones y permisos** · **Adelantos y préstamos** · **Planillas y boletas** · **Liquidaciones**.
Lo usan el Administrador y el Contador; cada trabajador ve lo suyo en **Mi portal**.` },
  { id: "empleados", titulo: "Registrar trabajadores (legajo)", ruta: "/empleados", claves: "empleado empleados trabajador contratar ficha legajo sueldo afp onp cuspp asignacion familiar contrato plazo fijo cuenta sueldo banco emergencia",
    texto: `En **Empleados y legajo** toca **Nuevo empleado**. El formulario va por secciones: datos personales, datos laborales (cargo, área, **tipo de contrato** y fin si es a plazo fijo), remuneración y pensión (ONP/AFP, CUSPP), **cuenta sueldo** y **contacto de emergencia**.
Escribe el **correo con el que entra al ERP** para que use Mi portal. Con el ícono de credencial imprimes la **ficha del trabajador** para firmar.` },
  { id: "asistencia", titulo: "Asistencia y tardanzas", ruta: "/asistencia", claves: "asistencia tardanza tardanzas falta faltas marcar entrada salida",
    texto: `En **Asistencia** marca entrada y salida de cada trabajador o indica falta, permiso o vacaciones. Pasada la tolerancia cuenta como tardanza. A la derecha está el resumen del mes, exportable a Excel. Cada trabajador también puede marcar desde **Mi portal**.` },
  { id: "vacaciones", titulo: "Vacaciones, permisos y descansos médicos", ruta: "/vacaciones", claves: "vacaciones permiso permisos descanso medico licencia aprobar solicitud saldo",
    texto: `En **Vacaciones y permisos** ves el saldo de vacaciones de cada uno (30 días por año completo) y apruebas o rechazas solicitudes. Con **Registrar** eliges el tipo: vacaciones, permiso, descanso médico o licencia. Solo las vacaciones descuentan del saldo.` },
  { id: "adelantos", titulo: "Adelantos de sueldo y préstamos", ruta: "/adelantos", claves: "adelanto adelantos prestamo prestamos cuota cuotas descuento planilla",
    texto: `El trabajador lo pide desde **Mi portal** (o RR.HH. lo registra en **Adelantos y préstamos**).
1. Toca ✓ para **aprobar**: eliges cómo se entrega y sale de caja.
2. La cuota se **descuenta sola** en la planilla mensual y aparece en la boleta como "Adelantos / préstamos".
3. Si el trabajador cesa, el saldo se descuenta de su **liquidación**. Con el ojo imprimes la constancia para firmar.` },
  { id: "personal", titulo: "Liquidación de beneficios sociales", ruta: "/liquidaciones", claves: "liquidacion liquidaciones cese renuncia despido beneficios sociales cts trunca",
    texto: `En **Liquidaciones** elige trabajador, fecha de cese y motivo; calcula CTS, gratificación y vacaciones truncas y descuenta adelantos pendientes. Imprímela y toca **Registrar cese y pago**.` },

  // ---------------- Sistema ----------------
  { id: "usuarios", titulo: "Usuarios, roles y nombres", ruta: "/usuarios", claves: "usuario usuarios rol roles permiso acceso nuevo usuario registrar trabajador aprobar nombre",
    texto: `Para sumar a alguien:
1. Pídele que se registre en la pantalla de inicio con su correo.
2. Aparecerá en **Usuarios y roles** como **Pendiente**.
3. Toca **Aprobar**, escribe su nombre y elige su rol: Gerente, Vendedor, Cajero, Almacén, Compras, Contador, Tesorería, RR.HH. o Administrador. En **Usuarios y roles** está la matriz de permisos con lo que ve cada rol (total o solo consulta).
- Cada rol ve solo los módulos que le corresponden.` },
  { id: "configuracion", titulo: "Configuración, SUNAT y copias de seguridad", ruta: "/configuracion", claves: "configuracion empresa datos ruc series sunat facturacion electronica nubefact token copia de seguridad backup restaurar datos de prueba",
    texto: `En **Configuración** (solo administrador):
- Datos de la empresa y series de facturas/boletas.
- **Integraciones con SUNAT**: token para consultar RUC/DNI y la facturación electrónica con Nubefact.
- **Copia de seguridad**: descarga todo en un archivo; recomendado cada semana.
- **Datos de prueba**: carga una empresa de ejemplo para practicar y bórrala cuando quieras.` },
  { id: "historial", titulo: "Historial de cambios", ruta: "/auditoria", claves: "historial auditoria quien cambio modifico borro elimino registro",
    texto: `El **Historial de cambios** (solo administrador) muestra quién creó, editó o eliminó cada registro y cuándo. Filtra por usuario o módulo.` },
  { id: "instalar", titulo: "Instalar la app en el celular", claves: "instalar app celular telefono icono pantalla de inicio android iphone sin internet",
    texto: `Abre el ERP en Chrome (Android) o Safari (iPhone):
- Android: menú ⋮ → **Instalar aplicación** o **Agregar a pantalla principal**.
- iPhone: botón **Compartir** → **Agregar a inicio**.
Queda un ícono como cualquier app. Necesitas internet, salvo el Punto de venta que guarda las ventas sin conexión.` },
  { id: "exportar", titulo: "Exportar a Excel o imprimir en PDF", claves: "excel exportar descargar imprimir pdf reporte tabla",
    texto: `- Casi todas las tablas tienen el botón **Exportar**: descarga un Excel (.xlsx).
- Los documentos (comprobantes, boletas de pago, órdenes, cotizaciones, liquidaciones) tienen dos botones: **Imprimir** abre la impresora y **Descargar PDF** baja el archivo directo a tu equipo o celular.` },
];

/** Qué hace cada rol, paso a paso. */
const GUIA_ROL: Record<Exclude<Rol, "Pendiente">, string> = {
  Administrador: `Como **Administrador** ves todo el sistema. Tu día a día:
1. **Panel principal**: revisa "Requiere tu atención" (cobros vencidos, detracciones, stock bajo, gastos por aprobar…).
2. **Usuarios y roles**: aprueba a las personas nuevas y asígnales su rol.
3. **Gastos** y **Recursos humanos**: aprueba lo que piden tus trabajadores.
4. **Configuración**: datos de la empresa, SUNAT y copia de seguridad semanal.
5. **Historial de cambios**: controla quién modificó qué.`,
  Vendedor: `Como **Vendedor** tu trabajo es vender y cobrar. Usarás:
1. **Punto de venta**: abre caja al iniciar tu turno, vende y cobra en mostrador, cierra caja al final.
2. **Ventas**: boletas y facturas con más detalle, ventas al crédito y devoluciones (nota de crédito).
3. **Cotizaciones**: proformas para clientes; cuando aceptan, se facturan con un toque.
4. **Clientes**: registra clientes con su RUC o DNI.
5. **Cobrar y pagar**: cobra ventas al crédito y manda recordatorios por WhatsApp.
6. **Productos** y **Kardex**: consulta precios y stock.
7. **Mi portal** y **Gastos**: marca tu asistencia, ve tus boletas y rinde tus gastos.`,
  "Almacén": `Como encargado de **Almacén** controlas la mercadería. Usarás:
1. **Órdenes de compra**: pide a los proveedores y recibe la mercadería.
2. **Compras**: sube la factura en PDF o foto; el sistema la lee y suma el stock.
3. **Productos**: precios, stock mínimo, código de barras y control de lotes.
4. **Almacenes**: stock por local y traslados entre almacenes o tiendas.
5. **Lotes y vencimientos**: lo que vence pronto y retiro de vencidos.
6. **Kardex**: historial de entradas y salidas de cada producto.
7. **Proveedores**, **Mi portal** y **Gastos**.`,
  Contador: `Como **Contador** llevas las cuentas de la empresa. Usarás:
1. **Contabilidad**: PLE de ventas (14.1) y compras (8.1), libro diario, balance, retenciones y percepciones.
2. **Flujo de caja**, **Bancos** (conciliación) y **Cobrar y pagar**.
3. **Detracciones**: depósitos y constancias.
4. **Compras** y **Ventas**: revisión de comprobantes.
5. **Presupuestos**, **Activos fijos** y **Reportes**.
6. **Empleados** y **Planillas**: consulta para el registro contable (la planilla la calcula RR.HH.).
7. **Gastos**: aprueba y reembolsa lo que rinden los trabajadores.
Ventas, compras, empleados y planillas los ves en **solo consulta**.`,
  Gerente: `Como **Gerente** supervisas toda la empresa (todo menos usuarios y configuración). Tu día a día:
1. **Panel principal**: ventas, utilidad, cobros vencidos, stock bajo y alertas.
2. **Reportes**: ventas por producto, cliente y vendedor; rentabilidad.
3. **Presupuestos** y **Flujo de caja**: cómo va el mes frente a lo planeado.
4. **Gastos**, **Vacaciones y permisos** y **Adelantos**: aprueba lo que piden los trabajadores.
5. **Panel de RR.HH.**: contratos por vencer y asistencia.
6. **Historial de cambios**: quién modificó qué.`,
  Cajero: `Como **Cajero** atiendes la caja. Usarás:
1. **Punto de venta**: abre caja con el monto inicial, cobra (efectivo, tarjeta, Yape/Plin) y emite boleta o factura.
2. Al terminar el turno, **cierra caja**: cuenta el efectivo y el sistema te dice si cuadra, sobra o falta.
3. **Clientes**: registra al cliente con su DNI o RUC si pide factura.
4. **Ventas** y **Productos**: solo consulta (reimprimir un comprobante, ver precio o stock).
5. **Mi portal** y **Gastos**.
Las anulaciones y devoluciones las hace un vendedor o el administrador.`,
  Compras: `Como encargado de **Compras** abasteces a la empresa. Usarás:
1. **Lotes** y **Productos** (consulta): qué falta o está por vencer.
2. **Órdenes de compra**: pide a los proveedores y envíales la orden.
3. **Compras**: registra la factura del proveedor (PDF o foto) con retenciones, percepciones y detracciones.
4. **Proveedores**: datos, RUC y condiciones.
5. **Cobrar y pagar**: programa y registra los pagos a proveedores.
6. **Presupuestos** (consulta) y **Reportes**.`,
  "Tesorería": `Como **Tesorería** manejas el dinero de la empresa. Usarás:
1. **Flujo de caja**: ingresos y egresos del día.
2. **Bancos**: cuentas, movimientos y conciliación con el extracto.
3. **Cobrar y pagar**: cobranzas a clientes (con recordatorio por WhatsApp) y pagos a proveedores.
4. **Detracciones**: depósitos en el Banco de la Nación.
5. **Gastos**: aprueba y reembolsa lo que rinden los trabajadores.
6. **Ventas**, **Compras** y **Presupuestos**: solo consulta.`,
  "RR.HH.": `Como **RR.HH.** gestionas al personal. Usarás:
1. **Panel de RR.HH.**: asistencia de hoy, contratos por vencer, cumpleaños y solicitudes.
2. **Empleados y legajo**: altas, contrato, cuenta sueldo y ficha del trabajador.
3. **Asistencia**: entradas, salidas, tardanzas y faltas.
4. **Vacaciones y permisos** y **Adelantos y préstamos**: aprueba solicitudes.
5. **Planillas y boletas**: sueldos, gratificaciones y CTS.
6. **Liquidaciones**: beneficios sociales al cese.`,
};

const normalizar = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9ñ ]/g, " ");
const VACIAS = new Set("el la los las un una de del y o a en que como para por mi me mis se lo le su sus es hago hacer puedo quiero necesito donde cual cuales esta este con al sobre tengo hay debo".split(" "));
const raiz = (w: string) => (w.length > 5 ? w.slice(0, 5) : w); // registro/registrar, imprimo/imprimir → misma raíz

export type Respuesta = { texto: string; rutas: string[]; sugerencias: string[] };

/** Responde una pregunta con la base de conocimiento, teniendo en cuenta el rol de quien pregunta. */
export function responder(pregunta: string, rol: Rol): Respuesta {
  const q = normalizar(pregunta);
  const palabras = q.split(/\s+/).filter((w) => w.length > 2 && !VACIAS.has(w));
  const misRutas = rol === "Administrador" ? Object.keys(NOMBRES) : PERMISOS[rol] ?? [];

  // 1. ¿Pregunta por un rol o por "mis módulos"?
  const roles: [Exclude<Rol, "Pendiente">, RegExp][] = [["Vendedor", /vendedor|vendedora|ventas? \(rol\)/], ["Almacén", /\balmacen\b|almacenero|almacenera|logistica/], ["Contador", /contador|contadora|contable/], ["Gerente", /gerente|gerencia/], ["Cajero", /cajero|cajera/], ["Compras", /comprador|compradora|rol de compras|encargado de compras/], ["Tesorería", /tesorer/], ["RR.HH.", /\brrhh\b|recursos humanos \(rol\)|rol de rrhh|encargado de rrhh/], ["Administrador", /administrador|admin\b|dueno/]];
  const preguntaRol = roles.find(([, re]) => re.test(q) && /rol|modulo|uso|usar|hace|funcion|trabajo|tarea|ve |acceso|que hace|como es/.test(q + " "));
  const sobreMi = /(mis modulos|que modulos|que puedo|que hago|como empiezo|por donde empiezo|mi rol|que me toca|mi trabajo|como funciona el erp|como funciona el sistema|ayuda)/.test(q);
  // 2. Buscar el tema que más coincide
  const puntaje = (t: Tema) => {
    const claves = normalizar(`${t.titulo} ${t.claves}`).split(/\s+/);
    const raices = new Set(claves.map(raiz));
    let p = 0;
    for (const w of palabras) {
      if (claves.includes(w)) p += 3; else if (raices.has(raiz(w))) p += 2; else if (claves.some((c) => c.length > 4 && (c.startsWith(w) || w.startsWith(c)))) p += 1;
    }
    if (t.ruta && misRutas.includes(t.ruta)) p += 0.5; // preferir lo que el usuario puede usar
    return p;
  };
  const orden = TEMAS.map((t) => ({ t, p: puntaje(t) })).filter((x) => x.p >= 2).sort((a, b) => b.p - a.p);
  if (preguntaRol || (sobreMi && rol !== "Pendiente" && (orden[0]?.p ?? 0) < 3)) { // "¿qué hago?" solo, sin otro tema claro
    const r = (preguntaRol?.[0] ?? rol) as Exclude<Rol, "Pendiente">;
    const comunes = ["/", "/mi-portal", "/gastos"];
    const rutas = r === "Administrador" ? ["/", "/usuarios", "/configuracion"] : (PERMISOS[r] ?? []).filter((x) => !comunes.includes(x)).slice(0, 5);
    return { texto: GUIA_ROL[r], rutas: rutas.filter((x) => misRutas.includes(x)), sugerencias: sugerenciasPara(r).filter((x) => !/módulos|hace el/.test(x)).slice(0, 3) };
  }

  if (!orden.length) {
    return {
      texto: `No encontré una respuesta exacta para eso. Prueba con otras palabras, por ejemplo **"cómo registro una venta"**, **"cómo rindo un gasto"** o **"qué módulos usa el vendedor"**.\n\nTambién puedes tocar una de las sugerencias de abajo.`,
      rutas: [], sugerencias: sugerenciasPara(rol).slice(0, 4),
    };
  }
  const [mejor, ...otros] = orden;
  let texto = mejor.t.texto;
  if (mejor.t.ruta && !misRutas.includes(mejor.t.ruta)) texto += `\n\n⚠️ Con tu rol (**${rol}**) no tienes acceso a **${NOMBRES[mejor.t.ruta]}**. Pídeselo al administrador o a quien tenga ese rol.`;
  return {
    texto,
    rutas: mejor.t.ruta && misRutas.includes(mejor.t.ruta) ? [mejor.t.ruta] : [],
    sugerencias: otros.slice(0, 3).map((o) => o.t.titulo),
  };
}

/** Preguntas sugeridas según el rol. */
export function sugerenciasPara(rol: Rol): string[] {
  const base: Record<string, string[]> = {
    Vendedor: ["¿Qué módulos uso como vendedor?", "Vender en el Punto de venta (caja)", "Devolución o nota de crédito", "Rendir un gasto (boleta para reembolso)", "Cobrar a clientes y pagar a proveedores"],
    "Almacén": ["¿Qué módulos uso como almacén?", "Registrar una compra con la factura en PDF o foto", "Órdenes de compra (pedidos a proveedores)", "Lotes y fechas de vencimiento", "Almacenes y traslados"],
    Contador: ["¿Qué módulos uso como contador?", "Contabilidad, PLE e IGV", "Bancos y conciliación", "Planillas, gratificación y CTS", "Detracciones (SPOT)"],
    Administrador: ["¿Qué hace el administrador?", "¿Qué módulos usa el cajero?", "Usuarios, roles y nombres", "Configuración, SUNAT y copias de seguridad", "Rendir un gasto (boleta para reembolso)"],
    Gerente: ["¿Qué módulos uso como gerente?", "Reportes", "Presupuestos", "Rendir un gasto (boleta para reembolso)", "Recursos humanos (RR.HH.)"],
    Cajero: ["¿Qué módulos uso como cajero?", "Vender en el Punto de venta (caja)", "Rendir un gasto (boleta para reembolso)"],
    Compras: ["¿Qué módulos uso como comprador?", "Órdenes de compra (pedidos a proveedores)", "Registrar una compra con la factura en PDF o foto", "Cobrar a clientes y pagar a proveedores"],
    "Tesorería": ["¿Qué módulos uso como tesorero?", "Bancos y conciliación", "Cobrar a clientes y pagar a proveedores", "Detracciones (SPOT)"],
    "RR.HH.": ["¿Qué módulos uso como RR.HH.?", "Registrar trabajadores (legajo)", "Adelantos de sueldo y préstamos", "Vacaciones, permisos y descansos médicos"],
    Pendiente: ["Usuarios, roles y nombres"],
  };
  return base[rol] ?? base.Vendedor;
}
