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

export type TipoDoc = "FACTURA" | "NOTA_CREDITO" | "NOTA_DEBITO" | "BOLETA";

export interface DatosFactura {
  tipo: TipoDoc;
  referencia: string | null; // documento que modifica (notas de crédito/débito)
  totalEnLetras: number | null; // monto leído de "SON: ... SOLES"
  calculados: string[]; // campos que no se leyeron bien y se calcularon a partir del total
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
  omitidas: string[]; // páginas del archivo que no son la factura (guías, constancias...)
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

/** Escala de grises + umbral de Otsu. Mejora mucho la lectura de facturas escaneadas con sellos o recuadros sombreados. */
async function binarizar(img: File | HTMLCanvasElement): Promise<HTMLCanvasElement> {
  let src: HTMLCanvasElement;
  if (img instanceof HTMLCanvasElement) src = img;
  else {
    const bmp = await createImageBitmap(img);
    src = document.createElement("canvas");
    src.width = bmp.width; src.height = bmp.height;
    src.getContext("2d")!.drawImage(bmp, 0, 0);
  }
  // Las fotos pequeñas se agrandan para que el texto tenga al menos ~2000 px de ancho
  const escala = src.width < 1600 ? 1600 / src.width : 1;
  const c = document.createElement("canvas");
  c.width = Math.round(src.width * escala); c.height = Math.round(src.height * escala);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0, c.width, c.height);
  const im = ctx.getImageData(0, 0, c.width, c.height);
  const d = im.data;
  const hist = new Array(256).fill(0);
  for (let i = 0; i < d.length; i += 4) { const g = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0; d[i] = g; hist[g]++; }
  const total = d.length / 4;
  let sum = 0; for (let t = 0; t < 256; t++) sum += t * hist[t];
  let sumB = 0, wB = 0, max = 0, umbral = 160;
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; if (!wB) continue;
    const wF = total - wB; if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > max) { max = between; umbral = t; }
  }
  umbral = Math.min(Math.max(umbral, 120), 190);
  for (let i = 0; i < d.length; i += 4) { const v = d[i] > umbral ? 255 : 0; d[i] = d[i + 1] = d[i + 2] = v; }
  ctx.putImageData(im, 0, 0);
  return c;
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
    const textos: string[] = [];
    for (actual = 0; actual < imgs.length; actual++) {
      // Se binariza (blanco y negro) antes de leer: sellos, fondos grises y colores confunden al OCR
      const bin = await binarizar(imgs[actual]);
      // 1) Cabecera (22 % superior) en modo "texto disperso": lee bien los recuadros de RUC / serie-número
      await worker.setParameters({ tessedit_pageseg_mode: "11" as never });
      const recorte = document.createElement("canvas");
      recorte.width = bin.width; recorte.height = Math.round(bin.height * 0.22);
      recorte.getContext("2d")!.drawImage(bin, 0, 0);
      const cab = (await worker.recognize(recorte)).data.text;
      // 2) Página completa en modo "bloque": conserva las filas de las tablas
      await worker.setParameters({ tessedit_pageseg_mode: "6" as never, preserve_interword_spaces: "1" });
      const cuerpo = (await worker.recognize(bin)).data.text;
      textos.push(cab.split("\n").filter((l) => l.trim()).join("\n") + "\n" + cuerpo);
    }
    return textos;
  } finally {
    await worker.terminate();
  }
}

/* ------------------------------------------------------------------ */
/*  Interpretación del texto                                           */
/* ------------------------------------------------------------------ */

/** "1,234.56" → 1234.56 · "1.234,56" → 1234.56 · "1.982.00" → 1982 · "S/ 395.00" → 395 */
export function num(s: string): number {
  let t = s.replace(/[^\d.,-]/g, "");
  if (/^\d{1,3}(\.\d{3})+\.\d{2}$/.test(t)) t = t.replace(/\.(?=\d{3}\.)/g, ""); // 1.982.00 (OCR)
  else if (/,\d{2}$/.test(t) && /\./.test(t)) t = t.replace(/\./g, "").replace(",", ".");
  else if (/,\d{2}$/.test(t)) t = t.replace(",", ".");
  else t = t.replace(/,/g, "");
  return Number(t);
}
const MONTO = String.raw`(-?\d{1,3}(?:\.\d{3})+[.,]\d{2}|-?\d{1,3}(?:,\d{3})+(?:\.\d{2,})|-?\d+[.,]\d{2,})`;
const re = (s: string, f = "i") => new RegExp(s, f);
const r2 = (n: number) => Math.round(n * 100) / 100;
const cerca = (a: number, b: number | null | undefined, tol = 0.02) => b != null && Math.abs(a - b) <= 0.06 + Math.abs(b) * tol;

/** Busca un monto después de una etiqueta (misma línea o la siguiente). Devuelve el último monto de la línea. */
function montoTras(lineas: string[], etiqueta: RegExp, excluir?: RegExp): number | null {
  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i];
    if (!etiqueta.test(l) || (excluir && excluir.test(l))) continue;
    const tras = l.slice(l.search(etiqueta)).replace(/\(\s*\d{1,2}(?:[.,]\d+)?\s*(?:%|94|96|9%|24)?\s*\)/g, ""); // quita "(18%)"
    let m = [...tras.matchAll(re(MONTO, "g"))].map((x) => num(x[1])).filter((n) => !isNaN(n));
    if (!m.length && lineas[i + 1] && !/[a-z]{4,}/i.test(lineas[i + 1].replace(/S\/|US\$|soles|PEN|USD/gi, "")))
      m = [...lineas[i + 1].matchAll(re(MONTO, "g"))].map((x) => num(x[1])).filter((n) => !isNaN(n));
    if (m.length) return m[m.length - 1];
  }
  return null;
}

/* ---------- Monto en letras: "SON: DOS MIL SESENTA Y CINCO CON 00/100 SOLES" ---------- */
const UNI: Record<string, number> = {
  cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13,
  catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21, veintidos: 22,
  veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40,
  cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300,
  trescientas: 300, cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600, seiscientas: 600, setecientos: 700,
  setecientas: 700, ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900,
};
export function montoEnLetras(texto: string): number | null {
  const m = texto.match(/\bSON\s*[:;.]?\s*([A-ZÁÉÍÓÚÑa-záéíóúñ ]+?)\s+(?:Y|CON)\s+(\d{1,2})\s*\/\s*1[0-9OoQ]{2,3}/i);
  if (!m) return null;
  const palabras = m[1].normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().split(/\s+/).filter((w) => w && w !== "y");
  let total = 0, grupo = 0, ok = false;
  for (const w of palabras) {
    if (w in UNI) { grupo += UNI[w]; ok = true; }
    else if (w === "mil") { total += (grupo || 1) * 1000; grupo = 0; ok = true; }
    else if (w === "millon" || w === "millones") { total += (grupo || 1) * 1_000_000; grupo = 0; ok = true; }
    else if (/^(soles?|nuevos?|dolares?|americanos?|con)$/.test(w)) continue;
    else return null; // palabra desconocida: mejor no adivinar
  }
  return ok ? r2(total + grupo + Number(m[2]) / 100) : null;
}

/* ---------- Detalle de productos ---------- */
const UNIDADES = String.raw`NIU|UND|UNID(?:AD)?(?:ES)?|UNI|UN|ZZ|KGM|KG|KILOS?|LTR|LT|LITROS?|GLL|GLN|MTR|MT|CJ|CAJAS?|BX|BLS|BIS|BOL(?:SAS?)?|BG|PAQ(?:UETES?)?|PK|DOC(?:ENA)?|DZN|SAC(?:OS?)?|BLL|BOT(?:ELLAS?)?|LAT(?:AS?)?|TNE|TM|SET|PAR|ROL(?:LOS?)?|FARDO|PZA|PIEZAS?|GLB|GLOBAL|SERVICIO|SERV`;
const NUM = String.raw`\d+(?:[.,]\d+)?`;

type Fila = ItemLeido & { alt?: number; base?: boolean };

/** Fila de detalle buscando el par "valor unitario × cantidad = valor total" (funciona con cualquier orden de columnas). */
function filaPorPares(l: string): Fila | null {
  const txt = l.replace(/(S\/|US\$|\$)\s*/g, "").replace(/_/g, " ");
  const toks = [...txt.matchAll(/(?<![\w.,/-])(\d{1,3}(?:\.\d{3})+[.,]\d{2}|\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:[.,]\d+)?)(?![\w/-])/g)]
    .map((m) => ({ v: num(m[1]), i: m.index!, fin: m.index! + m[1].length, raw: m[1] }));
  if (toks.length < 3) return null;
  const um = txt.match(re(String.raw`(?:^|\s)(${UNIDADES})(?=\s|$)`, "i"));
  const umPos = um ? um.index! + um[0].indexOf(um[1]) : -1;
  // Cantidad: el número justo antes de la unidad, o el que forme un par válido
  const candidatos = umPos >= 0 ? toks.filter((t) => t.fin <= umPos && /^\s*$/.test(txt.slice(t.fin, umPos))).slice(-1) : toks.filter((t) => t.v > 0 && t.v < 100000);
  for (const q of candidatos) {
    if (!(q.v > 0)) continue;
    const resto = toks.filter((t) => t.i > q.i && t !== q);
    for (let a = 0; a < resto.length * 2; a++) {
      // 2.a vuelta: el OCR a veces se come el punto decimal ("1020" en vez de "10.20")
      const tok = resto[a % resto.length];
      const u = a < resto.length ? tok.v : /^\d{3,6}$/.test(tok.raw) ? tok.v / 100 : 0;
      if (!(u > 0)) continue;
      const t = resto.slice((a % resto.length) + 1).find((x) => x.v > 0 && cerca(u * q.v, x.v, 0.003));
      if (!t || (q.v === 1 && u === t.v && resto.length < 2)) continue;
      const despues = resto.filter((x) => x.i > t.i).map((x) => x.v);
      const conIgv = despues.find((x) => cerca(x, t.v * 1.18, 0.004)) ?? resto.map((x) => x.v).find((x) => cerca(x, u * 1.18, 0.004));
      // Descripción: texto entre cantidad/unidad y precio (formato A) o entre código y cantidad (formato B)
      const inicioLetras = txt.search(/[A-Za-zÁÉÍÓÚÑáéíóúñ]{3,}/);
      let desc = q.i < inicioLetras ? txt.slice(Math.max(q.fin, umPos >= 0 ? umPos + um![1].length : 0), tok.i) : txt.slice(0, q.i);
      desc = desc.replace(re(String.raw`(?:^|\s)(${UNIDADES})\s*$`, "i"), "")
        .replace(/^[^A-Za-zÁÉÍÓÚÑáéíóúñ]+/, "").replace(/^(?:[A-Z]{1,6}-\d{2,}|[A-Z]{1,5}\d{3,})[A-Z0-9-]*\s+/, "") // código del producto
        .replace(/\s+[\d.,%/|_—-]+\s*$/, "").replace(/\s{2,}/g, " ").trim();
      if (!/[A-Za-zÁÉÍÓÚÑ]{3,}/.test(desc) || /^(sub)?total|^i\.?g\.?v|gravad|^son\b/i.test(desc)) continue;
      return { cantidad: q.v, unidad: um ? um[1].toUpperCase() : "", descripcion: desc, precio: conIgv ? conIgv / (cerca(conIgv, t.v * 1.18, 0.004) ? q.v : 1) : u, importe: 0, base: !conIgv };
    }
  }
  return null;
}

/** Detecta filas de detalle: cantidad, (unidad), (código), descripción, precio(s) e importe. */
export function extraerItems(lineas: string[]): Fila[] {
  const items: Fila[] = [];
  const ini = lineas.findIndex((l) => /cant(idad)?\.?/i.test(l) && /(descrip|detalle|producto|art[ií]culo)/i.test(l));
  const finRel = lineas.slice(ini + 1).findIndex((l) => /(sub\s*total|op(?:[.,]|eraci[oó]n)?(?:es)?\s*gravad|^\s*gravad[ao]|valor\s+(de\s+)?venta|total\s+valor|importe\s+total|^\s*son\s*[:;.]|\bson\s*:|total\s+op|importe\s+en\s+letras|observaciones)/i.test(l));
  const zona = lineas.slice(ini + 1, finRel >= 0 ? ini + 1 + finRel : lineas.length);
  const COD = String.raw`(?:[A-Z]{1,6}-?\d[A-Z0-9-]*|\d{5,14})`;
  const filaA = re(String.raw`^(?:\d{1,3}\s+(?=${NUM}\s))?(${NUM})\s+(?:(${UNIDADES})\b\.?\s+)?(?:${COD}\s+)?(.+?)((?:\s+${MONTO}){1,4})\s*$`, "i");
  const filaB = re(String.raw`^(?:${COD}\s+)?(.+?)\s+(${NUM})\s+(?:(${UNIDADES})\b\.?\s+)?((?:${MONTO}\s*){1,4})$`, "i");
  const montosDe = (s: string) => [...s.matchAll(re(MONTO, "g"))].map((x) => num(x[1]));

  for (let i = 0; i < zona.length; i++) {
    const l = zona[i].trim().replace(/(S\/|US\$|\$)\s*/g, "");
    let fila = filaPorPares(l);
    if (!fila && ini >= 0) {
      // Formatos simples: solo precio unitario, o precio e importe
      let cantidad: number, unidad = "", descripcion: string, numeros: number[];
      let m = l.match(filaA);
      if (m && /[a-záéíóúñ]{2,}/i.test(m[3])) {
        cantidad = num(m[1]); unidad = (m[2] ?? "").toUpperCase(); descripcion = m[3]; numeros = montosDe(m[4]);
      } else {
        m = l.match(filaB);
        if (!m || !/[a-záéíóúñ]{2,}/i.test(m[1])) continue;
        descripcion = m[1]; cantidad = num(m[2]); unidad = (m[3] ?? "").toUpperCase(); numeros = montosDe(m[4]);
      }
      if (!(cantidad > 0) || !numeros.length || cantidad >= 10000) continue; // 5+ dígitos: es un código, no una cantidad
      while (numeros.length > 1 && numeros[numeros.length - 1] === 0) numeros.pop();
      if (numeros.every((n) => n === 0)) continue;
      descripcion = descripcion.replace(/^[[\]()|{}0-9.,:;\-—_]{1,4}\s+(?=[A-Za-zÁÉÍÓÚÑáéíóúñ])/, "").replace(/\s{2,}/g, " ").trim();
      if (/^(sub)?total|^i\.?g\.?v|gravad|^descuento|^anticipo|^cuota|^monto/i.test(descripcion)) continue;
      let precio: number, alt: number | undefined;
      if (numeros.length === 1) { precio = numeros[0]; alt = cantidad > 1 ? numeros[0] / cantidad : undefined; }
      else {
        const importe = numeros[numeros.length - 1];
        const cand = numeros.slice(0, -1);
        const conIgv = cand.find((p) => cerca(p * cantidad, importe * 1.18, 0.004));
        const exacto = cand.find((p) => cerca(p * cantidad, importe, 0.004));
        const mayor = exacto != null ? cand.find((p) => p > exacto * 1.15 && p < exacto * 1.21) : undefined;
        precio = conIgv ?? mayor ?? exacto ?? importe / cantidad;
      }
      fila = { cantidad, unidad, descripcion, precio, importe: 0, alt };
    }
    if (!fila) continue;
    // Descripción que continúa en la línea siguiente (sin montos)
    const sig = zona[i + 1]?.trim();
    if (sig && !re(MONTO).test(sig) && sig.length < 80 && /[A-Za-z]{4,}/.test(sig) && !/^(son|observ|nota|forma|condici|detracci|operaci|gu[ií]a|pedido|o\/c|orden|lote|placa|vend|medio)/i.test(sig)) {
      fila.descripcion += " " + sig.replace(/\s{2,}/g, " ").replace(/\s+[^A-Za-z0-9()]+$/, ""); i++;
    }
    items.push(fila);
  }
  return items;
}

/** Ajusta precios para que la suma cuadre con la factura (los precios quedan con IGV). */
function cuadrar(items: Fila[], total: number | null, subtotal: number | null): ItemLeido[] {
  const r4 = (n: number) => Math.round(n * 10000) / 10000;
  const suma = (arr: { cantidad: number; precio: number }[]) => arr.reduce((a, i) => a + i.cantidad * i.precio, 0);
  const ok = (a: number, b: number | null) => b != null && Math.abs(a - b) <= 0.5 + b * 0.003;
  const salida = (arr: Fila[]) => arr.map(({ alt: _a, base: _b, ...i }) => ({ ...i, precio: r4(i.precio), importe: r2(i.cantidad * i.precio) }));
  const variantes = [
    items.map((i) => ({ ...i })),
    items.map((i) => ({ ...i, precio: i.alt ?? i.precio })),
    items.map((i) => (i.base && items.some((x) => !x.base) ? { ...i, precio: i.precio * 1.18, base: false } : i)), // filas mezcladas
  ];
  for (const v of variantes) {
    const s = suma(v);
    if (ok(s, total)) return salida(v);
    if (ok(s, subtotal) || ok(s * 1.18, total)) return salida(v.map((i) => ({ ...i, precio: i.precio * 1.18 })));
  }
  // Sin totales para comparar: los precios "sin IGV" (valor unitario) se pasan a precio con IGV
  return salida(items.map((i) => (i.base && total == null ? { ...i, precio: i.precio * 1.18 } : i)));
}

/* ---------- Fechas ---------- */
function fechasEn(t: string): string[] {
  const out: { i: number; f: string }[] = [];
  for (const m of t.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/g)) if (Number(m[2]) <= 12) out.push({ i: m.index!, f: `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` });
  for (const m of t.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) out.push({ i: m.index!, f: `${m[1]}-${m[2]}-${m[3]}` });
  const meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set|sep", "oct", "nov", "dic"];
  for (const m of t.matchAll(/\b(\d{1,2})\s+(?:de\s+)?([a-záéíóú]+)\.?\s+(?:de\s+|del\s+)?(\d{4})\b/gi)) {
    const k = meses.findIndex((x) => re(`^(${x})`).test(m[2].toLowerCase()));
    if (k >= 0) out.push({ i: m.index!, f: `${m[3]}-${String(k + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}` });
  }
  return out.sort((a, b) => a.i - b.i).map((x) => x.f);
}
function fechaISO(t: string): string | null { return fechasEn(t)[0] ?? null; }

/** Valor de un campo: en la misma línea tras la etiqueta, o en las 3 líneas siguientes (tablas con cabecera arriba). */
function valorDe<T>(lineas: string[], etiqueta: RegExp, leer: (t: string) => T | null): T | null {
  for (let i = 0; i < lineas.length; i++) {
    const pos = lineas[i].search(etiqueta);
    if (pos < 0) continue;
    const v = leer(lineas[i].slice(pos));
    if (v != null) return v;
    for (let k = 1; k <= 3 && i + k < lineas.length; k++) { const w = leer(lineas[i + k]); if (w != null) return w; }
  }
  return null;
}

/* ---------- Tipo de documento ---------- */
function tipoDe(t: string): TipoDoc {
  const cab = t.split("\n").slice(0, 25).join(" ");
  if (/nota\s+de\s+cr[eé]dito/i.test(cab)) return "NOTA_CREDITO";
  if (/nota\s+de\s+d[eé]bito/i.test(cab)) return "NOTA_DEBITO";
  if (/boleta\s+de\s+venta/i.test(cab) && !/factura/i.test(cab)) return "BOLETA";
  return "FACTURA";
}

/* ---------- Extracción principal ---------- */
export function extraer(texto: string, rucPropio?: string): Omit<DatosFactura, "texto" | "metodo" | "paginas" | "url" | "esPdf" | "renderVacio" | "omitidas"> {
  const t = texto.replace(/[|¦]/g, " ").replace(/[ \t]+\n/g, "\n");
  const lineas = t.split("\n").map((l) => l.replace(/\s+$/, "")).filter((l) => l.trim());
  const tipo = tipoDe(t);

  // Emisor: primer RUC que no sea el nuestro ni el del cliente
  const lineasCliente = lineas.map((l, i) => (/se[nñ]or|cliente|adquir|destinatario/i.test(l) ? [i, i + 1, i + 2] : [])).flat();
  const rucs = lineas.flatMap((l, i) => [...l.matchAll(/\b(10|15|17|20)\d{9}\b/g)].map((m) => ({ ruc: m[0], cliente: lineasCliente.includes(i) && !/r\.?u\.?c\.?\s*(n[º°*o]?)?\s*[:.]?\s*$/i.test(l.slice(0, m.index)) })));
  const ruc = rucs.find((r) => r.ruc !== rucPropio && !r.cliente)?.ruc ?? rucs.find((r) => r.ruc !== rucPropio)?.ruc ?? null;

  // Razón social del emisor: en la cabecera, antes de los datos del cliente
  const finCab = Math.min(...[lineas.findIndex((l) => /se[nñ]or|cliente|adquir|fecha\s+de\s+emisi/i.test(l)), 16].filter((x) => x >= 0));
  const cab = lineas.slice(0, finCab).map((l) => l.replace(/\b5\.\s?A\b/g, "S.A").replace(/\bS\.\s?A\.\s?[C€]\b/g, "S.A.C").replace(/^[^A-Za-z0-9ÁÉÍÓÚÑ]+/, ""));
  const sociedad = /(S\.?\s?A\.?\s?C\.?|S\.?\s?A\.?\s?A\.?|E\.?\s?I\.?\s?R\.?\s?L\.?|S\.?\s?R\.?\s?L\.?|S\.?\s?A\.?|S\.?\s?C\.?\s?R\.?\s?L\.?)\s*[.,]?\s*$/i;
  const limpiar = (l: string) => l.replace(/^(raz[oó]n\s+social|denominaci[oó]n|emisor)\s*[:.]?\s*/i, "").replace(/R\.?\s?U\.?\s?C\.?.*$/i, "").replace(/factura.*$/i, "")
    .split(/\s{3,}/).map((x) => x.trim()).filter((x) => /[A-ZÁÉÍÓÚÑ]{3,}/.test(x) || sociedad.test(x))[0] ?? "";
  const palabras = (l: string) => limpiar(l).split(/\s+/).filter((w) => /^[A-ZÁÉÍÓÚÑ&.,'-]+$/.test(w) && (w.length > 2 || /^(Y|DE|&|S\.?A\.?C?\.?)$/i.test(w))).join(" ");
  let razonSocial: string | null = null;
  // 1.a pasada: una línea que ya termina en forma societaria
  for (let i = 0; i < cab.length && !razonSocial; i++) {
    const p = limpiar(cab[i]);
    if (sociedad.test(p) && p.replace(sociedad, "").trim().length > 3 && !/se[nñ]or|cliente/i.test(cab[i])) razonSocial = p;
  }
  // 2.a pasada: nombre partido en varias líneas, se juntan hasta encontrar la forma societaria
  for (let i = 0; i < cab.length && !razonSocial; i++) {
    if (!/^(EMPRESA|CORPORACI|GRUPO|INVERSIONES|COMERCIAL|DISTRIBUIDORA|TRANSPORTES|INDUSTRIA|NEGOCIACI|SERVICIOS|CONSORCIO|IMPORTACIONES|ALIANZA)/i.test(palabras(cab[i]))) continue;
    let nombre = palabras(cab[i]);
    for (let k = 1; k <= 5 && i + k < cab.length && !sociedad.test(nombre); k++) {
      if (/ZONA|AV\.|CALLE|JR\.|TELF|MZ\b|LOTE|URB\./i.test(cab[i + k])) break;
      const w = palabras(cab[i + k]);
      if (w) nombre += " " + w;
    }
    if (sociedad.test(nombre)) razonSocial = nombre;
  }
  if (razonSocial) {
    razonSocial = razonSocial.replace(/^[^A-Za-z0-9ÁÉÍÓÚÑ]+/, "").replace(/\s{2,}/g, " ").replace(/\s+([.,])/g, "$1").replace(/[,\s]+$/, "");
    if (/S\.?\s?A$|S\.?\s?A\.?\s?C$|E\.?I\.?R\.?L$|S\.?R\.?L$/i.test(razonSocial)) razonSocial += ".";
  }

  // Serie-número del documento (no guías: T001/V001/EG...)
  const nums = [...t.matchAll(/\b([FEB][A-Z0-9]{3})\s*[-–—]\s*(?:N[º°o]\.?\s*)?(\d{1,8})\b/g)];
  const numeroM = nums.find((m) => {
    const ctx = t.slice(Math.max(0, m.index! - 300), m.index!).split("\n").slice(-5).join(" ");
    return !/modifica|referencia|afectad|electr[oó]ni\s*:\s*$/i.test(ctx);
  }) ?? nums[0];
  const numero = numeroM ? `${numeroM[1].toUpperCase()}-${numeroM[2]}` : null;
  // Documento que modifica (notas de crédito)
  let referencia: string | null = null;
  if (tipo !== "FACTURA") {
    const z = t.match(/(?:modifica|referencia|afectad)[\s\S]{0,400}?\b([FEB][A-Z0-9]{3})\s*[-–—]\s*(\d{1,8})\b/i) ?? t.match(/electr[oó]ni\s*:?\s*([FEB][A-Z0-9]{3})\s*[-–—]\s*(\d{1,8})/i);
    if (z) referencia = `${z[1].toUpperCase()}-${z[2]}`;
    if (referencia === numero) referencia = null;
  }

  // Fechas: la etiqueta puede estar en una fila y el valor debajo (tablas)
  let fecha: string | null = null, vencimiento: string | null = null;
  const iCab = lineas.findIndex((l) => /emisi[oó]n/i.test(l) && /vencimiento/i.test(l) && !fechasEn(l).length);
  if (iCab >= 0) {
    const fila = lineas.slice(iCab + 1, iCab + 4).map(fechasEn).find((f) => f.length);
    if (fila) {
      const emisionAntes = lineas[iCab].search(/emisi[oó]n/i) < lineas[iCab].search(/vencimiento/i);
      fecha = emisionAntes ? fila[0] : fila[1] ?? fila[0];
      vencimiento = fila.length > 1 ? (emisionAntes ? fila[1] : fila[0]) : null;
    }
  }
  fecha ??= valorDe(lineas, /fecha\s+de\s+emisi[oó]n|f\.?\s*emisi[oó]n|fecha\s+emisi[oó]n/i, fechaISO) ?? valorDe(lineas, /\bfecha\s*:/i, fechaISO) ?? fechaISO(t);
  vencimiento ??= valorDe(lineas, /vencimiento|venc\.|vence/i, (x) => fechasEn(x.slice(x.search(/venc/i) >= 0 ? x.search(/venc/i) : 0))[0] ?? null);
  vencimiento ??= valorDe(lineas, /cuota/i, (x) => fechasEn(x)[0] ?? null);
  if (vencimiento && fecha && vencimiento < fecha) vencimiento = null;

  const lineaMoneda = t.match(/moneda[^\n]*/i)?.[0] ?? "";
  const moneda: "PEN" | "USD" = /d[oó]lar|USD|US\$/i.test(lineaMoneda) || (!lineaMoneda && /US\$/.test(t)) ? "USD" : "PEN";
  let formaPago: "CONTADO" | "CREDITO" | null = valorDe(lineas, /forma\s+de\s+pago|condici[oó]n\s+de\s+pago|cond\.?\s+pago/i, (x) => (/cr[eé]dito/i.test(x) ? "CREDITO" : /contado/i.test(x) ? "CONTADO" : null));
  if (!formaPago && /\bcuotas?\s*[:(]?\s*(n[º°o]\.?\s*)?0?1\b|\bcuotas?\s*:/i.test(t)) formaPago = "CREDITO";

  // Totales
  const igvLeido = montoTras(lineas, /(?:^|[^A-Z0-9])[I1l|]\.?\s?[G6C]\.?\s?V\.?(?![A-Z])/i, /exonerad|inafect|incluye|precios|cuenta|detracc/i);
  let subtotal =
    montoTras(lineas, /op(?:[.,]|eraci[oó]n)?(?:es)?\s*gravad/i) ??
    montoTras(lineas, /valor\s+(de\s+)?venta/i) ??
    montoTras(lineas, /sub\s*-?\s*total/i) ??
    montoTras(lineas, /^\s*gravad[ao]\b/i);
  const enLetras = montoEnLetras(t);
  const candidatos = [
    montoTras(lineas, /importe\s+total/i),
    montoTras(lineas, /total\s+(a\s+(pagar|cobrar)|venta|precio\s+de\s+venta|factura)/i),
    ...lineas.filter((l) => /\btotal\b/i.test(l) && !/sub\s*-?\s*total|total\s+(valor|descuento|anticipo|igv|op|gravad|exoner|inafect)|[a-z]?etracc|neto|cantidad|items?|peso/i.test(l))
      .map((l) => montoTras([l], /\btotal\b/i)),
  ].filter((x): x is number => x != null && x > 0);
  const esperado = subtotal != null && igvLeido != null ? subtotal + igvLeido : null;
  const porLetras = enLetras != null ? candidatos.find((c) => cerca(c, enLetras, 0.001)) : undefined;
  const porSuma = esperado != null ? candidatos.find((c) => Math.abs(c - esperado) <= 0.1) : undefined;
  const primero = candidatos.length ? (candidatos[0] >= Math.max(...candidatos) * 0.5 ? candidatos[0] : Math.max(...candidatos)) : undefined;
  let total: number | null = porLetras ?? porSuma ?? enLetras ?? primero ?? (esperado != null ? r2(esperado) : null);

  // Detracción (SPOT)
  let detraccion: Detraccion | null = null;
  if (/[a-z]?etracc|\bspot\b|sistema\s+de\s+pago\s+de\s+obligaciones|banco\s+de\s+la\s+naci[oó]n|cta\.?\s*(cte\.?\s*)?b\.?\s*n\.?/i.test(t)) {
    const zonaDet = lineas.filter((l) => /[a-z]?etracc|spot|obligaciones|banco\s+de\s+la\s+naci|bien\s+o\s+servicio|bien\s+y\s+servicio|b\/s|porcentaje|cta|cuenta|medio\s+de\s+pago|c[oó]digo|sujet/i.test(l)).join("\n");
    const pct = zonaDet.match(/(\d{1,2}(?:[.,]\d+)?)\s*(?:%|\$\)|94\)|96\))/);
    const cuenta = zonaDet.match(/\b(00-?\d{3}-?\d{6}|\d{2}-\d{3}-\d{6}|0{2,}\d{8,9})\b/);
    const codigo = zonaDet.match(/\b(0\d{2})\s*[-–—]\s*[A-Za-zÁÉÍÓÚ]/) ?? zonaDet.match(/(?:bien|servicio|c[oó]d(?:igo)?)[^\n]{0,40}?\b(0\d{2})\b/i);
    const monto = montoTras(lineas, /total\s+(de\s+(la\s+)?)?[a-z]?etracc|monto\s+(de\s+(la\s+)?)?[a-z]?etracc|importe\s+(de\s+(la\s+)?)?[a-z]?etracc|monto\s+detra|[a-z]?etracci?[oó]n\s*(\(|s\/|:)/i, /porcentaje\s*$/i);
    let porcentaje = pct ? num(pct[1]) : null;
    if (monto && total && (!porcentaje || !cerca(total * porcentaje / 100, monto, 0.05))) {
      const estimado = (monto / total) * 100;
      porcentaje = [1.5, 4, 9, 10, 12, 15].find((x) => Math.abs(x - estimado) < 0.6) ?? porcentaje;
    }
    detraccion = {
      porcentaje,
      monto: monto ?? (porcentaje && total ? Math.round((total * porcentaje) / 100) : null),
      cuenta: cuenta ? cuenta[1] : null,
      codigo: codigo ? codigo[1] : null,
    };
    if (!detraccion.porcentaje && !detraccion.monto) detraccion = null;
  }
  const netoPagar = montoTras(lineas, /neto\s+(pendiente\s+de\s+pago|a\s+pagar)|importe\s+neto|monto\s+neto|pendiente\s+de\s+pago/i) ??
    (detraccion?.monto && total ? r2(total - detraccion.monto) : null);
  // Si el total no se leyó bien pero sí el neto y la detracción, se reconstruye
  if (detraccion?.monto && netoPagar && (!total || (enLetras == null && !cerca(total, netoPagar + detraccion.monto, 0.002)))) total = r2(netoPagar + detraccion.monto);

  // Gravada e IGV deben cumplir: gravada + IGV = total y IGV = 18 % de la gravada.
  // El total es lo más confiable (se valida con el monto en letras), así que lo que no cuadre se recalcula.
  const calculados: string[] = [];
  let igvFinal: number | null = igvLeido;
  const exonerado = montoTras(lineas, /op(?:[.,]|eraci[oó]n)?(?:es)?\s*(exonerad|inafect)/i) ?? 0;
  if (total != null && tipo !== "BOLETA" && exonerado < 1) {
    const okSub = subtotal != null && cerca(subtotal * 1.18, total, 0.003);
    const okIgv = igvFinal != null && cerca(igvFinal, total - total / 1.18, 0.01);
    if (okSub && !okIgv) { igvFinal = r2(total - subtotal!); calculados.push("IGV"); }
    else if (!okSub && okIgv) { subtotal = r2(total - igvFinal!); calculados.push("Op. gravada"); }
    else if (!okSub && !okIgv) { subtotal = r2(total / 1.18); igvFinal = r2(total - subtotal); calculados.push("Op. gravada", "IGV"); }
  }

  // Productos
  let filas = extraerItems(lineas);
  if (!filas.length && total != null) {
    // Respaldo: una línea con descripción y un monto igual al valor de venta o al total (típico de servicios)
    const base = subtotal ?? r2(total / 1.18);
    const idx = lineas.findIndex((l) => /[A-Za-zÁÉÍÓÚÑ]{4,}.*[A-Za-zÁÉÍÓÚÑ]{4,}/.test(l) && !/total|gravad|igv|son\b|detracci|neto|valor\s+venta/i.test(l) &&
      [...l.matchAll(re(MONTO, "g"))].some((m) => cerca(num(m[1]), base, 0.002) || cerca(num(m[1]), total, 0.002)));
    if (idx >= 0) {
      let desc = lineas[idx].replace(re(MONTO, "g"), " ").replace(/\b\d+\b/g, " ");
      const k = desc.search(/[A-ZÁÉÍÓÚÑ]{5,}/);
      desc = (k >= 0 ? desc.slice(k) : desc).replace(re(String.raw`^(${UNIDADES})\s+`, "i"), "").replace(/\s{2,}/g, " ").trim();
      const sig = lineas[idx + 1];
      if (sig && !re(MONTO).test(sig) && /^[A-ZÁÉÍÓÚÑ ()]{8,}$/.test(sig.trim())) desc += " " + sig.trim();
      filas = [{ cantidad: 1, unidad: "", descripcion: desc, precio: total, importe: total }];
    }
  }

  return {
    tipo, referencia, totalEnLetras: enLetras, calculados,
    ruc, razonSocial, numero, fecha, vencimiento, moneda, formaPago,
    items: tipo === "NOTA_CREDITO" && total != null
      ? [{ cantidad: 1, unidad: "", descripcion: (lineas.find((l) => /motivo|sustento|descuento|devoluci/i.test(l)) ?? "Nota de crédito").replace(/^.*?(motivo\s+o?\s*|sustento\s*\*?\s*)/i, "").replace(/\s{2,}/g, " ").trim(), precio: total, importe: total }]
      : cuadrar(filas, total, subtotal),
    subtotal, igv: igvFinal, total, detraccion, netoPagar,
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

const SERIE = /\b([FEB][A-Z0-9]{3})\s*[-–—]\s*(?:N[º°o]\.?\s*)?(\d{1,8})\b/;
const DOC = /factura\s+electr|factura\b|nota\s+de\s+cr[eé]dito|nota\s+de\s+d[eé]bito|boleta\s+de\s+venta/i;
const GUIA = /gu[ií]a\s+de\s+remisi[oó]n|gu[ií]a\s+remitente|gu[ií]a\s+transportista/i;

type ClasePagina = "doc" | "guia" | "otro";
/** Qué es cada página: un comprobante, una guía de remisión u otro documento (constancias, reportes internos...). */
export function clasificar(texto: string): ClasePagina {
  const cab = texto.split("\n").slice(0, 18).join(" ");
  const esDoc = /factura\s+electr|nota\s+de\s+cr[eé]dito\s+electr|nota\s+de\s+d[eé]bito|boleta\s+de\s+venta\s+electr|factura\b[^\n]{0,40}\b[FE][A-Z0-9]{3}\s*-/i.test(cab);
  if (esDoc) return "doc";
  if (GUIA.test(cab)) return "guia";
  return "otro";
}

/**
 * Separa un archivo en comprobantes:
 * - Cada página con cabecera de factura / nota empieza un comprobante nuevo (aunque no se lea su número).
 * - Las guías de remisión y otros documentos (reportes internos, constancias) se omiten.
 * - Dos comprobantes en la misma página (uno arriba y otro abajo) también se separan.
 * - Copias de un mismo comprobante se unen.
 */
export function separarFacturas(paginas: string[]): { texto: string; paginas: number[]; omitidas: string[] }[] {
  const clases = paginas.map(clasificar);
  const omitidas: string[] = [];
  const grupos: { texto: string; paginas: number[]; series: string[]; ruc: string | null }[] = [];
  paginas.forEach((txt, p) => {
    const clase = clases[p];
    if (clase === "guia") { omitidas.push(`Página ${p + 1}: guía de remisión`); return; }
    if (clase === "otro") { omitidas.push(`Página ${p + 1}: no es un comprobante`); return; }
    for (const parte of separarEnPagina(txt)) {
      const serie = parte.match(SERIE);
      const s = serie ? `${serie[1].toUpperCase()}-${Number(serie[2])}` : null;
      const ruc = parte.match(/\b(10|15|17|20)\d{9}\b/)?.[0] ?? null;
      const mismo = s && grupos.find((g) => g.series.includes(s));
      // Misma serie en otra página: es la continuación (o copia) del mismo comprobante
      if (mismo) { if (!mismo.paginas.includes(p)) { mismo.texto += "\n" + parte; mismo.paginas.push(p); } continue; }
      grupos.push({ texto: parte, paginas: [p], series: s ? [s] : [], ruc });
    }
  });
  if (!grupos.length) return [{ texto: paginas.join("\n"), paginas: paginas.map((_, i) => i), omitidas: [] }];
  return grupos.map((g) => ({ texto: g.texto, paginas: g.paginas, omitidas }));
}

/** Dentro de una página: corta donde aparece la cabecera de un segundo comprobante. */
function separarEnPagina(txt: string): string[] {
  const lineas = txt.split("\n");
  const cabeceras: { i: number; serie: string }[] = [];
  lineas.forEach((l, i) => {
    const m = l.match(SERIE);
    if (!m) return;
    const contexto = lineas.slice(Math.max(0, i - 5), i + 3).join(" ");
    if (!DOC.test(contexto) || /modifica|referencia|afectad|electr[oó]ni\s*:/i.test(lineas.slice(Math.max(0, i - 5), i + 1).join(" "))) return;
    const serie = `${m[1].toUpperCase()}-${Number(m[2])}`;
    if (!cabeceras.some((c) => c.serie === serie)) cabeceras.push({ i, serie });
  });
  const esTotal = (t: string) => /importe\s+total|total\s+a\s+(pagar|cobrar)|^\s*total\b|\btotal\s*[:S]/i.test(t);
  if (cabeceras.length < 2) return [txt];
  const inicios = cabeceras.map((c, k) => {
    if (k === 0) return 0;
    const prev = cabeceras[k - 1].i;
    let tope = prev;
    for (let j = c.i - 1; j > prev; j--) if (esTotal(lineas[j])) { tope = j; break; }
    return Math.max(tope + 1, c.i - 4);
  });
  const partes = inicios.map((ini, k) => lineas.slice(ini, k + 1 < inicios.length ? inicios[k + 1] : lineas.length));
  const unidas: string[][] = [];
  for (const parte of partes) {
    if (unidas.length && !parte.some(esTotal)) unidas[unidas.length - 1].push(...parte);
    else unidas.push(parte);
  }
  return unidas.map((p) => p.join("\n"));
}

/** Lee un archivo (PDF o imagen) y devuelve uno o más comprobantes. */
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
    const legible = (t: string) => /\b(10|15|17|20)\d{9}\b/.test(t) || /total|gu[ií]a/i.test(t);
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
  let grupos = separarFacturas(textos);
  // Boletas, tickets o recibos sin cabecera de factura electrónica: se lee todo como un solo comprobante
  if (!grupos.length && textos.some((t) => t.trim())) grupos = [{ texto: textos.join("\n"), paginas: textos.map((_, i) => i), omitidas: [] }];
  return grupos.map((g) => ({
    ...extraer(g.texto, rucPropio),
    texto: g.texto,
    metodo: g.paginas.some((p) => metodos[p] === "ocr") ? "ocr" : "pdf-texto",
    paginas: g.paginas.map((p) => imagenes[p]),
    url, esPdf,
    renderVacio: g.paginas.every((p) => vacias[p]),
    omitidas: g.omitidas,
  }));
}

/**
 * Guías de remisión citadas en la factura (remitente T001-123, transportista V001-45, o EG01-…),
 * para conciliar la compra con lo que llegó al almacén. Excluye el número de la propia factura.
 */
export function extraerGuias(texto: string, propio?: string | null): string[] {
  const res = new Set<string>();
  const re = /\b((?:[TV]\d{3})|(?:EG\d{2})|(?:0{2,3}\d))\s*[-–]\s*0*(\d{1,8})\b/g;
  for (const linea of texto.split("\n")) {
    const esLineaGuia = /gu[ií]a|remisi[oó]n|g\.?\s?r\.?/i.test(linea);
    let m: RegExpExecArray | null;
    re.lastIndex = 0;
    while ((m = re.exec(linea))) {
      const serie = m[1].toUpperCase();
      if (!/^[TVE]/.test(serie) && !esLineaGuia) continue; // series numéricas (0001-) solo si la línea habla de guía
      const g = `${serie}-${m[2].padStart(8, "0")}`;
      if (propio && propio.replace(/[^\dA-Z]/gi, "").endsWith(m[2]) && propio.toUpperCase().startsWith(serie)) continue;
      res.add(g);
    }
  }
  return [...res].slice(0, 10);
}
