/**
 * Lectura automática de facturas (OCR), 100 % gratis y en el navegador:
 * - PDF con texto (facturas electrónicas): se lee el texto directamente con pdf.js.
 * - Imágenes o PDF escaneados: se reconoce el texto con Tesseract.js (idioma español).
 * Luego se extraen RUC, razón social, serie-número, fecha, IGV y total con expresiones regulares.
 */

export interface DatosFactura {
  ruc: string | null;
  razonSocial: string | null;
  numero: string | null;
  fecha: string | null; // YYYY-MM-DD
  igv: number | null;
  total: number | null;
  texto: string;
  metodo: "pdf-texto" | "ocr";
}

type Progreso = (msg: string, pct: number) => void;

async function pdfATexto(file: File, onProgress: Progreso): Promise<{ texto: string; canvas: HTMLCanvasElement | null }> {
  onProgress("Abriendo PDF...", 5);
  const pdfjs = await import("pdfjs-dist");
  const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const page = await doc.getPage(1);
  const content = await page.getTextContent();
  // Reconstruye líneas agrupando por posición vertical
  const lineas = new Map<number, string[]>();
  for (const it of content.items as { str: string; transform: number[] }[]) {
    const y = Math.round(it.transform[5] / 3);
    lineas.set(y, [...(lineas.get(y) ?? []), it.str]);
  }
  const texto = [...lineas.entries()].sort((a, b) => b[0] - a[0]).map(([, l]) => l.join(" ")).join("\n");
  if (texto.replace(/\s/g, "").length > 40) return { texto, canvas: null };
  // PDF escaneado: dibuja la página para pasarla por OCR
  onProgress("PDF escaneado: preparando imagen...", 15);
  const viewport = page.getViewport({ scale: 2 });
  const canvas = document.createElement("canvas");
  canvas.width = viewport.width; canvas.height = viewport.height;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await page.render({ canvasContext: canvas.getContext("2d")!, canvas, viewport } as any).promise;
  return { texto: "", canvas };
}

async function ocr(img: File | HTMLCanvasElement, onProgress: Progreso) {
  onProgress("Cargando motor OCR (la primera vez tarda un poco)...", 20);
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("spa", 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") onProgress("Leyendo la factura...", 30 + Math.round(m.progress * 65));
    },
  });
  try {
    const { data } = await worker.recognize(img);
    return data.text;
  } finally {
    await worker.terminate();
  }
}

const num = (s: string) => Number(s.replace(/\s/g, "").replace(/,(?=\d{3}(\D|$))/g, "").replace(",", "."));

export function extraer(texto: string, rucPropio?: string): Omit<DatosFactura, "texto" | "metodo"> {
  const t = texto.replace(/[|]/g, " ");
  const rucs = [...t.matchAll(/\b(10|15|17|20)\d{9}\b/g)].map((m) => m[0]);
  const ruc = rucs.find((r) => r !== rucPropio) ?? null;

  const numero = t.match(/\b([FEB][A-Z0-9]{3})\s*[-–—]\s*(\d{1,8})\b/i);
  const fecha = t.match(/\b(\d{2})[/.-](\d{2})[/.-](\d{4})\b/) ?? null;

  const montos = (re: RegExp) => [...t.matchAll(re)].map((m) => num(m[1])).filter((n) => !isNaN(n) && n > 0);
  const totales = montos(/(?:IMPORTE\s+TOTAL|TOTAL\s*A\s*PAGAR|TOTAL)[^\d\n]{0,25}([\d][\d.,]*[.,]\d{2})/gi);
  const igvs = montos(/I\.?G\.?V\.?(?:\s*\(?\d{1,2}(?:[.,]\d+)?\s*%\)?)?[^\d\n]{0,25}([\d][\d.,]*[.,]\d{2})/gi);

  // Razón social: la primera línea con forma societaria que no sea la nuestra
  const lineas = t.split("\n").map((l) => l.trim()).filter(Boolean);
  const razon = lineas.find((l) => /\b(S\.?A\.?C\.?|S\.?A\.?A\.?|E\.?I\.?R\.?L\.?|S\.?R\.?L\.?|S\.?A\.)\s*$/i.test(l) && l.length < 90) ?? null;

  return {
    ruc,
    razonSocial: razon,
    numero: numero ? `${numero[1].toUpperCase()}-${numero[2]}` : null,
    fecha: fecha ? `${fecha[3]}-${fecha[2]}-${fecha[1]}` : null,
    igv: igvs.length ? igvs[igvs.length - 1] : null,
    total: totales.length ? Math.max(...totales) : null,
  };
}

export async function leerFactura(file: File, rucPropio: string | undefined, onProgress: Progreso): Promise<DatosFactura> {
  let texto = "";
  let metodo: DatosFactura["metodo"] = "ocr";
  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
    const r = await pdfATexto(file, onProgress);
    if (r.texto) { texto = r.texto; metodo = "pdf-texto"; }
    else texto = await ocr(r.canvas!, onProgress);
  } else {
    texto = await ocr(file, onProgress);
  }
  onProgress("Listo", 100);
  return { ...extraer(texto, rucPropio), texto, metodo };
}
