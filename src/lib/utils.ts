export const IGV = 0.18;

const money = new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN", minimumFractionDigits: 2 });
const dolares = new Intl.NumberFormat("es-PE", { style: "currency", currency: "USD", minimumFractionDigits: 2 });
export const fmtMoney = (n: number, moneda: "PEN" | "USD" = "PEN") => (moneda === "USD" ? dolares : money).format(Number(n) || 0);
/** Importe de un documento convertido a soles (los documentos en dólares guardan su tipo de cambio). */
export const enSoles = (n: number, d?: { moneda?: string | null; tipo_cambio?: number | null } | null) =>
  d?.moneda === "USD" ? Math.round(n * (d.tipo_cambio || 1) * 100) / 100 : n;
/** Enlace para abrir WhatsApp con un mensaje listo (números peruanos de 9 dígitos llevan el 51 delante). */
export function waLink(telefono: string | null | undefined, texto: string) {
  let t = (telefono ?? "").replace(/\D/g, "");
  if (t.length === 9) t = "51" + t;
  return `https://wa.me/${t}?text=${encodeURIComponent(texto)}`;
}
export const fmtNum = (n: number) => new Intl.NumberFormat("es-PE").format(Number(n) || 0);
export const fmtDate = (d: string) =>
  d ? new Date(d.length === 10 ? d + "T12:00:00" : d).toLocaleDateString("es-PE", { day: "2-digit", month: "short", year: "numeric" }) : "";
export const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "id-" + Math.random().toString(36).slice(2) + Date.now().toString(36);

/** Los precios incluyen IGV (como es habitual en Perú). Devuelve el desglose. */
export function desglose(totalConIgv: number) {
  const total = round2(totalConIgv);
  const subtotal = round2(total / (1 + IGV));
  return { subtotal, igv: round2(total - subtotal), total };
}

export function cn(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

/** Exporta filas a CSV (se abre en Excel). */
/**
 * Descarga una tabla como archivo de Excel (.xlsx) con los títulos en negrita.
 * Antes se generaba CSV, que en Google Sheets del celular mostraba las tildes y la ñ mal.
 */
export async function exportCSV(filename: string, rows: Record<string, unknown>[], columns: { key: string; label: string }[]) {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const celda = (v: unknown) => {
    if (v == null || v === "") return null;
    if (typeof v === "number") return { value: v, type: Number, format: Number.isInteger(v) ? "0" : "#,##0.00" };
    if (typeof v === "boolean") return v ? "Sí" : "No";
    const s = String(v);
    if (/^-?\d+(\.\d+)?$/.test(s) && s.length < 12 && !/^0\d/.test(s)) return { value: Number(s), type: Number, format: s.includes(".") ? "#,##0.00" : "0" };
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return { value: new Date(s + "T12:00:00"), type: Date, format: "dd/mm/yyyy" };
    return s;
  };
  const data = [
    columns.map((c) => ({ value: c.label, fontWeight: "bold" as const, backgroundColor: "#E8ECFB" })),
    ...rows.map((r) => columns.map((c) => celda(r[c.key]))),
  ];
  const anchos = columns.map((c) => Math.min(50, Math.max(c.label.length, ...rows.slice(0, 200).map((r) => String(r[c.key] ?? "").length)) + 2));
  await writeXlsxFile(data as never, { columns: anchos.map((width) => ({ width })), stickyRowsCount: 1, sheet: "Datos" }).toFile(filename.replace(/\.(csv|xlsx)$/i, "") + ".xlsx");
}

/** Valida el RUC con su dígito verificador (módulo 11 de SUNAT). */
export function rucValido(ruc: string): boolean {
  if (!/^(10|15|16|17|20)\d{9}$/.test(ruc)) return false;
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((a, p, i) => a + p * Number(ruc[i]), 0);
  const r = 11 - (suma % 11);
  const dv = r === 10 ? 0 : r === 11 ? 1 : r;
  return dv === Number(ruc[10]);
}

/** Descarga un archivo de texto (por ejemplo, los libros electrónicos PLE). */
export function descargarTexto(nombre: string, contenido: string) {
  const blob = new Blob([contenido], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Importe en letras como en los comprobantes peruanos: "SON: CIENTO VEINTE CON 50/100 SOLES". */
export function enLetras(monto: number, moneda: "PEN" | "USD" = "PEN") {
  const U = ["", "UNO", "DOS", "TRES", "CUATRO", "CINCO", "SEIS", "SIETE", "OCHO", "NUEVE", "DIEZ", "ONCE", "DOCE", "TRECE", "CATORCE", "QUINCE",
    "DIECISÉIS", "DIECISIETE", "DIECIOCHO", "DIECINUEVE", "VEINTE", "VEINTIUNO", "VEINTIDÓS", "VEINTITRÉS", "VEINTICUATRO", "VEINTICINCO", "VEINTISÉIS", "VEINTISIETE", "VEINTIOCHO", "VEINTINUEVE"];
  const D = ["", "", "", "TREINTA", "CUARENTA", "CINCUENTA", "SESENTA", "SETENTA", "OCHENTA", "NOVENTA"];
  const C = ["", "CIENTO", "DOSCIENTOS", "TRESCIENTOS", "CUATROCIENTOS", "QUINIENTOS", "SEISCIENTOS", "SETECIENTOS", "OCHOCIENTOS", "NOVECIENTOS"];
  const menorMil = (n: number): string => {
    if (n === 0) return "";
    if (n === 100) return "CIEN";
    const c = Math.floor(n / 100), r = n % 100;
    const dec = r < 30 ? U[r] : D[Math.floor(r / 10)] + (r % 10 ? " Y " + U[r % 10] : "");
    return [C[c], dec].filter(Boolean).join(" ");
  };
  const entero = Math.floor(Math.abs(monto) + 1e-9);
  const cent = Math.round((Math.abs(monto) - entero) * 100);
  const millones = Math.floor(entero / 1_000_000), miles = Math.floor((entero % 1_000_000) / 1000), resto = entero % 1000;
  const partes = [
    millones ? (millones === 1 ? "UN MILLÓN" : menorMil(millones).replace(/UNO$/, "UN") + " MILLONES") : "",
    miles ? (miles === 1 ? "MIL" : menorMil(miles).replace(/UNO$/, "UN") + " MIL") : "",
    menorMil(resto),
  ].filter(Boolean).join(" ") || "CERO";
  return `SON: ${partes} CON ${String(cent).padStart(2, "0")}/100 ${moneda === "USD" ? "DÓLARES AMERICANOS" : "SOLES"}`;
}
