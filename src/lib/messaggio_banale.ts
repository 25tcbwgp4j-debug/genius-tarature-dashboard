// MESSAGGIO «BANALE» (01/01/2027, verifica integrale D5): «👍», «Grazie, riferisco», «Buon anno !!!» non aspettano una
// risposta. Criterio di partenza di ~/wa-bridge/giro-genius/filtro_banale.py (il risponditore del server), con in più auguri e
// «riferisco», ma senza le conferme (vedi CONFERME). Una sola parola fuori elenco, un «?» o un allegato e la chat resta tra quelle che aspettano.

const BANALI = new Set(["ok", "okay", "va bene", "perfetto", "grazie", "grazie mille", "grazie a lei", "mille grazie", "ok grazie",
  "ricevuto", "si", "certo", "top", "thanks", "thank you"]);
const CHIUSURA = new Set(["ok", "okay", "okk", "okei", "oki", "grazie", "grz", "graz", "mille", "perfetto", "perfetta", "va", "bene",
  "benissimo", "ottimo", "d", "accordo", "daccordo", "a", "domani", "presto", "dopo", "lei", "anche", "voi", "buona", "buon", "giornata",
  "serata", "domenica", "lavoro", "weekend", "saluti", "cordiali", "ricevuto", "si", "certo", "top", "thanks", "thank", "you", "fatto",
  "tutto", "chiaro", "gentilissimo", "gentilissima", "gentilissimi", "gentili", "ci", "vediamo", "sentiamo", "mi", "organizzo",
  "allora", "ciao", "e", "di", "nuovo", "cmq", "comunque",
  // 01/01/2027: auguri e «riferisco» (Panoramica del 01/01)
  "anno", "felice", "auguri", "tanti", "buone", "feste", "natale", "pasqua", "riferisco", "riferiro", "altrettanto", "molte", "tante"]);
// 01/01/2027 (revisione Tarature): «Sì», «Ok», «Va bene», «Certo», «Perfetto», «D'accordo», «Fatto» possono essere
// l'accettazione di un preventivo o la risposta a una nostra domanda: con una di queste parole il messaggio resta visibile.
const CONFERME = new Set(["ok", "okay", "okk", "okei", "oki", "si", "certo", "perfetto", "perfetta", "va", "bene", "benissimo",
  "ottimo", "accordo", "daccordo", "d", "fatto", "top", "chiaro", "organizzo"]);
const TIPI_BANALI = new Set(["sticker", "reaction", "revoked", "e2e_notification", "notification_template"]);

function norm(t: string): string {
  return t.normalize("NFD").replace(/\p{Mn}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}@.+\- ]/gu, " ").replace(/\s+/g, " ").trim()
    .replace(/^[ .]+|[ .]+$/g, "");
}

/** true se il messaggio del cliente è solo un ringraziamento, un augurio o un'emoji (mai una conferma) e non chiede nulla. */
export function messaggioBanale(testo: string | null | undefined, tipo?: string | null, conAllegato = false): boolean {
  if (tipo && TIPI_BANALI.has(tipo.toLowerCase())) return true;
  if (conAllegato || (tipo && !["chat", "text", "testo"].includes(tipo.toLowerCase()))) return false;
  const corpo = (testo || "").trim();
  if (!corpo || !/[\p{L}\p{N}]/u.test(corpo)) return true;            // vuoto o solo emoji
  if (corpo.includes("?")) return false;
  const n = norm(corpo);
  const parole = n.split(" ").map((p) => p.replace(/^[.\-+]+|[.\-+]+$/g, "")).filter(Boolean);
  if (parole.some((p) => CONFERME.has(p))) return false;              // può essere un «sì» al preventivo
  if (BANALI.has(n)) return true;
  return parole.length > 0 && parole.length <= 6 && parole.every((p) => CHIUSURA.has(p));
}
