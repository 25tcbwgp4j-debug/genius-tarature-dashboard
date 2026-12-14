// LETTURA DEGLI IMPORTI «ALL'ITALIANA» (14/12/2026, esame integrale lotto 3 punto 5): UN SOLO lettore per tutte le pagine.
// Prima ogni pagina aveva il suo `replace(",", ".")`: «99,50» diventava 9950, «1.234» 1,234 €, «150.50» 15050,
// «1.234,56» NaN. Ora si usa sempre parseDec (o dec0 per i totali), anche dentro DecInput.
// Modulo puro (niente React): lo usano anche i test (vitest) e i file non-client.

/** «12,50» · «12.50» · «1.234,50» · «1 234,5» · «1.234» · «€ 9,90» → numero; vuoto → null; testo non valido → NaN.
 *  Regole: con la virgola, la virgola è il decimale e i punti sono migliaia; senza virgola, più punti = migliaia;
 *  un solo punto seguito da esattamente 3 cifre e parte intera da 1 a 3 cifre (non «0») = migliaia («1.234» → 1234,
 *  «0.750» → 0,75); ogni altro punto singolo è il decimale («12.5», «150.50»). */
export function parseDec(s: string | number | null | undefined): number | null {
  if (s === null || s === undefined) return null;
  if (typeof s === "number") return Number.isFinite(s) ? s : NaN;
  let t = String(s).trim().replace(/[\s  ]/g, "").replace(/€/g, "").replace(/^−/, "-");
  if (t === "") return null;
  if (t.includes(",")) {
    if ((t.match(/,/g) || []).length > 1) return NaN;
    const [intera, dec] = t.split(",");
    // i punti prima della virgola devono essere migliaia vere («1.234,5»), non «1.2,5»
    if (intera.includes(".") && !/^-?\d{1,3}(\.\d{3})+$/.test(intera)) return NaN;
    if (dec.includes(".")) return NaN;
    t = `${intera.replace(/\./g, "")}.${dec}`;
  } else if ((t.match(/\./g) || []).length > 1) {
    if (!/^-?\d{1,3}(\.\d{3})+$/.test(t)) return NaN;     // «1.200.50» non è un importo: errore, non 0 né 120050
    t = t.replace(/\./g, "");
  } else if (/^-?[1-9]\d{0,2}\.\d{3}$/.test(t)) {
    t = t.replace(".", "");                              // «1.234» = milleduecentotrentaquattro
  }
  if (!/^-?\d*\.?\d*$/.test(t) || t === "-" || t === "." || t === "-.") return NaN;
  return Number(t);
}

/** Numero valido o 0 (per i totali). */
export const dec0 = (s: string | number | null | undefined): number => {
  const v = parseDec(s);
  return v === null || Number.isNaN(v) ? 0 : v;
};

/** true se il testo è un importo valido (vuoto compreso se `vuotoOk`). */
export const importoValido = (s: string | number | null | undefined, vuotoOk = true): boolean => {
  const v = parseDec(s);
  return v === null ? vuotoOk : !Number.isNaN(v);
};

/** Numero → testo con la virgola (per riempire un campo). */
export const fmtDec = (v: number | null | undefined, vuotoSeZero = false): string =>
  v === null || v === undefined || Number.isNaN(v) || (vuotoSeZero && v === 0) ? "" : String(v).replace(".", ",");

/** Testo che si sta scrivendo in un campo importo: lascia solo cifre, una virgola/punto e il segno meno.
 *  NON converte la virgola in punto (così «12,5» resta «12,5» e la lettura la fa parseDec). */
export const pulisciImporto = (t: string): string => t.replace(/[^\d,.\-]/g, "");
