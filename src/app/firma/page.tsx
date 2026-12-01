"use client";

// 01/12/2026 (Christian): SCHERMO FIRMA del cliente sulla Wacom One dell'iMac SX.
// La finestra resta aperta sulla Wacom (a schermo intero) in attesa. Dalla scheda il banco preme «Fai firmare»: la richiesta
// arriva qui (BroadcastChannel «firma-penna», stesso browser), il cliente legge cosa firma, firma con la penna e preme
// «Conferma». La firma va nel database e compare nei PDF della scheda; poi lo schermo torna in attesa.
// Aperta con ?sid=…&tipo=… (finestra nuova dalla scheda) parte subito con quella firma.
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { assFirmaDati, assFirmaSalva, type DatiFirma, type TipoFirma } from "@/lib/assistenza";
import { useOperatore } from "@/components/Operatore";
import { CANALE_FIRMA, salvaPosizioneFinestra, type MessaggioFirma } from "@/lib/firmaPenna";

type Punto = { x: number; y: number; p: number };

export default function PaginaFirma() {
  return <Suspense fallback={null}><SchermoFirma /></Suspense>;
}

function SchermoFirma() {
  const qs = useSearchParams();
  const [richiesta, setRichiesta] = useState<{ sid: string; tipo: TipoFirma } | null>(() => {
    const sid = qs.get("sid"), tipo = qs.get("tipo") as TipoFirma | null;
    return sid && tipo ? { sid, tipo } : null;
  });
  const [dati, setDati] = useState<DatiFirma | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [grazie, setGrazie] = useState(false);
  const canale = useRef<BroadcastChannel | null>(null);

  // canale con le schede aperte nello stesso browser: presenza ogni 3 s, richieste e annullamenti
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const c = new BroadcastChannel(CANALE_FIRMA);
    canale.current = c;
    const presente = () => c.postMessage({ k: "presente" } satisfies MessaggioFirma);
    c.onmessage = (e: MessageEvent<MessaggioFirma>) => {
      const m = e.data;
      if (m?.k === "ping") presente();
      if (m?.k === "richiesta") { setGrazie(false); setErrore(null); setDati(null); setRichiesta({ sid: m.sid, tipo: m.tipo }); window.focus(); }
      if (m?.k === "annulla") { setRichiesta(null); setDati(null); }
    };
    presente();
    const t = setInterval(presente, 3000);
    const salva = () => salvaPosizioneFinestra();
    window.addEventListener("beforeunload", salva);
    const t2 = setInterval(salva, 10_000);
    return () => { clearInterval(t); clearInterval(t2); window.removeEventListener("beforeunload", salva); c.close(); canale.current = null; };
  }, []);

  useEffect(() => {
    if (!richiesta) return;
    let annullato = false;
    assFirmaDati(richiesta.sid, richiesta.tipo).then((d) => { if (!annullato) setDati(d); })
      .catch((e) => { if (!annullato) setErrore(e instanceof Error ? e.message : "Scheda non leggibile"); });
    return () => { annullato = true; };
  }, [richiesta]);

  const firmata = useCallback(() => {
    if (richiesta) canale.current?.postMessage({ k: "firmata", sid: richiesta.sid, tipo: richiesta.tipo } satisfies MessaggioFirma);
    setGrazie(true);
    setTimeout(() => { setGrazie(false); setRichiesta(null); setDati(null); }, 4000);
  }, [richiesta]);

  return (
    <div className="fixed inset-0 z-[1000] flex flex-col bg-white text-gray-900 select-none" style={{ colorScheme: "light" }}>
      {grazie ? <Messaggio grande="Grazie!" piccolo="Firma registrata." />
        : errore ? <Messaggio grande="Firma non disponibile" piccolo={errore} />
        : richiesta && dati ? <Firma dati={dati} sid={richiesta.sid} onFatta={firmata} />
        : richiesta ? <Messaggio grande="Un momento…" piccolo="Carico il documento da firmare" />
        : <Attesa />}
    </div>
  );
}

function Attesa() {
  const [intero, setIntero] = useState(false);
  useEffect(() => {
    const f = () => setIntero(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <div className="text-5xl font-semibold tracking-tight text-emerald-700">Genius Lab</div>
      <div className="text-xl text-gray-500">Assistenza Mac e iPhone</div>
      {!intero && (
        <button className="mt-10 rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-500"
          onClick={() => document.documentElement.requestFullscreen?.().catch(() => undefined)}>
          Schermo intero (per il banco: spostare prima questa finestra sulla Wacom)
        </button>)}
    </div>
  );
}

function Messaggio({ grande, piccolo }: { grande: string; piccolo: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <div className="text-5xl font-semibold">{grande}</div>
      <div className="text-xl text-gray-500">{piccolo}</div>
    </div>
  );
}

function Firma({ dati, sid, onFatta }: { dati: DatiFirma; sid: string; onFatta: () => void }) {
  const tela = useRef<HTMLCanvasElement | null>(null);
  const tratti = useRef<Punto[][]>([]);
  const inCorso = useRef<Punto[] | null>(null);
  const [punti, setPunti] = useState(0);
  const [busy, setBusy] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);
  const [operatore] = useOperatore();

  const disegna = useCallback(() => {
    const c = tela.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#0b1a5c";
    for (const t of [...tratti.current, ...(inCorso.current ? [inCorso.current] : [])]) {
      if (t.length === 1) { ctx.beginPath(); ctx.arc(t[0].x, t[0].y, spessore(t[0].p) / 2, 0, Math.PI * 2); ctx.fillStyle = "#0b1a5c"; ctx.fill(); continue; }
      for (let i = 1; i < t.length; i++) {
        ctx.beginPath(); ctx.lineWidth = spessore((t[i - 1].p + t[i].p) / 2);
        ctx.moveTo(t[i - 1].x, t[i - 1].y); ctx.lineTo(t[i].x, t[i].y); ctx.stroke();
      }
    }
  }, []);

  // tela alla risoluzione dello schermo (nitida sulla Wacom), ridisegnata se cambia la finestra
  useEffect(() => {
    const c = tela.current;
    if (!c) return;
    const adatta = () => {
      const r = c.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
      c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
      disegna();
    };
    adatta();
    const ro = new ResizeObserver(adatta);
    ro.observe(c);
    return () => ro.disconnect();
  }, [disegna]);

  function punto(e: React.PointerEvent<HTMLCanvasElement>): Punto {
    const r = e.currentTarget.getBoundingClientRect();
    // penna: pressione vera (0-1); mouse/dito: pressione fissa
    const p = e.pointerType === "pen" && e.pressure > 0 ? e.pressure : 0.5;
    return { x: e.clientX - r.left, y: e.clientY - r.top, p };
  }
  const giu = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId);
    inCorso.current = [punto(e)]; disegna();
  };
  const muovi = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!inCorso.current) return;
    const eventi = typeof e.nativeEvent.getCoalescedEvents === "function" ? e.nativeEvent.getCoalescedEvents() : [];
    if (eventi.length) {
      const r = e.currentTarget.getBoundingClientRect();
      for (const ev of eventi) inCorso.current.push({ x: ev.clientX - r.left, y: ev.clientY - r.top, p: ev.pointerType === "pen" && ev.pressure > 0 ? ev.pressure : 0.5 });
    } else inCorso.current.push(punto(e));
    disegna();
  };
  const su = () => {
    if (!inCorso.current) return;
    tratti.current.push(inCorso.current); inCorso.current = null;
    setPunti(tratti.current.reduce((n, t) => n + t.length, 0)); disegna();
  };
  const cancella = () => { tratti.current = []; inCorso.current = null; setPunti(0); setErrore(null); disegna(); };

  async function conferma() {
    const c = tela.current;
    if (!c || punti < 10) { setErrore("Firmi nel riquadro con la penna"); return; }
    setBusy(true); setErrore(null);
    try {
      const { png, w, h } = ritaglia(c);
      await assFirmaSalva(sid, { tipo: dati.tipo, immagine: png, punti, larghezza: w, altezza: h, operatore: operatore || undefined,
        dispositivo: navigator.userAgent.slice(0, 120) });
      onFatta();
    } catch (e) { setErrore(e instanceof Error ? e.message : "Firma non salvata: riprovi"); }
    finally { setBusy(false); }
  }

  return (
    <div className="flex flex-1 flex-col gap-4 p-6">
      <div className="flex items-baseline justify-between gap-4 border-b pb-3">
        <div className="text-2xl font-semibold text-emerald-700">Genius Lab</div>
        <div className="text-lg text-gray-500">Scheda N. <span className="font-semibold text-gray-900">{dati.sigla}</span>
          {dati.modalita === "prova" && <span className="ml-3 rounded bg-amber-100 px-2 py-0.5 text-sm font-semibold text-amber-900">PROVA</span>}</div>
      </div>
      <div>
        <div className="text-2xl font-semibold">{dati.titolo}</div>
        <div className="mt-1 text-lg text-gray-600">{[dati.cliente, dati.prodotto, dati.seriale && `S/N ${dati.seriale}`].filter(Boolean).join(" · ")}</div>
      </div>
      {dati.opencore && (
        <div className="rounded-lg border-2 border-red-600 bg-red-50 px-4 py-3 text-center text-2xl font-bold text-red-700">{dati.opencore}</div>)}
      <div className="space-y-1.5 text-lg leading-snug">
        {dati.dichiarazione.filter((r) => !dati.opencore || !r.includes(dati.opencore)).map((r, i) => <p key={i}>{r}</p>)}
        {dati.opencore && <p className="font-semibold">Dichiaro di essere stato informato e di aver compreso che su questo Mac non devo installare ulteriori aggiornamenti di sistema operativo.</p>}
      </div>
      <div className="relative min-h-[220px] flex-1 rounded-xl border-2 border-dashed border-gray-400 bg-gray-50">
        <span className="pointer-events-none absolute left-4 top-3 text-base text-gray-400">Firmi qui con la penna</span>
        <div className="pointer-events-none absolute inset-x-8 bottom-[28%] border-b border-gray-300" />
        <canvas ref={tela} className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
          onPointerDown={giu} onPointerMove={muovi} onPointerUp={su} onPointerCancel={su} onPointerLeave={su} />
      </div>
      {errore && <div className="text-center text-lg font-semibold text-red-700">{errore}</div>}
      <div className="flex justify-between gap-4">
        <button className="min-h-14 rounded-xl border-2 border-gray-400 px-8 text-xl font-semibold text-gray-700 disabled:opacity-50"
          disabled={busy || punti === 0} onClick={cancella}>Cancella</button>
        <button className="min-h-14 flex-1 rounded-xl bg-emerald-600 px-8 text-xl font-semibold text-white disabled:opacity-50"
          disabled={busy || punti < 10} onClick={conferma}>{busy ? "Salvo la firma…" : "Conferma firma"}</button>
      </div>
    </div>
  );
}

function spessore(p: number) { return 1.4 + p * 3.6; }

/** Solo la zona firmata (più un margine), sfondo trasparente, larga al massimo 900 px: un PNG leggero per il PDF. */
function ritaglia(c: HTMLCanvasElement): { png: string; w: number; h: number } {
  const ctx = c.getContext("2d")!;
  const { width: W, height: H } = c;
  const d = ctx.getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
    if (d[(y * W + x) * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) { x0 = 0; y0 = 0; x1 = W - 1; y1 = H - 1; }
  const m = 12;
  x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(W - 1, x1 + m); y1 = Math.min(H - 1, y1 + m);
  const w = x1 - x0 + 1, h = y1 - y0 + 1, k = Math.min(1, 900 / w);
  const out = document.createElement("canvas");
  out.width = Math.round(w * k); out.height = Math.round(h * k);
  out.getContext("2d")!.drawImage(c, x0, y0, w, h, 0, 0, out.width, out.height);
  return { png: out.toDataURL("image/png"), w: out.width, h: out.height };
}
