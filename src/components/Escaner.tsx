import { useEffect, useRef, useState } from "react";
import { ScanLine } from "lucide-react";
import { Modal } from "./ui";

type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };

/**
 * Lee códigos de barras o QR con la cámara del celular o la laptop.
 * Usa el lector nativo del navegador (Chrome/Android) y, si no existe, la librería ZXing.
 */
export function Escaner({ open, onClose, onCodigo, continuo }: { open: boolean; onClose: () => void; onCodigo: (codigo: string) => void; continuo?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [ultimo, setUltimo] = useState("");
  const cb = useRef(onCodigo); cb.current = onCodigo;
  const cerrar = useRef(onClose); cerrar.current = onClose;

  useEffect(() => {
    if (!open) return;
    setError(null); setUltimo("");
    let parar = false, stream: MediaStream | null = null, timer = 0;
    let zx: { stop: () => void } | null = null;
    let anterior = "", cuando = 0;
    const leido = (c: string) => {
      const ahora = Date.now();
      if (c === anterior && ahora - cuando < 2000) return; // evita leer dos veces el mismo código seguido
      anterior = c; cuando = ahora; setUltimo(c);
      navigator.vibrate?.(80);
      cb.current(c);
      if (!continuo) cerrar.current();
    };
    (async () => {
      try {
        const Nativo = (window as unknown as { BarcodeDetector?: new (o: unknown) => Detector }).BarcodeDetector;
        if (Nativo) {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
          if (parar || !video.current) return;
          video.current.srcObject = stream; await video.current.play();
          const det = new Nativo({ formats: ["ean_13", "ean_8", "code_128", "code_39", "upc_a", "upc_e", "qr_code", "itf"] });
          const ciclo = async () => {
            if (parar || !video.current) return;
            try { const r = await det.detect(video.current); if (r[0]?.rawValue) leido(r[0].rawValue); } catch { /* cuadro sin código */ }
            timer = window.setTimeout(ciclo, 250);
          };
          ciclo();
        } else {
          const { BrowserMultiFormatReader } = await import("@zxing/browser");
          if (parar || !video.current) return;
          const lector = new BrowserMultiFormatReader();
          zx = await lector.decodeFromConstraints({ video: { facingMode: "environment" } }, video.current, (r) => { if (r) leido(r.getText()); });
        }
      } catch (e) {
        setError(e instanceof Error && /Permission|NotAllowed/i.test(e.name + e.message) ? "Permite el uso de la cámara para escanear." : "No se pudo abrir la cámara en este equipo.");
      }
    })();
    return () => { parar = true; clearTimeout(timer); zx?.stop(); stream?.getTracks().forEach((t) => t.stop()); };
  }, [open, continuo]);

  return (
    <Modal open={open} onClose={onClose} title="Escanear código de barras" footer={<button className="btn-outline" onClick={onClose}>{continuo ? "Listo" : "Cancelar"}</button>}>
      {error ? <p className="py-8 text-center text-sm text-red-600">{error}</p> : (
        <div className="relative overflow-hidden rounded-lg bg-black">
          <video ref={video} className="aspect-[4/3] w-full object-cover" muted playsInline />
          <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-red-500/80 shadow-[0_0_12px_red]" />
        </div>
      )}
      <p className="mt-3 flex items-center gap-2 text-sm text-slate-500"><ScanLine className="h-4 w-4" />{ultimo ? <>Último leído: <b className="text-slate-800 dark:text-slate-100">{ultimo}</b></> : "Apunta la cámara al código de barras del producto."}</p>
    </Modal>
  );
}
