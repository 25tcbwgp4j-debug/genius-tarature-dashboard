// SCHEDE DI ASSISTENZA Apple (ex FileMaker) — client delle API /api/assistenza (02/10/2026).
import { fetchAPI, type ApiError } from "@/lib/api";
import type { EstimateLine } from "@/lib/assistenza-preventivo";
import type { CoperturaScheda, DifettoApple, GsxDispositivo } from "@/lib/gsx";
import { euro as euroFmt } from "@/lib/formato";   // 14/12/2026 (lotto 3 punto 5): un solo formato euro

export type StatoScheda = "in_arrivo" | "da_preventivare" | "preventivo_inviato" | "accettato" | "rifiutato" | "pronto" | "consegnato" | "annullata";
export interface Fase { il: string; operatore?: string | null; sede?: string | null }
/** 26/10/2026: un ricambio della scheda (cosa, link, ordine, arrivo previsto, stato). */
export interface RicambioAtteso {
  cosa?: string | null; link?: string | null; ordine?: string | null; fornitore?: string | null; nota?: string | null;
  ordinato_il?: string | null; arrivo_previsto?: string | null; arrivato_il?: string | null; stato?: "da_ordinare" | "richiesto" | "ordinato" | "arrivato";
  richiesto_il?: string | null; richiesto_da?: string | null;
}

export interface SchedaBreve {
  id: string; numero: number; sigla: string; origine: string; sola_lettura: boolean; azienda: string | null; nominativo: string | null;
  telefono: string | null; email: string | null; prodotto: string | null; modello: string | null; seriale: string | null; difetto: string | null;
  stato: StatoScheda; preventivo_esito: string; preventivo_totale: number | null; totale_lavorazione: number | null; acconto: number | null;
  ritirato: string | null; consegna_modo: string | null; tecnico: string | null; fasi: Record<string, Fase>; created_at: string;
  // 05/10/2026 (§10, migr. 092)
  famiglia?: string | null; anno?: number | null; tecnico_verifica?: string | null; tecnico_riparazione?: string | null;
  verifica_stato?: "da_assegnare" | "in_corso" | "chiusa" | null; riparazione_stato?: string | null; ricambi_attesi?: RicambioAtteso[] | null;
  /** 28/10/2026: WhatsApp della scheda NON consegnati negli ultimi 14 giorni */
  wa_falliti?: { il: string; numero: string | null; errore: string | null; testo: string; stato?: "annullato" | "non consegnato" }[];
  /** 05/12/2026 (revisione Apple): mail della scheda RIMBALZATE (ultimi 30 giorni), PRONTO non arrivato al cliente,
   *  contatti con un errore probabile (email storpiata, numero noto senza WhatsApp: avviso non bloccante) */
  mail_rimbalzate?: { il: string; a: string | null; oggetto: string | null; motivo: string | null }[];
  pronto_non_comunicato?: boolean; avvisi_contatti?: string[];
  /** 27/10/2026: verifica del titolare sui preventivi del banco */
  preventivo_verifica?: { stato: "richiesta" | "approvato" | "da_correggere"; richiesta_da?: string; richiesta_il?: string; nota?: string | null;
    risposta?: string | null; risposta_da?: string; risposta_il?: string } | null; passaggio?: { da: string; a: string; testo: string; il: string; letto_il: string | null } | null;
  /** 11/11/2026 (Christian): DATI DEL CLIENTE (importanti = tentare il recupero, NON formattare · formattabile) */
  dati_cliente?: DatiCliente | null; dati_cliente_nota?: string | null;
  backup_disco?: string | null; backup_disco_il?: string | null; backup_disco_da?: string | null;   /* 10/12/2026 migr. 252 */ rimontaggio?: string | null; riparazione_stato_il?: string | null;
  /** 15/11/2026: ultimo cambiamento della scheda (giorni di fermo reali in «Schede ferme») */
  updated_at?: string | null;
  /** 15/11/2026 (Christian): segnata «DA GESTIRE» con la nota di gestione, chi e quando (migr. 216) */
  gsx_aperta_il?: string | null; gsx_aperta_da?: string | null; gsx_riparazione_apple?: string | null;
  gsx_non_serve?: { da?: string; il?: string; motivo?: string } | null;   // 07/12/2026: riparazione da NON aprire in GSX (titolare)   // 16/11/2026: riparazione ufficiale aperta in GSX
  da_gestire?: boolean | null; nota_gestione?: string | null; da_gestire_il?: string | null; da_gestire_da?: string | null;
}
export type DatiCliente = "importanti" | "formattabile";
export interface Evento { id: string; tipo: string; descrizione: string; operatore: string | null; creato_da: string | null; created_at: string; dati?: Record<string, unknown> }
export interface Anagrafica { id: string; denominazione: string; piva?: string | null; cf?: string | null; telefono?: string | null; email?: string | null;
  referente?: string | null; indirizzo?: string | null; cap?: string | null; comune?: string | null; provincia?: string | null; paese?: string | null;
  sdi?: string | null; pec?: string | null; tipo_cliente?: "privato" | "azienda" | "rivenditore" | null; vuole_fattura?: boolean | null;
  cellulare?: string | null; cellulare_whatsapp?: string | null; email_contabilita?: string | null; email_altre?: string | null; email_cc?: string | null; no_whatsapp?: boolean | null; no_whatsapp_nota?: string | null; no_etichette?: boolean | null; no_etichette_nota?: string | null; lingua_doppia?: boolean | null;
  /** 20/11/2026: id numerico della chat Telegram del cliente (le comunicazioni partono anche lì) */
  telegram?: string | null;
  sped_presso?: string | null; sped_indirizzo?: string | null; sped_cap?: string | null; sped_comune?: string | null; sped_provincia?: string | null;
  note_cliente?: string | null; origine?: string | null; corriere_default?: string | null; pagamento_default?: string | null;
  telefoni_altri?: string | null; consegna_default?: string | null; ritiro_prenotazione?: boolean | null; ritorno_corriere?: string | null;
  /** 28/10/2026: chi paga le spedizioni e le spese che la scheda nuova mette da sola */
  spedizioni_carico?: "noi" | "cliente" | "misto" | null; spedizione_tipo_default?: "ar" | "solo_ritiro" | "solo_ritorno" | null; spedizione_importo_default?: number | string | null;
  /** 15/11/2026 (piano 1.6): pagamento a fine mese (in fatt_anagrafiche.dati; lo cambia solo il titolare) */
  pagamento_mensile?: boolean | null; dati?: { pagamento_mensile?: boolean | null } | null }
export interface SchedaCliente extends Anagrafica { schede: { id: string; sigla: string; prodotto: string | null; modello: string | null; difetto: string | null; stato: string; created_at: string }[] }
/** 18/12/2026 (Christian): voce che va SOLO in fattura/scontrino (mai nel preventivo): descrizione MAIUSCOLA, prezzo IVA compresa */
export type VoceSoloFattura = { t: string; p: number };
export const KIT_ADESIVI: VoceSoloFattura = { t: "KIT ADESIVI REINSTALLAZIONE DISPLAY E RIASSEMBLAGGIO", p: 16 };

export interface Scheda extends SchedaBreve {
  /** 14/12/2026 (D7): scheda chiusa o pagata → l'operatore corregge solo intestazione, telefono, email, seriale/IMEI e note */
  blocco_d7?: { motivo: string; campi_modificabili: string[]; chiusa: boolean } | null;
  /** 11/11/2026: chi/quando ha scelto i dati · proposta dai testi (solo visiva) · nota per il cliente all'esito · ultimo stato riparazione */
  dati_cliente_il?: string | null; dati_cliente_da?: string | null; dati_cliente_chiesto_il?: string | null; dati_cliente_chiesto_da?: string | null; dati_cliente_proposta?: { valore: DatiCliente; motivo: string } | null;
  nota_cliente_esito?: string | null; riparazione_stato_da?: string | null;
  attesa_cliente_il?: string | null; attesa_cliente_nota?: string | null;
  /** 15/11/2026 (piano 0.2, 63407): lavorazione confermata dal tecnico a «riparazione finita» */
  lavorazione_confermata_il?: string | null; lavorazione_confermata_da?: string | null;
  /** 27/10/2026 (63182): calcolati dal backend (stessa regola di pronto, PDF, mail) */
  totale_dovuto?: number; esito_pronto?: string;
  /** 18/12/2026 (Christian): voci SOLO IN FATTURA (kit adesivi iMac € 16): mai nel preventivo, sempre in scontrino/fattura e nel dovuto */
  voci_solo_fattura?: VoceSoloFattura[] | null; totale_solo_fattura?: number; seriale_nuovo?: string | null; imei_nuovo?: string | null; consegna_effettiva?: "ritiro" | "spedizione";
  /** 12/11/2026: ultima lettura Apple GSX salvata nella scheda (Decodifica): dispositivo, garanzia, ricambi col preventivo pronto, riparazioni GSX */
  gsx?: GsxDispositivo | null; gsx_letto_il?: string | null; difetto_apple?: DifettoApple[] | null; copertura?: CoperturaScheda | null;
  anagrafica_id: string | null; referente: string | null; telefono_referente: string | null; indirizzo_spedizione: string | null; imei: string | null;
  acquistato_il: string | null; anno_garanzia: string | null; password_dispositivo: string | null; apple_id: string | null; password_apple_id: string | null;
  /** 30/10/2026: notifiche da gestire APERTE della scheda */
  notifiche_gestire?: NotificaGestire[];
  dispositivi_aggiuntivi?: { n: number; descrizione: string; da?: string; il?: string; tolto_il?: string | null }[];
  accessori: string | null; note: string | null; note_interne: string | null; trova_il_mio?: "attivo" | "risolto" | "non_necessario" | null; riconsegna_nota?: string | null; promemoria?: string | null; ricevuta_da_inviare?: boolean; cliente_no_whatsapp?: string | null; cliente_telegram?: string | null; cliente_no_etichette?: string | null; lingua_doppia?: boolean | null; lingua_doppia_effettiva?: boolean; lingua_doppia_suggerita?: boolean; cliente_paese?: string | null; cliente_paese_nome?: string | null; cliente_lingua?: string | null; cliente_lingua_nome?: string | null; lingua_automatica?: boolean; passaggio?: { da: string; a: string; testo: string; il: string; letto_il: string | null; letto_da: string | null } | null; comunicazione_cliente?: string | null; recensione_stato?: "inviata" | "non_inviare" | null; recensione_il?: string | null; pronto_prog_il?: string | null; pronto_prog_stato?: string | null; pronto_prog_esito?: string | null; pronto_prog_eseguito_il?: string | null; pronto_prog_da?: string | null;
  preventivo_prog_il?: string | null; preventivo_prog_stato?: string | null; preventivo_prog_esito?: string | null; preventivo_prog_eseguito_il?: string | null; preventivo_prog_da?: string | null; preventivo_prog_cambiato?: boolean;
  preventivo_prog_body?: { tipo?: string | null; nota?: string | null; invia_mail?: boolean; invia_wa?: boolean } | null; preventivo_righe: EstimateLine[]; preventivo_testo: string | null;
  lavorazione: string | null; esito: string | null; ricambi: string | null; pagamento_modo: string | null; pagamento_abituale?: string | null; operatore_accettazione: string | null;
  scontrino_id: string | null; fattura_id: string | null; documento_id: string | null; numero_interno: string | null; token_pubblico: string;
  eventi: Evento[]; preventivi: { id: string; tipo: string; testo: string; totale: number; inviato_a: string | null; inviato_il: string | null; operatore: string | null; created_at: string }[];
  spedizioni: { id: string; carrier: "UPS" | "DHL" | "GLS" | null; direction: string; tracking: string; pickup_prn: string | null; pickup_date: string | null;
    pickup_location: "cliente" | "lab" | null; status: string | null; test_mode: boolean; tracking_url: string | null; created_at: string; pickup_error: string | null;
    cost: number | null }[];
  precedente: { id: string; sigla: string } | null; successiva: { id: string; sigla: string } | null;
  collegamenti: {
    scontrino?: { id: string; stato: string; totale: number; numero_rt?: string | null; data_rt?: string | null; pagamenti?: { importo: number; modalita: string }[] } | null;
    fattura?: FatturaCollegata | null; documento?: { id: string; tipo?: string; sigla: string; stato: string; totale: number } | null;
    /** 24/10/2026: altre fatture che citano la scheda, bonifici arrivati con la scheda in causale, come risulta pagata */
    altre_fatture?: FatturaCollegata[]; combinata?: { id: string; sigla: string; stato: string; prodotto: string | null; rif_cliente: string | null; impacchettato?: boolean | null }[]; ex_schede?: ExScheda[]; /** 13/11/2026: doppio importo attivo per questa scheda (scheda o anagrafica) */ preventivo_imponibile?: boolean; preventivo_imponibile_cliente?: boolean; bonifici?: { id: string; data: string; importo: number; ordinante: string | null; causale: string | null; stato: string }[];
    pagamento?: { il: string | null; modo: string | null; fonte: string; rimborso?: { importo: number; note_credito: string } } | null;
    note_credito?: { id: string; numero: string; data: string; totale: number }[] };
  anagrafica: Anagrafica | null; etichetta_stato: string; prova: boolean;
  /** 16/12/2026 (Christian, 63739): «non riparabile alla verifica» (calcolato dal backend, vedi nonRiparabileVerifica) */
  non_riparabile_verifica?: boolean;
  // v2 (04-05/10/2026)
  famiglia: string | null; modello_fonte: string | null; modello_da_scheda: string | null; con_alimentatore: boolean | null;
  /** 30/11/2026 (migr. 227): dispositivo già reimpacchettato per la spedizione */ impacchettato?: boolean | null; impacchettato_il?: string | null; impacchettato_da?: string | null;
  preventivo: { diagnosi?: string; note?: string; imponibile?: boolean | null } | null; preventivo_stato: string | null; preventivo_operatore: string | null;
  preventivo_inviato_il: string | null; preventivo_inviato_da: string | null; ricambi_stato: string | null; ricambi_arrivo_previsto: string | null;
  ricambi_fornitore: string | null; ricambi_nota: string | null; esito_motivo: string | null;
  /** 24/10/2026 (migr. 128) */ conto_vendita?: boolean; conto_vendita_prezzo?: number | null; conto_vendita_carico?: number | string | null; conto_vendita_margine?: number | null; spedizione_combinata?: string | null; rif_cliente?: string | null; ddt_cliente?: string | null; schede_precedenti?: string | null; arrivo_modo?: string | null; conto_vendita_valutazione?: number | null; conto_vendita_sito?: { codice: string | null; descrizione: string; prezzo: number; aggiornato: string; url: string } | null; tecnico_verifica: string | null; note_verifica: string | null;
  tecnico_riparazione: string | null; note_riparazione: string | null; spedizione_tipo: string | null; spedizione_importo: number | null;
  chiusura: string | null; consegna_corriere: "noi" | "cliente" | null;
  verifica_assegnata_il: string | null; verifica_assegnata_da: string | null; verifica_chiusa_il: string | null; verifica_chiusa_da: string | null;
  riparazione_assegnata_il: string | null; preventivo_risposta_canale: string | null; preventivo_risposta_il: string | null;
  avanzamento: Avanzamento; saldo: number; pagata: boolean; comunicazioni: Comunicazione[]; wa_linea_attiva: boolean;
  preventivo_totale: number | null; opencore_avviso?: string | null; voci_lavorazione?: VoceLavorazione[];
  /** 15/11/2026 (piano 6.1): modello tecnico CONFERMATO (hw.model), proposta annunciata dal Mac, versioni di macOS, ultimo
   *  annuncio, stato della lavorazione OpenCore, campi dell'accettazione OpenCore e condizioni permanenti del cliente */
  hw_model?: string | null; hw_model_annunciato?: string | null; hw_model_annunciato_il?: string | null;
  opencore_versioni?: OpencoreVersioni | null; mac_annuncio?: MacAnnuncio | null; lavorazione_stato?: LavorazioneStato | null;
  opencore_password_provata?: boolean | null; opencore_dati_conservare?: boolean | null; condizioni_cliente?: CondizioniCliente | null;
}
/** 15/11/2026: versioni di macOS del modello (tabella OCLP da hw.model, o dal nome commerciale). */
export interface OpencoreVersioni { ufficiale?: string | null; consigliata?: string | null; grafica?: string | null; note?: string | null; nome?: string | null;
  hw_model?: string | null; fonte?: string | null; /** versione promessa nel preventivo PIÙ NUOVA della consigliata (es. «SONOMA») */ oltre_consigliata?: string | null }
/** 15/11/2026: ultimo annuncio del Mac in lavorazione (5 ACCESSO / vai.command). */
export interface MacAnnuncio { utente?: string | null; ip?: string | null; ip_mittente?: string | null; ip_diverso?: boolean | null; macos?: string | null;
  nome_mac?: string | null; quando?: string | null; creato_il?: string | null; hw_model?: string | null; seriale?: string | null }
/** 15/11/2026: a che punto è la lavorazione OpenCore (la scrive la sessione «opencore»). */
export interface LavorazioneStato { fase?: string | null; testo?: string | null; azione_christian?: string | null; chiavetta?: string | null; aggiornato_il?: string | null }
/** 15/11/2026 (piano 1.6): condizioni permanenti del cliente dall'anagrafica. */
export interface CondizioniCliente { pagamento_mensile: boolean; no_etichette: boolean; no_etichette_nota: string | null; no_whatsapp: boolean;
  /** 03/12/2026 (Gianni Gallo): a riparazione finita si spedisce subito con la fattura da incassare («Riconsegno io»). */
  spedisci_fattura_da_incassare?: boolean }
/** 15/11/2026: riga del riquadro «Mac in lavorazione» (GET /api/assistenza/mac-in-lavorazione). */
export interface MacInLavorazione { id: string; sigla: string; numero: number; stato: StatoScheda; azienda: string | null; nominativo: string | null;
  prodotto: string | null; modello: string | null; seriale: string | null; hw_model: string | null; riparazione_stato: string | null;
  tecnico_riparazione: string | null; lavorazione_stato: LavorazioneStato | null; versioni: OpencoreVersioni | null }
export interface Passo { codice: string; etichetta: string; stato: "fatto" | "attuale" | "da_fare" | "saltato"; dettaglio: string;
  /** 04/11/2026 (Christian): giorno e ora del passo */
  quando?: string | null }
/** 04/11/2026 (Christian): una riga della lavorazione effettuata, copia della riga del preventivo */
export interface VoceLavorazione { chiave: string; testo: string; importo: number | null; tipo: string; aggiuntivo: boolean;
  stato: "accettata" | "non_accettata" | "non_fatta" | "attesa" }
/** 11/11/2026 (Christian): SITUAZIONE ATTUALE del dispositivo (chi ce l'ha, cosa si aspetta, da quando) — assistenza_v2.situazione */
export interface Situazione { titolo: string; dettaglio: string; chi: string; da: string | null; tono: "verde" | "ambra" | "rosso" | "blu" | "grigio" }
export interface Avanzamento { passi: Passo[]; attuale: string | null; situazione?: Situazione;
  /** 26/10/2026: blocco «trova» = «Trova il mio» attivo; riconsegna = cosa si riconsegna davvero (es. solo l'hard disk) */
  prossimo: { azione?: string; testo?: string; blocco?: string; riconsegna?: string; avviso?: string; poi?: string; alternativa?: string } }
export interface Comunicazione { id: string; tipo: string; canale: "mail" | "whatsapp" | "telegram"; descrizione: string; created_at: string; operatore: string | null;
  esito: string | null; a: string | null; testo: string | null; link: string | null; oggetto: string | null }
export interface VoceProposta { id: string; intervento: string; ipotesi: string | null; descrizione: string; prezzo: number | null; scontato_da: number | null;
  nota: string | null; da_verificare: boolean; fonte: string | null; modello: string | null; modello_chiave?: string | null; aggiornato_il: string | null; tipo_ricambio: string | null;
  /** 23/11/2026: regola generale dei prezzi (listino Apple al pubblico + GSX): prezzo a noi, Apple, nostro al pubblico */
  riferimento?: RiferimentoPrezzi | null; nota_prezzi?: string | null }
/** 23/11/2026 (Christian, 63500): a_noi = il più basso fra Apple al pubblico e GSX +10% (IVA inclusa); a_noi_netto = quello che ci fattura il centro Apple */
export interface RiferimentoPrezzi { apple: number | null; gsx: number | null; gsx_ivato: number | null; a_noi: number; a_noi_netto: number;
  a_noi_da: "apple" | "gsx"; proposto: number; listino: number }
export interface ModelloVoci { chiave: string; nome: string; anno: number | null; pollici: number | null; voci: number }
/** COMBO «1ª + 2ª ipotesi abbinate» dello stesso intervento e modello (+ 3ª aggiungibile) — 05/10/2026 §10.2 */
export interface Combo { fonte?: string;  modello_chiave: string | null; modello: string | null; intervento: string; etichetta: string;
  /** 12/11/2026: combo dai prezzi GSX letti alla Decodifica (fonte «gsx»), o nota di confronto sulla combo del listino */
  gsx_letto_il?: string | null; nota_gsx?: string | null; codice?: string | null; costo_gsx?: number | null;
  riferimento?: RiferimentoPrezzi | null;
  uno: VoceProposta | null; due: VoceProposta | null; tre: VoceProposta | null;
  /** 04/11/2026 (Christian): aggiornamento OpenCore, voce fissa senza ipotesi (con «tre» come extra) */
  fissa?: VoceProposta | null;
  /** 06/11/2026 (Christian): OpenCore, voce fissa UNICA installazione + dati (€ 119) per chi accetta a voce, senza opzione */
  unica?: VoceProposta | null;
  /** 26/10/2026: Touch ID da sostituire insieme alla scheda logica ufficiale (MacBook con Touch ID) */
  due_touch_id?: VoceProposta | null; totale_2?: number | null }
export interface Proposte { modello_nome?: string | null; modello_come?: string;  modello_chiave: string | null; famiglia: string | null;
  fonte: "modello" | "famiglia" | "tutte" | "vicino" | "ricerca" | "modello_scelto" | "filtro" | ""; nota?: string; vicini?: ModelloVoci[];
  voci: VoceProposta[]; combo: Combo[]; pollici_scheda?: number | null; anno_scheda?: number | null;
  /** 29/11/2026 (Christian): Mac dedotto dal solo prodotto (senza anno né seriale) fra più modelli: il banco deve scegliere */
  modello_incerto?: boolean; modelli_candidati?: { chiave: string; nome: string; anno?: number | null; pollici?: number | null }[];
  filtri?: { pollici: number[]; anni: number[]; modelli: ModelloVoci[] };
  interventi: { codice: string; etichetta: string; voci: number }[];
  /** 06/11/2026 (Christian): con la ricerca libera, le righe dei preventivi già fatti (accettati o no) che la contengono */
  storico?: RigaStorico[] }
export interface RigaStorico { numero: number; prodotto: string | null; esito: string | null; data: string; testo: string; prezzo: number | null }
export interface GruppoProdotti { gruppo: string; famiglia: string; voci: string[] }
export type FatturaCollegata = { id: string; numero: string | null; stato: string; totale: number; data?: string | null; pagamento_stato?: string | null;
  pagamento_modalita?: string | null; pagato_il?: string | null; tipo_documento?: string | null };
export interface FaseCruscotto { codice: string; etichetta: string; n: number; tecnici: { tecnico: string; n: number }[];
  /** 24/10/2026: sottosezioni cliccabili (in arrivo, da ritirare, da spedire) */
  sotto?: { codice: string; etichetta: string; n: number }[] }
/** 15/11/2026: gruppo del cruscotto compatto (Da gestire · Lavoro · Preventivi · Pronti · Oggi), voci = codici delle fasi */
export interface GruppoCruscotto { codice: string; titolo: string; voci: string[] }
export interface TestoStandard { id: string; titolo: string; categoria: string; uso: "cliente" | "interno"; famiglie: string[]; interventi: string[]; testo: string;
  prezzi_da_verificare: boolean }
export interface ConfigAssistenza { operatori_abilitati: boolean; numerazione_live: boolean; ultimo_numero_filemaker: number | null; admin: boolean;
  visibile: boolean; email_test: string | null; stati: { codice: StatoScheda; etichetta: string }[];
  famiglie: { codice: string; etichetta: string }[]; tecnici: { codice: string; nome: string; attivo: boolean }[]; spedizione_default: { ar?: number };
  prodotti?: GruppoProdotti[]; riparazione_stati?: { codice: string; etichetta: string }[]; canali_risposta?: { codice: string; etichetta: string }[];
  /** 01/11/2026: commissione PayPal a carico del cliente (dal backend, paypal_commissione: 3,40% + 0,35 €) */
  paypal_fee?: PaypalFee }
export { lordoPaypal, type PaypalFee } from "./paypal-commissione";
import type { PaypalFee } from "./paypal-commissione";
export interface VoceListino { id: string; label: string; intervention: string; price: number | null; is_shipping: boolean }
export interface Coppia { id: string; label: string; first_line: { t: string; nota?: string }; second_line: { t: string; nota?: string } }
export interface Seriale { seriale: string; codice: string | null; modello: string | null; famiglia: string | null; visti: number; nota: string | null;
  precedenti: SchedaBreve[]; prezzi?: { intervention: string; price: number; basis: string; jobs: number }[];
  /** da dove viene il modello proposto: «scheda_precedente» (stesso seriale già passato) o «seriale» (decodifica) */
  fonte: "scheda_precedente" | "seriale" | null; fonte_testo: string; da_scheda: string | null; decodificato: string | null; famiglia_menu: string | null;
  prodotto_menu?: string | null; anno?: number | null }
export interface Esito { programmato?: string; prova?: boolean; mail?: string; whatsapp?: string; telegram?: string; whatsapp_testo?: string; whatsapp_link?: string | null;
  /** 15/11/2026 (piano 5.4): scheda salvata PRONTO ma né mail né WhatsApp sono partiti */
  pronto_non_comunicato?: boolean }

const j = (body: unknown) => ({ method: "POST", body: JSON.stringify(body) });

export const assConfig = (): Promise<ConfigAssistenza> => fetchAPI("/api/assistenza/config");
export const assSetConfig = (b: { operatori_abilitati: boolean }): Promise<ConfigAssistenza> => fetchAPI("/api/assistenza/config", { method: "PATCH", body: JSON.stringify(b) });
export const assCruscotto = (): Promise<{ fasi: FaseCruscotto[]; gruppi?: GruppoCruscotto[]; sotto_in_riga?: Record<string, string[]>; tecnici: { codice: string; nome: string }[]; richieste_nuove?: number;
  novita?: { id: string; sigla: string; cliente: string | null; prodotto: string | null; tipo: "accettato" | "rifiutato"; il: string; canale: string | null; richiesta: string | null }[];
  avvisi?: AvvisoDashboard[]; notifiche?: NotificaGestire[]; per_tecnico?: CaricoTecnico[] }> => fetchAPI("/api/assistenza/cruscotto");
/** 29/10/2026: «I miei lavori» — carico di ogni tecnico (fasi tec_*) */
export interface CaricoTecnico { tecnico: string; n: number; sotto: { codice: string; etichetta: string; n: number }[] }
/** 27/10/2026: quello che è stato fatto in automatico / da Claude, banner sul banco finché non si clicca «Ho visto». */
export interface AvvisoDashboard { id: string; created_at: string; updated_at?: string; titolo: string; scheda_id: string | null; sigla?: string | null;
  origine: string; fonte?: "gestionale" | "skill"; livello: "info" | "attenzione" | "errore"; visto_il: string | null; visto_da: string | null;
  voci: { icona: string; testo: string; link?: string; il?: string }[];
  /** 27/10/2026: pulsante sul banner (es. Gianni Gallo: spedisci + fattura da incassare) */
  azione?: { tipo: "spedisci_fattura"; etichetta?: string } | null }
/** 30/10/2026 (Christian): NOTIFICA DA GESTIRE — LETTA e CHIUSA sono stati separati; resta visibile finché non è chiusa con l'esito. */
export interface NotificaGestire { id: string; created_at: string; updated_at?: string; scheda_id: string | null; sigla?: string | null;
  cliente?: string | null; prodotto?: string | null; titolo: string; storia: string | null; da_fare: string | null;
  livello: "info" | "attenzione" | "urgente" | "blocco"; creata_da: string | null; letta_il: string | null; letta_da: string | null;
  chiusa_il: string | null; chiusa_da: string | null; esito: string | null; telegram_inviato?: boolean; fonte?: "gestionale" | "skill" }
export const assNotifiche = (stato: "aperte" | "chiuse" | "tutte" = "aperte", schedaId?: string): Promise<{ notifiche: NotificaGestire[] }> =>
  fetchAPI(`/api/assistenza/notifiche-gestire?stato=${stato}${schedaId ? `&scheda_id=${encodeURIComponent(schedaId)}` : ""}`);
export const assNotificheConteggio = (): Promise<{ aperte: number }> => fetchAPI("/api/assistenza/notifiche-gestire/conteggio");
export const assNotificaCrea = (b: { titolo: string; storia?: string; da_fare?: string; livello: NotificaGestire["livello"]; scheda_id?: string; telegram?: boolean; operatore: string }): Promise<NotificaGestire> =>
  fetchAPI("/api/assistenza/notifiche-gestire", j(b));
export const assNotificaLetta = (id: string, operatore: string): Promise<NotificaGestire> => fetchAPI(`/api/assistenza/notifiche-gestire/${id}/letta`, j({ operatore }));
export const assNotificaChiudi = (id: string, esito: string, operatore: string): Promise<NotificaGestire> =>
  fetchAPI(`/api/assistenza/notifiche-gestire/${id}/chiudi`, j({ esito, operatore }));
export const assNotificaRiapri = (id: string, operatore: string): Promise<NotificaGestire> => fetchAPI(`/api/assistenza/notifiche-gestire/${id}/riapri`, j({ operatore }));
export const assAvvisi = (visti = false, attivita: "apple" | "tarature" = "apple"): Promise<{ avvisi: AvvisoDashboard[] }> =>
  fetchAPI(`/api/assistenza/avvisi?attivita=${attivita}${visti ? "&visti=true" : ""}`);
export const assAvvisiVistiTutti = (attivita: "apple" | "tarature", operatore: string, fonte?: "gestionale" | "skill"): Promise<{ visti: number }> =>
  fetchAPI("/api/assistenza/avvisi/visti-tutti", j({ attivita, operatore, fonte }));
/** 02/11/2026: le cose da gestire delle Tarature, per il pulsante presente su ogni pagina. */
export interface TaratureDaFare { session_id: string; numero: string; cliente: string; tipo: "da_tarare" | "da_pronto" | "da_consegnare"; testo: string }
export interface TaratureDaGestire { da_fare: TaratureDaFare[]; notifiche: NotificaGestire[]; avvisi: AvvisoDashboard[]; avvisi_skill: AvvisoDashboard[]; totale: number }
export const assTaratureDaGestire = (): Promise<TaratureDaGestire> => fetchAPI("/api/assistenza/tarature/da-gestire");
export const assAvvisoVisto = (id: string, operatore: string): Promise<AvvisoDashboard> =>
  fetchAPI(`/api/assistenza/avvisi/${id}/visto`, { method: "POST", body: JSON.stringify({ operatore }) });
/** 27/10/2026 (Gianni Gallo): un clic = spedizione col nostro corriere + fattura allo SdI DA INCASSARE. */
export interface EsitoSpedisciFattura {
  spedizione: { tracking: string; corriere?: string; gia_fatta?: boolean; tracking_url?: string };
  fattura: { id: string; numero: string | null; stato: string; totale: number | string; scadenza?: string; gia_emessa?: boolean } }
export const assSpedisciFatturaDaIncassare = (sid: string, operatore: string, avviso_id?: string): Promise<EsitoSpedisciFattura> =>
  fetchAPI(`/api/assistenza/schede/${sid}/spedisci-fattura-da-incassare`, { method: "POST", body: JSON.stringify({ operatore, avviso_id }) });
/** 24/10/2026: richieste PROVVISORIE dal chatbot / chat WhatsApp, da trasformare in scheda o scartare. */
export interface Richiesta { id: string; created_at: string; origine: string; telefono: string | null; nome: string | null; email: string | null;
  dispositivo: string | null; seriale: string | null; problema: string | null; conversazione: string | null; anagrafica_id: string | null;
  stato: string; cliente?: { id: string; denominazione: string; tipo_cliente: string | null } | null }
export const assRichieste = (stato = "nuova"): Promise<{ richieste: Richiesta[]; n: number }> => fetchAPI(`/api/assistenza/richieste?stato=${stato}`);
export const assRichiestaNuova = (b: Partial<Richiesta>) => fetchAPI("/api/assistenza/richieste", j(b));
export const assRichiestaScarta = (id: string, b: { motivo: string; operatore: string }) => fetchAPI(`/api/assistenza/richieste/${id}/scarta`, j(b));
export const assRichiestaCollega = (id: string, b: { scheda_id: string; operatore: string }) => fetchAPI(`/api/assistenza/richieste/${id}/collega`, j(b));
export const assElencoFase = (fase: string, tecnico = ""): Promise<{ schede: SchedaBreve[]; totale: number }> =>
  fetchAPI(`/api/assistenza/schede?${new URLSearchParams({ fase, tecnico, limit: "500" })}`);
// 13/11/2026: «ricerca: "esatta"» = il backend ha cercato la PAROLA INTERA (es. «Ferrara» non trova «Ferraresi»)
export const assElenco = (q: string, stato: string, origine = "", limit = 150, offset = 0): Promise<{ schede: SchedaBreve[]; totale: number; ricerca?: string }> =>
  fetchAPI(`/api/assistenza/schede?q=${encodeURIComponent(q)}&stato=${stato}&origine=${origine}&limit=${limit}&offset=${offset}`);
export const assContatori = (): Promise<{ contatori: Record<string, number> }> => fetchAPI("/api/assistenza/contatori");
export const assPerNumero = (n: string): Promise<{ id: string; sigla: string; esatta: boolean }> => fetchAPI(`/api/assistenza/schede/numero/${encodeURIComponent(n.trim().replace(/^(\d{5,})\/\d+$/, "$1"))}`); // 03/11/2026: 63300/2 (dispositivo aggiuntivo) → scheda 63300
export const assScheda = (id: string): Promise<Scheda> => fetchAPI(`/api/assistenza/schede/${id}`);
/** 15/11/2026: conferma del modello tecnico proposto dal Mac (manda ESATTAMENTE il modello e la data mostrati). */
export const assConfermaModello = (id: string, b: { operatore: string; hw_model: string; hw_model_annunciato_il: string }): Promise<{ hw_model: string; versioni: OpencoreVersioni | null }> =>
  fetchAPI(`/api/assistenza/schede/${id}/conferma-modello`, j(b));
export const assMacInLavorazione = (): Promise<{ schede: MacInLavorazione[] }> => fetchAPI("/api/assistenza/mac-in-lavorazione", { timeoutMs: 20_000 }, false);
export const assCrea = (b: Record<string, unknown>): Promise<Scheda & { esiti: Record<string, unknown> }> => fetchAPI("/api/assistenza/schede", j(b));
/** 13/12/2026 (esame integrale, lotto 1 punto 13, D7): scheda già pagata o fatturata. L'operatore riceve il rifiuto
 *  (403 «scheda_pagata», con l'invito a usare «Duplica scheda»); il titolare riceve 409 «motivo_modifica_scheda_pagata»:
 *  qui si chiede il motivo e si riprova la stessa richiesta con `motivo_modifica` (resta negli eventi della scheda). */
async function conMotivoSchedaPagata<T>(b: Record<string, unknown>, invia: (b: Record<string, unknown>) => Promise<T>): Promise<T> {
  try {
    return await invia(b);
  } catch (e) {
    const err = e as ApiError;
    if (err.status !== 409 || err.detail?.codice !== "motivo_modifica_scheda_pagata" || b.motivo_modifica || typeof window === "undefined") throw e;
    const { chiediTesto } = await import("@/components/Conferma");
    const motivo = await chiediTesto({ titolo: "Scheda già pagata o fatturata", testo: err.message, etichetta: "Motivo della modifica",
      ok: "Modifica lo stesso", pericolo: true, obbligatorio: true });
    if (motivo === null) throw e;
    return invia({ ...b, motivo_modifica: motivo.trim() });
  }
}
export const assModifica = (id: string, b: Record<string, unknown>): Promise<Scheda> =>
  conMotivoSchedaPagata(b, (x) => fetchAPI(`/api/assistenza/schede/${id}`, { method: "PATCH", body: JSON.stringify(x) }));
// 15/11/2026: `headers` per le azioni che ne hanno bisogno (Idempotency-Key degli incassi); X-Scheda-Versione la mette fetchAPI
export const assAzione = (id: string, azione: string, b: Record<string, unknown>, headers?: Record<string, string>) =>
  conMotivoSchedaPagata(b, (x) => fetchAPI(`/api/assistenza/schede/${id}/${azione}`, { ...j(x), ...(headers ? { headers } : {}) }));
/** 15/11/2026 (piano 0.2, caso 63407): cosa blocca o va controllato prima del PRONTO (dialogo). */
export interface ProntoControlli {
  blocchi: { codice: "richiudere" | "riparazione" | "conferma" | "stato" | "attesa_cliente" | "notifica_blocco" | "divergenza" | "importo"; testo: string }[];
  notifiche_aperte: { id: string; titolo: string; da_fare: string | null; livello: NotificaGestire["livello"]; created_at: string; creata_da: string | null }[];
  richieste_cliente: string[];
  attesa_cliente: { il: string; da: string | null; nota: string | null } | null;
  pronto_gia_inviato: string | null;
  divergenze: string[];
  /** 16/11/2026 (63401): quanto il cliente ha accettato (voci fisse + ipotesi scelte + aggiuntivi accettati + spedizione); null = niente da confrontare */
  importo_atteso?: number | null;
  lavorazione_confermata: { il: string; da: string | null } | null;
  fuori_orario: { proposta: string; etichetta: string; motivo: string } | null;
  puo_forzare: boolean;
}
export const assProntoControlli = (id: string): Promise<ProntoControlli> => fetchAPI(`/api/assistenza/schede/${id}/pronto-controlli`);
export const assAnteprimaMail = (id: string, b: Record<string, unknown>): Promise<{ tipo: string; documento?: DocPdf | null; oggetto: string; corpo: string; prova: boolean; destinatario: string | null; whatsapp: string }> =>
  fetchAPI(`/api/assistenza/anteprima-mail/${id}`, j(b));
export const assListino = (): Promise<{ voci: VoceListino[]; coppie: Coppia[] }> => fetchAPI("/api/assistenza/listino");
export const assSeriale = (s: string): Promise<Seriale> => fetchAPI(`/api/assistenza/seriale?s=${encodeURIComponent(s)}`);
export const assClienti = (q: string): Promise<{ clienti: Anagrafica[] }> => fetchAPI(`/api/assistenza/clienti?q=${encodeURIComponent(q)}`);
export const assStessoModello = (id: string): Promise<{ criterio: string; schede: (SchedaBreve & { preventivo_testo: string | null })[] }> =>
  fetchAPI(`/api/assistenza/stesso-modello?scheda_id=${id}`);
export const assPreventivi = (q: string): Promise<{ preventivi: (SchedaBreve & { preventivo_testo: string | null })[]; sintesi: { n: number; min: number; max: number; mediana: number } | null }> =>
  fetchAPI(`/api/assistenza/preventivi?q=${encodeURIComponent(q)}`);
export const assPdfUrl = (id: string, tipo: "cliente" | "interna" = "cliente") => `/api/backend/api/assistenza/schede/${id}/pdf?tipo=${tipo}`;
export type DocPdf = "auto" | "ricevuta" | "preventivo" | "pronto" | "consuntivo" | "rifiutato" | "interna" | "riconsegna";
export const assDocUrl = (id: string, doc: DocPdf, scarica = false) => `/api/backend/api/assistenza/schede/${id}/pdf?doc=${doc}${scarica ? "&scarica=1" : ""}`;
export const assSchedaCliente = (id: string): Promise<SchedaCliente> => fetchAPI(`/api/assistenza/clienti/${id}`);
export const assSalvaCliente = (id: string | null, b: Partial<Anagrafica>): Promise<SchedaCliente> =>
  id ? fetchAPI(`/api/assistenza/clienti/${id}`, { method: "PATCH", body: JSON.stringify(b) }) : fetchAPI("/api/assistenza/clienti", j(b));
export type ApparecchioAttuale = { modello: string; prodotto: string; famiglia: string; anno: string };
// `attuale` (24/10/2026): modello/prodotto/famiglia/anno che il banco ha sullo schermo, anche non salvati (es. dopo «Decodifica»)
export const assProposte = (id: string, intervento = "", f: { q?: string; modello?: string; pollici?: string; anno?: string } = {},
  attuale?: ApparecchioAttuale): Promise<Proposte> =>
  fetchAPI(`/api/assistenza/schede/${id}/proposte?${new URLSearchParams({ intervento, q: f.q || "", modello: f.modello || "", pollici: f.pollici || "", anno: f.anno || "",
    ...(attuale ? { scheda_modello: attuale.modello, scheda_prodotto: attuale.prodotto, scheda_famiglia: attuale.famiglia, scheda_anno: attuale.anno } : {}) })}`);
export const assTesti = (famiglia = "", intervento = ""): Promise<{ testi: TestoStandard[] }> => fetchAPI(`/api/assistenza/testi?famiglia=${famiglia}&intervento=${intervento}`);
/** Pagina pubblica di tracciamento (servita dal backend: nessun login, nessun dato personale). */
export const assTrackUrl = (token: string) => `${process.env.NEXT_PUBLIC_API_URL || "https://tarature-api-production.up.railway.app"}/api/assistenza/pubblico/${token}/pagina`;
export const assEtichettaUrl = (id: string) => `/api/backend/api/assistenza/schede/${id}/etichetta.pdf`;

export const COLORE_STATO: Record<string, string> = {
  in_arrivo: "bg-slate-100 text-slate-800 border-slate-300",
  da_preventivare: "bg-amber-100 text-amber-900 border-amber-300",
  preventivo_inviato: "bg-sky-100 text-sky-900 border-sky-300",
  accettato: "bg-indigo-100 text-indigo-900 border-indigo-300",
  rifiutato: "bg-rose-100 text-rose-900 border-rose-300",
  pronto: "bg-emerald-100 text-emerald-900 border-emerald-300",
  consegnato: "bg-gray-100 text-gray-600 border-gray-300",
  annullata: "bg-gray-100 text-gray-400 border-gray-300 line-through",
};
export const ETICHETTA_STATO: Record<string, string> = {
  in_arrivo: "In arrivo", da_preventivare: "Da preventivare", preventivo_inviato: "Preventivo inviato", accettato: "In riparazione",
  rifiutato: "Rifiutato", pronto: "Pronto", consegnato: "Consegnato", annullata: "Annullata",
};
/** 16/12/2026 (Christian, 63739): NON RIPARABILE ALLA VERIFICA — come assistenza_v2.non_riparabile_verifica: restituzione
 *  senza preventivo (dentro la scheda è il giro del «rifiutato», ma il cliente non ha rifiutato nulla). */
export function nonRiparabileVerifica(s: { riparazione_stato?: string | null; preventivo_stato?: string | null; preventivo_esito?: string | null }): boolean {
  return s.riparazione_stato === "non_riparabile" && (s.preventivo_stato === "rifiutato" || (!s.preventivo_stato && s.preventivo_esito === "rifiutato"));
}
export const FASI: [string, string][] = [["accettazione", "Accettazione"], ["preventivo", "Preventivo"], ["aggiornamento", "Aggiorn."],
  ["pronto", "Pronto"], ["pagamento", "Pagamento"], ["consegna", "Consegna"]];

export function dataOra(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
}
export const eur = (v: number | string | null | undefined) =>
  v === null || v === undefined || v === "" ? "—" : euroFmt(v);

export const DOCUMENTI_PDF: [DocPdf, string][] = [["ricevuta", "Ricevuta d'ingresso"], ["preventivo", "Preventivo"], ["pronto", "Pronto per il ritiro"],
  ["consuntivo", "Consuntivo con bonifico"], ["rifiutato", "Preventivo rifiutato (restituzione)"], ["interna", "Scheda interna (solo per noi)"]];
export const FAMIGLIE_DEFAULT: { codice: string; etichetta: string }[] = [
  { codice: "iphone", etichetta: "iPhone" }, { codice: "ipad", etichetta: "iPad" }, { codice: "airpods", etichetta: "AirPods" },
  { codice: "ipod", etichetta: "iPod" }, { codice: "macbook_air", etichetta: "MacBook Air" }, { codice: "macbook_pro", etichetta: "MacBook Pro" },
  { codice: "macbook", etichetta: "MacBook" }, { codice: "imac", etichetta: "iMac" }, { codice: "mac_mini", etichetta: "Mac mini" },
  { codice: "mac_studio", etichetta: "Mac Studio" }, { codice: "mac_pro", etichetta: "Mac Pro" }, { codice: "watch", etichetta: "Apple Watch" },
  { codice: "altro_apple", etichetta: "Altro Apple" }, { codice: "non_apple", etichetta: "Non Apple" }];
export const SPEDIZIONI: [string, string][] = [["nessuna", "Nessuna"], ["ar", "A/R (ritiro e riconsegna)"], ["solo_ritiro", "Solo ritiro"], ["solo_ritorno", "Solo ritorno"]];
export const TIPI_CLIENTE: [string, string][] = [["privato", "Privato"], ["azienda", "Azienda"], ["rivenditore", "Rivenditore"]];
export const STATI_RIPARAZIONE: [string, string][] = [["in_corso", "In riparazione"], ["attesa_ricambi", "⏳ In attesa ricambi"], ["ricambio_arrivato", "🔧 Ricambio arrivato"],
  ["piu_tempo", "Serve più tempo"], ["aggiornamento_cliente", "Aggiornamento da fare al cliente"],
  ["disabilitare_trova", "Disabilitare «Trova il mio dispositivo»"], ["finita", "✔ Finita"], ["non_riparabile", "✖ Non riparabile"],
  ["ritirato_temporaneo", "📦 Ritirato dal cliente, lo riporterà"],  // 09/11/2026 (Christian, 63349/63351)
  // 11/11/2026 (Christian): stati visti davvero in questi giorni (registro + gruppo staff)
  ["su_banco", "🔧 In lavorazione sul banco"], ["test_in_corso", "🧪 Test in corso (AST2 / MRI)"], ["copia_dati", "💾 Copia dati in corso"],
  ["attesa_cliente", "💬 In attesa di risposta dal cliente"], ["attesa_partner", "🏢 In attesa del partner (Bagnetti / Apple)"],
  ["da_richiudere", "🔩 Da richiudere"], ["test_finale", "✅ Richiuso: test finale"]];
/** 11/11/2026: testo e colori dei DATI DEL CLIENTE (banner della scheda, badge dell'elenco) */
export const DATI_CLIENTE: Record<DatiCliente, { breve: string; lungo: string }> = {
  importanti: { breve: "⚠️ DATI IMPORTANTI", lungo: "DATI IMPORTANTI: tentare il recupero, NON formattare" },
  formattabile: { breve: "✅ Formattabile", lungo: "Si può formattare / resettare: dati non importanti o salvati altrove" },
};
export const CANALI_RISPOSTA: [string, string][] = [["telefono", "Telefono"], ["whatsapp", "WhatsApp"], ["mail", "Mail"], ["negozio", "In negozio"], ["online", "Online"]];
/** 15/11/2026 (piano 1.3, «sempre ok scritto»): i soli canali che valgono come ok del cliente (il telefono no). */
export const CANALI_OK_SCRITTO: [string, string][] = [["mail", "Mail"], ["whatsapp", "WhatsApp"], ["online", "Online"], ["negozio", "In negozio (firmato)"],
  ["verbale", "Verbalmente o al telefono"]];   // 09/12/2026 (Christian, Bagnetti accetta sempre a voce)
/** 15/11/2026: colori delle chiavette OpenCore (codici delle etichette: 1, 2, K2, K3, VERDE MAC, KING, VERDE WIN, BLU, WINDOWS). */
export const COLORE_CHIAVETTA: Record<string, string> = {
  "1": "bg-gray-700 text-white border-gray-800", "2": "bg-gray-500 text-white border-gray-600",
  K2: "bg-violet-600 text-white border-violet-700", K3: "bg-purple-800 text-white border-purple-900",
  "VERDE MAC": "bg-emerald-600 text-white border-emerald-700", "VERDE WIN": "bg-lime-500 text-lime-950 border-lime-600",
  KING: "bg-red-600 text-white border-red-700", BLU: "bg-blue-600 text-white border-blue-700", WINDOWS: "bg-sky-400 text-sky-950 border-sky-500",
};
/** Nome del tecnico dal codice (ALEX → Alex). */
export const nomeTecnico = (cod: string | null | undefined, tecnici: { codice: string; nome: string }[] = []) =>
  !cod ? "" : tecnici.find((t) => t.codice.toUpperCase() === cod.toUpperCase())?.nome || cod;

/** 24/10/2026: rivenditore con riepilogo mensile (rete iGroup): resta da pagare, ma consegna e spedizione non si fermano
 *  (stessa regola del backend `paga_fine_mese`). */
// 15/11/2026 (piano 1.6): vale anche la condizione permanente «pagamento mensile» dell'anagrafica (condizioni_cliente)
export const pagaFineMese = (s: { anagrafica: Anagrafica | null; condizioni_cliente?: CondizioniCliente | null }): boolean =>
  !!s.condizioni_cliente?.pagamento_mensile || /mensil|fine\s*mese|\bf\.?m\.?\b/i.test(s.anagrafica?.pagamento_default || "");

/** 24/10/2026: linea STAFF Apple 334 (WAHA) in sola lettura, messaggi arrivati dal webhook. */
// 05/12/2026 (Christian): autore dei nostri messaggi, allegati (tipo, nome, descrizione, link), gruppi a parte, chi aspetta
// risposta con l'età, elenco a pagine, ricerca anche su cliente / scheda / testo.
export interface StaffMsg { id: string; wa_id?: string | null; chat_id: string; telefono: string | null; nome: string | null; da_noi: boolean; testo: string | null; tipo: string | null; media_url: string | null; inviato_il: string | null;
  /** gestionale | claude | telefono (solo sui nostri messaggi; vuoto sullo storico) */ autore?: string | null; autore_chi?: string | null;
  media_descrizione?: string | null; media_tipo?: string | null; media_etichetta?: string | null; media_nome?: string | null; /** WAHA raggiungibile dal gestionale: il file si apre */ media_apribile?: boolean }
export interface StaffConv { chat_id: string; telefono: string | null; nome: string | null; ultimo: StaffMsg; n: number; gruppo?: boolean;
  /** cliente in anagrafica → nome sulla scheda → rubrica 334 → nome WhatsApp più recente */ nome_mostrato?: string | null; fonte_nome?: string | null; anagrafica_id?: string | null;
  attesa_dal?: string | null; /** «3 g», «5 h», «20 min» */ attesa_eta?: string | null; n_attesa?: number; /** con la ricerca: dove è stata trovata */ trovata_in?: string | null }
export type StaffFiltro = "clienti" | "attesa" | "gruppi";
export const assStaffConversazioni = (q = "", filtro: StaffFiltro = "clienti", da = 0, limite = 300): Promise<{ conversazioni: StaffConv[]; totale: number; altre: boolean }> =>
  fetchAPI(`/api/chat-apple-staff/conversazioni?q=${encodeURIComponent(q)}&filtro=${filtro}&da=${da}&limite=${limite}`);
export const assStaffMessaggi = (chat: string, prima = "", limite = 200): Promise<{ messaggi: StaffMsg[]; altri?: boolean }> =>
  fetchAPI(`/api/chat-apple-staff/messaggi?chat_id=${encodeURIComponent(chat)}&limite=${limite}${prima ? `&prima=${encodeURIComponent(prima)}` : ""}`);
/** indirizzo (stesso sito, con la sessione dell'utente) che apre l'allegato di un messaggio: il file lo scarica il backend da WAHA */
export const assStaffMediaUrl = (waId: string): string => `/api/backend/api/chat-apple-staff/media?wa_id=${encodeURIComponent(waId)}`;
export interface StaffRiepilogo { in_attesa: number; attesa_piu_vecchia: string | null; proposte_nuove: number;
  proposte_ferme: { id: string; created_at: string; chat_id: string; telefono: string | null; nome: string | null; eta: string }[];
  esiti_da_confermare: { id: string; created_at: string; chat_id: string; scheda_id: string; esito: string; sigla: string | number | null; stato_scheda: string | null; eta: string }[];
  invii_errore: { id: string; created_at: string; chat_id: string; errore: string | null; creato_da: string | null }[]; linea_muta_dal: string | null }
export const assStaffRiepilogo = (): Promise<StaffRiepilogo> => fetchAPI(`/api/chat-apple-staff/riepilogo`);
/** 25/10/2026: verifica periodica del 334 — risposta PROPOSTA per chi aspetta; parte solo col clic del titolare. */
export interface StaffProposta { id: string; created_at: string; chat_id: string; telefono: string | null; nome: string | null; testo_cliente: string | null; proposta: string | null; stato: string }
export const assStaffProposte = (): Promise<{ proposte: StaffProposta[] }> => fetchAPI(`/api/chat-apple-staff/proposte`);
export const assStaffInviaProposta = (id: string, testo: string): Promise<{ ok: boolean; messaggio: string }> =>
  fetchAPI(`/api/chat-apple-staff/proposte/${id}/invia`, { method: "POST", body: JSON.stringify({ testo }) });
export const assStaffScartaProposta = (id: string): Promise<{ ok: boolean }> => fetchAPI(`/api/chat-apple-staff/proposte/${id}/scarta`, { method: "POST" });
/** 25/10/2026: chat 334 ↔ clienti e schede — numero vero, cliente in rubrica, schede del numero, risposte ai preventivi lette. */
export interface StaffSchedaBreve { id: string; numero: number; sigla: string; stato: string; prodotto: string | null; modello: string | null; difetto: string | null; created_at: string }
export interface StaffEsito { id: string; created_at: string; scheda_id: string; esito: "accettato" | "rifiutato"; ipotesi: number | null; sicurezza: string | null; testo: string | null; motivo: string | null; n_ipotesi?: number }
export interface StaffContesto { chat_id: string; telefono: string | null; clienti: { id: string; denominazione: string }[]; schede: StaffSchedaBreve[]; esiti_da_confermare: StaffEsito[] }
export type StaffDati = Record<string, string | null>;
export const assStaffContesto = (chat: string): Promise<StaffContesto> => fetchAPI(`/api/chat-apple-staff/contesto?chat_id=${encodeURIComponent(chat)}`);
export const assStaffEstrai = (chat: string): Promise<{ dati: StaffDati; telefono: string | null }> =>
  fetchAPI(`/api/chat-apple-staff/estrai`, { method: "POST", body: JSON.stringify({ chat_id: chat }) });
export const assStaffChatDelNumero = (tel: string): Promise<{ chat: string[] }> => fetchAPI(`/api/chat-apple-staff/chat-del-numero?tel=${encodeURIComponent(tel)}`);
export const assStaffConfermaEsito = (id: string, b: { esito?: string; ipotesi?: number; ignora?: boolean; operatore?: string }): Promise<{ ok: boolean; descrizione?: string }> =>
  fetchAPI(`/api/chat-apple-staff/esiti/${id}/conferma`, { method: "POST", body: JSON.stringify(b) });
/** 25/10/2026: chi è il numero — cliente del gestionale o nome nella rubrica del telefono staff 334. */
export interface NomeNumero { nome: string; fonte: string; anagrafica_id: string | null; rubrica_334: string | null }
export const assNomiNumeri = (tel: string[]): Promise<{ nomi: Record<string, NomeNumero> }> =>
  fetchAPI(`/api/chat-apple-nomi?t=${encodeURIComponent(tel.slice(0, 400).join(","))}`);

/** 11/11/2026 (Christian): ex scheda di assistenza dello stesso dispositivo (backend ex_schede.py). */
export type ExScheda = {
  id: string; sigla: string; stato: string | null; esito: string | null; data: string; consegnata_il: string | null;
  prodotto: string | null; difetto: string; test_ingresso: string; lavorazione: string; totale: number | null;
  garanzia: { attiva: boolean; fino_al: string } | null;
  /** 13/11/2026: true = scheda con numero più alto (SUCCESSIVA), non una ex scheda */ successiva?: boolean;
};


/** 16/11/2026 (Christian, 63392): accessori lasciati dal cliente da RICONSEGNARE (alimentatore + campo «accessori»).
 *  Stessa regola del backend (accessori_riconsegna.lista): «nessuno», «-», «no»… = nessun accessorio. */
export function accessoriDaRiconsegnare(s: { accessori?: string | null; con_alimentatore?: boolean | null }): string[] {
  const out: string[] = [];
  if (s.con_alimentatore) out.push("ALIMENTATORE");
  const nessuno = /^(nessun[oa]?|niente|no|nulla|n\.?\s*d\.?|-+|—|\/|solo (il )?dispositivo|senza accessori)$/i;
  for (const pezzo of String(s.accessori || "").split(/[,;+\n·•|]|\s+e\s+/)) {
    const x = pezzo.trim().replace(/^[\s.-]+|[\s.-]+$/g, "");
    if (!x || nessuno.test(x)) continue;
    const su = x.toUpperCase();
    if (out.includes("ALIMENTATORE") && /^(L['’])?ALIMENTATORE$/.test(su)) continue;
    if (!out.includes(su)) out.push(su);
  }
  return out;
}

/** 17/11/2026 (Christian, 63447 / PF 108/2026): pro forma o ordine collegato alla scheda e ancora APERTO → la fattura si fa
 *  convertendo QUEL documento (stesse righe e stessa IVA, es. regime del margine), non con una fattura nuova dalla scheda. */
export function documentoDaConvertire(s: Scheda): { id: string; sigla: string; url: string; proforma: boolean } | null {
  const d = s.collegamenti?.documento;
  if (!d || d.stato !== "aperto" || s.fattura_id) return null;
  const proforma = d.tipo === "proforma" || d.sigla.startsWith("PF ");
  const ordine = d.tipo === "ordine" || d.sigla.startsWith("ORD ");
  if (!proforma && !ordine) return null;
  return { id: d.id, sigla: d.sigla, url: proforma ? `/proforma?id=${d.id}` : `/ordini?id=${d.id}`, proforma };
}
