// BOZZA DELLA SCHEDA CHE NON SI PERDE (14/12/2026, esame integrale lotto 3 punto 1).
// Prima «Ricarica», chiudere una notifica, salvare un promemoria o creare un'etichetta azzeravano le modifiche non salvate
// della scheda, e cambiare scheda (frecce, Alt+←/→, elenco) le buttava senza avviso.
// Ora:
//  - le riletture dopo un'azione tengono la bozza (tolgono solo i campi che il server ha ormai uguali): bozzaDopoRicarica;
//  - «Ricarica» a mano con modifiche in corso chiede se scartarle;
//  - prima di cambiare o chiudere la scheda si chiede «Salva e continua / Scarta / Resta» (puoLasciareLaScheda).
// La scheda aperta si registra qui (una sola alla volta) con il suo salvataggio.

/** Toglie dalla bozza i campi che dopo la rilettura il server ha già uguali (es. salvati da un'altra azione).
 *  Restano solo le modifiche vere ancora da salvare. Funzione pura: la provano i test. */
export function bozzaDopoRicarica<T extends Record<string, unknown>>(bozza: T, server: Record<string, unknown> | null | undefined): T {
  if (!server) return bozza;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(bozza)) {
    if (JSON.stringify(v ?? null) !== JSON.stringify(server[k] ?? null)) out[k] = v;
  }
  return (Object.keys(out).length === Object.keys(bozza).length ? bozza : out) as T;
}

type SchedaAperta = { id: string; sigla: string; sporca: () => boolean; salva: () => Promise<boolean>; scarta: () => void };
let aperta: SchedaAperta | null = null;

/** La scheda aperta si registra (e si toglie con il valore restituito). */
export function registraSchedaAperta(s: SchedaAperta): () => void {
  aperta = s;
  return () => { if (aperta === s) aperta = null; };
}

/** true se la scheda aperta ha modifiche non salvate. */
export const bozzaInCorso = (): boolean => !!aperta?.sporca();

type Scelta = "ok" | "altro" | null;
type Chiedi = (o: { titolo: string; testo?: string; ok: string; altro: string; annulla: string }) => Promise<Scelta>;

/** Prima di cambiare o chiudere la scheda: true se si può andare (nessuna modifica, salvata, o scartata). */
export async function puoLasciareLaScheda(chiedi: Chiedi, verso?: string): Promise<boolean> {
  const a = aperta;
  if (!a || !a.sporca() || a.id === verso) return true;
  const r = await chiedi({
    titolo: `Scheda ${a.sigla}: modifiche non salvate`,
    testo: "Hai scritto qualcosa in questa scheda e non l'hai ancora salvato. Se esci senza salvare, si perde.",
    ok: "Salva e continua", altro: "Esci senza salvare", annulla: "Resta sulla scheda",
  });
  if (r === "ok") return a.salva();
  if (r === "altro") { a.scarta(); return true; }
  return false;
}
