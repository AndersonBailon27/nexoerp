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
