// ORARIO DI NEGOZIO per gli aggiornamenti automatici (01/01/2027, verifica integrale D2). Prima era lunedì-venerdì fisso in due
// copie (polling.ts e ChiamataInArrivo.tsx): a Capodanno le pagine aperte chiedevano dati ogni 20 s come in un giorno lavorativo.
// Chiuso: sabato, domenica e festivi (nazionali + 29/06 Santi Pietro e Paolo, patrono di Roma + Pasqua e Pasquetta),
// lo stesso ripiego di ~/wa-bridge/giro-genius/negozio_aperto.py. Nessuna chiamata in più: è calcolato nel browser.
// NB: le inOrarioNegozio(data, ora) di sessioni/[id]/EtichettaRitorno.tsx, sessioni/[id]/ProntoProgrammato.tsx e
// assistenza/scheda/Dialoghi.tsx sono altre funzioni (scelgono l'orario di un invio) e restano a parte.

const FISSI = new Set(["01-01", "01-06", "04-25", "05-01", "06-02", "06-29", "08-15", "11-01", "12-08", "12-25", "12-26"]);

/** Domenica di Pasqua (calendario gregoriano, algoritmo di Meeus/Jones/Butcher) come "MM-GG". */
export function pasqua(anno: number): string {
  const a = anno % 19, b = Math.floor(anno / 100), c = anno % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mese = Math.floor((h + l - 7 * m + 114) / 31), giorno = ((h + l - 7 * m + 114) % 31) + 1;
  return `${String(mese).padStart(2, "0")}-${String(giorno).padStart(2, "0")}`;
}

function pasquetta(anno: number): string {
  const [m, g] = pasqua(anno).split("-").map(Number);
  const d = new Date(Date.UTC(anno, m - 1, g + 1));
  return `${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

function partiRoma(quando: Date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Rome", weekday: "short", year: "numeric",
    month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(quando).map((x) => [x.type, x.value]));
  return { anno: Number(p.year), mg: `${p.month}-${p.day}`, giornoSett: p.weekday, minuti: (Number(p.hour) % 24) * 60 + Number(p.minute) };
}

/** true se il negozio è aperto quel GIORNO (ora di Roma): non sabato, domenica o festivo. */
export function giornoLavorativo(quando: Date = new Date()): boolean {
  const { anno, mg, giornoSett } = partiRoma(quando);
  return !["Sat", "Sun"].includes(giornoSett) && !FISSI.has(mg) && mg !== pasquetta(anno);
}

/** Orario di negozio (ora di Roma): giorno lavorativo, 9:00-19:30 (apertura 9:30-19:00). */
export function inOrarioNegozio(quando: Date = new Date()): boolean {
  const { minuti } = partiRoma(quando);
  return giornoLavorativo(quando) && minuti >= 9 * 60 && minuti < 19 * 60 + 30;
}
