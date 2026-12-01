import { Fragment, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Bot, Lock, Send, Sparkles, X } from "lucide-react";
import { useAuth } from "../lib/auth";
import { NOMBRES, responder, sugerenciasPara } from "../lib/ayuda";
import { cn } from "../lib/utils";

type Msg = { de: "yo" | "bot"; texto: string; rutas?: string[]; sugerencias?: string[] };
const CLAVE = "nexoerp:asistente";

/** Convierte el texto de ayuda (pasos, viñetas y **negrita**) en elementos. */
function Formato({ texto }: { texto: string }) {
  const negrita = (s: string) => s.split(/(\*\*[^*]+\*\*)/g).map((p, k) => (p.startsWith("**") ? <b key={k}>{p.slice(2, -2)}</b> : <Fragment key={k}>{p}</Fragment>));
  return (
    <div className="space-y-1.5">
      {texto.split("\n").filter((l) => l.trim()).map((l, k) => {
        const paso = l.match(/^(\d+)\.\s+(.*)/);
        if (paso) return <div key={k} className="flex gap-2"><span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 text-[11px] font-bold text-white">{paso[1]}</span><p>{negrita(paso[2])}</p></div>;
        if (l.startsWith("- ")) return <div key={k} className="flex gap-2 pl-1"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" /><p>{negrita(l.slice(2))}</p></div>;
        return <p key={k}>{negrita(l)}</p>;
      })}
    </div>
  );
}

/**
 * Asistente de ayuda de NexoERP: responde cómo usar el sistema según el rol de cada persona.
 * Funciona 100 % dentro de la app; no envía las preguntas ni los datos de la empresa a ningún servicio externo.
 */
export function Asistente() {
  const { user } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [abierto, setAbierto] = useState(false);
  const [txt, setTxt] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>(() => { try { return JSON.parse(sessionStorage.getItem(CLAVE) ?? "[]"); } catch { return []; } });
  const fin = useRef<HTMLDivElement>(null);
  const rol = user?.rol ?? "Pendiente";
  const nombre = (user?.nombre ?? "").split(" ")[0];

  useEffect(() => { try { sessionStorage.setItem(CLAVE, JSON.stringify(msgs.slice(-40))); } catch { /* */ } }, [msgs]);
  useEffect(() => { fin.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs, abierto]);

  const preguntar = (q: string) => {
    const t = q.trim();
    if (!t) return;
    const r = responder(t, rol);
    setMsgs((m) => [...m, { de: "yo", texto: t }, { de: "bot", texto: r.texto, rutas: r.rutas, sugerencias: r.sugerencias }]);
    setTxt("");
  };
  const aqui = NOMBRES[loc.pathname];
  const bienvenida: Msg = {
    de: "bot",
    texto: `¡Hola${nombre ? `, ${nombre}` : ""}! Soy el asistente de NexoERP. Te explico paso a paso cómo usar el sistema.\nTu rol es **${rol}**. Pregúntame lo que necesites o toca una sugerencia.`,
    sugerencias: [...(aqui && aqui !== "Panel principal" ? [`¿Cómo uso ${aqui}?`] : []), ...sugerenciasPara(rol)].slice(0, 5),
  };
  const lista = msgs.length ? msgs : [bienvenida];

  if (!user || rol === "Pendiente") return null;
  return (
    <>
      {!abierto && (
        <button onClick={() => setAbierto(true)} aria-label="Abrir asistente"
          className="no-print fixed bottom-5 right-5 z-40 flex items-center gap-2 rounded-full bg-brand-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-brand-600/30 transition hover:bg-brand-700">
          <Bot className="h-5 w-5" /> <span className="hidden sm:inline">¿Necesitas ayuda?</span>
        </button>
      )}
      {abierto && (
        <div className="no-print fixed inset-0 z-50 flex flex-col bg-white shadow-2xl sm:inset-auto sm:bottom-5 sm:right-5 sm:h-[600px] sm:max-h-[calc(100vh-40px)] sm:w-[400px] sm:rounded-2xl sm:border sm:border-slate-200 dark:bg-slate-900 sm:dark:border-slate-700">
          <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-600 text-white"><Sparkles className="h-4 w-4" /></div>
            <div className="flex-1"><p className="text-sm font-semibold">Asistente NexoERP</p><p className="flex items-center gap-1 text-[11px] text-slate-500"><Lock className="h-3 w-3" /> Privado: no envía tus datos fuera del sistema</p></div>
            {msgs.length > 0 && <button className="text-xs text-slate-500 hover:underline" onClick={() => setMsgs([])}>Limpiar</button>}
            <button className="btn-ghost p-1.5" onClick={() => setAbierto(false)} aria-label="Cerrar"><X className="h-5 w-5" /></button>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto p-4 text-sm">
            {lista.map((m, k) => (
              <div key={k} className={cn("flex", m.de === "yo" ? "justify-end" : "justify-start")}>
                <div className={cn("max-w-[88%] rounded-2xl px-3.5 py-2.5 leading-relaxed", m.de === "yo" ? "rounded-br-sm bg-brand-600 text-white" : "rounded-bl-sm bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100")}>
                  {m.de === "bot" ? <Formato texto={m.texto} /> : m.texto}
                  {!!m.rutas?.length && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {m.rutas.map((r) => <button key={r} onClick={() => { nav(r); if (window.innerWidth < 640) setAbierto(false); }} className="inline-flex items-center gap-1 rounded-full bg-brand-600 px-3 py-1 text-xs font-medium text-white hover:bg-brand-700">Ir a {NOMBRES[r]} <ArrowRight className="h-3 w-3" /></button>)}
                    </div>
                  )}
                  {!!m.sugerencias?.length && k === lista.length - 1 && (
                    <div className="mt-2.5 flex flex-col gap-1.5">
                      {m.sugerencias.map((s) => <button key={s} onClick={() => preguntar(s)} className="rounded-xl border border-brand-200 bg-white px-3 py-1.5 text-left text-xs text-brand-700 hover:bg-brand-50 dark:border-brand-500/30 dark:bg-slate-900 dark:text-brand-300">{s}</button>)}
                    </div>
                  )}
                </div>
              </div>
            ))}
            <div ref={fin} />
          </div>
          <form className="flex gap-2 border-t border-slate-200 p-3 dark:border-slate-800" onSubmit={(e) => { e.preventDefault(); preguntar(txt); }}>
            <input className="input flex-1" placeholder="Escribe tu pregunta…" value={txt} onChange={(e) => setTxt(e.target.value)} />
            <button className="btn-primary px-3" disabled={!txt.trim()} aria-label="Enviar"><Send className="h-4 w-4" /></button>
          </form>
        </div>
      )}
    </>
  );
}
