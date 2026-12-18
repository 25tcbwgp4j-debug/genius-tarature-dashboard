// Trattativa MePA di una sessione (18/12/2026): stessi stati di backend/mepa_sessione.py
export type MepaStato = "da_pubblicare" | "da_offrire" | "offerta_inviata" | "stipulata" | "non_aggiudicata";

export interface Mepa {
  stato: MepaStato;
  numero?: string; procedura?: string; cig?: string; cup?: string;
  oggetto?: string; referente?: string; note?: string;
  offerta_il?: string; termine_stipula?: string; stipulata_il?: string;
  giorni_pagamento?: number | string; split_payment?: boolean;
}

export const MEPA_STATI: Record<MepaStato, { label: string; color: string }> = {
  da_pubblicare: { label: "Da pubblicare (la apre l'ente)", color: "bg-amber-100 text-amber-900" },
  da_offrire: { label: "Pubblicata: offerta da inviare", color: "bg-red-100 text-red-900" },
  offerta_inviata: { label: "Offerta inviata, attesa stipula", color: "bg-sky-200 text-sky-900" },
  stipulata: { label: "Stipulata", color: "bg-emerald-100 text-emerald-900" },
  non_aggiudicata: { label: "Non aggiudicata", color: "bg-gray-200 text-gray-800" },
};

/** Testo del badge negli elenchi: «MePA 7043066 · Offerta inviata, attesa stipula». */
export const etichettaMepa = (m: Mepa) => `MePA${m.numero ? ` ${m.numero}` : ""} · ${(MEPA_STATI[m.stato] || MEPA_STATI.da_pubblicare).label}`;
