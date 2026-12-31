// Genius Lab Gestionale (02/10/2026): attività scelta nella postazione (Tarature / Apple).
// File senza "use client": lo usa anche lib/api.ts per l'header X-Attivita.
export type Attivita = "tarature" | "apple";
// 14/10/2026: chiave nuova → tutte le postazioni ripartono da APPLE (prima il default era Tarature e restava salvato)
export const CHIAVE_ATTIVITA = "gl-attivita-v2";

/** Attività scelta nel selettore in alto (di questa scheda; le schede nuove partono dall'ultima scelta della postazione); di default APPLE (14/10/2026). */
export function attivitaSalvata(): Attivita {
  try {
    if (typeof window === "undefined") return "apple";
    // 31/12/2026: la scelta è della SCHEDA del browser (sessionStorage); quella della postazione serve solo da partenza per le
    // schede nuove. Prima era condivisa: con la chat Tarature e la chat Apple aperte insieme ogni scheda riscriveva la scelta
    // dell'altra senza fine (migliaia di chiamate al minuto) e un documento poteva nascere con l'attività sbagliata.
    let v = window.sessionStorage.getItem(CHIAVE_ATTIVITA);
    if (!v) {
      v = window.localStorage.getItem(CHIAVE_ATTIVITA) === "tarature" ? "tarature" : "apple";
      window.sessionStorage.setItem(CHIAVE_ATTIVITA, v);
    }
    return v === "tarature" ? "tarature" : "apple";
  } catch {
    return "apple";
  }
}

/** Riconoscimento dal contenuto (stessa regola del database, trigger genius_attivita_default): righe di taratura →
 *  Tarature, tutto il resto → Apple. Serve a MOSTRARE la proposta; se nessuno sceglie a mano decide il database. */
const RE_TARATURE = /(TARAT|\bRDT\b|RAPPORTO DI|F-?GAS|CERCAFUGHE|MANOMETR|VACUOMETR|CALIBRAZIONE)/i;
export function attivitaDaTesto(testi: (string | null | undefined)[]): Attivita {
  return testi.some((t) => t && RE_TARATURE.test(t)) ? "tarature" : "apple";
}
