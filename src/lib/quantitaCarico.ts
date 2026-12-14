// QUANTITÀ DI CARICO CON LO SCANNER (14/12/2026, esame integrale lotto 3 punto 3).
// Con «Quanti ne carichi?» aperto, una seconda lettura dello scanner scriveva il codice a barre nel campo quantità e il suo
// Invio confermava: carico di 8.000.000.000 pezzi. Ora la quantità si controlla prima di partire:
//  - testo con 7 o più cifre di fila = è un codice a barre, non una quantità → errore, non si carica;
//  - quantità oltre il tetto (50 pezzi) → si carica solo dopo una conferma esplicita.
import { parseDec } from "@/lib/importi";

export const TETTO_CARICO = 50;

export type EsitoQuantita =
  | { ok: true; n: number; daConfermare: boolean }
  | { ok: false; errore: string };

/** Legge la quantità scritta nel campo di carico (intera, ≥ 0). `zeroOk` per i casi in cui 0 è ammesso (solo seriali). */
export function leggiQuantitaCarico(testo: string, zeroOk = false): EsitoQuantita {
  const t = String(testo ?? "").trim();
  if (/\d{7,}/.test(t.replace(/[\s.]/g, ""))) return { ok: false, errore: `«${t}» sembra un codice a barre, non una quantità: riscrivi quanti pezzi carichi` };
  const v = parseDec(t);
  if (v === null || Number.isNaN(v) || v < 0 || !Number.isInteger(v)) return { ok: false, errore: "Scrivi quanti pezzi carichi (un numero intero)" };
  if (v === 0 && !zeroOk) return { ok: false, errore: "Scrivi quanti pezzi carichi (più di 0)" };
  return { ok: true, n: v, daConfermare: v > TETTO_CARICO };
}
