"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  getSession,
  sendProforma,
  sendLatCertificates,
  proformaSessioneStato,
  type ProformaSessioneStato,
  updateSession,
  deleteSession,
  updateInstrument,
  deleteInstrument,
  addInstrument,
  getInstrumentTypes,
  getCustomerPastInstruments,
  getReceiptPdfUrl,
  getLabelsPdfUrl,
  stampaSessione,
  stampaStato,
  getSessionReportsZipUrl,
  getDocumentoPdfUrl,
  getReviewStatus,
  sendReviewRequest,
  markReviewReceived,
  strumentiArrivati,
  mettiInAttesaStrumenti,
  fattStatoSessione,
  registerComplete,
  type StatoPagamentoSessione,
} from "@/lib/api";
import { toast } from "sonner";
import {
  PackageCheck,
  ArrowLeft,
  Loader2,
  Pencil,
  Trash2,
  Save,
  X,
  Plus,
  Wrench,
  Printer,
  Tag,
  FileDown,
  ShieldCheck,
  History,
  ChevronDown,
  ChevronUp,
  Mail,
  MessageCircle,
  Star,
  Send,
  CheckCircle2,
  AlertCircle,
  Truck,
  Lock,
} from "lucide-react";
import { STATUS_CONFIG, getStatusConfig, getPaymentConfig } from "@/lib/constants";
import { RecipientPanel } from "./RecipientPanel";
import { ClienteCard } from "./ClienteCard";
import { AvvisiPagamento, testoPagamento } from "./PagamentoStato";
import { AzioniSessione } from "./AzioniSessione";
import { AcquisisciFoto } from "./AcquisisciFoto";
import { AggiungiFotoStrumento } from "./AggiungiFotoStrumento";
import { ShipmentsPanel } from "./ShipmentsPanel";
import { ProformaDialog } from "./FatturaPanel";
import { SpedizioneSessione } from "./SpedizioneSessione";
import { ProntoProgrammato } from "./ProntoProgrammato";
import { DelegaRitiro } from "./DelegaRitiro";
import { TrattativaMepa } from "./TrattativaMepa";
import { AssistenzaSessione } from "./AssistenzaSessione";
import { AvvisoScansioneModal, PromemoriaScansione } from "./ScansioneRapporti";
import { ID_RIQUADRO_DESTINATARIO, PromemoriaDestinatario } from "./DestinatarioRapporti";
import { StampaRapportiDialog, type RapportoDaStampare } from "./StampaRapporti";
import type { StatoScansioneRapporti } from "@/lib/api";
import { NOMI_OPERATORI, OPERATORI_TARATURE, useOperatore, type Operatore } from "@/components/Operatore";
import { eProvvisoria } from "@/lib/numeroSessione";
import { puoAggiornare } from "@/lib/polling";

interface InstrumentType {
  id: string;
  name: string;
  price: number;
  code?: string;
}

interface PastInstrument {
  id: string;
  instrument_type_id?: string | null;
  instrument_name?: string;
  manufacturer?: string;
  model?: string;
  serial_number?: string;
  price?: number;
  rdt_number?: string | null;
  measurement_range?: string | null;
  probe_model?: string | null;
  probe_serial_number?: string | null;
  ultima_data?: string | null;
  da_verificare?: boolean;
  instrument_types?: { id: string; name: string; price: number } | null;
}

// Stessa matricola scritta in modi diversi (00527821 e 527821): come storico_strumenti.py
const MATRICOLE_FINTE = new Set(["", "ND", "NA", "SN", "NONLEGGIBILE", "NONPRESENTE", "ASSENTE", "NESSUNA"]);
function normaMatricola(valore?: string | null): string {
  const testo = (valore || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (MATRICOLE_FINTE.has(testo) || !testo.replace(/0/g, "")) return "";
  return testo.replace(/^0+/, "");
}
function dataBreve(iso?: string | null): string {
  if (!iso) return "";
  const [a, m, g] = iso.slice(0, 10).split("-");
  return g && m && a ? `${g}/${m}/${a}` : "";
}

// Regola del laboratorio (28/09/2026): un rapporto = un pezzo unico OPPURE
// unità base + la sua sonda. Con la spunta il seriale principale è quella
// della base e la sonda ha modello e matricola propri: sul rapporto escono
// entrambi. "Lavorazione esterna" = la tara un altro laboratorio (es. Testo)
// o è una fornitura: resta in sessione e in fattura, ma niente RDT nostro.
type SondaState = {
  manufacturer?: string;
  model?: string;
  serial_number?: string;
  con_sonda?: boolean;
  probe_model?: string;
  probe_serial_number?: string;
  external_processing?: boolean;
};

// Va messo SUBITO sotto il tipo di strumento (richiesta Christian 28/09):
// la composizione dello strumento si decide prima di scrivere marca e
// seriale, cosi' non si confonde la matricola della base con quella della sonda.
function SondaFields({ value, onChange }: { value: SondaState; onChange: (patch: SondaState) => void }) {
  const scelta = (attiva: boolean) =>
    `flex-1 rounded-md border-2 px-3 py-2 text-left text-sm transition-colors ${
      attiva ? "border-blue-600 bg-blue-50 text-blue-900" : "border-gray-200 bg-white text-gray-600 hover:border-gray-300"
    }`;
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-gray-700">Com&apos;è fatto lo strumento? (1 riga = 1 rapporto di taratura)</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="button" className={scelta(!value.con_sonda)} onClick={() => onChange({ con_sonda: false })}>
          <span className="font-semibold">Pezzo unico</span>
          <span className="block text-xs">un solo seriale (es. cercafughe, testo 605i)</span>
        </button>
        <button type="button" className={scelta(!!value.con_sonda)} onClick={() => onChange({ con_sonda: true })}>
          <span className="font-semibold">Unità base + sonda</span>
          <span className="block text-xs">un rapporto con il seriale della base E della sonda</span>
        </button>
      </div>

      {/* Riquadro blu dei dati da scrivere: STRUMENTO se pezzo unico,
          UNITÀ BASE + SONDA (due riquadri, uno sotto l'altro) se combo. */}
      <div className="rounded-md border border-blue-200 bg-blue-50 p-2">
        <p className="mb-1 text-xs font-bold uppercase tracking-wide text-blue-900">
          {value.con_sonda ? "Unità base" : "Strumento"}
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div>
            <label className="text-xs font-semibold text-blue-900">Marca</label>
            <Input
              value={value.manufacturer || ""}
              onChange={(e) => onChange({ manufacturer: e.target.value })}
              className="h-9 bg-white text-sm"
              placeholder="es. Testo"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-blue-900">Modello / codice</label>
            <Input
              value={value.model || ""}
              onChange={(e) => onChange({ model: e.target.value })}
              className="h-9 bg-white text-sm"
              placeholder={value.con_sonda ? "es. testo 400 (0560 0400)" : "es. testo 605i (0560 1605)"}
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-blue-900">
              {value.con_sonda ? "Seriale UNITÀ BASE" : "Seriale / matricola"}
            </label>
            <Input
              value={value.serial_number || ""}
              onChange={(e) => onChange({ serial_number: e.target.value })}
              className="h-9 bg-white text-sm"
              placeholder="es. 62080722"
            />
          </div>
        </div>
      </div>

      {value.con_sonda && (
        <div className="rounded-md border border-blue-200 bg-blue-50 p-2">
        <p className="mb-1 text-xs font-bold uppercase tracking-wide text-blue-900">Sonda</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div>
            <label className="text-xs font-semibold text-blue-900">Modello / codice</label>
            <Input
              value={value.probe_model || ""}
              onChange={(e) => onChange({ probe_model: e.target.value })}
              className="h-9 bg-white text-sm"
              placeholder="es. sonda comfort 0628 0152 «806»"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-blue-900">Seriale SONDA</label>
            <Input
              value={value.probe_serial_number || ""}
              onChange={(e) => onChange({ probe_serial_number: e.target.value })}
              className="h-9 bg-white text-sm"
              placeholder="es. 62055806"
            />
          </div>
        </div>
        </div>
      )}

      <label
        className={`flex cursor-pointer items-start gap-2 rounded-md border-2 px-3 py-2 text-sm ${
          value.external_processing ? "border-orange-500 bg-orange-50 text-orange-900" : "border-gray-200 text-gray-600"
        }`}
      >
        <input
          type="checkbox"
          className="mt-1"
          checked={!!value.external_processing}
          onChange={(e) => onChange({ external_processing: e.target.checked })}
        />
        <span>
          <span className="font-semibold">NON lo tariamo noi</span> — lavorazione presso un altro laboratorio (es. Testo)
          oppure fornitura/vendita
          <span className="block text-xs">
            Resta nella sessione e in fattura, ma non genera un nostro rapporto e non va nello scadenzario.
          </span>
        </span>
      </label>
    </div>
  );
}

export default function SessionDetail() {
  const params = useParams();
  const router = useRouter();
  const [session, setSession] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  // «Nuova da foto» (15/10/2026): arrivo con ?acquisisci=1 → acquisizione strumenti già aperta
  const [acquisisciSubito, setAcquisisciSubito] = useState(false);
  useEffect(() => {
    const u = new URL(window.location.href);
    if (u.searchParams.get("acquisisci") === "1") {
      setAcquisisciSubito(true);
      u.searchParams.delete("acquisisci");
      window.history.replaceState(null, "", u.pathname + u.search + u.hash);
    }
  }, []);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [sceltaRapporti, setSceltaRapporti] = useState(false);
  // 01/12/2026 (Christian): anche le etichette si scelgono (tutte o solo alcune), come i rapporti
  const [sceltaEtichette, setSceltaEtichette] = useState(false);
  // Pro forma (documento PF n/AAAA): dialog di preparazione; se aperto da PROFORMA EMAIL/WHATSAPP
  // dopo la creazione si riapre l'anteprima di invio su quel canale
  const [dialogPf, setDialogPf] = useState(false);
  const [pfDopo, setPfDopo] = useState<'email' | 'whatsapp' | null>(null);
  const [fatturaAggiorna, setFatturaAggiorna] = useState(0);
  // Pro forma (documento PF) della sessione: se è aperto, il pulsante verde «Apri e convertilo in fattura»
  // sta in alto, sotto i pulsanti di stampa (Christian 02/10/2026)
  const [pfDoc, setPfDoc] = useState<ProformaSessioneStato["documento"]>(null);
  // Stampa diretta: agente di stampa sul Mac del banco acceso?
  const [agenteStampa, setAgenteStampa] = useState<boolean | null>(null);
  // Preview proforma modal — mostra anteprima totali (con/senza spedizione) PRIMA dell'invio
  const [proformaPreview, setProformaPreview] = useState<null | {
    channel: 'email' | 'whatsapp';
    suffix: string;
    shippingIncluded: boolean;
    shippingAmount: number;
    items?: Array<{ description: string; unit_price_gross?: number; total?: number; is_shipping?: boolean }>;
    items_count?: number;
    instruments_subtotal_gross?: number;
    discount_percent?: number;
    discount_amount_gross?: number;
    shipping_amount_gross?: number;
    shipping_label?: string;
    subtotal_no_vat?: number;
    vat_amount?: number;
    vat_rate?: number;
    total_gross?: number;
    proforma_number_next?: string;
    proforma_number_existing?: string;
    resent?: boolean;
    documento?: boolean;
    documento_id?: string;
    /** dopo «Aggiorna il pro forma»: mail e WhatsApp dicono «versione aggiornata» (08/10/2026) */
    aggiornata?: boolean;
  }>(null);
  const [previewLoading, setPreviewLoading] = useState<boolean>(false);
  const [editingInstrument, setEditingInstrument] = useState<string | null>(null);
  const [editInstrumentData, setEditInstrumentData] = useState<any>(null);
  const [editingSession, setEditingSession] = useState(false);
  const [editSessionData, setEditSessionData] = useState<any>(null);
  const [addingInstrument, setAddingInstrument] = useState(false);
  // righe di ASSISTENZA (08/10/2026): totale per l'intestazione + «Aggiungi assistenza»
  const [totAssistenza, setTotAssistenza] = useState(0);
  const [nuovaAssistenza, setNuovaAssistenza] = useState(0);
  const [newInstrument, setNewInstrument] = useState<any>({
    instrument_type_id: "",
    instrument_name: "",
    manufacturer: "",
    model: "",
    serial_number: "",
    price: 0,
  });
  const [instrumentTypes, setInstrumentTypes] = useState<InstrumentType[]>([]);

  // Storico strumenti cliente (per riutilizzo senza re-inserimento)
  const [pastInstruments, setPastInstruments] = useState<PastInstrument[]>([]);
  const [showPastInstruments, setShowPastInstruments] = useState(false);
  const [loadingPdf, setLoadingPdf] = useState(false);

  const sessionId = params.id as string;
  // Stato del pagamento = quello della FATTURA collegata (03/10/2026): testata, Azioni e Fattura dicono la stessa cosa
  const [statoPag, setStatoPag] = useState<StatoPagamentoSessione | null>(null);
  const caricaStatoPag = useCallback(() => {
    fattStatoSessione(sessionId).then(setStatoPag).catch(() => undefined);
  }, [sessionId]);
  useEffect(() => { caricaStatoPag(); }, [caricaStatoPag, fatturaAggiorna]);

  // Pro forma della sessione: ricaricato all'apertura, dopo ogni azione e SUBITO dopo la preparazione
  // (07/10/2026: prima «Vedi»/«Apri il pro forma» restavano spenti finché non si ricaricava la pagina)
  const caricaPf = useCallback(() => {
    return proformaSessioneStato(sessionId).then((r) => setPfDoc(r.documento)).catch(() => undefined);
  }, [sessionId]);
  useEffect(() => { caricaPf(); }, [caricaPf, fatturaAggiorna]);

  const loadSession = async () => {
    try {
      const data = await getSession(sessionId);
      setSession(data);
      caricaStatoPag();
      caricaPf();
    } catch {
      toast.error("Errore nel caricamento della sessione");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSession();
    getInstrumentTypes()
      .then((data: any) => setInstrumentTypes(data.types || data || []))
      .catch(() => {});
  }, [sessionId]);

  // Quando ho il customer_id carico lo storico strumenti del cliente
  useEffect(() => {
    if (!session?.customer_id) return;
    getCustomerPastInstruments(session.customer_id)
      .then((data: { instruments?: PastInstrument[] }) => {
        setPastInstruments(data?.instruments || []);
      })
      .catch(() => setPastInstruments([]));
  }, [session?.customer_id]);

  // Lo strumento dello storico è già in questa sessione?
  const giaInSessione = (past: PastInstrument) => {
    const matricola = normaMatricola(past.serial_number);
    return instruments.some((i: { serial_number?: string; model?: string; manufacturer?: string; probe_serial_number?: string }) =>
      matricola
        ? normaMatricola(i.serial_number) === matricola && normaMatricola(i.probe_serial_number) === normaMatricola(past.probe_serial_number)
        : (i.model || "").toUpperCase() === (past.model || "").toUpperCase() &&
          (i.manufacturer || "").toUpperCase() === (past.manufacturer || "").toUpperCase()
    );
  };

  const inserisciDaStorico = (past: PastInstrument) =>
    addInstrument({
      session_id: sessionId,
      customer_id: session.customer_id,
      instrument_type_id: past.instrument_type_id || past.instrument_types?.id || undefined,
      instrument_name: past.instrument_types?.name || past.instrument_name || "",
      manufacturer: past.manufacturer,
      model: past.model,
      serial_number: past.serial_number,
      measurement_range: past.measurement_range || undefined,
      probe_model: past.probe_model || undefined,
      probe_serial_number: past.probe_serial_number || undefined,
      price: Number(past.price ?? past.instrument_types?.price ?? 0),
    });

  // Riutilizza uno strumento storico: inserisce nella sessione corrente senza bisogno di reinserirlo
  const reuseInstrument = async (past: PastInstrument) => {
    setActionLoading("reuse_" + past.id);
    try {
      await inserisciDaStorico(past);
      await loadSession();
      toast.success(`Strumento "${past.instrument_types?.name || past.instrument_name || ""}" aggiunto dallo storico`);
    } catch {
      toast.error("Errore inserimento strumento");
    } finally {
      setActionLoading(null);
    }
  };

  // Più strumenti insieme (04/11/2026): uno alla volta, così un errore non ferma gli altri e nessuno entra due volte
  const reuseInstruments = async (elenco: PastInstrument[]) => {
    setActionLoading("reuse_tutti");
    let inseriti = 0;
    let errori = 0;
    let daCompletare = 0;
    for (const past of elenco) {
      try {
        await inserisciDaStorico(past);
        inseriti += 1;
        if (past.da_verificare) daCompletare += 1;
      } catch {
        errori += 1;
      }
    }
    await loadSession();
    setActionLoading(null);
    if (errori) toast.error(`Aggiunti ${inseriti} strumenti, ${errori} non inseriti: riprova con quelli rimasti`);
    else toast.success(`Aggiunti ${inseriti} strumenti dallo storico${daCompletare ? `, ${daCompletare} da completare` : ""}`);
  };

  // Apre il PDF ricevuta in una nuova tab (per stampa/salvataggio/invio)
  const openReceiptPdf = () => {
    setLoadingPdf(true);
    try {
      window.open(getReceiptPdfUrl(sessionId), "_blank");
    } finally {
      setTimeout(() => setLoadingPdf(false), 1000);
    }
  };

  // Apre il PDF etichette (50x22mm per strumento) in una nuova tab per stampa (ripiego)
  const openLabelsPdf = (rdt?: string[]) => {
    window.open(getLabelsPdfUrl(sessionId, "default", rdt), "_blank");
  };

  // Stato dell'agente di stampa (Mac del banco): controllato all'apertura e ogni minuto
  useEffect(() => {
    let vivo = true;
    const leggi = () => stampaStato().then((r) => vivo && setAgenteStampa(!!r.agente_attivo)).catch(() => vivo && setAgenteStampa(null));
    leggi();
    const t = setInterval(() => { if (puoAggiornare()) leggi(); }, 60000);
    return () => { vivo = false; clearInterval(t); };
  }, []);

  // STAMPA DIRETTA: un clic → il lavoro va in coda e l'agente sul Mac del banco lo stampa
  // (etichette 50x22 sulla Brother QL-700, ricevuta 2 copie sulla stampante A4).
  // Agente spento → si apre il PDF come prima (finestra di stampa del browser).
  // ETICHETTE solo dopo i rapporti (Christian 02/10/2026): tutti gli strumenti da tarare (esclusi «NON lo tariamo noi»)
  // devono avere il numero di rapporto, che è scritto sull'etichetta.
  const daTarare = ((session?.instruments || []) as { rdt_number?: string | null; rdt_generated?: boolean | null; external_processing?: boolean | null }[])
    .filter((i) => !i.external_processing);
  const rapportiPronti = daTarare.length > 0 && daTarare.every((i) => !!i.rdt_number && i.rdt_generated !== false);
  const MSG_ETICHETTE = "Prima genera i rapporti di taratura: senza il numero di rapporto (RDT) le etichette escono incomplete.";
  // Il pulsante resta cliccabile anche senza rapporti: un pulsante spento non spiega niente, il messaggio sì.
  const etichetteBloccate = () => {
    if (rapportiPronti) return false;
    toast.error(MSG_ETICHETTE, { duration: 6000 });
    return true;
  };

  const stampaDiretta = async (tipo: "etichette" | "ricevuta" | "rapporti", rdt?: string[]) => {
    // etichette scelte una per una: hanno già il rapporto, escono complete anche se altri strumenti non l'hanno ancora
    if (tipo === "etichette" && !rdt?.length && etichetteBloccate()) return;
    setActionLoading("stampa_" + tipo);
    try {
      const r = await stampaSessione(sessionId, tipo, rdt);
      setAgenteStampa(r.agente_attivo);
      if (r.agente_attivo) {
        toast.success(tipo === "etichette" ? (rdt?.length === 1 ? `Etichetta ${rdt[0]} mandata alla stampante Brother` : "Etichette mandate alla stampante Brother")
          : tipo === "rapporti" ? (rdt?.length === 1 ? `Rapporto ${rdt[0]} mandato in stampa sulla stampante A4 del banco` : "Rapporti mandati in stampa sulla stampante A4 del banco (uno per strumento)")
          : `Ricevuta mandata in stampa (${r.copie} copie)`);
      } else if (tipo === "rapporti") {
        toast.warning("Agente di stampa del banco spento: scarico i rapporti da stampare a mano. Il lavoro resta in coda 15 minuti.", { duration: 8000 });
        window.location.href = getSessionReportsZipUrl(sessionId, rdt);
      } else {
        toast.warning("Agente di stampa del banco spento: apro il PDF da stampare a mano. Il lavoro resta in coda 15 minuti.", { duration: 8000 });
        if (tipo === "etichette") openLabelsPdf(rdt); else openReceiptPdf();
      }
    } catch (e) {
      if (tipo === "rapporti") { toast.error("Stampa dei rapporti non riuscita: " + (e as Error).message); return; }
      // 409 dal backend: etichette rifiutate perché mancano i rapporti (controllo anche lato server)
      if (tipo === "etichette" && ((e as { status?: number }).status === 409 || /rapporti/i.test((e as Error).message))) {
        toast.error(MSG_ETICHETTE + " " + (e as Error).message, { duration: 8000 });
        return;
      }
      toast.error("Stampa non riuscita: " + (e as Error).message + " — apro il PDF");
      if (tipo === "etichette") openLabelsPdf(rdt); else openReceiptPdf();
    } finally {
      setActionLoading(null);
    }
  };

  // PROFORMA EMAIL / WHATSAPP: anteprima del documento PF; se non c'è ancora si propone di prepararlo
  const apriAnteprimaProforma = async (ch: "email" | "whatsapp", aggiornata = false) => {
    const shipIncl = !!session?.shipping_included && !session?.shipping_by_customer;
    const shipAmt = Number(session?.shipping_amount_gross || 0);
    setPreviewLoading(true);
    try {
      const r = await sendProforma(sessionId, "", { included: shipIncl, amount: shipIncl ? shipAmt : undefined }, ch, true) as { preview?: Record<string, unknown> };
      const p = r?.preview || {};
      if (p.needs_document) {
        if (confirm("Questa sessione non ha ancora il pro forma (PF n/anno).\n\nPrepararlo adesso? Vedrai l'anteprima prima di crearlo.")) {
          setPfDopo(ch);
          setDialogPf(true);
        }
        return;
      }
      setProformaPreview({
        channel: ch, suffix: "", shippingIncluded: shipIncl, shippingAmount: shipAmt,
        ...(p as Record<string, unknown>), aggiornata,
      } as NonNullable<typeof proformaPreview>);
    } catch (e) {
      toast.error("Errore anteprima: " + (e as Error).message);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleAddInstrument = async () => {
    if (!newInstrument.instrument_name) {
      toast.error("Seleziona un tipo strumento");
      return;
    }
    setActionLoading("add_inst");
    try {
      await addInstrument({
        session_id: sessionId,
        customer_id: session.customer_id,
        instrument_name: newInstrument.instrument_name,
        manufacturer: newInstrument.manufacturer || undefined,
        model: newInstrument.model || undefined,
        serial_number: newInstrument.serial_number || undefined,
        price: newInstrument.price || undefined,
        probe_model: newInstrument.con_sonda ? newInstrument.probe_model || undefined : undefined,
        probe_serial_number: newInstrument.con_sonda ? newInstrument.probe_serial_number || undefined : undefined,
        external_processing: newInstrument.external_processing || undefined,
      });
      toast.success("Strumento aggiunto");
      setAddingInstrument(false);
      setNewInstrument({
        instrument_type_id: "",
        instrument_name: "",
        manufacturer: "",
        model: "",
        serial_number: "",
        price: 0,
        con_sonda: false,
        probe_model: "",
        probe_serial_number: "",
        external_processing: false,
      });
      await loadSession();
    } catch (err: any) {
      toast.error(err.message || "Errore aggiunta strumento");
    }
    setActionLoading(null);
  };

  const handleSelectInstrumentType = (typeId: string) => {
    const t = instrumentTypes.find((x: InstrumentType) => x.id === typeId);
    if (t) {
      setNewInstrument({
        ...newInstrument,
        instrument_type_id: t.id,
        instrument_name: t.name,
        price: t.price,
      });
    }
  };

  const handleAction = async (
    action: string,
    fn: () => Promise<any>,
    successMsg: string
  ) => {
    setActionLoading(action);
    try {
      const res = await fn();
      // Estrai il canale WhatsApp usato (template Meta vs free text) dalla
      // risposta del backend per dare feedback chiaro all'operatore.
      const wa = res?.notifications?.whatsapp;
      const em = res?.notifications?.email;
      // email fallita (Resend): si dice, anche se WhatsApp è andato
      if (em && typeof em === "object" && em.error) {
        toast.error(`Email NON inviata: ${String(em.error).slice(0, 200)}`);
      }
      // 26/11/2026 (sess. 298): invio SALTATO dal server (cliente «non contattare», sessione in attesa…) → si dice,
      // prima usciva «inviata» anche se non era partito nulla
      const saltato = res?.notifications?.skipped || res?.notifications?.error;
      if (saltato && !(wa && typeof wa === "object" && wa.ok) && !(em && typeof em === "object" && !em.error)) {
        const perche = saltato === "do_not_contact" ? "il cliente è segnato «non contattare» (toglilo dall'anagrafica o usa un altro canale)"
          : saltato === "attesa_strumenti" ? "la sessione è in attesa strumenti" : String(saltato).slice(0, 200);
        toast.error(`NON inviato: ${perche}`, { duration: 15000 });
        await loadSession();
        return;
      }
      let detail = successMsg;
      if (wa && typeof wa === "object") {
        if (wa.ok) {
          if (wa.mode === "template") {
            detail = wa.forced
              ? `${successMsg} — template Meta inviato (apertura conversazione)`
              : `${successMsg} — template Meta inviato (cliente fuori finestra 24h)`;
          } else if (wa.mode === "free_text") {
            detail = `${successMsg} — messaggio diretto (finestra 24h aperta)`;
          }
        } else if (wa.error) {
          toast.error(`WhatsApp: ${String(wa.error).slice(0, 200)}`);
          await loadSession();
          return;
        }
      }
      // 03/11/2026 (sess. 256): se un rapporto non si genera si dice quale, non «generati» e basta
      if (action === "rdts" && res?.errors > 0) {
        const motivi = (res.results || []).filter((r: { error?: string }) => r.error)
          .map((r: { rdt_number?: string; error?: string }) => `${r.rdt_number || "strumento"}: ${r.error}`).join(" · ");
        toast.error(`Generati ${res.generated}, NON generati ${res.errors}. ${motivi}`.slice(0, 400), { duration: 15000 });
        await loadSession();
        return;
      }
      toast.success(detail);
      await loadSession();
    } catch (err: any) {
      toast.error(err.message || "Errore nell'operazione");
    } finally {
      setActionLoading(null);
    }
  };

  // REGISTRAZIONE NON COMPLETATA (07/10/2026, caso sess. 194 M.P. TERMOIMPIANTI): rapporti, etichette e pro forma fatti
  // ma il cliente non aveva mai ricevuto la conferma di registrazione. Prima di Genera rapporti / Prepara pro forma /
  // Converti in fattura o scontrino compare un avviso bloccante: «Completa la registrazione» (invia mail + WhatsApp
  // e prosegue) oppure «Vai avanti senza completare» (prosegue e lo scrive nelle note della sessione con operatore e ora).
  const [avvisoReg, setAvvisoReg] = useState<{ azione: string; poi: () => void } | null>(null);
  const [regBusy, setRegBusy] = useState<"" | "completa" | "avanti">("");
  const [opDispositivo] = useOperatore();
  const opNota = (OPERATORI_TARATURE as readonly Operatore[]).includes(opDispositivo as Operatore) ? opDispositivo : "operatore non scelto";
  const registrazioneMancante = !!session && (
    ["registrazione", "attesa_strumenti"].includes(session.status)
    || (session.status !== "completata" && !session.registered_at && !session.receipt_email_at && !session.receipt_whatsapp_at)
  );
  // SCANSIONE DEI RAPPORTI FIRMATI (08/10/2026, migr. 107): cliente o destinatario col flag (es. SITEF) → prima di
  // Genera / Stampa / Scarica rapporti pop-up bloccante con «Ho capito»; promemoria finché non si segna «Scansione fatta».
  const scansione: StatoScansioneRapporti | null = session?.scansione_rapporti || null;
  const [avvisoScan, setAvvisoScan] = useState<{ azione: string; poi: () => void } | null>(null);
  const controllaScansione = (azione: string, poi: () => void) => {
    if (!scansione?.richiesta) { poi(); return; }
    setAvvisoScan({ azione, poi });
  };
  const controllaRegistrazione = (azione: string, poi: () => void) => {
    if (!registrazioneMancante) { poi(); return; }
    setAvvisoReg({ azione, poi });
  };
  const completaRegistrazioneEProsegui = async () => {
    if (!avvisoReg) return;
    setRegBusy("completa");
    try {
      const res = await registerComplete(sessionId, "both") as { notifications?: { email?: { error?: string } | unknown; whatsapp?: { ok?: boolean; error?: string } | unknown } };
      const em = res?.notifications?.email as { error?: string } | undefined;
      const wa = res?.notifications?.whatsapp as { ok?: boolean; error?: string } | undefined;
      if (em && typeof em === "object" && em.error) toast.error(`Email registrazione NON inviata: ${String(em.error).slice(0, 200)}`);
      if (wa && typeof wa === "object" && wa.error) toast.error(`WhatsApp registrazione: ${String(wa.error).slice(0, 200)}`);
      toast.success("Registrazione completata: conferma inviata al cliente");
      const poi = avvisoReg.poi;
      setAvvisoReg(null);
      await loadSession();
      poi();
    } catch (e) {
      toast.error("Registrazione non completata: " + (e as Error).message);
    } finally { setRegBusy(""); }
  };
  const avantiSenzaRegistrazione = async () => {
    if (!avvisoReg) return;
    setRegBusy("avanti");
    try {
      const ora = new Date().toLocaleString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
      const riga = `[${ora} · ${opNota}] ${avvisoReg.azione} SENZA completare la registrazione (il cliente non ha ricevuto la conferma via mail e WhatsApp)`;
      await updateSession(sessionId, { notes: session.notes ? `${session.notes}\n${riga}` : riga });
      const poi = avvisoReg.poi;
      setAvvisoReg(null);
      await loadSession();
      poi();
    } catch (e) {
      toast.error("Non riesco a salvare la nota: " + (e as Error).message);
    } finally { setRegBusy(""); }
  };

  const handleDeleteSession = async () => {
    // 18/10/2026: una sessione col numero DEFINITIVO cancellata lascia un buco nella numerazione → avviso esplicito.
    // Quelle con il solo numero provvisorio (P-xxx, in attesa strumenti) si cancellano senza buchi.
    const definitiva = !eProvvisoria(session);
    if (definitiva) {
      if (!confirm(`ATTENZIONE: la sessione N. ${session?.session_number} ha già il numero definitivo.\n\n`
        + "Eliminarla crea un BUCO nella numerazione delle sessioni. Preferisci annullarla (lasciarla com'è e non lavorarla)?\n\n"
        + "Premi OK solo se vuoi ELIMINARLA comunque, con tutti i suoi strumenti.")) return;
    } else if (!confirm(`Eliminare la sessione provvisoria ${session?.provisional_number || ""} e tutti i suoi strumenti?\n`
      + "(Nessun buco nella numerazione: non ha ancora il numero definitivo.)")) return;
    setActionLoading("delete");
    try {
      await deleteSession(sessionId, definitiva);
      toast.success("Sessione eliminata");
      router.push("/sessioni");
    } catch (err: any) {
      toast.error(err.message || "Errore eliminazione");
    } finally {
      setActionLoading(null);
    }
  };

  const handleSaveSession = async () => {
    setActionLoading("save_session");
    try {
      await updateSession(sessionId, editSessionData);
      toast.success("Sessione aggiornata");
      setEditingSession(false);
      await loadSession();
    } catch (err: any) {
      toast.error(err.message || "Errore aggiornamento");
    } finally {
      setActionLoading(null);
    }
  };

  const handleSaveInstrument = async () => {
    if (!editingInstrument || !editInstrumentData) return;
    setActionLoading("save_inst");
    try {
      // con_sonda e' solo stato del modulo: non esiste come colonna.
      // Togliendo la spunta si svuotano i campi sonda.
      const { con_sonda, ...dati } = editInstrumentData;
      await updateInstrument(editingInstrument, {
        ...dati,
        probe_model: con_sonda ? dati.probe_model || null : null,
        probe_serial_number: con_sonda ? dati.probe_serial_number || null : null,
        external_processing: !!dati.external_processing,
        session_id: sessionId,
      });
      toast.success("Strumento aggiornato");
      setEditingInstrument(null);
      setEditInstrumentData(null);
      await loadSession();
    } catch (err: any) {
      toast.error(err.message || "Errore aggiornamento");
    }
    setActionLoading(null);
  };

  const handleDeleteInstrument = async (instId: string) => {
    if (!confirm("Eliminare questo strumento?")) return;
    try {
      await deleteInstrument(instId, sessionId);
      toast.success("Strumento eliminato");
      await loadSession();
    } catch (err: any) {
      toast.error(err.message || "Errore eliminazione");
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-gray-400" />
      </div>
    );
  }

  if (!session) {
    return <p className="text-center text-gray-500 mt-10">Sessione non trovata</p>;
  }

  const customer = session.customers || {};
  const instruments = session.instruments || [];
  const rapportiStampabili: RapportoDaStampare[] = instruments
    .filter((i: { rdt_number?: string | null; rdt_generated?: boolean | null }) => !!i.rdt_number && i.rdt_generated !== false)
    .map((i: { rdt_number: string; instrument_name?: string; manufacturer?: string; model?: string; serial_number?: string }) => ({
      rdt: i.rdt_number,
      descrizione: [i.instrument_name, i.manufacturer, i.model, i.serial_number && `matr. ${i.serial_number}`].filter(Boolean).join(" "),
    }));
  const currentStep = STATUS_CONFIG[session.status]?.step || 0;

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header: titolo e stato sopra, pulsanti in una griglia regolare sotto (01/10: dopo la rimozione di «Fattura XML»
          i pulsanti uscivano dalla pagina) — 2 colonne su telefono, 3 su tablet, 4 su desktop, tutti della stessa altezza */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button variant="ghost" size="sm" onClick={() => router.back()}>
            <ArrowLeft className="w-4 h-4 mr-2" />
            Indietro
          </Button>
          <h2 className="text-2xl font-bold text-gray-900">
            {session.session_number != null ? `Sessione N. ${session.session_number}`
              : session.provisional_number ? `Sessione ${session.provisional_number}` : "Dettaglio sessione"}
          </h2>
          {eProvvisoria(session) && session.provisional_number && (
            <Badge className="border border-orange-400 bg-orange-100 text-orange-800"
              title="Numero provvisorio: il numero di sessione definitivo nasce quando confermi «Strumenti arrivati»">
              {session.provisional_number} (provvisorio)
            </Badge>
          )}
          {(() => {
            const cfg = getStatusConfig(session.status, session);
            return (
              <Badge className={cfg.color}>
                {cfg.label}
              </Badge>
            );
          })()}
          {/* Badge pagamento — SEMPRE visibile. Con la fattura vale la fattura (03/10/2026) */}
          {(() => {
            const tp = testoPagamento(statoPag);
            if (tp) {
              const f = statoPag?.fattura;
              return (
                <Badge className={`${tp.colore} border`} title={tp.lungo}>
                  {tp.breve}{f?.numero ? ` · fatt. ${f.numero}` : ""}
                </Badge>
              );
            }
            const pcfg = getPaymentConfig(session.payment_status, session.payment_method, (session as { payment_notes?: string | null }).payment_notes);
            return (
              <Badge className={`${pcfg.color} border`}>
                {pcfg.label}
              </Badge>
            );
          })()}
          <span className={`text-[11px] ${agenteStampa ? "text-emerald-700" : "text-muted-foreground"}`}
            title="Agente di stampa sul Mac del banco: stampa da solo etichette e ricevute">
            {agenteStampa === null ? "" : agenteStampa ? "● stampante pronta" : "○ agente di stampa spento"}
          </span>
        </div>
        {/* Avvisi di coerenza pagamento/fattura (03/10/2026): pronto senza fattura né pro forma, consegnata non pagata… */}
        <AvvisiPagamento st={statoPag} />
        {/* Delega al ritiro (20/10/2026, migr. 122): chi ritira al posto del cliente, sempre in vista */}
        <DelegaRitiro key={[session.delega_ritiro_nome, session.delega_ritiro_documento, session.delega_ritiro_nota].join("|")}
          sessionId={sessionId} session={session} onSalvato={loadSession} />
        {/* Trattativa MePA (18/12/2026, migr. 260): numero, stato, CIG e termini, che passano nella fattura */}
        <TrattativaMepa key={`mepa-${JSON.stringify(session.mepa || null)}`} sessionId={sessionId} mepa={session.mepa} onSalvato={loadSession} />
        {/* Scansione dei rapporti firmati richiesta dal cliente/destinatario: promemoria finché non è fatta (08/10/2026) */}
        <PromemoriaScansione sessionId={sessionId} stato={scansione} operatore={opNota !== "operatore non scelto" ? opNota : undefined}
          onAggiornato={loadSession} />
        {/* Rapporti intestati al cliente finale del cliente (22/12/2026, migr. 261): rosso se manca il destinatario */}
        <PromemoriaDestinatario stato={session.destinatario_rapporti} />
        {/* ATTESA STRUMENTI (01/10/2026): la sessione esiste già, il cliente deve ancora portare gli strumenti.
            Nessuna notifica al cliente finché non si preme «Strumenti arrivati». */}
        {session.status === "attesa_strumenti" && (
          <div className="flex flex-col gap-3 rounded-lg border-2 border-orange-500 bg-orange-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-lg font-extrabold tracking-wide text-orange-700">ATTESA STRUMENTI</p>
              <p className="text-sm text-orange-900">
                La sessione è già aperta: il cliente deve ancora portare gli strumenti
                {session.session_date ? ` (arrivo previsto ${new Date(session.session_date).toLocaleDateString("it-IT")})` : ""}.
                Non va rifatta. Nessuna notifica parte al cliente finché è in attesa.
                Quando arrivano: premi «Strumenti arrivati – conferma» oppure acquisisci il primo strumento con la fotocamera (passa da sola in registrazione).
              </p>
              {eProvvisoria(session) && (
                <p className="mt-1 text-sm font-semibold text-orange-900">
                  Numero provvisorio {session.provisional_number || ""}: il numero di sessione definitivo si assegna alla conferma dell&apos;arrivo.
                  Se il cliente non viene, la sessione si può eliminare senza lasciare buchi nella numerazione.
                </p>
              )}
            </div>
            <Button
              className="shrink-0 bg-orange-500 text-white hover:bg-orange-600"
              disabled={actionLoading !== null}
              onClick={() => {
                if (eProvvisoria(session) && !confirm("Confermi che gli strumenti sono arrivati?\nLa sessione passa in registrazione e prende il numero di sessione definitivo.")) return;
                handleAction("strumenti_arrivati", async () => {
                  const r = await strumentiArrivati(sessionId);
                  if (r?.session_number != null) toast.success(`Assegnato il numero di sessione definitivo: N. ${r.session_number}`);
                  return r;
                }, "Strumenti arrivati: sessione in registrazione");
              }}
            >
              {actionLoading === "strumenti_arrivati" ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <PackageCheck className="w-4 h-4 mr-1" />}
              Strumenti arrivati – conferma
            </Button>
          </div>
        )}
        {session.status === "registrazione" && instruments.length === 0 && !session.receipt_email_at && !session.receipt_whatsapp_at && (
          <button
            type="button"
            className="text-xs text-orange-700 underline underline-offset-2 hover:text-orange-900"
            disabled={actionLoading !== null}
            onClick={() => handleAction("metti_attesa", () => mettiInAttesaStrumenti(sessionId),
              "Sessione messa in ATTESA STRUMENTI")}
          >
            Il cliente deve ancora portare gli strumenti? Metti la sessione in ATTESA STRUMENTI
          </button>
        )}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 [&_button]:h-11">
          {!editingSession ? (
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => {
                setEditSessionData({
                  operator: session.operator || "",
                  notes: session.notes || "",
                  status: session.status,
                });
                setEditingSession(true);
              }}
            >
              <Pencil className="w-4 h-4 mr-1" /> Modifica
            </Button>
          ) : (
            <div className="flex gap-2">
              <Button variant="outline" size="sm" className="flex-1" onClick={() => setEditingSession(false)}>
                <X className="w-4 h-4 mr-1" /> Annulla
              </Button>
              <Button size="sm" className="flex-1" onClick={handleSaveSession} disabled={actionLoading === "save_session"}>
                {actionLoading === "save_session" ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Save className="w-4 h-4 mr-1" />}
                Salva
              </Button>
            </div>
          )}
          <div className="flex min-w-0 items-center">
            <Button
              variant="outline"
              size="sm"
              onClick={() => stampaDiretta("ricevuta")}
              disabled={actionLoading === "stampa_ricevuta"}
              className="min-w-0 flex-1 rounded-r-none bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
              title="Stampa subito la ricevuta in 2 copie sulla stampante A4 del banco (agente di stampa)"
            >
              {actionLoading === "stampa_ricevuta" ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Printer className="w-4 h-4 mr-1" />}
              Stampa ricevuta
            </Button>
            <Button variant="outline" size="sm" onClick={openReceiptPdf} disabled={loadingPdf}
              className="rounded-l-none border-l-0 px-2 text-xs bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
              title="Apri il PDF della ricevuta (stampa dal browser)">PDF</Button>
          </div>
          <div className="flex min-w-0 items-center">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                // come «Stampa rapporti»: con più strumenti si sceglie quali etichette stampare
                if (rapportiStampabili.length > 1) setSceltaEtichette(true);
                else if (rapportiStampabili.length === 1) stampaDiretta("etichette", rapportiPronti ? undefined : [rapportiStampabili[0].rdt]);
                else etichetteBloccate();
              }}
              disabled={actionLoading === "stampa_etichette"}
              className={`min-w-0 flex-1 rounded-r-none ${rapportiPronti
                ? "bg-teal-50 text-teal-700 border-teal-200 hover:bg-teal-100"
                : "bg-gray-50 text-gray-500 border-dashed border-gray-300 hover:bg-gray-100"}`}
              title={rapportiPronti ? "Scegli quali etichette 50x22mm stampare sulla Brother QL-700 (agente di stampa del banco)" : MSG_ETICHETTE}
            >
              {actionLoading === "stampa_etichette" ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : rapportiPronti ? <Tag className="w-4 h-4 mr-1" /> : <Lock className="w-4 h-4 mr-1" />}
              <span className="truncate">{rapportiPronti ? "Stampa etichette" : "Etichette: prima i rapporti"}</span>
            </Button>
            <Button variant="outline" size="sm" onClick={() => { if (!etichetteBloccate()) openLabelsPdf(); }}
              className={`rounded-l-none border-l-0 px-2 text-xs ${rapportiPronti
                ? "bg-teal-50 text-teal-700 border-teal-200 hover:bg-teal-100"
                : "bg-gray-50 text-gray-500 border-dashed border-gray-300 hover:bg-gray-100"}`}
              title={rapportiPronti ? "Apri il PDF delle etichette (stampa dal browser con il formato Genius Lab 50x22)" : MSG_ETICHETTE}>PDF</Button>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => document.getElementById("spedizioni")?.scrollIntoView({ behavior: "smooth" })}
            className="w-full min-w-0 bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
            title="Corriere: flag spedizione, costo in fattura, ritiro e riconsegna UPS"
          >
            <Truck className="w-4 h-4 mr-1" />
            Spedizione
            {session.shipping_by_customer ? " (cliente)" : session.shipping_included && Number(session.shipping_amount_gross) > 0 ? ` ${Number(session.shipping_amount_gross).toFixed(2).replace(".", ",")} €` : ""}
          </Button>
          {/* Rapporti generati: si scaricano da qui, senza passare dalla sezione Rapporti */}
          <Button
            variant="outline"
            size="sm"
            disabled={!(session.instruments || []).some((i: { rdt_number?: string | null }) => !!i.rdt_number)}
            onClick={() => controllaScansione("scaricare i rapporti", () => { window.location.href = getSessionReportsZipUrl(sessionId); })}
            className="w-full bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
            title="Scarica in un unico ZIP i rapporti di taratura generati per questa sessione"
          >
            <FileDown className="w-4 h-4 mr-1" />
            Scarica rapporti
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={actionLoading === "stampa_rapporti" || !(session.instruments || []).some((i: { rdt_number?: string | null }) => !!i.rdt_number)}
            onClick={() => controllaScansione("stampare i rapporti", () => {
              if (rapportiStampabili.length > 1) setSceltaRapporti(true); else stampaDiretta("rapporti");
            })}
            className="w-full bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
            title="Scegli quali rapporti di taratura stampare sulla stampante A4 del banco"
          >
            {actionLoading === "stampa_rapporti" ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Printer className="w-4 h-4 mr-1" />}
            Stampa rapporti
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={actionLoading === "lat_cert"}
            onClick={async () => {
              if (!confirm(
                "Inviare via email al cliente tutti i certificati LAT/ACCREDIA dei nostri campioni di riferimento?\n\n" +
                "Saranno allegati tutti i PDF archiviati (~7MB totali)."
              )) return;
              try {
                setActionLoading("lat_cert");
                const r = await sendLatCertificates(sessionId);
                toast.success(`${r.attachments_count} certificati LAT inviati a ${r.recipient}`);
              } catch (err: unknown) {
                const msg = err instanceof Error ? err.message : "Errore invio";
                toast.error(msg);
              } finally { setActionLoading(null); }
            }}
            className="w-full bg-green-50 text-green-700 border-green-200 hover:bg-green-100"
            title="Invia al cliente via email tutti i certificati LAT/ACCREDIA dei campioni di riferimento"
          >
            {actionLoading === "lat_cert" ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <ShieldCheck className="w-4 h-4 mr-1" />}
            Invia certificati LAT
          </Button>
          <Button
            variant="destructive"
            size="sm"
            className="w-full"
            onClick={handleDeleteSession}
            disabled={actionLoading === "delete"}
          >
            {actionLoading === "delete" ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Trash2 className="w-4 h-4 mr-1" />}
            Elimina
          </Button>
        </div>
      </div>

      {/* Info sessione (editabile) */}
      {editingSession && (
        <Card className="p-4 bg-blue-50 border-blue-200">
          <h4 className="font-semibold mb-2">Modifica sessione</h4>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="text-xs text-gray-500">Operatore</label>
              {/* solo Christian o Dumy (07/10/2026); un valore storico diverso resta visibile finché non si cambia */}
              <select
                className="w-full h-8 text-sm border rounded px-2"
                value={editSessionData?.operator || ""}
                onChange={(e) => setEditSessionData({ ...editSessionData, operator: e.target.value })}
              >
                <option value="">—</option>
                {OPERATORI_TARATURE.map((o) => <option key={o} value={o}>{NOMI_OPERATORI[o] || o}</option>)}
                {editSessionData?.operator && !(OPERATORI_TARATURE as readonly string[]).includes(editSessionData.operator) && (
                  <option value={editSessionData.operator}>{editSessionData.operator}</option>
                )}
              </select>
            </div>
            <div>
              <label className="text-xs text-gray-500">Stato</label>
              {/* 14/10/2026 (audit): il backend non salva lo stato da qui (lo cambiano i pulsanti della sessione, che fanno
                  anche scadenzario, avvisi e pagamenti): prima il menu diceva «Sessione aggiornata» senza cambiare nulla. */}
              <div className="flex h-8 items-center rounded border bg-gray-50 px-2 text-sm text-gray-700"
                title="Lo stato si cambia con i pulsanti della sessione (Strumenti arrivati, Pronto, Riconsegnati…)">
                {getStatusConfig(session.status, session).label}
              </div>
            </div>
            <div>
              <label className="text-xs text-gray-500">Note</label>
              <Input
                value={editSessionData?.notes || ""}
                onChange={(e) => setEditSessionData({ ...editSessionData, notes: e.target.value })}
                className="h-8 text-sm"
              />
            </div>
          </div>
        </Card>
      )}
      {/* AZIONI (compatte, 02/10/2026): sopra al cliente e al destinatario del rapporto */}
      <AzioniSessione
        sessionId={sessionId}
        session={session}
        instruments={instruments}
        actionLoading={actionLoading}
        setActionLoading={setActionLoading}
        handleAction={handleAction}
        previewLoading={previewLoading}
        apriAnteprimaProforma={apriAnteprimaProforma}
        apriDialogProforma={() => { setPfDopo(null); setDialogPf(true); }}
        pfDoc={pfDoc}
        controllaRegistrazione={controllaRegistrazione}
        controllaScansione={controllaScansione}
        currentStep={currentStep}
        statoPag={statoPag}
        onRicarica={loadSession}
      />

      {/* Cliente (chi paga): riepilogo anagrafico completo, dati mancanti per fatturare in rosso;
          dentro, il flag «Il destinatario del rapporto è diverso da chi paga» (07/10/2026) */}
      <ClienteCard sessionId={sessionId} customer={customer} onChanged={loadSession} termini={statoPag?.termini}>
        {/* id: il promemoria «Manca il destinatario» porta qui (22/12/2026) */}
        <div id={ID_RIQUADRO_DESTINATARIO} className="scroll-mt-24">
          <RecipientPanel
            key={[session.recipient_different, session.recipient_customer_id, session.recipient_company_name].join("|")}
            sessionId={sessionId}
            session={session}
            customer={customer}
            onSaved={loadSession}
          />
        </div>
      </ClienteCard>


      {/* Storico strumenti cliente - collapsible */}
      {pastInstruments.length > 0 && (
        <Card className="p-4 bg-amber-50 border-amber-200">
          <button
            type="button"
            className="w-full flex items-center justify-between text-left"
            onClick={() => setShowPastInstruments(!showPastInstruments)}
          >
            <div className="flex items-center gap-2">
              <History className="w-5 h-5 text-amber-700" />
              <span className="font-semibold text-amber-900">
                Strumenti gia registrati per questo cliente ({pastInstruments.length})
              </span>
              <span className="text-xs text-amber-700">
                — clicca per vederli e riutilizzarli
              </span>
            </div>
            {showPastInstruments ? (
              <ChevronUp className="w-5 h-5 text-amber-700" />
            ) : (
              <ChevronDown className="w-5 h-5 text-amber-700" />
            )}
          </button>
          {(() => {
            const mancanti = pastInstruments.filter((p) => !giaInSessione(p));
            // La data si prende da quelli non ancora inseriti: le righe di questa sessione hanno la data di oggi
            const ultimaData = mancanti[0]?.ultima_data || "";
            const ultimi = mancanti.filter((p) => p.ultima_data === ultimaData);
            if (!mancanti.length) return null;
            const occupato = actionLoading === "reuse_tutti";
            return (
              <div className="mt-3 flex flex-wrap gap-2">
                {ultimi.length > 0 && ultimi.length < mancanti.length && (
                  <Button size="sm" className="bg-amber-600 hover:bg-amber-700 h-8" disabled={occupato} onClick={() => reuseInstruments(ultimi)}>
                    {occupato ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3 mr-1" />}
                    Aggiungi quelli dell&apos;ultima taratura ({ultimi.length}){dataBreve(ultimaData) ? ` · ${dataBreve(ultimaData)}` : ""}
                  </Button>
                )}
                <Button size="sm" variant="outline" className="h-8 border-amber-400 text-amber-900" disabled={occupato} onClick={() => reuseInstruments(mancanti)}>
                  {occupato ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3 mr-1" />}
                  Aggiungi tutti ({mancanti.length})
                </Button>
              </div>
            );
          })()}
          {showPastInstruments && (
            <div className="mt-3 space-y-2 max-h-80 overflow-y-auto">
              {pastInstruments.map((past: PastInstrument) => {
                const alreadyInSession = giaInSessione(past);
                const typeName = past.instrument_types?.name || past.instrument_name || "—";
                const price = Number(past.price ?? past.instrument_types?.price ?? 0);
                return (
                  <div
                    key={past.id}
                    className="flex items-center justify-between bg-white p-2 rounded border border-amber-200 text-sm"
                  >
                    <div className="flex-1">
                      <div className="font-medium">{typeName}</div>
                      <div className="text-xs text-gray-600">
                        {past.manufacturer || "—"} {past.model || ""} - Matr. {past.serial_number || "—"}
                        {past.rdt_number && (
                          <span className="ml-2 text-gray-500">(ultimo RDT: {past.rdt_number}{dataBreve(past.ultima_data) ? ` del ${dataBreve(past.ultima_data)}` : ""})</span>
                        )}
                        {past.da_verificare && (
                          <span className="ml-2 rounded bg-orange-100 px-1.5 py-0.5 text-orange-800">tipo o portata da completare dopo l&apos;inserimento</span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-medium text-gray-700">EUR {price.toFixed(2)}</span>
                      {alreadyInSession ? (
                        <span className="text-xs text-green-700 bg-green-100 px-2 py-1 rounded">
                          Gia nella sessione
                        </span>
                      ) : (
                        <Button
                          size="sm"
                          className="bg-amber-600 hover:bg-amber-700 h-8"
                          onClick={() => reuseInstrument(past)}
                          disabled={actionLoading === "reuse_" + past.id || actionLoading === "reuse_tutti"}
                        >
                          {actionLoading === "reuse_" + past.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <>
                              <Plus className="w-3 h-3 mr-1" />
                              Aggiungi
                            </>
                          )}
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {/* Strumenti (con aggiunta/modifica/cancella) */}
      <Card className="gap-0 p-3 sm:p-4">
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          <h3 className="font-semibold text-lg">
            Strumenti ({instruments.length})
          </h3>
          <span className="text-lg font-bold text-blue-600"
            title="Totale come il pro forma: tarature (con sconto cliente) + assistenza + spedizione">
            {/* 08/10/2026: total_amount comprende già assistenza e spedizione (prima si sommava qui l'assistenza) */}
            EUR {parseFloat(session.total_amount || 0).toFixed(2)}
          </span>
          {totAssistenza > 0 && <span className="text-xs text-gray-500">di cui assistenza EUR {totAssistenza.toFixed(2)}</span>}
          <Button
            variant="outline"
            onClick={() => setNuovaAssistenza((n) => n + 1)}
            className={`ml-auto h-11 border-violet-300 bg-violet-50 text-violet-800 hover:bg-violet-100`}
            title="Riga di assistenza (manutenzione o riparazione): nessun rapporto di taratura, importo libero da preventivare dopo la verifica"
          >
            <Wrench className="w-4 h-4 mr-1" /> Aggiungi assistenza
          </Button>
          {!addingInstrument && (
            <Button
              variant="outline"
              onClick={() => setAddingInstrument(true)}
              className="h-11 border-green-300 bg-green-50 text-green-800 hover:bg-green-100"
              title="Inserisci lo strumento scrivendo tipo, marca, modello e matricola"
            >
              <Plus className="w-4 h-4 mr-1" /> A mano
            </Button>
          )}
        </div>
        {/* ACQUISISCI (02/10/2026): foto dello strumento → riga nella sessione, poi il 2°, il 3°… */}
        {session.status !== "completata" && (
          <div className="mb-3">
            <AcquisisciFoto
              sessionId={sessionId}
              nStrumenti={instruments.length}
              attesaStrumenti={session.status === "attesa_strumenti"}
              apriSubito={acquisisciSubito}
              onAggiornato={loadSession}
            />
          </div>
        )}

        {/* Form aggiunta strumento */}
        {addingInstrument && (
          <div className="mb-4 p-4 bg-green-50 border border-green-200 rounded-lg">
            <h4 className="font-semibold mb-3 text-green-900">Nuovo strumento</h4>
            <div className="mb-3 space-y-3">
              <div>
                <label className="text-xs text-gray-600">Tipo strumento * (cosa misura: es. base + sonda di temperatura = TERMOMETRO SONDA)</label>
                <select
                  className="w-full h-9 text-sm border rounded px-2 bg-white"
                  value={newInstrument.instrument_type_id}
                  onChange={(e) => handleSelectInstrumentType(e.target.value)}
                >
                  <option value="">-- Seleziona --</option>
                  {instrumentTypes.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} (EUR {t.price})
                    </option>
                  ))}
                </select>
              </div>
              <SondaFields
                value={newInstrument}
                onChange={(patch) => setNewInstrument({ ...newInstrument, ...patch })}
              />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
              <div>
                <label className="text-xs text-gray-600">Prezzo EUR</label>
                <Input
                  type="number"
                  step="0.01"
                  value={newInstrument.price}
                  onChange={(e) => setNewInstrument({ ...newInstrument, price: parseFloat(e.target.value) || 0 })}
                  className="h-9 text-sm"
                />
              </div>
            </div>
            <div className="flex gap-2 justify-end">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setAddingInstrument(false);
                  setNewInstrument({
                    instrument_type_id: "",
                    instrument_name: "",
                    manufacturer: "",
                    model: "",
                    serial_number: "",
                    price: 0,
                    con_sonda: false,
                    probe_model: "",
                    probe_serial_number: "",
                    external_processing: false,
                  });
                }}
              >
                <X className="w-4 h-4 mr-1" /> Annulla
              </Button>
              <Button
                size="sm"
                onClick={handleAddInstrument}
                disabled={actionLoading === "add_inst" || !newInstrument.instrument_name}
                className="bg-green-600 hover:bg-green-700"
              >
                {actionLoading === "add_inst" ? (
                  <Loader2 className="w-4 h-4 animate-spin mr-1" />
                ) : (
                  <Save className="w-4 h-4 mr-1" />
                )}
                Salva strumento
              </Button>
            </div>
          </div>
        )}

        <div className="divide-y">
          {instruments.map((inst: any, i: number) => (
            <div key={inst.id} className="py-3">
              {editingInstrument === inst.id ? (
                /* Modifica strumento — 20/05 ora include conversione TIPO */
                <div className="space-y-2">
                  <div>
                      <label className="text-xs text-gray-500">
                        Tipo strumento <span className="text-purple-600 font-semibold">(conversione)</span>
                      </label>
                      <select
                        value={editInstrumentData?.instrument_type_id || ""}
                        onChange={(e) => {
                          const newTypeId = e.target.value;
                          const t = instrumentTypes.find((x: InstrumentType) => x.id === newTypeId);
                          setEditInstrumentData({
                            ...editInstrumentData,
                            instrument_type_id: newTypeId || null,
                            instrument_name: t?.name || editInstrumentData?.instrument_name || "",
                            price: t ? parseFloat(String(t.price)) : (editInstrumentData?.price || 0),
                          });
                        }}
                        className="h-8 text-sm w-full border rounded px-2"
                        title="Cambia tipo strumento (es. CERCAFUGHE -> BILANCIA): aggiorna nome+prezzo automaticamente"
                      >
                        <option value="">— Nessuno —</option>
                        {instrumentTypes.map((t) => (
                          <option key={t.id} value={t.id}>{t.name} (EUR {parseFloat(String(t.price)).toFixed(2)})</option>
                        ))}
                      </select>
                  </div>
                  <SondaFields
                    value={editInstrumentData || {}}
                    onChange={(patch) => setEditInstrumentData({ ...editInstrumentData, ...patch })}
                  />
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="sm:col-span-2">
                      <label className="text-xs text-gray-500">Nome (override)</label>
                      <Input
                        value={editInstrumentData?.instrument_name || ""}
                        onChange={(e) => setEditInstrumentData({ ...editInstrumentData, instrument_name: e.target.value })}
                        className="h-8 text-sm"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-gray-500">Prezzo EUR</label>
                      <Input
                        type="number"
                        step="0.01"
                        value={editInstrumentData?.price || ""}
                        onChange={(e) => setEditInstrumentData({ ...editInstrumentData, price: parseFloat(e.target.value) || 0 })}
                        className="h-8 text-sm"
                      />
                    </div>
                  </div>
                  <div className="flex gap-2 justify-end">
                    <Button variant="outline" size="sm" onClick={() => { setEditingInstrument(null); setEditInstrumentData(null); }}>
                      <X className="w-4 h-4 mr-1" /> Annulla
                    </Button>
                    <Button size="sm" onClick={handleSaveInstrument} disabled={actionLoading === "save_inst"}>
                      {actionLoading === "save_inst" ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Save className="w-4 h-4 mr-1" />}
                      Salva
                    </Button>
                  </div>
                </div>
              ) : (
                /* Visualizzazione strumento */
                <div className="flex flex-wrap justify-between items-center gap-x-2 gap-y-1">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {i + 1}. {inst.instrument_name}
                      {inst.external_processing && (
                        <Badge className="ml-2 bg-orange-100 text-orange-800 text-xs">
                          Lavorazione esterna — nessun RDT nostro
                        </Badge>
                      )}
                    </p>
                    {inst.probe_model || inst.probe_serial_number ? (
                      <div className="mt-1 space-y-0.5 text-sm">
                        <p className="text-gray-600">
                          <span className="inline-block w-24 text-xs font-semibold uppercase text-gray-500">Unità base</span>
                          {inst.manufacturer} {inst.model} — Matr. <span className="font-mono">{inst.serial_number || "n.d."}</span>
                        </p>
                        <p className="text-blue-800">
                          <span className="inline-block w-24 text-xs font-semibold uppercase text-blue-600">Sonda</span>
                          {inst.probe_model || "—"} — Matr.{" "}
                          <span className="font-mono">{inst.probe_serial_number || "DA INSERIRE"}</span>
                        </p>
                      </div>
                    ) : (
                      <p className="mt-1 text-sm text-gray-600">
                        <span className="inline-block w-24 text-xs font-semibold uppercase text-gray-500">Strumento</span>
                        {inst.manufacturer} {inst.model} — Matr. <span className="font-mono">{inst.serial_number || "n.d."}</span>
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 [&>button]:size-11">
                    <div className="text-right mr-1">
                      <p className="font-medium">EUR {parseFloat(inst.price || 0).toFixed(2)}</p>
                      {inst.rdt_number && (
                        <Badge variant="outline" className="text-xs">
                          RDT {inst.rdt_number}
                        </Badge>
                      )}
                    </div>
                    {/* 03/11/2026: ristampa di questo solo rapporto */}
                    {inst.rdt_number && inst.rdt_generated !== false && (
                      <Button variant="ghost" size="sm" disabled={actionLoading === "stampa_rapporti"}
                        title={`Stampa solo il rapporto ${inst.rdt_number}`} aria-label={`Stampa solo il rapporto ${inst.rdt_number}`}
                        onClick={() => controllaScansione("stampare il rapporto", () => stampaDiretta("rapporti", [inst.rdt_number]))}>
                        <Printer className="w-4 h-4" />
                      </Button>
                    )}
                    {/* 01/12/2026: ristampa della sola etichetta di questo strumento */}
                    {inst.rdt_number && inst.rdt_generated !== false && !inst.external_processing && (
                      <Button variant="ghost" size="sm" disabled={actionLoading === "stampa_etichette"}
                        title={`Stampa solo l'etichetta ${inst.rdt_number}`} aria-label={`Stampa solo l'etichetta ${inst.rdt_number}`}
                        onClick={() => stampaDiretta("etichette", [inst.rdt_number])}>
                        <Tag className="w-4 h-4" />
                      </Button>
                    )}
                    {/* «Aggiungi foto» (15/10/2026): altra foto dello stesso strumento → dati riletti e corretti */}
                    {!inst.rdt_number && !inst.rdt_generated && session.status !== "completata" && (
                      <AggiungiFotoStrumento instrumentId={inst.id} nFoto={(inst.photo_urls || []).length} onAggiornato={loadSession} />
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setEditingInstrument(inst.id);
                        setEditInstrumentData({
                          instrument_type_id: inst.instrument_type_id || inst.instrument_types?.id || "",
                          instrument_name: inst.instrument_name || "",
                          manufacturer: inst.manufacturer || "",
                          model: inst.model || "",
                          serial_number: inst.serial_number || "",
                          price: inst.price || 0,
                          con_sonda: !!(inst.probe_model || inst.probe_serial_number),
                          probe_model: inst.probe_model || "",
                          probe_serial_number: inst.probe_serial_number || "",
                          external_processing: !!inst.external_processing,
                        });
                      }}
                    >
                      <Pencil className="w-4 h-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-red-500 hover:text-red-700"
                      onClick={() => handleDeleteInstrument(inst.id)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ))}
          {instruments.length === 0 && (
            <p className="py-4 text-center text-gray-500">Nessuno strumento registrato</p>
          )}
        </div>
        {/* Assistenza / riparazioni (08/10/2026): righe senza rapporto, importo libero, nel totale e in pro forma/fattura */}
        <AssistenzaSessione sessionId={sessionId} instruments={instruments} richiestaNuova={nuovaAssistenza} onTotale={setTotAssistenza} />
      </Card>

      {/* Pronto al cliente: banner «Quando invio il pronto?» dopo i rapporti, programmazione ed esito (01/10/2026) */}
      <ProntoProgrammato
        sessionId={sessionId}
        haRapporti={(instruments || []).some((i: { rdt_number?: string | null }) => !!i.rdt_number)}
        versione={[session.pronto_prog_stato, session.pronto_prog_at, session.ready_email_at, session.ready_whatsapp_at,
          session.return_by_customer, session.shipping_by_customer, session.shipping_included, session.return_by_courier,
          (instruments || []).filter((i: { rdt_number?: string | null }) => !!i.rdt_number).length].join("|")}
        onAggiornato={loadSession}
        mancaScansione={!!scansione?.manca}
      />

      {/* === SPEDIZIONI UPS: ritiro dal cliente e riconsegna === */}
      <div id="spedizioni" className="scroll-mt-4 space-y-4">
        <SpedizioneSessione
          key={[session.arrived_by_courier, session.return_by_courier, session.shipping_by_customer, session.return_by_customer, session.shipping_included, session.shipping_amount_gross, session.shipping_label].join("|")}
          sessionId={sessionId} session={session} onSalvato={() => { loadSession(); setFatturaAggiorna((n) => n + 1); }} />
        <ShipmentsPanel sessionId={sessionId} session={session} onSessioneAggiornata={() => { loadSession(); setFatturaAggiorna((n) => n + 1); }} />
      </div>

      {/* La sezione «Fattura» in fondo non c'è più (07/10/2026): tutto è nel blocco Pro forma · fattura · pagamento delle Azioni */}

      {avvisoScan && scansione && (
        <AvvisoScansioneModal stato={scansione} azione={avvisoScan.azione}
          onAnnulla={() => setAvvisoScan(null)}
          onProsegui={() => { const poi = avvisoScan.poi; setAvvisoScan(null); poi(); }} />
      )}
      {avvisoReg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => !regBusy && setAvvisoReg(null)}>
          <div className="w-full max-w-md overflow-hidden rounded-lg bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="border-b-4 border-red-500 bg-red-50 px-5 py-4">
              <h3 className="flex items-center gap-2 text-lg font-bold text-red-800"><AlertCircle className="size-5 shrink-0" /> Registrazione non completata</h3>
              <p className="mt-1 text-sm text-red-900">
                La registrazione non è stata completata: il cliente non ha ricevuto la conferma via mail e WhatsApp.
              </p>
              <p className="mt-1 text-xs text-red-800">Stai per: <b>{avvisoReg.azione}</b></p>
            </div>
            <div className="flex flex-col gap-2 px-5 py-4">
              <Button className="h-12 bg-sky-600 text-white hover:bg-sky-700" disabled={!!regBusy} onClick={completaRegistrazioneEProsegui}>
                {regBusy === "completa" ? <Loader2 className="mr-1 size-4 animate-spin" /> : <Send className="mr-1 size-4" />}
                Completa la registrazione (mail + WhatsApp) e prosegui
              </Button>
              <Button variant="outline" className="h-12 border-amber-400 text-amber-800 hover:bg-amber-50" disabled={!!regBusy} onClick={avantiSenzaRegistrazione}>
                {regBusy === "avanti" ? <Loader2 className="mr-1 size-4 animate-spin" /> : null}
                Vai avanti senza completare
              </Button>
              <p className="text-[11px] text-gray-500">«Vai avanti» lo scrive nelle note della sessione con operatore ({opNota}) e ora.</p>
              <Button variant="ghost" className="h-10" disabled={!!regBusy} onClick={() => setAvvisoReg(null)}>Annulla</Button>
            </div>
          </div>
        </div>
      )}

      {sceltaEtichette && (
        <StampaRapportiDialog cosa="etichette" rapporti={rapportiStampabili} onChiudi={() => setSceltaEtichette(false)}
          onStampa={(rdt) => {
            setSceltaEtichette(false);
            // «tutte» con qualche strumento ancora senza rapporto = tutte quelle che il rapporto ce l'hanno
            stampaDiretta("etichette", rdt.length ? rdt : rapportiPronti ? undefined : rapportiStampabili.map((r) => r.rdt));
          }} />
      )}
      {sceltaRapporti && (
        <StampaRapportiDialog rapporti={rapportiStampabili} onChiudi={() => setSceltaRapporti(false)}
          onStampa={(rdt) => { setSceltaRapporti(false); stampaDiretta("rapporti", rdt.length ? rdt : undefined); }} />
      )}
      {dialogPf && (
        <ProformaDialog
          sessionId={sessionId}
          onChiudi={() => { setDialogPf(false); setPfDopo(null); }}
          onCreato={() => {
            setDialogPf(false);
            caricaPf();   // «Vedi» si accende subito, senza ricaricare la pagina
            setFatturaAggiorna((n) => n + 1);
            loadSession();
            const ch = pfDopo;
            setPfDopo(null);
            if (ch) apriAnteprimaProforma(ch);
          }}
        />
      )}

      {/* === SEZIONE RICHIESTA RECENSIONE ===
           Visibile per sessioni completate o con review già inviata. */}
      {(session.delivered_at || session.review_request_sent_at) && (
        <ReviewRequestSection sessionId={sessionId} delivered={!!session.delivered_at} />
      )}

      {/* Info aggiuntive */}
      <Card className="p-4">
        <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
          <div>
            <span className="text-gray-500">N. sessione:</span>
            <p className="font-mono">{session.session_number ?? (session.provisional_number ? `${session.provisional_number} (provvisorio)` : "—")}</p>
            {session.session_number != null && session.provisional_number && (
              <p className="text-xs text-gray-500">
                {session.numero_definitivo_at ? `ufficiale dal ${new Date(session.numero_definitivo_at).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" })} · ` : ""}
                era <span className="font-mono">{session.provisional_number}</span>
                {session.created_at ? `, creata il ${new Date(session.created_at).toLocaleDateString("it-IT", { timeZone: "Europe/Rome" })}` : ""}
              </p>
            )}
            <p className="font-mono text-xs text-gray-400">ID {session.id?.substring(0, 8)}</p>
          </div>
          <div>
            <span className="text-gray-500">Data:</span>
            <p>{session.session_date ? new Date(session.session_date).toLocaleDateString("it-IT") : "N/D"}</p>
          </div>
          <div>
            <span className="text-gray-500">Operatore:</span>
            <p>{NOMI_OPERATORI[session.operator as keyof typeof NOMI_OPERATORI] || session.operator || "N/D"}</p>
          </div>
          <div>
            <span className="text-gray-500">Note:</span>
            <p>{session.notes || "—"}</p>
          </div>
        </div>
      </Card>

      {/* Modal preview proforma: mostra totale (con/senza spedizione) PRIMA dell'invio reale.
          Si apre da PROFORMA EMAIL / WHATSAPP. Conferma → invio reale, Annulla → close. */}
      {proformaPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setProformaPreview(null)}
        >
          <div
            className="bg-white rounded-lg shadow-xl max-w-md w-full max-h-[90vh] overflow-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b sticky top-0 bg-white">
              <h3 className="text-lg font-semibold">
                Anteprima proforma — {proformaPreview.channel === 'email' ? 'EMAIL' : 'WHATSAPP'}
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                Verifica l&apos;importo prima di confermare l&apos;invio
                {proformaPreview.shippingIncluded && (
                  <span className="ml-1 px-1.5 py-0.5 bg-blue-100 text-blue-800 rounded text-[10px]">
                    📦 CON SPEDIZIONE
                  </span>
                )}
              </p>
            </div>
            <div className="px-5 py-4 space-y-2 text-sm">
              {proformaPreview.documento && (
                <label className="flex items-center gap-2 text-xs px-2 py-1.5 bg-emerald-50 border border-emerald-200 rounded">
                  <input type="checkbox" checked={!!proformaPreview.aggiornata}
                    onChange={(e) => setProformaPreview({ ...proformaPreview, aggiornata: e.target.checked })} />
                  Scrivi «<b>versione aggiornata</b>» (sostituisce il pro forma mandato prima)
                </label>
              )}
              {proformaPreview.documento && proformaPreview.documento_id ? (
                <div className="text-xs px-2 py-1.5 bg-orange-50 border border-orange-200 rounded flex items-center gap-2">
                  <span>Pro forma <b>{proformaPreview.proforma_number_existing}</b> — {proformaPreview.channel === "email" ? "PDF allegato alla mail" : "link al PDF nel messaggio"}</span>
                  <a className="ml-auto underline" href={getDocumentoPdfUrl(proformaPreview.documento_id)} target="_blank" rel="noreferrer">Apri PDF</a>
                </div>
              ) : proformaPreview.proforma_number_existing && (
                <div className="text-xs px-2 py-1.5 bg-yellow-50 border border-yellow-200 rounded">
                  ⚠️ Proforma già esistente <b>{proformaPreview.proforma_number_existing}</b> — verrà <b>solo rinviata</b> (no nuova proforma)
                </div>
              )}
              {/* In dry_run NON consumiamo il progressivo fiscale: il numero
                  viene assegnato solo al submit reale. */}
              {!proformaPreview.proforma_number_existing && (
                <div className="text-xs text-gray-500">
                  Numero proforma: <span className="italic">assegnato al momento dell&apos;invio</span>
                </div>
              )}
              <div className="border rounded">
                <table className="w-full text-xs">
                  <tbody>
                    {(proformaPreview.items || []).map((it, idx) => (
                      <tr key={idx} className={"border-b last:border-0 " + (it.is_shipping ? "bg-blue-50" : "")}>
                        <td className="px-2 py-1.5">
                          {it.is_shipping && <span className="mr-1">📦</span>}
                          {it.description}
                        </td>
                        <td className="px-2 py-1.5 text-right font-mono whitespace-nowrap">
                          {(it.unit_price_gross ?? it.total ?? 0).toFixed(2)} EUR
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {(proformaPreview.discount_percent ?? 0) > 0 && (
                <div className="flex justify-between text-xs text-gray-600">
                  <span>Sconto cliente ({proformaPreview.discount_percent}%)</span>
                  <span className="font-mono">− {(proformaPreview.discount_amount_gross ?? 0).toFixed(2)} EUR</span>
                </div>
              )}
              <div className="flex justify-between text-xs text-gray-600">
                <span>Imponibile (no IVA)</span>
                <span className="font-mono">{(proformaPreview.subtotal_no_vat ?? 0).toFixed(2)} EUR</span>
              </div>
              <div className="flex justify-between text-xs text-gray-600">
                <span>IVA {proformaPreview.vat_rate ?? 22}%</span>
                <span className="font-mono">{(proformaPreview.vat_amount ?? 0).toFixed(2)} EUR</span>
              </div>
              <div className="flex justify-between text-base font-bold border-t-2 border-orange-600 pt-2 mt-2">
                <span>TOTALE (IVA incl.)</span>
                <span className="font-mono text-orange-700">
                  {(proformaPreview.total_gross ?? 0).toFixed(2)} EUR
                </span>
              </div>
            </div>
            <div className="px-5 py-3 border-t bg-gray-50 flex gap-2 sticky bottom-0">
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => setProformaPreview(null)}
              >
                Annulla
              </Button>
              <Button
                className="flex-1 bg-orange-600 hover:bg-orange-700"
                disabled={actionLoading !== null}
                onClick={() => {
                  const preview = proformaPreview;
                  setProformaPreview(null);
                  handleAction(
                    preview.channel === 'email' ? 'proforma_email' : 'proforma_wa',
                    () => sendProforma(
                      sessionId,
                      preview.suffix,
                      {
                        included: preview.shippingIncluded,
                        amount: preview.shippingIncluded ? preview.shippingAmount : undefined,
                      },
                      preview.channel,
                      false,
                      !!preview.aggiornata,
                    ),
                    `Proforma ${preview.aggiornata ? 'aggiornata ' : ''}${preview.channel === 'email' ? 'email' : 'WhatsApp'} inviata`,
                  );
                }}
              >
                {actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Conferma e invia"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


// === Componente sezione richiesta recensione ===
function ReviewRequestSection({ sessionId, delivered }: { sessionId: string; delivered: boolean }) {
  const [status, setStatus] = useState<{
    review_request_due_at: string | null;
    review_request_sent_at: string | null;
    review_received: boolean;
    review_score: number | null;
    review_received_at: string | null;
    email: { sent_at: string | null; status: string | null; recipient: string | null; error: string | null };
    whatsapp: { sent_at: string | null; status: string | null; recipient: string | null; error: string | null };
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const data = await getReviewStatus(sessionId);
      setStatus(data);
    } catch {
      // ignora errori (probabilmente sessione senza review)
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [sessionId]);

  const handleSend = async () => {
    if (!confirm("Inviare richiesta recensione via Email e WhatsApp al cliente?")) return;
    setSending(true);
    try {
      // 05/12/2026 (revisione): il backend risponde 200 anche quando NON invia (già inviata, pratica non pagata,
      // cliente «non contattare», nessun recapito…): prima usciva sempre «inviata!».
      const r = await sendReviewRequest(sessionId);
      const esito = (r?.result || {}) as { ok?: boolean; reason?: string };
      const MOTIVI: Record<string, string> = {
        already_sent: "Richiesta di recensione già inviata per questa sessione: non è ripartita.",
        gia_chiesta_al_cliente: "Recensione già chiesta a questo cliente (una volta per cliente): non è ripartita.",
        non_pagata_rinviata: "Pratica non ancora pagata: la richiesta è rinviata, non inviata.",
        do_not_contact: "Cliente segnato «non contattare»: richiesta non inviata.",
        no_phone_no_email: "Il cliente non ha né telefono né email: richiesta non inviata.",
        controllo_doppioni_non_riuscito_rinviata: "Controllo dei doppioni non riuscito: richiesta rinviata, non inviata.",
        review_url_not_configured: "Link della recensione non configurato: richiesta non inviata.",
        session_not_found: "Sessione non trovata.",
      };
      if (esito.reason) {
        toast.warning(MOTIVI[esito.reason] || `Richiesta non inviata (${esito.reason})`);
      } else if (esito.ok === false) {
        toast.error("Richiesta di recensione NON inviata");
      } else {
        toast.success("Richiesta recensione inviata!");
      }
      await load();
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error(err?.message || "Errore invio richiesta recensione");
    } finally {
      setSending(false);
    }
  };

  const handleMarkReceived = async (score: number) => {
    setSending(true);
    try {
      await markReviewReceived(sessionId, true, score);
      toast.success(`Recensione ${score}⭐ registrata`);
      await load();
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error(err?.message || "Errore registrazione recensione");
    } finally {
      setSending(false);
    }
  };

  const handleClearReceived = async () => {
    if (!confirm("Rimuovere la conferma di recensione ricevuta?")) return;
    setSending(true);
    try {
      await markReviewReceived(sessionId, false);
      toast.success("Recensione rimossa");
      await load();
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error(err?.message || "Errore");
    } finally {
      setSending(false);
    }
  };

  const sentAtAny = status?.review_request_sent_at || status?.email.sent_at || status?.whatsapp.sent_at;
  const dueAt = status?.review_request_due_at;
  const emailOk = status?.email.status === "inviata";
  const waOk = status?.whatsapp.status === "inviata";

  return (
    <Card className="p-4 border-l-4 border-l-yellow-400 bg-yellow-50/30">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Star className="w-5 h-5 text-yellow-500" />
          <h3 className="font-semibold text-base">Richiesta recensione Google</h3>
        </div>
        {status?.review_received ? (
          <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300">
            ✅ Recensione ricevuta {status.review_score ? `${status.review_score}⭐` : ""}
          </Badge>
        ) : sentAtAny ? (
          <Badge className="bg-blue-100 text-blue-800">Inviata</Badge>
        ) : dueAt ? (
          <Badge className="bg-gray-100 text-gray-700">
            Programmata: {new Date(dueAt).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
          </Badge>
        ) : (
          <Badge className="bg-gray-100 text-gray-600">Non ancora richiesta</Badge>
        )}
      </div>

      {loading && <p className="text-xs text-gray-500">Caricamento...</p>}

      {!loading && status && (
        <>
          {/* Timeline canali */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
            {/* Email */}
            <div className="flex items-start gap-2 p-2 rounded bg-white border">
              <Mail className="w-4 h-4 text-blue-600 mt-0.5" />
              <div className="flex-1 min-w-0">
                <div className="text-xs font-medium">Email</div>
                {status.email.sent_at ? (
                  <>
                    <div className="text-xs text-gray-600">
                      {emailOk ? <CheckCircle2 className="w-3 h-3 inline text-emerald-600 mr-1" /> : <AlertCircle className="w-3 h-3 inline text-red-600 mr-1" />}
                      {new Date(status.email.sent_at).toLocaleString("it-IT")}
                    </div>
                    {status.email.recipient && <div className="text-xs text-gray-500 truncate">{status.email.recipient}</div>}
                    {status.email.error && <div className="text-xs text-red-600">{status.email.error}</div>}
                  </>
                ) : (
                  <div className="text-xs text-gray-400">Non inviata</div>
                )}
              </div>
            </div>
            {/* WhatsApp */}
            <div className="flex items-start gap-2 p-2 rounded bg-white border">
              <MessageCircle className="w-4 h-4 text-green-600 mt-0.5" />
              <div className="flex-1 min-w-0">
                <div className="text-xs font-medium">WhatsApp</div>
                {status.whatsapp.sent_at ? (
                  <>
                    <div className="text-xs text-gray-600">
                      {waOk ? <CheckCircle2 className="w-3 h-3 inline text-emerald-600 mr-1" /> : <AlertCircle className="w-3 h-3 inline text-red-600 mr-1" />}
                      {new Date(status.whatsapp.sent_at).toLocaleString("it-IT")}
                    </div>
                    {status.whatsapp.recipient && <div className="text-xs text-gray-500 truncate">{status.whatsapp.recipient}</div>}
                    {status.whatsapp.error && <div className="text-xs text-red-600">{status.whatsapp.error}</div>}
                  </>
                ) : (
                  <div className="text-xs text-gray-400">Non inviato</div>
                )}
              </div>
            </div>
          </div>

          {/* Azioni */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={sending || !delivered}
              onClick={handleSend}
              title={!delivered ? "Disponibile dopo 'Strumenti riconsegnati'" : "Invia richiesta recensione ora (email + WA)"}
            >
              {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <Send className="w-3.5 h-3.5 mr-1" />}
              {sentAtAny ? "Re-invia richiesta" : "Richiedi recensione"}
            </Button>

            {/* Score selector */}
            {!status.review_received ? (
              <div className="flex items-center gap-1 ml-auto">
                <span className="text-xs text-gray-500 mr-1">Recensione ricevuta?</span>
                {[1, 2, 3, 4, 5].map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={sending}
                    onClick={() => handleMarkReceived(s)}
                    className="text-yellow-400 hover:text-yellow-500 disabled:opacity-50"
                    title={`Marca ${s} stelle`}
                  >
                    <Star className="w-5 h-5" />
                  </button>
                ))}
              </div>
            ) : (
              <Button size="sm" variant="ghost" onClick={handleClearReceived} disabled={sending} className="ml-auto text-xs">
                Annulla recensione
              </Button>
            )}
          </div>
        </>
      )}
    </Card>
  );
}
