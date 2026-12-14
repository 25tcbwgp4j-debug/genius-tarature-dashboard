// TOTALI DEL CARRELLO CON SCONTO (14/12/2026, esame integrale lotto 3 punti 5 e 11). Stessa regola del backend
// (cassa_api: quantità × prezzo × (1 − sconto/100), arrotondato al centesimo): lo SCONTO È IN PERCENTUALE.
// Prima la riga del carrello mostrava quantità × prezzo senza sconto e la cassa del giorno sottraeva lo sconto come importo.

export type RigaConSconto = { quantita: number; prezzo: number; sconto?: number | null };

const r2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

/** Totale di una riga: quantità × prezzo × (1 − sconto%/100), al centesimo. */
export function totaleRiga(r: RigaConSconto): number {
  const sc = Math.min(100, Math.max(0, Number(r.sconto) || 0));
  return r2((Number(r.quantita) || 0) * (Number(r.prezzo) || 0) * (1 - sc / 100));
}

/** Totale del carrello: somma delle righe (come il backend, arrotondato al centesimo alla fine). */
export function totaleCarrello(righe: RigaConSconto[]): number {
  const sc = (r: RigaConSconto) => Math.min(100, Math.max(0, Number(r.sconto) || 0));
  return r2((righe || []).reduce((t, r) => t + (Number(r.quantita) || 0) * (Number(r.prezzo) || 0) * (1 - sc(r) / 100), 0));
}
