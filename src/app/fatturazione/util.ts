// Utilità condivise della sezione Fatturazione
import type { FattRiga } from "@/lib/api";

export const SOCIETA_LABEL: Record<string, string> = {
  genius: "Genius Lab",
  gingy: "Gingy",
  avantifiori: "Avantifiori Imm.",
};

/** Modalità di incasso proposte per società (15/10/2026): Gingy incassa anche da Booking/Airbnb, Avantifiori col bonifico BPM. */
export const MODALITA_SOCIETA: Record<string, string[]> = {
  genius: ["bonifico", "pos_sumup", "paypal", "contanti", "carta_stripe", "assegno"],
  gingy: ["bonifico", "pos_sumup", "carta_stripe", "booking", "airbnb", "contanti", "paypal"],
  avantifiori: ["bonifico", "contanti", "assegno"],
};

export const STATI: Record<string, { label: string; cls: string }> = {
  bozza: { label: "BOZZA", cls: "bg-orange-500 text-white font-semibold" },   // 26/11/2026: le bozze devono saltare all'occhio
  in_invio: { label: "In invio allo SdI…", cls: "bg-sky-100 text-sky-800" },
  // modalità manuale (Gingy / Avantifiori senza fornitore SdI automatico): XML pronto da caricare a mano
  da_trasmettere: { label: "Da trasmettere (XML)", cls: "bg-orange-500/15 text-orange-800 dark:text-orange-300" },
  inviata: { label: "Inviata allo SdI", cls: "bg-blue-500/15 text-blue-700 dark:text-blue-300" },
  consegnata: { label: "Consegnata", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  non_consegnata: { label: "Nel cassetto fiscale", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  scartata: { label: "Scartata", cls: "bg-red-500/15 text-red-700 dark:text-red-300" },
  // 05/12/2026 (revisione contabile, punti 8 e 9): rifiutata dalla PA (si storna con nota di credito, non si reinvia) e
  // invio senza risposta certa (prima di reinviare si controlla se lo SdI l'ha ricevuta)
  rifiutata: { label: "Rifiutata dal destinatario", cls: "bg-red-600 text-white font-semibold" },
  da_verificare: { label: "Invio da verificare", cls: "bg-amber-500 text-white font-semibold" },
  errore: { label: "Errore invio", cls: "bg-red-500/15 text-red-700 dark:text-red-300" },
  ricevuta: { label: "Ricevuta", cls: "bg-violet-500/15 text-violet-700 dark:text-violet-300" },
  // 16/10/2026: scontrini Gingy (archivio SimplyFatt) mostrati tra le emesse — documento commerciale già trasmesso all'AdE
  scontrino: { label: "Scontrino (AdE)", cls: "bg-teal-500/15 text-teal-800 dark:text-teal-200" },
};

export const MODALITA_LABEL: Record<string, string> = {
  contanti: "Contanti",
  pos_sumup: "POS SumUp",
  carta_stripe: "Carta (Stripe)",
  paypal: "PayPal",
  bonifico: "Bonifico",
  assegno: "Assegno",
  non_pagato: "Da pagare",
  booking: "Booking.com",
  airbnb: "Airbnb",
  // 17/10/2026: pagamenti ai fornitori (fatture ricevute), come risultano dall'estratto
  carta_credito: "Carta di credito",
  carta_debito: "Carta di debito",
  addebito_diretto: "Addebito diretto SDD",
  addebito_conto: "Addebito in conto (banca)",
  f24: "F24",
  compensazione: "Compensazione",
  nota_credito: "Nota di credito",
  chiusura_ufficio: "Chiusa d'ufficio (non riscontrata)",
};

/** Modalità per segnare pagata una fattura RICEVUTA: va scelta quella vera dell'estratto, mai un default (17/10/2026). */
export const MODALITA_RICEVUTE = ["bonifico", "carta_credito", "carta_debito", "addebito_diretto", "addebito_conto", "paypal", "pos_sumup", "contanti",
  "f24", "compensazione", "nota_credito", "assegno"];

export const TIPI_LABEL: Record<string, string> = {
  TD01: "Fattura",
  SCONTRINO: "Scontrino",
  TD04: "Nota di credito",
  TD05: "Nota di debito",
  TD06: "Parcella",
  TD24: "Fattura differita",
};

export function eur(v: number | string | null | undefined) {
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", useGrouping: "always" }).format(Number(v || 0));
}

export function dataIt(d: string | null | undefined) {
  if (!d) return "—";
  const [y, m, g] = d.slice(0, 10).split("-");
  return `${g}/${m}/${y}`;
}

// Stima dei totali lato client (il calcolo ufficiale lo rifà il backend al salvataggio)
export function stimaTotali(righe: FattRiga[]) {
  const gruppi = new Map<number, { imp: number; lordo: number; tuttiLordi: boolean }>();
  for (const r of righe) {
    if (!r.descrizione?.trim()) continue;
    const q = Number(r.quantita || 1);
    const al = Number(r.aliquota ?? 22);
    const sc = Number(r.sconto || 0);
    const ivato = r.prezzo_ivato !== null && r.prezzo_ivato !== undefined && String(r.prezzo_ivato) !== "";
    const pu = ivato ? Number(r.prezzo_ivato) / (1 + al / 100) : Number(r.prezzo_unitario || 0);
    const imp = Math.round(q * pu * (1 - sc / 100) * 100) / 100;
    const lordo = ivato ? Math.round(Number(r.prezzo_ivato) * q * (1 - sc / 100) * 100) / 100 : 0;
    const g = gruppi.get(al) || { imp: 0, lordo: 0, tuttiLordi: true };
    g.imp += imp;
    g.lordo += lordo;
    g.tuttiLordi = g.tuttiLordi && ivato;
    gruppi.set(al, g);
  }
  let imponibile = 0;
  let iva = 0;
  for (const [al, g] of gruppi) {
    if (g.tuttiLordi && al > 0) {
      const lordo = Math.round(g.lordo * 100) / 100;
      const imp = Math.round((lordo / (1 + al / 100)) * 100) / 100;
      imponibile += imp;
      iva += lordo - imp;
    } else {
      const imp = Math.round(g.imp * 100) / 100;
      imponibile += imp;
      iva += Math.round(imp * al) / 100;
    }
  }
  return { imponibile, iva, totale: Math.round((imponibile + iva) * 100) / 100 };
}

// Regime del margine (beni usati, art. 36 DL 41/1995): l'IVA è COMPRESA nel margine (prezzo - costo) e si calcola
// come margine × 22/122; con margine negativo niente IVA (metodo analitico).
export function ivaMargine(prezzo: number, costo: number | null | undefined, aliquota = 22) {
  const m = Math.round((Number(prezzo || 0) - Number(costo || 0)) * 100) / 100;
  const iva = m > 0 ? Math.round((m * aliquota / (100 + aliquota)) * 100) / 100 : 0;
  return { margine: m, iva };
}

// Nature IVA per le righe senza imposta, con il riferimento normativo proposto (FatturaPA 1.2.3, guida AdE v1.10)
export const NATURE_IVA: Record<string, { label: string; rif: string }> = {
  "N4": { label: "N4 esente (art. 10)", rif: "Operazione esente art. 10 DPR 633/1972" },
  "N3.4": { label: "N3.4 non imponibile art. 72 (ambasciate, organismi internaz.)", rif: "Operazione non imponibile art. 72 DPR 633/1972" },
  "N3.1": { label: "N3.1 non imponibile esportazione (art. 8)", rif: "Operazione non imponibile art. 8 c. 1 DPR 633/1972" },
  "N3.2": { label: "N3.2 cessione intracomunitaria", rif: "Operazione non imponibile art. 41 DL 331/1993" },
  "N2.2": { label: "N2.2 fuori campo / non soggetta (altri casi)", rif: "Operazione non soggetta" },
  "N2.1": { label: "N2.1 non soggetta art. 7 (servizi UE/extra UE)", rif: "Operazione non soggetta artt. 7-7septies DPR 633/1972" },
  "N1": { label: "N1 esclusa art. 15", rif: "Esclusa art. 15 DPR 633/1972" },
  "N7": { label: "N7 IVA assolta in altro Stato UE", rif: "" },
};

// Testo Unico IVA (D.Lgs. 10/2026), in vigore dal 01/01/2027: stessi codici natura, articoli nuovi. Allineato al
// backend (fatturazione.RIF_NATURA_2027): se cambi un articolo qui, cambialo anche lì. Il backend riallinea comunque
// da solo il riferimento all'era della DATA del documento, quindi queste etichette sono solo ciò che l'operatore vede.
const NATURE_IVA_2027: Record<string, { label: string; rif: string }> = {
  "N4": { label: "N4 esente (art. 37)", rif: "Operazione esente art. 37 D.Lgs. 10/2026" },
  "N3.4": { label: "N3.4 non imponibile art. 52 (ambasciate, organismi internaz.)", rif: "Operazione non imponibile art. 52 D.Lgs. 10/2026" },
  "N3.1": { label: "N3.1 non imponibile esportazione (art. 45)", rif: "Operazione non imponibile art. 45 c. 1 D.Lgs. 10/2026" },
  "N3.2": { label: "N3.2 cessione intracomunitaria (art. 39)", rif: "Operazione non imponibile art. 39 D.Lgs. 10/2026" },
  "N2.2": { label: "N2.2 fuori campo / non soggetta (altri casi)", rif: "Operazione non soggetta" },
  "N2.1": { label: "N2.1 non soggetta (art. 72 c. 7)", rif: "Operazione non soggetta art. 72 c. 7 lett. b D.Lgs. 10/2026" },
  "N1": { label: "N1 esclusa (art. 29)", rif: "Esclusa art. 29 D.Lgs. 10/2026" },
  "N7": { label: "N7 IVA assolta in altro Stato UE", rif: "" },
};

// true se la data del documento (YYYY-MM-DD) ricade nel Testo Unico IVA (>= 01/01/2027). Confronto di stringhe ISO.
export function tuIva(dataDoc?: string | null): boolean {
  return (dataDoc || "").slice(0, 10) >= "2027-01-01";
}
// Nature IVA (etichette + riferimento proposto) nell'era della data del documento.
export function natureIva(dataDoc?: string | null): Record<string, { label: string; rif: string }> {
  return tuIva(dataDoc) ? NATURE_IVA_2027 : NATURE_IVA;
}
// Il riferimento è uno dei nostri predefiniti (di una delle due ere)? Serve per decidere se riallinearlo quando
// cambia la natura: un testo scritto a mano dall'operatore non si tocca.
export function rifPreset(rif?: string | null): boolean {
  const r = rif || "";
  return !!r && (Object.values(NATURE_IVA).some((x) => x.rif === r) || Object.values(NATURE_IVA_2027).some((x) => x.rif === r));
}
// Articolo del regime del margine (beni usati) nell'era della data: art. 36 DL 41/1995 fino al 2026, art. 143 dal 2027.
export function rifMargine(dataDoc?: string | null): string {
  return tuIva(dataDoc) ? "art. 143 D.Lgs. 10/2026" : "art. 36 DL 41/1995";
}
