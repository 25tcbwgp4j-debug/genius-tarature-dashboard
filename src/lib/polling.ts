"use client";

import { useEffect, useRef } from "react";

// AGGIORNAMENTI AUTOMATICI (17/11/2026, consumi Vercel DIGITALE-61): regola unica per tutti i polling della dashboard.
// - con la scheda nascosta non si chiede nulla;
// - fuori dall'orario di negozio (lun-ven 9:00-19:30, ora di Roma), dopo 10 minuti senza mouse/tastiera/tocco,
//   la pagina smette di aggiornarsi da sola: di notte una scheda Safari lasciata aperta chiamava le API ogni minuto.
//   Appena qualcuno tocca la pagina gli aggiornamenti ripartono (e ogni polling si rimette in pari al giro successivo).

const INATTIVO_MS = 10 * 60_000;
let ultimaAttivita = Date.now();

if (typeof window !== "undefined") {
  const segna = () => { ultimaAttivita = Date.now(); };
  for (const ev of ["pointerdown", "keydown", "wheel", "touchstart", "mousemove"]) {
    window.addEventListener(ev, segna, { passive: true, capture: true });
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") segna(); });
}

/** Orario di negozio (ora di Roma): lunedì-venerdì 9:00-19:30. */
export function inOrarioNegozio(): boolean {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Rome", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  const minuti = (Number(p.hour) % 24) * 60 + Number(p.minute);
  return !["Sat", "Sun"].includes(p.weekday) && minuti >= 9 * 60 && minuti < 19 * 60 + 30;
}

/** true se un aggiornamento automatico (setInterval/setTimeout) può partire adesso. */
export function puoAggiornare(): boolean {
  if (typeof document === "undefined") return true;
  if (document.hidden) return false;
  if (!inOrarioNegozio() && Date.now() - ultimaAttivita > INATTIVO_MS) return false;
  return true;
}

// RICARICA AUTOMATICA DELLE PAGINE OPERATIVE (14/12/2026, esame integrale punto D): schede, banco, cassa, spedizioni,
// magazzino, avvisi si rimettono in pari da sole rifacendo la lettura dei dati (mai ricaricando la pagina), ma solo se
// nessuno sta lavorando: niente aggiornamento mentre si scrive in un campo o con un dialogo aperto, così non si perde nulla.
const SCRIVE_MS = 60_000;
let ultimoTasto = 0;
if (typeof window !== "undefined") {
  window.addEventListener("keydown", () => { ultimoTasto = Date.now(); }, { passive: true, capture: true });
  window.addEventListener("input", () => { ultimoTasto = Date.now(); }, { passive: true, capture: true });
}

/** true se l'operatore sta scrivendo: un campo ha il fuoco e l'ultimo tasto è di meno di un minuto fa. */
export function staScrivendo(): boolean {
  if (typeof document === "undefined") return false;
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  const campo = el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
  return campo && Date.now() - ultimoTasto < SCRIVE_MS;
}

/** true se è aperto un dialogo (modali shadcn/Radix, <dialog>, finestre con aria-modal). */
export function dialogoAperto(): boolean {
  if (typeof document === "undefined") return false;
  return !!document.querySelector('[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog[open]');
}

/** Regola dei polling «di fondo»: scheda visibile, orario/attività come puoAggiornare, nessuno che scrive, nessun dialogo. */
export function puoAggiornareSenzaDisturbo(): boolean {
  return puoAggiornare() && !staScrivendo() && !dialogoAperto();
}

/** Rilegge i dati della pagina ogni `ms` (default 90 s) e quando la scheda del browser torna visibile,
 *  solo se puoAggiornareSenzaDisturbo() e se `bloccato()` (facoltativo, es. salvataggio in corso) è falso. */
export function useAggiornaDaSolo(fn: () => unknown, ms = 90_000, bloccato?: () => boolean): void {
  const rif = useRef({ fn, bloccato });
  useEffect(() => { rif.current = { fn, bloccato }; });
  useEffect(() => {
    let ultimo = Date.now();
    const giro = (forza = false) => {
      if (!puoAggiornareSenzaDisturbo() || rif.current.bloccato?.()) return;
      if (!forza && Date.now() - ultimo < ms - 1000) return;
      ultimo = Date.now();
      try { Promise.resolve(rif.current.fn()).catch(() => undefined); } catch { /* si riprova al giro dopo */ }
    };
    const t = window.setInterval(() => giro(), ms);
    // tornando sulla scheda dopo almeno metà intervallo si rilegge subito
    const vis = () => { if (document.visibilityState === "visible" && Date.now() - ultimo > ms / 2) giro(true); };
    document.addEventListener("visibilitychange", vis);
    return () => { window.clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, [ms]);
}
