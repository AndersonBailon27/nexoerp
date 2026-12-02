/**
 * Imprime solo el documento (#print-area). Se copia a un contenedor propio al final de la página y se oculta
 * todo lo demás: así no se repite en cada hoja (pasaba porque la ventana emergente es "fija" y el navegador la
 * dibujaba en todas las páginas que ocupaba la pantalla de fondo) y los documentos largos pasan de hoja de forma natural.
 */
export function imprimir() {
  const fuente = document.getElementById("print-area");
  if (!fuente) return window.print();
  document.getElementById("print-root")?.remove();
  const root = document.createElement("div");
  root.id = "print-root";
  const copia = fuente.cloneNode(true) as HTMLElement;
  copia.removeAttribute("id");
  root.appendChild(copia);
  document.body.appendChild(root);
  const html = document.documentElement;
  const eraOscuro = html.classList.contains("dark");
  html.classList.remove("dark"); // el papel siempre en claro
  document.body.classList.add("imprimiendo");
  let limpio = false;
  const limpiar = () => {
    if (limpio) return; limpio = true;
    document.body.classList.remove("imprimiendo");
    root.remove();
    if (eraOscuro) html.classList.add("dark");
    window.removeEventListener("afterprint", limpiar);
  };
  window.addEventListener("afterprint", limpiar);
  // esperar a que carguen imágenes (QR) antes de abrir el diálogo
  const imgs = [...root.querySelectorAll("img")].filter((i) => !i.complete);
  Promise.all(imgs.map((i) => new Promise((r) => { i.onload = i.onerror = r; }))).then(() => {
    setTimeout(() => { window.print(); setTimeout(limpiar, 1500); }, 50);
  });
}

const MM = 72 / 25.4; // puntos por milímetro

/**
 * Genera el PDF del documento (#print-area) y lo descarga directamente, sin abrir el diálogo de impresión.
 * Se dibuja una copia en claro, a ancho de hoja A4, y se corta en páginas evitando partir filas o recuadros.
 */
export async function descargarPDF(nombre: string) {
  const fuente = document.getElementById("print-area");
  if (!fuente) throw new Error("No hay documento para descargar");
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas-pro"), import("jspdf")]);

  // Copia fuera de la vista con el ancho útil de una hoja A4 (210 mm − 2 × 12 mm ≈ 703 px)
  const ANCHO = 703;
  const caja = document.createElement("div");
  caja.style.cssText = `position:fixed;left:-10000px;top:0;width:${ANCHO}px;background:#fff;color:#0f172a;font-size:12px;`;
  caja.className = "pdf-captura";
  const copia = fuente.cloneNode(true) as HTMLElement;
  copia.removeAttribute("id");
  caja.appendChild(copia);
  document.body.appendChild(caja);
  try {
    const imgs = [...caja.querySelectorAll("img")].filter((i) => !i.complete);
    await Promise.all(imgs.map((i) => new Promise((r) => { i.onload = i.onerror = r; })));

    // Puntos donde se puede cortar la página sin partir una fila o un recuadro
    const base = caja.getBoundingClientRect().top;
    const cortes = [...caja.querySelectorAll("tr, .evitar-corte, p, h1, h2, h3, table, section")]
      .map((e) => Math.round(e.getBoundingClientRect().top - base)).filter((y) => y > 0).sort((a, b) => a - b);

    const escala = 2;
    const canvas = await html2canvas(caja, {
      scale: escala, backgroundColor: "#ffffff", useCORS: true, logging: false, windowWidth: 1024,
      onclone: (doc) => { doc.documentElement.classList.remove("dark"); },
    });

    const pdf = new jsPDF({ unit: "pt", format: "a4", orientation: "portrait" });
    const margen = 12 * MM;
    const anchoPt = pdf.internal.pageSize.getWidth() - margen * 2;
    const altoPt = pdf.internal.pageSize.getHeight() - margen * 2;
    const pxPorPt = ANCHO / anchoPt; // px de la copia por punto del PDF
    const altoPagPx = Math.floor(altoPt * pxPorPt);
    const total = caja.scrollHeight;

    let y = 0, pagina = 0;
    while (y < total - 2) {
      let fin = Math.min(total, y + altoPagPx);
      if (fin < total) {
        const mejor = cortes.filter((c) => c > y + altoPagPx * 0.5 && c <= fin).pop();
        if (mejor) fin = mejor;
      }
      const alto = fin - y;
      const trozo = document.createElement("canvas");
      trozo.width = canvas.width;
      trozo.height = Math.ceil(alto * escala);
      const ctx = trozo.getContext("2d")!;
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, trozo.width, trozo.height);
      ctx.drawImage(canvas, 0, Math.floor(y * escala), canvas.width, trozo.height, 0, 0, trozo.width, trozo.height);
      if (pagina > 0) pdf.addPage();
      pdf.addImage(trozo.toDataURL("image/jpeg", 0.92), "JPEG", margen, margen, anchoPt, alto / pxPorPt);
      y = fin; pagina++;
    }
    const limpio = nombre.replace(/[\\/:*?"<>|]+/g, "-").trim() || "documento";
    pdf.save(limpio.toLowerCase().endsWith(".pdf") ? limpio : `${limpio}.pdf`);
  } finally {
    caja.remove();
  }
}
