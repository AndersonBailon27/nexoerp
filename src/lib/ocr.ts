/**
 * Lectura automática de facturas de proveedores, gratis y en el navegador.
 * - PDF con texto (factura electrónica): se lee el texto con pdf.js, respetando filas y columnas.
 * - Imagen o PDF escaneado: se reconoce el texto con Tesseract.js (español).
 * Se extraen: RUC y razón social del emisor, serie-número, fechas, moneda, forma de pago,
 * productos (cantidad, descripción, precio, importe), subtotal, IGV, total y DETRACCIÓN.
 */

export interface ItemLeido { cantidad: number; unidad: string; descripcion: string; precio: number; importe: number }

export interface Detraccion {
  porcentaje: number | null;
  monto: number | null;
  cuenta: string | null; // cuenta del proveedor en el Banco de la Nación
  codigo: string | null; // código del bien o servicio (SPOT)
}

export interface DatosFactura {
  ruc: string | null;
  razonSocial: string | null;
  numero: string | null;
  fecha: string | null; // YYYY-MM-DD
  vencimiento: string | null;
  moneda: "PEN" | "USD";
  formaPago: "CONTADO" | "CREDITO" | null;
  items: ItemLeido[];
  subtotal: number | null;
  igv: number | null;
  total: number | null;
  detraccion: Detraccion | null;
  netoPagar: number | null;
  texto: string;
  metodo: "pdf-texto" | "ocr";
  paginas: string[]; // imágenes (data URL) de cada página para mostrar al costado
  url: string; // enlace temporal al archivo original (para verlo con el visor del navegador)
  esPdf: boolean;
  renderVacio: boolean; // la imagen generada salió en blanco
}

type Progreso = (msg: string, pct: number) => void;

/* ------------------------------------------------------------------ */
/*  Lectura del archivo                                                */
/* ------------------------------------------------------------------ */

async function cargarPdfjs() {
  const pdfjs = await import("pdfjs-dist");
  // El lector de PDF corre en la misma página (sin Web Worker aparte): así funciona en cualquier
  // hosting o vista previa, incluso donde los workers están bloqueados.
  const g = globalThis as unknown as { pdfjsWorker?: unknown };
  if (!g.pdfjsWorker) g.pdfjsWorker = await import("pdfjs-dist/build/pdf.worker.min.mjs");
  return pdfjs;
}

type TextItem = { str: string; transform: number[]; width: number; height: number };

/** Une los fragmentos de texto en líneas (por altura) y los ordena de izquierda a derecha. */
export function armarLineas(items: TextItem[]) {
  const frag = items.filter((i) => i.str.trim()).map((i) => ({ x: i.transform[4], y: i.transform[5], w: i.width, h: Math.abs(i.transform[3]) || i.height || 8, s: i.str }));
  frag.sort((a, b) => b.y - a.y || a.x - b.x);
  const lineas: { y: number; h: number; partes: typeof frag }[] = [];
  for (const f of frag) {
    const l = lineas.find((l) => Math.abs(l.y - f.y) <= Math.max(2, Math.min(l.h, f.h) * 0.45));
    if (l) l.partes.push(f); else lineas.push({ y: f.y, h: f.h, partes: [f] });
  }
  return lineas
    .sort((a, b) => b.y - a.y)
    .map((l) => {
      const p = l.partes.sort((a, b) => a.x - b.x);
      let out = "";
      p.forEach((f, i) => {
        if (i === 0) { out = f.s; return; }
        const prev = p[i - 1];
        const hueco = f.x - (prev.x + prev.w);
        out += hueco > f.h * 1.2 ? "   " + f.s : hueco > f.h * 0.15 ? " " + f.s : f.s;
      });
      return out.replace(/\s+$/, "");
    })
    .join("\n");
}

async function pdfATextoEImagenes(file: File, onProgress: Progreso) {
  onProgress("Abriendo PDF...", 5);
  const pdfjs = await cargarPdfjs();
  // Recursos para PDF "difíciles": fuentes CID (cMaps), fuentes estándar no incrustadas,
  // imágenes JPEG2000/JBIG2 (facturas escaneadas) y perfiles de color.
  const base = new URL("./pdfjs/", location.href).href;
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    cMapUrl: base + "cmaps/", cMapPacked: true, standardFontDataUrl: base + "standard_fonts/", wasmUrl: base + "wasm/", iccUrl: base + "iccs/",
    useSystemFonts: true, isEvalSupported: false,
  } as Parameters<typeof pdfjs.getDocument>[0]).promise;
  const paginas: string[] = [];
  const canvases: HTMLCanvasElement[] = [];
  const textos: string[] = [];
  const vacias: boolean[] = [];
  const n = Math.min(doc.numPages, 10);
  for (let i = 1; i <= n; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    textos.push(armarLineas(content.items as TextItem[]));
    const viewport = page.getViewport({ scale: 2.5 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width; canvas.height = viewport.height;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await page.render({ canvasContext: canvas.getContext("2d")!, canvas, viewport } as any).promise;
    paginas.push(canvas.toDataURL("image/jpeg", 0.85));
    vacias.push(estaEnBlanco(canvas));
    canvases.push(canvas);
    onProgress(`Abriendo página ${i} de ${n}...`, 5 + Math.round((i / n) * 20));
  }
  return { textos, paginas, canvases, vacias };
}

/** ¿La página dibujada quedó toda blanca? (imágenes que el navegador no pudo decodificar) */
function estaEnBlanco(c: HTMLCanvasElement) {
  const m = document.createElement("canvas");
  m.width = 60; m.height = 80;
  const ctx = m.getContext("2d")!;
  ctx.drawImage(c, 0, 0, 60, 80);
  const d = ctx.getImageData(0, 0, 60, 80).data;
  let oscuros = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 600) oscuros++;
  return oscuros < 15;
}

async function ocr(imgs: (File | HTMLCanvasElement)[], onProgress: Progreso): Promise<string[]> {
  onProgress("Cargando motor OCR (la primera vez tarda un poco)...", 25);
  const { createWorker } = await import("tesseract.js");
  let actual = 0;
  // Motor OCR e idioma español servidos desde el propio sitio: funciona sin internet (después de la primera carga)
  const base = new URL("./tesseract/", location.href).href;
  const worker = await createWorker("spa", 1, {
    workerPath: base + "worker.min.js", corePath: base, langPath: base + "lang", gzip: true, workerBlobURL: false,
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") onProgress(`Reconociendo texto${imgs.length > 1 ? ` (página ${actual + 1})` : ""}...`, 30 + Math.round(((actual + m.progress) / imgs.length) * 65));
    },
  });
  try {
    // PSM 6 = bloque de texto uniforme: conserva mejor las filas de las tablas
    await worker.setParameters({ tessedit_pageseg_mode: "6" as never, preserve_interword_spaces: "1" });
    const textos: string[] = [];
    for (actual = 0; actual < imgs.length; actual++) textos.push((await worker.recognize(imgs[actual])).data.text);
    return textos;
  } finally {
    await worker.terminate();
  }
}

/* ------------------------------------------------------------------ */
/*  Interpretación del texto                                           */
/* ------------------------------------------------------------------ */

/** "1,234.56" → 1234.56 · "1.234,56" → 1234.56 · "S/ 395.00" → 395 */
export function num(s: string): number {
  let t = s.replace(/[^\d.,-]/g, "");
  if (/,\d{2}$/.test(t) && /\./.test(t)) t = t.replace(/\./g, "").replace(",", ".");
  else if (/,\d{2}$/.test(t)) t = t.replace(",", ".");
  else t = t.replace(/,/g, "");
  return Number(t);
}
const MONTO = String.raw`(-?\d{1,3}(?:,\d{3})+(?:\.\d{2,})|-?\d+[.,]\d{2,})`;
const re = (s: string, f = "i") => new RegExp(s, f);

/** Busca un monto después de una etiqueta (misma línea o la siguiente). Devuelve el último monto de la línea. */
function montoTras(lineas: string[], etiqueta: RegExp, excluir?: RegExp): number | null {
  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i];
    if (!etiqueta.test(l) || (excluir && excluir.test(l))) continue;
    const tras = l.slice(l.search(etiqueta));
    let m = [...tras.matchAll(re(MONTO, "g"))].map((x) => num(x[1])).filter((n) => !isNaN(n));
    if (!m.length && lineas[i + 1] && !/[a-z]{4,}/i.test(lineas[i + 1].replace(/S\/|US\$|soles|PEN|USD/gi, "")))
      m = [...lineas[i + 1].matchAll(re(MONTO, "g"))].map((x) => num(x[1])).filter((n) => !isNaN(n));
    if (m.length) return m[m.length - 1];
  }
  return null;
}

const UNIDADES = String.raw`NIU|UND|UNID(?:AD)?(?:ES)?|ZZ|KGM|KG|KILOS?|LTR|LT|LITROS?|GLL|GLN|MTR|MT|CJ|CAJAS?|BX|BOL(?:SAS?)?|BG|PAQ(?:UETES?)?|PK|DOC(?:ENA)?|DZN|SAC(?:OS?)?|BLL|BOT(?:ELLAS?)?|LAT(?:AS?)?|TNE|SET|PAR|ROL(?:LOS?)?|FARDO|PZA|PIEZAS?|SERVICIO|SERV`;
const NUM = String.raw`\d+(?:[.,]\d+)?`;

/** Detecta filas de detalle: cantidad, (unidad), (código), descripción, precio(s) e importe. */
export function extraerItems(lineas: string[]): (ItemLeido & { alt?: number })[] {
  const items: (ItemLeido & { alt?: number })[] = [];
  const ini = lineas.findIndex((l) => /cant(idad)?\.?/i.test(l) && /(descrip|detalle|producto|art[ií]culo)/i.test(l));
  const finRel = lineas.slice(ini + 1).findIndex((l) => /(sub\s*total|op(\.|eraci[oó]n)?(es)?\s*gravada|^\s*gravad[ao]|valor\s+(de\s+)?venta|total\s+valor|importe\s+total|^\s*son\s*:|total\s+op|importe\s+en\s+letras)/i.test(l));
  const zona = lineas.slice(ini + 1, finRel >= 0 ? ini + 1 + finRel : lineas.length);
  const COD = String.raw`(?:[A-Z]{1,6}-?\d[A-Z0-9-]*|\d{5,14})`;
  const filaA = re(String.raw`^(?:\d{1,3}\s+(?=${NUM}\s))?(${NUM})\s+(?:(${UNIDADES})\b\.?\s+)?(?:${COD}\s+)?(.+?)((?:\s+${MONTO}){1,4})\s*$`, "i");
  const filaB = re(String.raw`^(?:${COD}\s+)?(.+?)\s+(${NUM})\s+(?:(${UNIDADES})\b\.?\s+)?((?:${MONTO}\s*){1,4})$`, "i");
  const montosDe = (s: string) => [...s.matchAll(re(MONTO, "g"))].map((x) => num(x[1]));

  for (let i = 0; i < zona.length; i++) {
    const l = zona[i].trim().replace(/(S\/|US\$|\$)\s*/g, "");
    let cantidad: number, unidad = "", descripcion: string, numeros: number[];
    let m = l.match(filaA);
    if (m && /[a-záéíóúñ]{2,}/i.test(m[3])) {
      cantidad = num(m[1]); unidad = (m[2] ?? "").toUpperCase(); descripcion = m[3]; numeros = montosDe(m[4]);
    } else {
      m = l.match(filaB);
      if (!m || !/[a-záéíóúñ]{2,}/i.test(m[1])) continue;
      descripcion = m[1]; cantidad = num(m[2]); unidad = (m[3] ?? "").toUpperCase(); numeros = montosDe(m[4]);
    }
    if (!(cantidad > 0) || !numeros.length) continue;
    descripcion = descripcion.replace(/^[[\]()|{}0-9.,:;\-—_]{1,4}\s+(?=[A-Za-zÁÉÍÓÚÑáéíóúñ])/, "").replace(/\s{2,}/g, " ").trim();
    if (/^(sub)?total|^i\.?g\.?v|gravad|^descuento|^anticipo|^cuota|^monto/i.test(descripcion)) continue;
    // Columnas en cero al final (ICBPER, descuento) no son el importe
    while (numeros.length > 1 && numeros[numeros.length - 1] === 0) numeros.pop();
    if (numeros.every((n) => n === 0)) continue;

    let precio: number, alt: number | undefined;
    if (numeros.length === 1) {
      // Un solo monto: puede ser precio unitario o importe; se decide luego al cuadrar con el total
      precio = numeros[0]; alt = cantidad > 1 ? numeros[0] / cantidad : undefined;
    } else {
      const importe = numeros[numeros.length - 1];
      const cand = numeros.slice(0, -1);
      const tol = (x: number) => 0.05 + x * 0.004;
      const conIgv = cand.find((p) => Math.abs(p * cantidad - importe * 1.18) <= tol(importe * 1.18));
      const exacto = cand.find((p) => Math.abs(p * cantidad - importe) <= tol(importe));
      const mayor = exacto != null ? cand.find((p) => p > exacto * 1.15 && p < exacto * 1.21) : undefined;
      precio = conIgv ?? mayor ?? exacto ?? importe / cantidad;
    }

    // Descripción que continúa en la línea siguiente (sin montos)
    const sig = zona[i + 1]?.trim();
    if (sig && !re(MONTO).test(sig) && sig.length < 70 && /[a-z]{3,}/i.test(sig) && !/^(son|observ|nota|forma|condici|detracci|operaci|gu[ií]a|pedido|o\/c|orden|lote|placa|vend)/i.test(sig)) { descripcion += " " + sig; i++; }
    items.push({ cantidad, unidad, descripcion, precio, importe: cantidad * precio, alt });
  }
  return items;
}

/** Ajusta precios para que la suma cuadre con el total de la factura (precios con IGV). */
function cuadrar(items: (ItemLeido & { alt?: number })[], total: number | null, subtotal: number | null): ItemLeido[] {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const r4 = (n: number) => Math.round(n * 10000) / 10000;
  const suma = (arr: { cantidad: number; precio: number }[]) => arr.reduce((a, i) => a + i.cantidad * i.precio, 0);
  const cerca = (a: number, b: number | null) => b != null && Math.abs(a - b) <= 0.5 + b * 0.003;
  const variantes = [
    items.map((i) => ({ ...i })),
    items.map((i) => ({ ...i, precio: i.alt ?? i.precio })),
  ];
  for (const v of variantes) {
    const s = suma(v);
    let elegido: typeof v | null = null;
    if (cerca(s, total)) elegido = v;
    else if (cerca(s, subtotal) || cerca(s * 1.18, total)) elegido = v.map((i) => ({ ...i, precio: i.precio * 1.18 }));
    if (elegido) return elegido.map(({ alt: _a, ...i }) => ({ ...i, precio: r4(i.precio), importe: r2(i.cantidad * i.precio) }));
  }
  return items.map(({ alt: _a, ...i }) => ({ ...i, precio: r4(i.precio), importe: r2(i.cantidad * i.precio) }));
}

function fechaISO(t: string): string | null {
  let m = t.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  m = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set|sep", "oct", "nov", "dic"];
  m = t.match(/\b(\d{1,2})\s+(?:de\s+)?([a-záéíóú]+)\.?\s+(?:de\s+|del\s+)?(\d{4})\b/i);
  if (m) {
    const k = meses.findIndex((x) => re(`^(${x})`).test(m![2].toLowerCase()));
    if (k >= 0) return `${m[3]}-${String(k + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  return null;
}

export function extraer(texto: string, rucPropio?: string): Omit<DatosFactura, "texto" | "metodo" | "paginas" | "url" | "esPdf" | "renderVacio"> {
  const t = texto.replace(/[|¦]/g, " ").replace(/[ \t]+\n/g, "\n");
  const lineas = t.split("\n").map((l) => l.replace(/\s+$/, "")).filter((l) => l.trim());

  // Emisor: primer RUC que no sea el nuestro (suele estar en la cabecera)
  const rucs = [...t.matchAll(/\b(10|15|17|20)\d{9}\b/g)].map((m) => m[0]);
  const ruc = rucs.find((r) => r !== rucPropio) ?? null;

  // Razón social: línea con forma societaria en la cabecera (que no sea la del cliente)
  const societaria = /\b(S\.?\s?A\.?\s?C\.?|S\.?\s?A\.?\s?A\.?|E\.?\s?I\.?\s?R\.?\s?L\.?|S\.?\s?R\.?\s?L\.?|S\.?\s?A\.?|S\.?\s?C\.?\s?R\.?\s?L\.?)$/i;
  const nombreDe = (l: string) => l.replace(/^(raz[oó]n\s+social|denominaci[oó]n|emisor)\s*[:.]?\s*/i, "").split(/\s{3,}/)[0].trim();
  let razonSocial: string | null = null;
  for (const l of lineas.slice(0, 15)) {
    const parte = nombreDe(l);
    if (societaria.test(parte) && !/se[nñ]or|cliente|adquir/i.test(l)) { razonSocial = parte; break; }
  }
  if (!razonSocial && ruc) {
    const idx = lineas.findIndex((l) => l.includes(ruc));
    razonSocial = lineas.slice(Math.max(0, idx - 3), idx + 1).map(nombreDe).find((l) => /^[A-ZÁÉÍÓÚÑ0-9 .,&'-]{6,80}$/.test(l) && !/factura|ruc|electr/i.test(l)) ?? null;
  }

  // Serie-número: F001-123, E001-45, FF01-00001234
  const numero = t.match(/\b([FE][A-Z0-9]{3})\s*[-–—]\s*(?:N[º°o]\.?\s*)?(\d{1,8})\b/) ?? t.match(/\b([FE][A-Z0-9]{3})\s+N[º°o]\.?\s*(\d{1,8})\b/);

  // Fechas
  const lineaFecha = lineas.find((l) => /fecha\s+de\s+emisi[oó]n|f\.?\s*emisi[oó]n|fecha\s*:/i.test(l));
  const fecha = (lineaFecha && fechaISO(lineaFecha)) || fechaISO(t);
  const vencTxt = (l: string) => l.slice(l.search(/venc/i));
  const lineaVenc = lineas.find((l) => /vencimiento|venc\.|vence/i.test(l) && /\d{1,2}[/.-]\d{1,2}[/.-]\d{4}|\d{4}-\d{2}-\d{2}/.test(l));
  const vencimiento = lineaVenc ? fechaISO(vencTxt(lineaVenc)) : null;

  const lineaMoneda = t.match(/moneda[^\n]*/i)?.[0] ?? "";
  const moneda: "PEN" | "USD" = /d[oó]lar|USD|US\$/i.test(lineaMoneda) || (!lineaMoneda && /US\$/.test(t)) ? "USD" : "PEN";
  const formaPago = /forma\s+de\s+pago\s*[:.]?\s*cr[eé]dito|condici[oó]n[^\n]*cr[eé]dito|\bcuota\s*(n[º°o]\.?\s*)?0?1\b/i.test(t) ? "CREDITO"
    : /forma\s+de\s+pago\s*[:.]?\s*contado|condici[oó]n[^\n]*contado/i.test(t) ? "CONTADO" : null;

  // Totales
  // El OCR a veces lee la "I" de IGV como 1, l o |
  const igvLeido = montoTras(lineas, /(?:^|[^A-Z0-9])[I1l|]\.?\s?G\.?\s?V\.?(?![A-Z])/i, /exonerad|inafect|incluye|precios/i);
  const subtotal =
    montoTras(lineas, /op(\.|eraci[oó]n)?(es)?\s*gravada/i) ??
    montoTras(lineas, /valor\s+(de\s+)?venta/i) ??
    montoTras(lineas, /sub\s*-?\s*total/i) ??
    montoTras(lineas, /^\s*gravad[ao]\b/i);
  const candidatos = [
    montoTras(lineas, /importe\s+total/i),
    montoTras(lineas, /total\s+(a\s+pagar|venta|precio\s+de\s+venta|factura)/i),
    ...lineas.filter((l) => /\btotal\b/i.test(l) && !/sub\s*-?\s*total|total\s+(valor|descuento|anticipo|igv|op|gravad|exoner|inafect)|detracci|cantidad|items?|peso/i.test(l))
      .map((l) => montoTras([l], /\btotal\b/i)),
  ].filter((x): x is number => x != null && x > 0);
  const esperado = subtotal != null && igvLeido != null ? subtotal + igvLeido : null;
  const total =
    (esperado != null ? candidatos.find((c) => Math.abs(c - esperado) <= 0.1) : undefined) ??
    (candidatos.length ? (candidatos[0] >= Math.max(...candidatos) * 0.5 ? candidatos[0] : Math.max(...candidatos)) : null) ??
    (esperado != null ? Math.round(esperado * 100) / 100 : null);
  // Si no se leyó el IGV pero sí la gravada y el total, se calcula
  const igv = igvLeido ?? (subtotal != null && total != null && Math.abs(total - subtotal * 1.18) <= 0.1 + total * 0.002 ? Math.round((total - subtotal) * 100) / 100 : null);

  // Detracción (SPOT)
  let detraccion: Detraccion | null = null;
  if (/detracci|\bspot\b|sistema\s+de\s+pago\s+de\s+obligaciones|banco\s+de\s+la\s+naci[oó]n|cta\.?\s*(cte\.?\s*)?b\.?\s*n\.?/i.test(t)) {
    const zonaDet = lineas.filter((l) => /detracci|spot|obligaciones|banco\s+de\s+la\s+naci|bien\s+o\s+servicio|bien\s+y\s+servicio|porcentaje|cta|cuenta|medio\s+de\s+pago|c[oó]digo/i.test(l)).join("\n");
    const pct = zonaDet.match(/(\d{1,2}(?:[.,]\d+)?)\s*%/);
    const cuenta = zonaDet.match(/\b(00-?\d{3}-?\d{6}|\d{2}-\d{3}-\d{6}|00\d{9})\b/);
    const codigo = zonaDet.match(/(?:bien|servicio|c[oó]d(?:igo)?)[^\n]{0,40}?\b(0\d{2})\b/i);
    const monto = montoTras(lineas, /monto\s+(de\s+(la\s+)?)?detracci|detracci[oó]n\s*(\(|s\/|:|\d)|importe\s+(de\s+(la\s+)?)?detracci|monto\s+detra/i, /porcentaje\s*$/i);
    const porcentaje = pct ? num(pct[1]) : null;
    detraccion = {
      porcentaje,
      monto: monto ?? (porcentaje && total ? Math.round(total * porcentaje) / 100 : null),
      cuenta: cuenta ? cuenta[1] : null,
      codigo: codigo ? codigo[1] : null,
    };
    if (!detraccion.porcentaje && !detraccion.monto) detraccion = null;
  }
  const netoPagar = montoTras(lineas, /neto\s+(pendiente\s+de\s+pago|a\s+pagar)|monto\s+neto|pendiente\s+de\s+pago/i) ??
    (detraccion?.monto && total ? Math.round((total - detraccion.monto) * 100) / 100 : null);

  return {
    ruc, razonSocial, numero: numero ? `${numero[1].toUpperCase()}-${numero[2]}` : null, fecha, vencimiento, moneda, formaPago,
    items: cuadrar(extraerItems(lineas), total, subtotal), subtotal, igv, total, detraccion, netoPagar,
  };
}

/* ------------------------------------------------------------------ */

/** Si el OCR falla, se sigue mostrando la factura para llenar los datos a mano. */
async function ocrSeguro(imgs: (File | HTMLCanvasElement)[], onProgress: Progreso): Promise<string[]> {
  try { return await ocr(imgs, onProgress); }
  catch (e) { console.error("OCR", e); return imgs.map(() => ""); }
}

/* ------------------------------------------------------------------ */
/*  Varias facturas en un mismo archivo                                */
/* ------------------------------------------------------------------ */

const SERIE = /\b([FE][A-Z0-9]{3})\s*[-–—]\s*(?:N[º°o]\.?\s*)?(\d{1,8})\b/;

/**
 * Separa el texto en facturas. Una factura empieza donde aparece una serie-número nueva
 * cerca de la palabra "FACTURA". Sirve para PDF con 2 facturas en páginas distintas
 * o en la misma página (una arriba y otra abajo). Copias repetidas de la misma factura se unen.
 */
export function separarFacturas(paginas: string[]): { texto: string; paginas: number[] }[] {
  const lineas: { t: string; p: number }[] = [];
  paginas.forEach((txt, p) => txt.split("\n").forEach((t) => lineas.push({ t, p })));
  const cabeceras: { i: number; serie: string }[] = [];
  lineas.forEach((l, i) => {
    const m = l.t.match(SERIE);
    if (!m) return;
    const contexto = lineas.slice(Math.max(0, i - 5), i + 3).map((x) => x.t).join(" ");
    if (!/factura|boleta|recibo|nota\s+de/i.test(contexto)) return;
    const serie = `${m[1].toUpperCase()}-${Number(m[2])}`;
    const ultima = cabeceras[cabeceras.length - 1];
    if (!ultima || ultima.serie !== serie) {
      if (cabeceras.some((c) => c.serie === serie)) return; // copia de una factura ya vista
      cabeceras.push({ i, serie });
    }
  });
  const esTotal = (t: string) => /importe\s+total|total\s+a\s+pagar|^\s*total\b|\btotal\s*[:S]/i.test(t);
  if (cabeceras.length < 2) return [{ texto: paginas.join("\n"), paginas: paginas.map((_, i) => i) }];

  // Inicio de cada factura: unas líneas antes de su serie (para incluir el nombre y RUC del emisor),
  // pero nunca antes del total de la factura anterior.
  const inicios = cabeceras.map((c, k) => {
    if (k === 0) return 0;
    const prev = cabeceras[k - 1].i;
    let tope = prev;
    for (let j = c.i - 1; j > prev; j--) if (esTotal(lineas[j].t)) { tope = j; break; }
    let ini = Math.max(tope + 1, c.i - 4);
    while (ini < c.i && lineas[ini].p !== lineas[c.i].p) ini++; // no se cruza a la página anterior
    return ini;
  });
  const partes = inicios.map((ini, k) => lineas.slice(ini, k + 1 < inicios.length ? inicios[k + 1] : lineas.length));
  // Una parte sin total se une a la anterior (no era otra factura)
  const unidas: typeof partes = [];
  for (const parte of partes) {
    if (unidas.length && !parte.some((x) => esTotal(x.t))) unidas[unidas.length - 1].push(...parte);
    else unidas.push(parte);
  }
  return unidas.map((parte) => ({ texto: parte.map((x) => x.t).join("\n"), paginas: [...new Set(parte.map((x) => x.p))] }));
}

/** Lee un archivo (PDF o imagen) y devuelve una o más facturas. */
export async function leerFacturas(file: File, rucPropio: string | undefined, onProgress: Progreso): Promise<DatosFactura[]> {
  const esPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  const url = URL.createObjectURL(file);
  let imagenes: string[] = [];
  let textos: string[] = [];
  let metodos: DatosFactura["metodo"][] = [];
  let vacias: boolean[] = [];
  if (esPdf) {
    const r = await pdfATextoEImagenes(file, onProgress);
    imagenes = r.paginas; vacias = r.vacias;
    textos = r.textos.slice();
    metodos = textos.map((t) => (t.replace(/\s/g, "").length > 60 ? "pdf-texto" : "ocr"));
    // Páginas sin texto (escaneadas) o con texto ilegible (fuentes raras): se pasan por OCR
    const legible = (t: string) => /\b(10|15|17|20)\d{9}\b/.test(t) || /total/i.test(t);
    const aOcr = textos.map((t, i) => (metodos[i] === "ocr" || !legible(t)) && !vacias[i] ? i : -1).filter((i) => i >= 0);
    if (aOcr.length) {
      const leidos = await ocrSeguro(aOcr.map((i) => r.canvases[i]), onProgress);
      aOcr.forEach((pi, k) => { if (leidos[k].trim()) { textos[pi] = leidos[k]; metodos[pi] = "ocr"; } });
    }
  } else {
    imagenes = [await new Promise<string>((ok, err) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result)); fr.onerror = err; fr.readAsDataURL(file); })];
    textos = await ocrSeguro([file], onProgress);
    metodos = ["ocr"]; vacias = [false];
  }
  onProgress("Listo", 100);
  const grupos = separarFacturas(textos);
  return grupos.map((g) => ({
    ...extraer(g.texto, rucPropio),
    texto: g.texto,
    metodo: g.paginas.some((p) => metodos[p] === "ocr") ? "ocr" : "pdf-texto",
    paginas: g.paginas.map((p) => imagenes[p]),
    url, esPdf,
    renderVacio: g.paginas.every((p) => vacias[p]),
  }));
}
