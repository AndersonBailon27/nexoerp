import { supabase } from "./supabase";

/**
 * Archivo digital de comprobantes (PDF o imagen original).
 * - Con Supabase: se guarda en el bucket privado "comprobantes" (Storage).
 * - En modo demo: se guarda en el navegador (IndexedDB).
 * Se devuelve una referencia "sb:ruta" o "idb:clave" que se guarda en la compra.
 */
const BUCKET = "comprobantes";

function idb(): Promise<IDBDatabase> {
  return new Promise((ok, err) => {
    const r = indexedDB.open("nexoerp-archivos", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("archivos");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => err(r.error);
  });
}
async function idbPut(clave: string, blob: Blob) {
  const db = await idb();
  await new Promise<void>((ok, err) => { const tx = db.transaction("archivos", "readwrite"); tx.objectStore("archivos").put(blob, clave); tx.oncomplete = () => ok(); tx.onerror = () => err(tx.error); });
}
async function idbGet(clave: string): Promise<Blob | null> {
  const db = await idb();
  return new Promise((ok, err) => { const r = db.transaction("archivos").objectStore("archivos").get(clave); r.onsuccess = () => ok(r.result ?? null); r.onerror = () => err(r.error); });
}

export async function guardarArchivo(file: File, carpeta = "compras"): Promise<string> {
  const limpio = file.name.normalize("NFD").replace(/[^\w.-]+/g, "_").slice(-80);
  const ruta = `${carpeta}/${new Date().toISOString().slice(0, 7)}/${Date.now()}-${limpio}`;
  if (supabase) {
    const { error } = await supabase.storage.from(BUCKET).upload(ruta, file, { contentType: file.type || "application/pdf", upsert: false });
    if (error) throw new Error("No se pudo guardar el archivo: " + error.message);
    return "sb:" + ruta;
  }
  await idbPut(ruta, file);
  return "idb:" + ruta;
}

/** Enlace temporal para ver o descargar el archivo guardado. */
export async function urlArchivo(ref: string): Promise<string | null> {
  if (ref.startsWith("sb:") && supabase) {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(ref.slice(3), 3600);
    return error ? null : data.signedUrl;
  }
  if (ref.startsWith("idb:")) {
    const blob = await idbGet(ref.slice(4)).catch(() => null);
    return blob ? URL.createObjectURL(blob) : null;
  }
  return null;
}
