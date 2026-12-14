// LETTURA DEGLI IMPORTI «ALL'ITALIANA» (14/12/2026, esame integrale lotto 3 punto 5): UN SOLO lettore per tutte le pagine.
// Prima ogni pagina aveva il suo `replace(",", ".")`: «99,50» diventava 9950, «1.234» 1,234 €, «150.50» 15050,
// «1.234,56» NaN. Ora si usa sempre parseDec (o dec0 per i totali), anche dentro DecInput.
// Modulo puro (niente React): lo usano anche i test (vitest) e i file non-client.

/** STESSA regola di backend/importi.py (leggi_importo), che resta il riferimento: chi cambia l'una cambia l'altra
 *  (i test frontend/tests/importi.test.ts e backend/tests/test_importi_italiani.py hanno gli stessi casi).
 *  «12,50» · «12.50» · «1.234,50» · «1 234,5» · «1.234» · «€ 9,90» · «1.200.000» → 12,5 · 12,5 · 1234,5 · 1234,5 · 1234 · 9,9 · 1200000.
 *  Vuoto o senza cifre → null. Scritto in modo ambiguo («1,2,3», «1.200.50», «12a», «12,») → NaN: chi chiama mostra l'errore,
 *  mai uno 0 silenzioso. Un solo «.» seguito da esattamente 3 cifre e parte intera di 1-3 cifre senza zero iniziale
 *  («1.200», «12.500») = MIGLIAIA; ogni altro punto singolo è il decimale («1200.5», «0.500», «150.50»). */
export function parseDec(v: unknown): number | null {
  if (v === null || v === undefined || typeof v === "boolean") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : NaN;
  let t = String(v).replace(/€|EUR/g, "").replace(/[\s\u00a0\u202f']/g, "").replace(/^−/, "-");
  if (!t || !/\d/.test(t)) return null;
  const segno = t.startsWith("-") ? -1 : 1;
  t = t.replace(/^[+-]+/, "");
  if (!/^[\d.,]+$/.test(t) || !/^\d/.test(t)) return NaN;
  const migliaia = (x: string, sep: string) => new RegExp(`^[1-9]\\d{0,2}(?:\\${sep}\\d{3})+$`).test(x);
  const p = t.includes("."), c = t.includes(",");
  if (p && c) {
    // l'ultimo separatore è quello dei decimali, l'altro deve fare gruppi di 3 cifre
    const [dec, mil] = t.lastIndexOf(",") > t.lastIndexOf(".") ? [",", "."] : [".", ","];
    const i = t.lastIndexOf(dec), intero = t.slice(0, i), d = t.slice(i + 1);
    if (intero.includes(dec) || !/^\d+$/.test(d) || !migliaia(intero, mil)) return NaN;
    return segno * Number(intero.split(mil).join("") + "." + d);
  }
  if (c) {
    const pezzi = t.split(",");
    if (pezzi.length === 2) return pezzi[0] && pezzi[1] ? segno * Number(pezzi[0] + "." + pezzi[1]) : NaN;
    return migliaia(t, ",") ? segno * Number(t.split(",").join("")) : NaN;
  }
  if (p) {
    const pezzi = t.split(".");
    if (pezzi.length === 2) {
      if (!pezzi[0] || !pezzi[1]) return NaN;
      return segno * (pezzi[1].length === 3 && migliaia(t, ".") ? Number(pezzi[0] + pezzi[1]) : Number(t));
    }
    return migliaia(t, ".") ? segno * Number(t.split(".").join("")) : NaN;
  }
  return segno * Number(t);
}

/** true se si sta ancora scrivendo (finisce con la virgola o il punto: «12,»): non è ancora un errore da mostrare. */
export const aMeta = (t: string): boolean => /[.,]$/.test(String(t).trim());

/** Numero valido o 0 (per i totali). */
export const dec0 = (s: unknown): number => {
  const v = parseDec(s);
  return v === null || Number.isNaN(v) ? 0 : v;
};

/** true se il testo è un importo valido (vuoto compreso se `vuotoOk`). */
export const importoValido = (s: unknown, vuotoOk = true): boolean => {
  const v = parseDec(s);
  return v === null ? vuotoOk : !Number.isNaN(v);
};

/** Numero → testo con la virgola (per riempire un campo). */
export const fmtDec = (v: number | null | undefined, vuotoSeZero = false): string =>
  v === null || v === undefined || Number.isNaN(v) || (vuotoSeZero && v === 0) ? "" : String(v).replace(".", ",");

/** Testo che si sta scrivendo in un campo importo: lascia solo cifre, una virgola/punto e il segno meno.
 *  NON converte la virgola in punto (così «12,5» resta «12,5» e la lettura la fa parseDec). */
export const pulisciImporto = (t: string): string => t.replace(/[^\d,.\-]/g, "");
