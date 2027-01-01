"use client";

// 31/12/2026 (S-51): anche messaggi non letti, autorizzazioni in attesa, pop-up «dopo il pagamento» e riquadro «da gestire»
// delle tarature passano da qui: ogni voce ha il suo passo e chi scade nello stesso giro viaggia nella stessa chiamata.
// RIEPILOGO AVVISI condiviso (15/11/2026, consumi Vercel DIGITALE-61 / B-34): un solo giro al minuto per tutti gli
// avvisi della pagina (bonifici, Stripe, da richiamare, notifiche da gestire) con UNA chiamata a /api/riepilogo.
// Niente chiamate con la scheda nascosta; al ritorno sulla scheda (o al focus) si aggiorna subito.
// Cambiando pagina non si richiede nulla se i dati hanno meno di 30 secondi.
import { attivitaSalvata } from "@/lib/attivita";
import { puoAggiornare } from "@/lib/polling";   // 17/11/2026 DIGITALE-61: niente polling a scheda nascosta o di notte senza attività

export type VoceRiepilogo = "bonifici" | "stripe" | "richiamare" | "notifiche" | "chat" | "autorizzazioni" | "dopo_bonifici" | "dopo_documenti" | "tarature";
type Ascoltatore = (dati: unknown) => void;

// il timer batte ogni 20 s; una voce parte solo quando è passato il SUO tempo
const BATTITO_MS = 20_000;
const OGNI_MS = 60_000;
// «riconsegnato?» deve comparire presto (Christian 30/11/2026: da 61 a 20 s)
const PASSO: Partial<Record<VoceRiepilogo, number>> = { dopo_bonifici: 20_000, dopo_documenti: 20_000 };
const FRESCO_MS = 30_000;
const FRESCO_BREVE_MS = 15_000;
// 01/01/2027 (verifica integrale D3): il passo veloce solo dove si lavora sui pagamenti (schede, banco, cassa, fatture,
//   bonifici). Sulle altre pagine (magazzino, utenti, statistiche…) era l'unica ragione di 3 chiamate al minuto.
const PAGINE_VELOCI = ["/assistenza", "/cassa", "/fatturazione", "/bonifici-arrivati", "/sessioni"];
export function passoVeloceQui(percorso: string): boolean {
  return percorso === "/" || PAGINE_VELOCI.some((p) => percorso === p || percorso.startsWith(p + "/"));
}
const veloce = (v: VoceRiepilogo) => !!PASSO[v] && (typeof window === "undefined" || passoVeloceQui(window.location.pathname));
const fresco = (v: VoceRiepilogo) => (veloce(v) ? FRESCO_BREVE_MS : FRESCO_MS);
// 2 s di tolleranza: la risposta arriva un attimo dopo il battito
const passo = (v: VoceRiepilogo) => (veloce(v) ? PASSO[v]! : OGNI_MS) - 2_000;
const ascoltatori = new Map<VoceRiepilogo, Set<Ascoltatore>>();
const ultimi = new Map<VoceRiepilogo, { dati: unknown }>();
// ora dell'ultima RICHIESTA: una voce che risponde 403 o errore non si richiede a ogni battito
const chiesti = new Map<VoceRiepilogo, number>();
let timer: ReturnType<typeof setInterval> | null = null;
let inCorso: Promise<void> | null = null;
const inAttesa = new Set<VoceRiepilogo>();
let attesaProgrammata = false;
let sessione = 0;

/** Uscita o cambio utente (pagine pubbliche): si dimentica tutto; le risposte ancora in viaggio si scartano. */
export function azzeraRiepilogo(): void {
  sessione += 1;
  ultimi.clear(); chiesti.clear(); inAttesa.clear();
  inCorso = null;
}

function giro(voci?: VoceRiepilogo[], forza = false, soglia: (v: VoceRiepilogo) => number = fresco): Promise<void> {
  if (!puoAggiornare() && !forza) return Promise.resolve();
  const ora = Date.now();
  const daChiedere = (voci || [...ascoltatori.keys()]).filter((v) => (ascoltatori.get(v)?.size || 0) > 0
    && (forza || ora - (chiesti.get(v) || 0) >= soglia(v)));
  if (!daChiedere.length) return Promise.resolve();
  if (inCorso && !forza) return inCorso;
  const mia = sessione;
  for (const v of daChiedere) chiesti.set(v, ora);
  const p = fetch(`/api/riepilogo?voci=${daChiedere.join(",")}`, { cache: "no-store", headers: { "X-Attivita": attivitaSalvata() } })
    .then(async (r) => {
      if (mia !== sessione) return;
      if (r.status === 401) { window.location.href = "/login?error=session_expired"; return; }
      if (!r.ok) return;
      const corpo = (await r.json()) as Record<string, { status: number; dati: unknown }>;
      if (mia !== sessione) return;
      for (const v of daChiedere) {
        const e = corpo[v];
        // permesso tolto: il dato vecchio non resta a video
        if (e && (e.status === 401 || e.status === 403)) {
          if (ultimi.delete(v)) ascoltatori.get(v)?.forEach((cb) => cb(null));
          continue;
        }
        if (!e || e.status !== 200) continue;   // errore di una voce: resta il dato precedente, come prima
        ultimi.set(v, { dati: e.dati });
        ascoltatori.get(v)?.forEach((cb) => cb(e.dati));
      }
    })
    .catch(() => undefined)
    .finally(() => { if (inCorso === p) inCorso = null; });
  inCorso = p;
  return p;
}

const alRitorno = () => { if (!document.hidden) void giro(); };

function avvia() {
  if (timer) return;
  timer = setInterval(() => void giro(undefined, false, passo), BATTITO_MS);
  document.addEventListener("visibilitychange", alRitorno);
  window.addEventListener("focus", alRitorno);
}
function fermaSeVuoto() {
  if ([...ascoltatori.values()].some((s) => s.size)) return;
  if (timer) clearInterval(timer);
  timer = null;
  document.removeEventListener("visibilitychange", alRitorno);
  window.removeEventListener("focus", alRitorno);
}

/** Si iscrive a una voce: riceve subito l'ultimo dato (se c'è) e poi ogni aggiornamento. Ritorna la disiscrizione. */
export function iscriviRiepilogo(voce: VoceRiepilogo, cb: Ascoltatore): () => void {
  if (!ascoltatori.has(voce)) ascoltatori.set(voce, new Set());
  ascoltatori.get(voce)!.add(cb);
  const u = ultimi.get(voce);
  if (u) cb(u.dati);
  avvia();
  // le iscrizioni dello stesso render si raccolgono in un'unica chiamata
  inAttesa.add(voce);
  if (!attesaProgrammata) {
    attesaProgrammata = true;
    setTimeout(() => {
      attesaProgrammata = false;
      const voci = [...inAttesa]; inAttesa.clear();
      const parti = () => giro(voci);
      // se c'è già un giro in corso (per altre voci) si aspetta che finisca, poi si chiedono queste
      void (inCorso ? inCorso.then(parti) : parti());
    }, 0);
  }
  return () => { ascoltatori.get(voce)?.delete(cb); fermaSeVuoto(); };
}

/** Dopo un'azione (es. «Visto», «Richiamato»): rilegge subito le voci indicate. */
export function aggiornaRiepilogo(...voci: VoceRiepilogo[]): Promise<void> {
  return giro(voci.length ? voci : undefined, true);
}
