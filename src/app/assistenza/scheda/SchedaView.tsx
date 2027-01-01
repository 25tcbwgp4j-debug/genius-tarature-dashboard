"use client";

// LA SCHEDA DI ASSISTENZA (05/10/2026, correzioni di Christian dopo la prima prova): stile moderno, gerarchia chiara,
// barra di avanzamento con il prossimo passo, cliente con scheda completa dalla rubrica, apparecchio a menu,
// preventivo dalle voci del modello, lavorazione, documenti/pagamento/corriere, comunicazioni e registro.
// Tastiera: Ctrl/Cmd+S salva · Alt+← / Alt+→ scheda precedente/successiva.
import { euro as euroFmt } from "@/lib/formato";
import { puoAggiornareSenzaDisturbo } from "@/lib/polling";
import { bozzaDopoRicarica, puoLasciareLaScheda, registraSchedaAperta } from "@/lib/bozzaScheda";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeft, ArrowRight, Copy, Download, FileText, Loader2, Mail, MessageSquareText, Package, Printer, RefreshCw, RotateCcw, Save, Tag, Trash2, UserRound,
  ChevronRight, ChevronDown, MoreHorizontal, NotebookPen, Plus, Send,
} from "lucide-react";
import { chiediTesto, conferma, scegli } from "@/components/Conferma";
import { Button } from "@/components/ui/button";
import { SceltaOperatore, type Operatore, chiediOperatore } from "@/components/Operatore";
import { schedaPagata } from "@/components/DopoBonifico";
import { codiceErrore, eServeTitolare, toastErrore } from "@/lib/errori";
import type { RicambioAtteso } from "@/lib/assistenza";
import { fetchAPI } from "@/lib/api";
import {
  assAzione, assDocUrl, assEtichettaUrl, assModifica, assScheda, assTrackUrl, dataOra, documentoDaConvertire, DOCUMENTI_PDF, eur, nomeTecnico, nonRiparabileVerifica, pagaFineMese, type ConfigAssistenza, type DocPdf, type Esito, type Scheda,
} from "@/lib/assistenza";
import { BannerDati, BackupDisco } from "./DatiCliente";
import { RiconsegnaFineMese } from "./RiconsegnaFineMese";
import { blocchi, blocco, totaleConSpedizione, type EstimateLine } from "@/lib/assistenza-preventivo";
import { gsxSchedaIdoneita, type CoperturaScheda, type DifettoApple, type GsxPrincipale, type GsxRigaPreventivo } from "@/lib/gsx";
import { Intervento } from "./Intervento";
import { Apparecchio, type ValoriApparecchio } from "./Apparecchio";
import { Assistente } from "./Assistente";
import { Avanzamento } from "./Avanzamento";
import { ExSchede } from "./ExSchede";
import { CercaCliente, RiepilogoCliente, SchedaClienteModal } from "./Cliente";
import { Comunicazioni, Registro } from "./Comunicazioni";
import { RiepilogoScheda } from "./Riepilogo";
import { DialogoCambiaStato, DialogoChiudiTutto, DialogoConsegna, DialogoCorriere, DialogoEsito, DialogoInvio, DialogoPagato, DialogoPronto, DialogoSaltaPreventivo, DialogoStessoModello, esitoTuttoOk, MSG_PRONTO_NON_COMUNICATO, type TipoInvio } from "./Dialoghi";
import { RiquadroNonSalvato, useSchedaCambiata } from "./SchedaCambiata";
import { DialogoAcconto } from "./Acconto";
import { Aggiuntivi } from "./Aggiuntivi";
import { Documenti } from "./Documenti";
import { InviiProgrammati } from "./InviiProgrammati";
import { Lavorazione } from "./Lavorazione";
import { Preventivo, type BozzaPreventivo } from "./Preventivo";
import { DialogoAssegna, DialogoChiudiVerifica, DialogoNonRiparabile, DialogoStatoRiparazione, PannelloTecnici } from "./Tecnici";
import { GsxUfficiale } from "./GsxUfficiale";
import { GsxRiparazioniScheda } from "./GsxRiparazioniScheda";
import { NotificheScheda } from "../NotificheGestire";
import { Badge, Campo, Modale, Pill, Sezione, area, campo } from "./ui";
import { DialogoDuplica, nuovaChiave } from "./SchedaDoppia";
import { CampiAccettazioneOpencore, RiquadroOpencore } from "./OpenCore";

type Bozza = Partial<Scheda>;
type Dialogo = null | { k: "acconto"; inizio: "invia" | "incassa" } | { k: "invio"; tipo: TipoInvio } | { k: "chiudi_tutto" } | { k: "esito" } | { k: "pronto" } | { k: "pagato" } | { k: "consegna" } | { k: "corriere" } | { k: "stesso" } | { k: "cliente" }
  | { k: "richiesta" } | { k: "assegna_verifica" } | { k: "chiudi_verifica" } | { k: "assegna_riparazione" } | { k: "assegna_rimontaggio" } | { k: "cambia_stato" } | { k: "stato_riparazione"; stato: string } | { k: "trova_dopo_preventivo" } | { k: "trova_ostativo" } | { k: "salta_preventivo" } | { k: "non_riparabile" };

function bozzaPreventivo(m: Partial<Scheda>): BozzaPreventivo {
  return { righe: (m.preventivo_righe as EstimateLine[]) || [], diagnosi: m.preventivo?.diagnosi || "", note: m.preventivo?.note || "",
    imponibile: m.preventivo?.imponibile ?? null,
    spedizione_tipo: m.spedizione_tipo || "nessuna", spedizione_importo: m.spedizione_importo ?? "" };
}

/** 29/10/2026 (Medianet): «Vs. rif.» = riferimento del cliente; il numero_interno delle schede FileMaker è il loro progressivo, non si mostra. */
function rifCliente(s: Scheda): string {
  const r = (s.rif_cliente || "").trim();
  if (r) return r;
  const ni = (s.numero_interno || "").trim();
  return !ni || (s.origine === "filemaker" && /^\d+$/.test(ni)) ? "" : ni;
}

// 15/11/2026 (piano 2.3): le quattro linguette della scheda
type Linguetta = "accettazione" | "preventivo" | "lavorazione" | "chiusura";
const LINGUETTE: [Linguetta, string][] = [["accettazione", "Accettazione"], ["preventivo", "Preventivo"], ["lavorazione", "Lavorazione"], ["chiusura", "Chiusura"]];
/** La linguetta della fase in cui si trova la scheda (quella che si apre da sola). */
function linguettaDellaFase(s: Scheda): Linguetta {
  if (s.stato === "in_arrivo") return "accettazione";
  if (s.stato === "da_preventivare" || s.stato === "preventivo_inviato") return "preventivo";
  if (s.stato === "accettato") return "lavorazione";
  if (s.stato === "rifiutato") return ["fatto", "non_serve"].includes(s.rimontaggio || "") ? "chiusura" : "lavorazione";
  return "chiusura";
}
function Linguette({ tab, setTab, info, fase }: { tab: Linguetta; setTab: (t: Linguetta) => void; info: Partial<Record<Linguetta, string>>; fase: Linguetta }) {
  return (
    <div role="tablist" aria-label="Parti della scheda" className="grid grid-cols-2 gap-1 rounded-xl border bg-muted/40 p-1 sm:grid-cols-4"
      onKeyDown={(e) => {
        const i = LINGUETTE.findIndex(([k]) => k === tab);
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); const n = LINGUETTE[(i + (e.key === "ArrowRight" ? 1 : LINGUETTE.length - 1)) % LINGUETTE.length][0]; setTab(n); document.getElementById(`linguetta-${n}`)?.focus(); }
      }}>
      {LINGUETTE.map(([k, l]) => (
        <button key={k} id={`linguetta-${k}`} type="button" role="tab" aria-selected={tab === k} aria-controls={`pannello-${k}`} tabIndex={tab === k ? 0 : -1}
          onClick={() => setTab(k)}
          className={`flex min-h-10 flex-col items-center justify-center rounded-lg px-2 py-1 text-sm font-semibold transition-colors ${tab === k ? "bg-background text-foreground shadow-sm ring-1 ring-border" : "text-muted-foreground hover:bg-background/60 hover:text-foreground"}`}>
          <span>{l}{fase === k && <span className="ml-1 inline-block size-2 rounded-full bg-primary align-middle" title="Fase in corso" />}</span>
          {info[k] && <span className="text-[11px] font-normal text-muted-foreground">{info[k]}</span>}
        </button>
      ))}
    </div>
  );
}
/** 17/11/2026 (63448): la scheda risulta pagata (pagamento registrato, fattura pagata, scontrino o niente da pagare). */
function pagataOra(x: Scheda): boolean {
  return !!x.pagata || Number(x.saldo) <= 0;
}
/** 15/11/2026 (piano 2.5): menu «Altro…» per le azioni rare o pericolose (annulla scheda), lontano dalle abituali. */
function MenuAltro({ children }: { children: React.ReactNode }) {
  const [aperto, setAperto] = useState(false);
  const rif = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aperto) return;
    const fuori = (e: MouseEvent) => { if (!rif.current?.contains(e.target as Node)) setAperto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAperto(false); };
    document.addEventListener("mousedown", fuori); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fuori); document.removeEventListener("keydown", esc); };
  }, [aperto]);
  return (
    <div ref={rif} className="relative">
      <Button size="sm" variant="ghost" aria-haspopup="menu" aria-expanded={aperto} onClick={() => setAperto((x) => !x)}><MoreHorizontal />Altro…</Button>
      {aperto && <div role="menu" className="absolute right-0 z-30 mt-1 w-56 rounded-lg border bg-popover p-1 shadow-lg" onClick={() => setAperto(false)}>{children}</div>}
    </div>
  );
}

/** 15/11/2026 (piano 2.6): RICHIESTA DEL CLIENTE (testo + da dove è arrivata) → POST /schede/{id}/richiesta-cliente */
function DialogoRichiesta({ sigla, onClose, onSalva }: { sigla: string; onClose: () => void; onSalva: (b: { testo: string; canale: string }) => Promise<boolean> }) {
  const [testo, setTesto] = useState("");
  const [canale, setCanale] = useState("whatsapp");
  const [busy, setBusy] = useState(false);
  return (
    <Modale bloccato={!!busy} titolo={`📝 Richiesta del cliente — scheda ${sigla}`} onClose={onClose} piedi={<>
      <Button variant="outline" onClick={onClose}>Indietro</Button>
      <Button disabled={busy || testo.trim().length < 3} onClick={async () => { setBusy(true); try { if (await onSalva({ testo: testo.trim(), canale })) onClose(); } finally { setBusy(false); } }}>
        {busy && <Loader2 className="animate-spin" />}Registra la richiesta</Button></>}>
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">Cosa chiede il cliente sul lavoro. Resta nelle note di riparazione e arriva come messaggio al tecnico (a quello assegnato, altrimenti al primo che prende la scheda). Al cliente non parte nulla.</p>
        <textarea className={`${area} min-h-[96px] text-[15px]`} autoFocus value={testo} onChange={(e) => setTesto(e.target.value)}
          placeholder="es. dopo l'intervento stress test prolungato e conferma dell'esito prima della consegna" />
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-xs font-medium text-muted-foreground">Arrivata per</span>
          {([["mail", "Mail"], ["whatsapp", "WhatsApp"], ["negozio", "In negozio"], ["online", "Online"]] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setCanale(k)} aria-pressed={canale === k}
              className={`min-h-10 rounded-md border px-3 text-sm font-medium sm:min-h-8 ${canale === k ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted"}`}>{l}</button>
          ))}
        </div>
      </div>
    </Modale>
  );
}

export function SchedaView({ id, cfg, operatore, setOperatore, onApri, onCambiata, onChiudi }: {
  id: string; cfg: ConfigAssistenza | null; operatore: string; setOperatore: (o: Operatore) => void;
  onApri: (id: string) => void; onCambiata: () => void; onChiudi?: () => void;
}) {
  const router = useRouter();
  const [s, setS] = useState<Scheda | null>(null);
  const [b, setB] = useState<Bozza>({});
  // 27/10/2026: messaggio di passaggio chiuso con la X su questo computer (per questa sessione)
  const [passaggioChiuso, setPassaggioChiuso] = useState(false);
  const chiaveChiuso = s?.passaggio ? `passaggio-chiuso-${s.id}-${s.passaggio.il}` : "";
  useEffect(() => { try { setPassaggioChiuso(!!chiaveChiuso && sessionStorage.getItem(chiaveChiuso) === "1"); } catch { setPassaggioChiuso(false); } }, [chiaveChiuso]);
  function chiudiPassaggio() { try { if (chiaveChiuso) sessionStorage.setItem(chiaveChiuso, "1"); } catch { /* */ } setPassaggioChiuso(true); }
  const [busy, setBusy] = useState("");
  const [dlg, setDlg] = useState<Dialogo>(null);
  const [duplica, setDuplica] = useState(false);
  const refPrev = useRef<HTMLDivElement>(null);
  const refLav = useRef<HTMLDivElement>(null);
  const trovaDopoInvio = useRef(false);
  const trovaForza = useRef(false);
  const refRic = useRef<HTMLDivElement>(null);
  const refDoc = useRef<HTMLDivElement>(null);
  const refTec = useRef<HTMLDivElement>(null);
  const refInt = useRef<HTMLDivElement>(null);
  // 12/11/2026 (Christian): la scheda è lunga → ogni sezione si apre e si chiude da una barra di pulsanti (si ricorda la scelta)
  type SezId = "cliente" | "apparecchio" | "intervento" | "tecnici" | "preventivo" | "lavorazione" | "documenti" | "ricambi";
  // 15/11/2026 (piano 2.7): un solo nome «Ricambi» (prima il pulsante «Pronto pezzi» apriva il riquadro «Ricambi»)
  const SEZ: { id: SezId; nome: string }[] = [
    { id: "cliente", nome: "Cliente" }, { id: "apparecchio", nome: "Apparecchio e GSX" }, { id: "intervento", nome: "Intervento" },
    { id: "preventivo", nome: "Preventivo" }, { id: "tecnici", nome: "Tecnici" }, { id: "ricambi", nome: "Ricambi" }, { id: "lavorazione", nome: "Lavorazione" }, { id: "documenti", nome: "Documenti e pagamento" },
  ];
  // 15/11/2026 (piano 2.3): la scheda a QUATTRO LINGUETTE (prima ~5.900px di riquadri uno sotto l'altro, 10.700 su iPhone).
  // Sempre in vista sopra le linguette: numero, stato, avvisi rossi, «Prossimo passo» e barra delle azioni.
  // Si apre da sola la linguetta della fase in corso; le sezioni delle altre restano montate (nascoste), così niente si perde.
  const TAB_DI: Record<SezId, Linguetta> = { cliente: "accettazione", apparecchio: "accettazione", intervento: "accettazione",
    preventivo: "preventivo", tecnici: "lavorazione", ricambi: "lavorazione", lavorazione: "lavorazione", documenti: "chiusura" };
  const [tab, setTab] = useState<Linguetta>("accettazione");
  const faseVista = useRef("");
  const [busyIdon, setBusyIdon] = useState(false);
  const [chiuse, setChiuse] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem("gl_scheda_chiuse") || "{}"); } catch { return {}; } });
  const toggleSez = (id: SezId) => setChiuse((x) => { const n = { ...x, [id]: !x[id] }; try { localStorage.setItem("gl_scheda_chiuse", JSON.stringify(n)); } catch { /* niente memoria locale */ } return n; });
  const refDi = (id: SezId) => ({ preventivo: refPrev, lavorazione: refLav, ricambi: refRic, documenti: refDoc, tecnici: refTec, intervento: refInt } as Partial<Record<SezId, React.RefObject<HTMLDivElement | null>>>)[id];
  // 15/11/2026 (piano 2.7): un clic sul pulsante di sezione PORTA alla sezione (apre la sua linguetta e la sezione se chiusa)
  const vaiA = (id: SezId) => {
    setTab(TAB_DI[id]);
    if (chiuse[id]) toggleSez(id);
    setTimeout(() => (refDi(id)?.current || document.getElementById(`sez-${id}`))?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
  };
  const tecnici = (cfg?.tecnici || []).filter((t) => t.attivo !== false);
  const admin = !!cfg?.admin;

  // 14/12/2026 (lotto 3 punto 1): le riletture dopo un'azione (notifiche, promemoria, etichette, GSX…) NON azzerano più la
  // bozza: si tolgono solo i campi che il server ha ormai uguali. Azzera la bozza solo ricaricaScartando (409 «qualcuno
  // ha modificato la scheda», «Ricarica» a mano confermata, «Esci senza salvare»).
  const ricarica = useCallback(() => assScheda(id).then((x) => { setS(x); setB((bz) => bozzaDopoRicarica(bz, x as unknown as Record<string, unknown>)); }).catch(toastErrore), [id]);
  const ricaricaScartando = useCallback(() => assScheda(id).then((x) => { setS(x); setB({}); }).catch(toastErrore), [id]);
  // 15/11/2026 (piano 5.2): scheda aperta → le scritture mandano X-Scheda-Versione; sul 409 dialogo «ricarica» con il testo da copiare
  const { nonSalvato, chiudiNonSalvato } = useSchedaCambiata(id, b as Record<string, unknown>, ricaricaScartando);
  useEffect(() => { ricarica(); }, [ricarica]);
  // linguetta della fase: all'apertura e quando la scheda cambia fase (es. dopo «ACCETTATO» si passa a Lavorazione)
  useEffect(() => {
    if (!s) return;
    const f = `${s.id}|${linguettaDellaFase(s)}`;
    if (faseVista.current === f) return;
    faseVista.current = f;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- la linguetta segue la fase della scheda appena caricata
    setTab(linguettaDellaFase(s));
  }, [s]);
  // 29/10/2026 (pop-up «dopo il bonifico»): /assistenza?id=…&az=spedisci apre subito l'etichetta di riconsegna
  const azLink = useRef(false);
  useEffect(() => {
    if (!s || azLink.current) return;
    azLink.current = true;
    const u = new URL(window.location.href);
    if (u.searchParams.get("az") === "spedisci" && u.searchParams.get("id") === s.id) {
      setDlg({ k: "corriere" });
      u.searchParams.delete("az");
      window.history.replaceState(null, "", u.toString());
    }
  }, [s]);
  const sporca = Object.keys(b).length > 0;
  const v = <K extends keyof Scheda>(k: K): Scheda[K] | undefined => (k in b ? (b as Scheda)[k] : s?.[k]);
  const set = useCallback((k: keyof Scheda, val: unknown) => setB((x) => ({ ...x, [k]: val })), []);
  // 24/10/2026 (Christian): le storiche si correggono; le CHIUSE (consegnate, annullate) solo il titolare, dopo «Cambia stato»
  // 13/11/2026 (revisione): anche per il titolare una scheda CONSEGNATA si apre in sola consultazione (prima era tutta
  // modificabile, «Annulla» compreso). Un clic su «Riapri per modificare» riabilita campi, «Cambia stato» e «Annulla».
  // Restano sempre disponibili fattura/pagamento/PDF/stampa/duplica (sono fuori da `ro`, come per gli operatori).
  const [riaperta, setRiaperta] = useState(false);
  const ro = s?.stato === "annullata" || (s?.stato === "consegnato" && (!admin || !riaperta));
  // 14/12/2026 (D7, Christian): scheda chiusa o pagata → per gli operatori si correggono SOLO intestazione, telefono, email,
  // seriale/IMEI e note; abbinamenti con fatture/scontrini, importi, stato e annullo sono bloccati (anche dal server, 409).
  // Duplica, stampe e invii restano. Il titolare mantiene la sua eccezione (riapre la consegnata con «Riapri per modificare»).
  const d7 = !admin && s?.blocco_d7 ? s.blocco_d7 : null;
  const soloIntest = !!d7 && s?.stato === "consegnato";
  const roIntest = ro && !soloIntest;

  // 17/11/2026 (Christian, 63448): «dopo il pagamento bisogna fare Cmd+R per far apparire la riconsegna».
  // La scheda si leggeva UNA volta all'apertura: se il pagamento arrivava da un'altra pagina o finestra (cassa, pro forma
  // convertito in fattura, fattura segnata pagata, POS confermato dopo) la barra restava su «da pagare» e al banco nessuno
  // registrava la consegna. Ora la scheda si rilegge da sola:
  //  - quando la finestra torna in primo piano (focus, visibilitychange, ritorno dalla cache «indietro» del browser);
  //  - ogni 20 secondi mentre è PRONTO e ancora da pagare (solo con la finestra visibile);
  //  - mai mentre si scrive (bozza non salvata), durante un'azione o con un dialogo aperto (tranne «Incassa e consegna»).
  // Quando il pagamento risulta arrivato (anche al ritorno dalla cassa o dalla fattura) si apre da solo «Incassa e consegna»
  // con il passo 1 già verde: resta solo da dire come esce il dispositivo.
  const vivo = useRef<{ s: Scheda | null; sporca: boolean; dlg: Dialogo; busy: string; onCambiata: () => void }>({ s: null, sporca: false, dlg: null, busy: "", onCambiata });
  useEffect(() => { vivo.current = { s, sporca, dlg, busy, onCambiata }; });
  const ultimaLettura = useRef(0);
  const firma = (x: Scheda) => JSON.stringify([x.updated_at, x.stato, x.pagata, x.saldo, x.fattura_id, x.scontrino_id,
    x.avanzamento?.prossimo?.azione, x.avanzamento?.situazione?.titolo]);
  const aggiornaInSilenzio = useCallback(async () => {
    const libera = () => { const c = vivo.current; return !!c.s && !c.sporca && !c.busy && (!c.dlg || c.dlg.k === "consegna"); };
    if (typeof document === "undefined" || document.hidden || !libera() || Date.now() - ultimaLettura.current < 3000) return;
    ultimaLettura.current = Date.now();
    try {
      const x = await assScheda(id);
      if (!libera() || x.id !== vivo.current.s?.id || firma(x) === firma(vivo.current.s!)) return;
      setS(x);
      vivo.current.onCambiata();
    } catch { /* rete assente: si riprova al prossimo giro */ }
  }, [id]);
  const prontoDaPagare = !!s && s.stato === "pronto" && !pagataOra(s);
  useEffect(() => {
    const vis = () => { if (!document.hidden) aggiornaInSilenzio(); };
    const show = (e: PageTransitionEvent) => { if (e.persisted) aggiornaInSilenzio(); };
    window.addEventListener("focus", vis);
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("pageshow", show);
    // 14/12/2026 (punto D): fuori dal «pronto da pagare» (20 s) la scheda si rilegge comunque ogni 90 s, solo se nessuno
    // scrive, nessun dialogo è aperto e non ci sono modifiche da salvare (aggiornaInSilenzio controlla sporca/busy/dlg)
    const t = prontoDaPagare ? window.setInterval(aggiornaInSilenzio, 20_000)
      : window.setInterval(() => { if (puoAggiornareSenzaDisturbo()) aggiornaInSilenzio(); }, 90_000);
    return () => {
      window.removeEventListener("focus", vis);
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("pageshow", show);
      window.clearInterval(t);
    };
  }, [aggiornaInSilenzio, prontoDaPagare]);
  // si esce dalla scheda PRONTA e da pagare (cassa, pro forma, fattura, altra pagina, ricarica) → al ritorno, se risulta
  // pagata, si apre «Incassa e consegna» (segno nella sessione del browser, valido 6 ore)
  const chiavePag = `gl-scheda-da-pagare-${id}`;
  useEffect(() => {
    // 18/11/2026 (Christian, 63320/63200): anche per le schede non PRONTO, purché non consegnate/annullate
    const segna = () => { const x = vivo.current.s; if (x && x.stato !== "consegnato" && x.stato !== "annullata" && !pagataOra(x)) { try { sessionStorage.setItem(chiavePag, String(Date.now())); } catch { /* */ } } };
    window.addEventListener("pagehide", segna);
    return () => { window.removeEventListener("pagehide", segna); segna(); };
  }, [chiavePag]);
  const pagPrima = useRef<{ id: string; pagata: boolean } | null>(null);
  const [chiediConsegna, setChiediConsegna] = useState(false);
  useEffect(() => {
    if (!s) return;
    const ora = pagataOra(s);
    const prima = pagPrima.current?.id === s.id ? pagPrima.current.pagata : null;
    pagPrima.current = { id: s.id, pagata: ora };
    let segno = false;
    try { const m = Number(sessionStorage.getItem(chiavePag) || 0); segno = m > 0 && Date.now() - m < 6 * 3600_000; } catch { /* */ }
    // 18/11/2026 (Christian, 63320/63200): la consegna si chiede anche per le schede non PRONTO (pagate al banco mentre
    // erano ancora «in lavorazione»/«accettato»): basta che non siano già consegnate o annullate
    if (s.stato === "consegnato" || s.stato === "annullata") { try { sessionStorage.removeItem(chiavePag); } catch { /* */ } return; }
    if (ora && (prima === false || (prima === null && segno))) {
      try { sessionStorage.removeItem(chiavePag); } catch { /* */ }
      setChiediConsegna(true);
    }
  }, [s, chiavePag]);
  useEffect(() => {
    if (!chiediConsegna || !s || sporca || busy) return;
    if (dlg && dlg.k !== "consegna") return;   // si apre appena si chiude l'altro dialogo (es. «Pagamento ricevuto»)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- richiesta di riconsegna consumata
    setChiediConsegna(false);
    if (s.stato === "consegnato" || s.stato === "annullata" || ro) return;   // 18/11/2026 (63320/63200): non solo PRONTO
    toast.success(`Scheda ${s.sigla}: pagamento arrivato. Ora registra la riconsegna: come esce il dispositivo?`, { duration: 10000, id: `pagata-${s.id}` });
    if (!dlg) setDlg({ k: "consegna" });
  }, [chiediConsegna, s, dlg, sporca, busy, ro]);

  // bozza del preventivo dentro la bozza della scheda (aggiornamenti funzionali: più modifiche nello stesso clic)
  const setBz = useCallback((f: (bz: BozzaPreventivo) => BozzaPreventivo) => setB((x) => {
    if (!s) return x;
    const cur = bozzaPreventivo({ ...s, ...x });
    const nw = f(cur);
    const out: Bozza = { ...x };
    if (nw.righe !== cur.righe) out.preventivo_righe = nw.righe;
    if (nw.diagnosi !== cur.diagnosi || nw.note !== cur.note || nw.imponibile !== cur.imponibile)
      out.preventivo = { ...(s.preventivo || {}), ...(x.preventivo || {}), diagnosi: nw.diagnosi, note: nw.note, imponibile: nw.imponibile };
    if (nw.spedizione_tipo !== cur.spedizione_tipo) out.spedizione_tipo = nw.spedizione_tipo;
    if (nw.spedizione_importo !== cur.spedizione_importo) out.spedizione_importo = (nw.spedizione_importo === "" ? null : nw.spedizione_importo) as number | null;
    return out;
  }), [s]);

  const salva = useCallback(async (silenzioso = false): Promise<boolean> => {
    if (!s || !sporca) return true;
    try {
      const n = await assModifica(s.id, { ...b, operatore });
      setS(n); setB({});
      if (!silenzioso) toast.success("Salvata");
      onCambiata();
      return true;
    } catch (e) { erroreAccettazione(e); return false; }
  }, [s, b, sporca, operatore, onCambiata]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && (e.key === "s" || e.key === "S")) { e.preventDefault(); salva(); }
      if (e.altKey && e.key === "ArrowLeft" && s?.precedente) { e.preventDefault(); onApri(s.precedente.id); }
      if (e.altKey && e.key === "ArrowRight" && s?.successiva) { e.preventDefault(); onApri(s.successiva.id); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [salva, s, onApri]);

  // 14/12/2026 (lotto 3 punto 1): la scheda aperta si registra, così il Banco chiede «Salva / Esci senza salvare / Resta»
  // prima di passare a un'altra scheda (frecce, Alt+←/→, elenco, numero) o di tornare all'elenco
  const rifBozza = useRef({ sporca, salva, sigla: s?.sigla || "" });
  useEffect(() => { rifBozza.current = { sporca, salva, sigla: s?.sigla || "" }; });
  useEffect(() => registraSchedaAperta({
    id, get sigla() { return rifBozza.current.sigla; }, sporca: () => rifBozza.current.sporca,
    salva: () => rifBozza.current.salva(true), scarta: () => setB({}),
  }), [id]);
  // link interni (menu, notifiche, «apri scheda» dentro un avviso) con modifiche non salvate: prima la stessa domanda.
  // Il browser avvisa già da solo su ricarica/chiusura della pagina (beforeunload, qui sotto).
  useEffect(() => {
    if (!sporca) return;
    const clic = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const u = new URL(a.href, window.location.href);
      if (u.origin !== window.location.origin || (u.pathname === window.location.pathname && u.search === window.location.search)) return;
      e.preventDefault(); e.stopPropagation();
      puoLasciareLaScheda(scegli, u.searchParams.get("id") || undefined).then((ok) => { if (ok) router.push(u.pathname + u.search + u.hash); });
    };
    document.addEventListener("click", clic, true);
    return () => document.removeEventListener("click", clic, true);
  }, [sporca, router]);
  async function ricaricaAMano() {
    if (sporca && !(await conferma({ titolo: "Ricaricare la scheda?", testo: "Ci sono modifiche non salvate: ricaricando si perdono. Per tenerle premi «Indietro» e poi «Salva».", ok: "Ricarica e scarta le modifiche", pericolo: true }))) return;
    await ricaricaScartando();
  }

  // avviso se si lascia la pagina con modifiche non salvate
  useEffect(() => {
    if (!sporca) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [sporca]);

  // 24/10/2026: prima di aprire la finestra d'invio o un PDF si salva la bozza, così anteprima, PDF e invio mostrano
  // le stesse voci che il banco vede sullo schermo (prima l'anteprima leggeva solo il preventivo già salvato)
  async function apriInvio(tipo: string) {
    if (sporca && !(await salva(true))) return;
    setDlg({ k: "invio", tipo } as typeof dlg);
  }
  // 15/11/2026: `rilancia` = codici d'errore del server (detail.codice) che il dialogo gestisce da sé (elenco dei problemi,
  // blocchi, canale dell'ok): l'errore torna al dialogo invece del messaggio generico
  // 15/11/2026: `rilancia` può essere anche una funzione (es. eServeTitolare: il dialogo mostra il motivo del titolare);
  // `headers` per l'Idempotency-Key degli incassi
  async function azione(nome: string, body: Record<string, unknown>, msg: string, rilancia: string[] | ((e: unknown) => boolean) = [], headers?: Record<string, string>) {
    if (!s) return null;
    if (!operatore) { chiediOperatore(); return null; }
    if (sporca && !(await salva(true))) return null;
    setBusy(nome);
    try {
      const r = await assAzione(s.id, nome, { operatore, ...body }, headers);
      const esito = (r && (r.esito || r.esiti)) as Esito | undefined;
      // 15/11/2026 (piano 5.4): PRONTO salvato ma non arrivato al cliente → avviso rosso che resta finché non lo si chiude
      if (esito?.pronto_non_comunicato) toast.error(`${MSG_PRONTO_NON_COMUNICATO} · scheda ${s.sigla}` + (esito.mail ? ` · mail: ${esito.mail}` : "") + (esito.whatsapp ? ` · WhatsApp: ${esito.whatsapp}` : ""),
        { duration: Infinity, closeButton: true, id: `pronto-non-comunicato-${s.id}` });
      // 14/12/2026 (lotto 3 punto 7): verde solo se è partito tutto quello che si era chiesto; «mail saltata», «da mandare
      // a mano», errori → avviso ARANCIONE che resta di più (prima era verde anche se non era partito nulla)
      else if (esito && !esitoTuttoOk(esito)) toast.warning(`${msg} · ma NON è partito tutto` + (esito.mail ? ` · mail: ${esito.mail}` : "") + (esito.whatsapp ? ` · WhatsApp: ${esito.whatsapp}` : ""), { duration: 15000, closeButton: true });
      else toast.success(msg + (esito?.mail ? ` · mail ${esito.mail}` : "") + (esito?.whatsapp ? ` · WhatsApp ${esito.whatsapp}` : ""), { duration: 7000 });
      await ricarica(); onCambiata();
      return r;
    } catch (e) {
      const c = codiceErrore(e);
      if (typeof rilancia === "function" ? rilancia(e) : (c && rilancia.includes(c))) throw e;
      toastErrore(e); return null;
    } finally { setBusy(""); }
  }
  // 15/11/2026 (Christian): «Segna da gestire» / «Modifica nota» — la nota di gestione è obbligatoria
  async function notaGestione() {
    if (!s) return;
    const nota = await chiediTesto({ titolo: s.da_gestire ? `Nota di gestione · scheda ${s.sigla}` : `Segna da gestire la scheda ${s.sigla}`,
      testo: "La scheda compare in «Da gestire» in cima al cruscotto, con questa nota, finché qualcuno non la segna «Gestita». Al cliente non parte nulla.",
      etichetta: "Nota di gestione: cosa c'è da gestire e perché", iniziale: s.nota_gestione || "", obbligatorio: true, righe: 3,
      segnaposto: "es. il cliente ha scritto che il difetto si ripresenta: verificare e rispondere per iscritto", ok: s.da_gestire ? "Salva la nota" : "📌 Segna da gestire" });
    if (nota) azione("da-gestire", { attivo: true, nota }, s.da_gestire ? "Nota di gestione aggiornata" : "Scheda segnata da gestire");
  }
  // 15/11/2026 (piano 1.4): la recensione non si chiede con un reclamo aperto (409 «reclamo_aperto») e «inviata» solo se è partita
  async function recensione(az: "invia" | "no") {
    if (!s) return;
    if (!operatore) { chiediOperatore(); return; }
    setBusy("recensione");
    try {
      const r = await assAzione(s.id, "recensione", { operatore, azione: az });
      if (az === "no") toast.success("Recensione: non si chiede");
      else if (r?.inviata === false) toast.warning(`La richiesta di recensione NON è partita (mail: ${r?.esito?.mail || "—"} · WhatsApp: ${r?.esito?.whatsapp || "—"}): resta da chiedere`, { duration: 12000 });
      else if (r?.esito && !esitoTuttoOk(r.esito)) toast.warning(`Richiesta di recensione partita solo in parte · mail: ${r.esito.mail || "—"} · WhatsApp: ${r.esito.whatsapp || "—"}`, { duration: 12000 });
      else toast.success("Richiesta di recensione inviata" + (r?.esito?.mail ? ` · mail ${r.esito.mail}` : "") + (r?.esito?.whatsapp ? ` · WhatsApp ${r.esito.whatsapp}` : ""), { duration: 7000 });
      await ricarica(); onCambiata();
    } catch (e) {
      if (codiceErrore(e) === "reclamo_aperto") toast.error(`La recensione non si chiede: c'è un reclamo aperto. ${(e as Error).message || ""}`, { duration: 12000 });
      else toastErrore(e);
    } finally { setBusy(""); }
  }
  // 15/11/2026 (piano 1.3): un PATCH che segna il preventivo accettato da un non titolare → 409 «accettazione_da_esito»
  function erroreAccettazione(e: unknown) {
    if (codiceErrore(e) === "accettazione_da_esito")
      toast.error("L'accettazione si registra con «Risposta del cliente», indicando dove ha accettato per iscritto (mail, WhatsApp, online, firmato in negozio).",
        { duration: 12000, action: { label: "Risposta del cliente", onClick: () => setDlg({ k: "esito" }) } });
    else toastErrore(e);
  }
  // 14/12/2026 (lotto 3 punto 8): una stampa alla volta (prima un doppio clic = due etichette o due A4). Blocco SINCRONO
  // (useRef: lo stato React arriva dopo) + stato per spegnere i pulsanti mentre la stampa parte.
  const stampaInCorso = useRef(false);
  const [stampando, setStampando] = useState(false);
  async function unaStampa(f: () => Promise<void>) {
    if (stampaInCorso.current) return;
    stampaInCorso.current = true; setStampando(true);
    try { await f(); } finally { stampaInCorso.current = false; setStampando(false); }
  }
  // 03/11/2026: etichette dei dispositivi aggiuntivi (63300/1): una sola o, senza numero, tutte
  function stampaAggiuntivo(n?: number) { return unaStampa(() => stampaAggiuntivoOra(n)); }
  async function stampaAggiuntivoOra(n?: number) {
    if (!s) return;
    if (sporca && !roIntest && !(await salva(true))) return;
    if (s.cliente_no_etichette && !(await conferma({ titolo: "Cliente senza etichette adesive", testo: `⚠️ ${s.cliente_no_etichette}\n\nProcedi comunque con la stampa dell'etichetta?`, ok: "Stampa lo stesso" }))) return;
    try {
      const r = await assAzione(s.id, "stampa", { tipo: "etichetta_aggiuntivo", n, copie: 1, conferma_no_etichette: !!s.cliente_no_etichette });
      toast.success(r.simulata ? "Scheda di PROVA: stampa simulata (niente stampanti del negozio), apro il PDF"
        : r.agente_attivo ? `In stampa al banco (etichetta ${n ? `${s.sigla}/${n}` : "dei dispositivi aggiuntivi"})` : "Messa in coda, ma l'agente di stampa non risponde: apro il PDF");
      if (!r.agente_attivo) window.open(assEtichettaUrl(s.id).replace("/etichetta.pdf", `/etichetta-aggiuntivo.pdf${n ? `?n=${n}` : ""}`), "_blank");
    } catch (e) { toastErrore(e); }
  }
  type TipoStampa = "accettazione" | "etichetta" | "etichetta_accessori" | "etichetta_conto_vendita" | "riconsegna";
  function stampa(tipo: TipoStampa) { return unaStampa(() => stampaOra(tipo)); }
  async function stampaOra(tipo: TipoStampa) {
    if (!s) return;
    // 26/10/2026 (63228): prima si salva, altrimenti l'etichetta esce coi dati vecchi (es. «DA COMPILARE»)
    if (sporca && !roIntest && !(await salva(true))) return;
    // 30/10/2026 (Christian, Archimedia/Zanella): cliente che non vuole etichette adesive → conferma esplicita
    // (05/12/2026: non per l'etichetta conto vendita, che è il cartellino del prezzo in vetrina senza dati del cliente)
    const etich = tipo === "etichetta" || tipo === "etichetta_accessori";
    if (etich && s.cliente_no_etichette && !(await conferma({ titolo: "Cliente senza etichette adesive", testo: `⚠️ ${s.cliente_no_etichette}\n\nProcedi comunque con la stampa dell'etichetta?`, ok: "Stampa lo stesso" }))) return;
    try {
      const r = await assAzione(s.id, "stampa", { tipo, copie: 1, conferma_no_etichette: etich && !!s.cliente_no_etichette });
      toast.success(r.simulata ? "Scheda di PROVA: stampa simulata (niente stampanti del negozio), apro il PDF"
        : r.agente_attivo ? `In stampa al banco (${tipo === "etichetta" ? "etichetta Brother" : tipo === "etichetta_accessori" ? "etichette degli accessori" : tipo === "etichetta_conto_vendita" ? "etichetta conto vendita col prezzo" : tipo === "riconsegna" ? "foglio di riconsegna da far firmare" : "A4"})` : "Messa in coda, ma l'agente di stampa non risponde: apro il PDF");
      if (!r.agente_attivo) window.open(tipo === "etichetta" ? assEtichettaUrl(s.id) : tipo === "etichetta_accessori" ? assEtichettaUrl(s.id).replace("/etichetta.pdf", "/etichetta-accessori.pdf") : tipo === "etichetta_conto_vendita" ? assEtichettaUrl(s.id).replace("/etichetta.pdf", "/etichetta-conto-vendita.pdf") : assDocUrl(s.id, tipo === "riconsegna" ? "riconsegna" : "auto"), "_blank");
    } catch (e) { toastErrore(e); }
  }
  // 30/11/2026 (Christian): «📦 Impacchettato» si segna (o si toglie) con un clic, salvato subito con chi e quando.
  // 11/12/2026 (Christian, 63626): il pulsante sta nella CHIUSURA («Documenti, pagamento e spedizioni»), accanto a Pagato e
  // Corriere, perché è una condizione del pronto e del consuntivo di pagamento; prima era nascosto nella sezione Cliente
  async function cambiaImpacchettato() {
    if (!s) return;
    if (!operatore) { chiediOperatore(); return; }
    try {
      const n = await assModifica(s.id, { impacchettato: !s.impacchettato, operatore });
      setS(n); onCambiata();
      toast.success(s.impacchettato ? "Tolto «impacchettato»" : "📦 Segnato: impacchettato");
    } catch (e) { toastErrore(e); }
  }
  async function vendi(tipo: "fattura" | "proforma") {
    // 17/11/2026 (63447): con un pro forma/ordine collegato e aperto la fattura nasce convertendo QUEL documento
    const doc = tipo === "fattura" && s ? documentoDaConvertire(s) : null;
    if (doc) {
      if (sporca && !(await salva(true))) return;
      toast.info(`Apro ${doc.proforma ? "il pro forma" : "l'ordine"} ${doc.sigla}: convertilo in fattura da lì`);
      router.push(doc.url); return;
    }
    const r = await azione("vendi", { tipo }, tipo === "fattura" ? "Fattura pronta (in BOZZA, non inviata allo SdI)" : "Pro forma creato");
    // 27/11/2026 (63030): fattura collegata già emessa e parziale → il backend prepara la fattura di SALDO e lo dice
    if (r?.saldo && r?.messaggio) toast.info(r.messaggio);
    if (r?.url) router.push(r.url);
  }
  // 15/11/2026 (piano 2.5): le azioni che mandano qualcosa al cliente o cambiano lo stato chiedono conferma con il
  // dialogo dell'app (prima confirm() del browser, o partivano al primo clic come «Dispositivo arrivato»)
  async function onAzione(a: string) {
    const ok = (titolo: string, testo: string, bottone = "Conferma", pericolo = false) => conferma({ titolo, testo, ok: bottone, pericolo });
    if (a === "arrivato") { if (await ok("Dispositivo arrivato?", "La scheda passa a «da preventivare» e al cliente parte la ricevuta d'ingresso (mail + WhatsApp).", "Arrivato: manda la ricevuta")) azione("arrivato", {}, "Dispositivo arrivato · ricevuta inviata"); }
    else if (a === "preventivo") vaiA("preventivo");
    else if (a === "invia_preventivo") apriInvio(s?.preventivo_stato && s.preventivo_stato !== "da_fare" ? "aggiornamento" : "preventivo");
    else if (a === "esito") setDlg({ k: "esito" });
    // 28/10/2026 (63130): pagato + corriere del cliente → «pagamento arrivato, mandateci l'etichetta di ritorno»
    else if (a === "richiedi_etichetta") { if (await ok("Chiedere l'etichetta di ritorno?", "Al cliente parte (mail + WhatsApp) «pagamento ricevuto: inviateci l'etichetta di spedizione di ritorno».", "Invia la richiesta")) azione("richiedi-etichetta", {}, "Chiesta l'etichetta di ritorno"); }
    // 28/10/2026 (63247): conto vendita → in vendita in negozio, senza pronto al cliente
    else if (a === "in_vendita") { if (await ok("Mettere IN VENDITA?", "Il dispositivo va in vendita in negozio (conto vendita). Non parte nessun pronto al cliente.", "Metti in vendita")) azione("in-vendita", {}, "Messo IN VENDITA (conto vendita)"); }
    else if (a === "pronto") setDlg({ k: "pronto" });
    // 15/11/2026 (piano 2.4): «Incassa» e «CONSEGNA» aprono lo stesso flusso unico «Incassa e consegna»
    else if (a === "incassa" || a === "consegna") setDlg({ k: "consegna" });
    else if (a === "spedisci") setDlg({ k: "corriere" });   // 28/10/2026 (63224): etichetta di riconsegna dal passo
    // 05/10/2026 (§10.5): verifica e riparazione assegnate ai tecnici
    else if (a === "assegna_verifica") setDlg({ k: "assegna_verifica" });
    else if (a === "chiudi_verifica") setDlg({ k: "chiudi_verifica" });
    else if (a === "assegna_riparazione") setDlg({ k: "assegna_riparazione" });
    else if (a === "stato_riparazione") vaiA("tecnici");
    else if (a === "ricambi") vaiA("ricambi");
    else if (a === "aggiornamento") setDlg({ k: "invio", tipo: "aggiornamento_riparazione" });
    else if (a === "trova") { if (await confermaTrova()) setDlg({ k: "invio", tipo: "trova" }); }   // 13/11: solo se Apple lo conferma
    // 02/11/2026 (Christian, 63270): rifiutato → da richiudere (tecnico) → richiuso → solo allora pronto negativo
    // 26/10/2026 (63118): preventivo negativo → RIFIUTATO subito, senza mandarlo da accettare
    else if (a === "rifiutato_diretto") { if (await ok("Preventivo NEGATIVO", "Segnare la scheda come RIFIUTATA senza inviare il preventivo al cliente?\nPoi lo si richiude, se è stato smontato, e si manda il PRONTO (restituzione).", "Segna RIFIUTATO", true)) azione("esito-preventivo", { esito: "rifiutato", canale: "negozio" }, "Preventivo RIFIUTATO (negativo, non inviato)"); }
    // 26/10/2026 (63214): la ricevuta d'ingresso si manda a scheda compilata (oppure «Non serve»)
    else if (a === "ricevuta") apriInvio("ricevuta");
    else if (a === "ricevuta_no") { if (s && await ok("Niente ricevuta?", "Non mandare la ricevuta d'ingresso per questa scheda?", "Non serve")) assModifica(s.id, { ricevuta_da_inviare: false, operatore }).then(async () => { await ricarica(); onCambiata(); }).catch(toastErrore); }
    // 29/10/2026 (Christian): verifica e preventivo si saltano quando non servono
    else if (a === "salta_verifica") { if (await ok("Saltare la verifica?", "Si passa direttamente al preventivo.", "Salta la verifica")) azione("salta-passo", { passo: "verifica" }, "Verifica saltata"); }
    // 15/11/2026 (piano 1.3): saltare il preventivo vuol dire accettarlo → serve l'ok scritto del cliente (dialogo con il canale)
    else if (a === "salta_preventivo") setDlg({ k: "salta_preventivo" });
    else if (a === "rimontaggio") setDlg({ k: "assegna_rimontaggio" });
    // 04/11/2026 (Christian): il dispositivo potrebbe non essere mai stato smontato
    else if (a === "non_richiudere") { if (await ok("Non smontato?", "Il dispositivo non è stato smontato e non serve richiuderlo?\nSi passa al PRONTO (restituzione).", "Non serve richiuderlo")) azione("rimontaggio", { azione: "non_serve" }, "Non smontato: ora invia il PRONTO (negativo)"); }
    // 02/11/2026 (Christian, 63278): scheda ferma perché abbiamo chiesto qualcosa al cliente
    else if (a === "risposta_cliente") azione("attesa-cliente", { azione: "togli" }, "Il cliente ha risposto: la scheda riprende il suo giro");
    else if (a === "rimontato") azione("rimontaggio", { azione: "fatto" }, "Richiuso: ora invia il PRONTO (negativo)");
  }
  // 26/10/2026: «Trova il mio» attivo / risolto (la riparazione resta bloccata finché il cliente non abilita la riparazione)
  // 13/11/2026 (Christian, 63418): le istruzioni al cliente solo se Apple ha verificato «Trova il mio» ATTIVO.
  // «non attivo» → non si mandano; «non determinabile»/mai verificato → solo dopo il controllo sul dispositivo (forza).
  async function confermaTrova(): Promise<boolean> {
    const st = s?.gsx?.trova_verifica?.stato;
    trovaForza.current = false;
    if (st === "attivo") return true;
    if (st === "non_attivo") { toast.error("Apple dice che «Trova il mio» NON è attivo: le istruzioni non si mandano (rifai la Decodifica se è cambiato qualcosa)."); return false; }
    if (!(await conferma({ titolo: "«Trova il mio» non verificato da Apple", testo: `Apple non ha verificato «Trova il mio»${s?.gsx?.trova_verifica?.messaggio ? ` (${s.gsx.trova_verifica.messaggio})` : " (fai la Decodifica)"}.\nSolo se l'hai controllato sul dispositivo ed è ATTIVO si mandano le istruzioni.`, spunta: "L'ho controllato sul dispositivo: è ATTIVO", ok: "Prepara le istruzioni" }))) return false;
    trovaForza.current = true;
    return true;
  }
  async function trova(az: "attivo" | "risolto" | "non_necessario") {
    // 16/11/2026 (Christian, 63426): «non necessario» = attivo ma questa riparazione non passa da Apple → si procede lo stesso
    if (az === "non_necessario" && !(await conferma({ titolo: "«Trova il mio» non necessario?", testo: "Sblocchi la riparazione senza che il cliente disattivi «Trova il mio». Va bene solo se questa riparazione NON passa da Apple (assistenza ufficiale / GSX): lì Apple la blocca comunque." }))) return;
    await azione("trova", { azione: az }, az === "attivo" ? "«Trova il mio» attivo: riparazione bloccata" : az === "non_necessario" ? "«Trova il mio» non necessario: si procede" : "«Trova il mio» risolto: si procede");
  }
  async function riconsegna() {
    if (!s) return;
    const x = await chiediTesto({ titolo: "Cosa si riconsegna al cliente?", etichetta: "Vuoto = si riconsegna tutto", iniziale: s.riconsegna_nota || "",
      segnaposto: "es. Si riconsegna SOLO l'hard disk con i dati: il MacBook resta a noi", ok: "Salva" });
    if (x === null) return;
    if (!operatore) { chiediOperatore(); return; }
    try { await assModifica(s.id, { riconsegna_nota: x.trim() || null, operatore }); toast.success(x.trim() ? "Scritto nel prossimo passo" : "Si riconsegna tutto"); await ricarica(); onCambiata(); }
    catch (e) { toastErrore(e); }
  }
  // 03/11/2026 (Christian, 63185): la nota si scrive in una finestra vera; «non riparabile» chiede il motivo e l'importo
  async function salvaStatoRiparazione(stato: string, nota = "", importo?: number, notaCliente?: string, lavorazione?: string) {
    const finale = stato === "finita" ? "FINITA — ora «PRONTO»" : stato === "non_riparabile" ? "NON RIPARABILE — ora «PRONTO»" : "stato aggiornato";
    // 11/11/2026 (Christian, 63354): all'esito anche la NOTA PER IL CLIENTE (va nel pronto; non parte niente adesso)
    const r = await azione("stato-riparazione", { riparazione_stato: stato, nota, ...(importo !== undefined ? { importo } : {}),
      ...(notaCliente !== undefined ? { nota_cliente: notaCliente } : {}),
      // 15/11/2026 (piano 0.2): a «finita» il tecnico conferma (o corregge) la lavorazione che andrà nel PRONTO
      ...(lavorazione !== undefined ? { lavorazione, conferma_lavorazione: true } : {}) }, `Riparazione: ${finale}`);
    if (r && (stato === "aggiornamento_cliente" || stato === "disabilitare_trova")) setDlg({ k: "invio", tipo: "aggiornamento_riparazione" });
    return !!r;
  }
  function statoRiparazione(stato: string) {
    if (["attesa_ricambi", "piu_tempo", "finita", "non_riparabile", "ritirato_temporaneo", "attesa_cliente", "attesa_partner", "copia_dati"].includes(stato)) setDlg({ k: "stato_riparazione", stato });
    else salvaStatoRiparazione(stato);
  }

  if (!s) return <div className="rounded-xl border bg-card p-10 text-center"><Loader2 className="inline size-5 animate-spin" /></div>;
  const appV: ValoriApparecchio = {
    famiglia: v("famiglia"), prodotto: v("prodotto"), anno: v("anno"), modello: v("modello"), modello_fonte: v("modello_fonte"), modello_da_scheda: v("modello_da_scheda"),
    seriale: v("seriale"), imei: v("imei"), difetto: v("difetto"), accessori: v("accessori"), con_alimentatore: v("con_alimentatore"),
    password_dispositivo: v("password_dispositivo"), apple_id: v("apple_id"), password_apple_id: v("password_apple_id"),
    numero_interno: v("numero_interno"),
    gsx: v("gsx"), gsx_letto_il: v("gsx_letto_il"), seriale_nuovo: v("seriale_nuovo"), difetto_apple: v("difetto_apple"),   // 12/11/2026: i dati GSX salvati nella scheda si rivedono riaprendola
  };
  const bz = bozzaPreventivo({ ...s, ...b });
  const st = s.stato;
  // 12/11/2026 (Christian): dal pannello GSX della scheda → 1ª + 2ª ipotesi (e Touch ID abbinato) direttamente nel preventivo,
  // nel blocco attivo (l'ultimo); le ipotesi già scritte si sostituiscono dopo conferma, le voci fisse restano
  async function inserisciDaGsx(p: GsxPrincipale) {
    const pr = p.preventivo;
    if (!pr) return;
    const bl = Math.max(...blocchi(bz.righe));
    const esistenti = bz.righe.filter((x) => blocco(x) === bl && x.opt != null);
    if (esistenti.length && !(await conferma({ titolo: "Sostituire le ipotesi?", testo: `Sostituire le ${esistenti.length} voci di ipotesi già scritte con «${pr.etichetta}» (prezzi GSX)? Le voci fisse restano.`, ok: "Sostituisci" }))) return;
    // 12/11/2026: COPERTURA — se l'idoneità Apple dice che il ricambio è coperto (garanzia, programma, AppleCare+ senza franchigia)
    // la 2ª ipotesi (ufficiale) va a 0 € ed è quella proposta; il listino non si tocca, è la copertura che decide
    const idon = (v("gsx") as Scheda["gsx"])?.idoneita;
    const cop = (v("copertura") as CoperturaScheda | null)?.tipo || "apple";
    const franchigia = cop === "applecare_franchigia" ? Number((v("copertura") as CoperturaScheda | null)?.franchigia || 0) : 0;
    // chi paga: «apple» = come dice l'idoneità (ricambio coperto → 0 €) · programma → 0 € · AppleCare+ → la franchigia · danno/pagamento → listino
    const copertoP = (codice: string) => cop === "programma" ? true : cop === "apple" ? !!idon?.parti?.find((x) => x.codice === codice)?.coperto : false;
    const coperto = copertoP(p.codice) || cop === "applecare_franchigia";
    const motivo = cop === "programma" ? "PROGRAMMA APPLE / GARANZIA SULLA RIPARAZIONE" : cop === "applecare_franchigia" ? "COPERTO DA APPLECARE+" : `COPERTO DA APPLE (${idon?.copertura || "in garanzia"})`;
    const riga = (r: GsxRigaPreventivo, opt: number, on: boolean, zero = false, prezzo?: number): EstimateLine =>
      ({ t: zero ? `${r.t} — ${motivo}: ${prezzo ? `FRANCHIGIA ${eur(prezzo)}` : "€ 0"}` : r.t, p: zero ? (prezzo || 0) : r.p, listino: zero ? null : (r.listino ?? null), nota: null, opt, on, agg: false, b: bl, voce_id: `gsx:${p.codice}:${opt}` });
    const nuove: EstimateLine[] = [];
    if (pr.uno) nuove.push(riga(pr.uno, 0, !coperto));
    nuove.push(riga(pr.due, pr.uno ? 1 : 0, !pr.uno || coperto, coperto, franchigia || undefined));
    if (pr.due_touch_id) nuove.push(riga(pr.due_touch_id, pr.uno ? 1 : 0, !pr.uno || coperto, coperto));
    setBz((cur) => ({ ...cur, righe: [...cur.righe.filter((x) => !(blocco(x) === bl && x.opt != null)), ...nuove] }));
    toast.success(`${pr.etichetta}: ${pr.uno ? "1ª + 2ª ipotesi" : "ipotesi"} inserite dal GSX${pr.due_touch_id ? " (Touch ID nella 2ª)" : ""}${coperto ? " · COPERTO: 2ª a € 0" : franchigia ? ` · AppleCare+: 2ª alla franchigia ${eur(franchigia)}` : ""}: controlla e salva`);
    vaiA("preventivo");
  }
  // 12/11/2026: idoneità e copertura Apple (repair/eligibility) col difetto Apple della sezione «Intervento»; il server salva gsx.idoneita
  async function verificaIdoneita() {
    const dif = (v("difetto_apple") as DifettoApple[] | null) || [];
    if (!s) return;
    if (!dif.length) { toast.error("Scegli prima il difetto nei codici Apple"); return; }
    setBusyIdon(true);
    try {
      const n = await gsxSchedaIdoneita<Scheda>(s.id, { difetti: dif, operatore });
      setS(n); onCambiata();
      const i = n.gsx?.idoneita;
      toast[i?.bloccata ? "error" : "success"](i?.bloccata ? `Apple BLOCCA la riparazione: ${i.blocchi[0] || ""}` : `Apple: ${i?.copertura || "idoneità letta"}${i?.coperto ? " · ricambi coperti" : ""}`);
    } catch (e) { toastErrore(e); } finally { setBusyIdon(false); }
  }

  return (
    <div className="space-y-3">
      {/* testata: 15/11/2026 (piano 2.2) resta davvero ferma in alto (scorre <main>); su iPhone fissi solo numero, stato e Salva */}
      <div className="sticky top-0 z-20 -mx-1 rounded-xl border bg-card/95 p-2 shadow-sm backdrop-blur md:p-3">
        <div className="flex flex-wrap items-center gap-2">
          {onChiudi && <Button size="icon-sm" variant="ghost" className="lg:hidden" onClick={onChiudi} title="Torna all'elenco" aria-label="Torna all'elenco"><ArrowLeft /></Button>}
          <Button size="icon-xs" variant="outline" className="max-sm:hidden" disabled={!s.precedente} onClick={() => s.precedente && onApri(s.precedente.id)} title="Precedente (Alt+←)" aria-label="Scheda precedente"><ArrowLeft /></Button>
          <span className="text-2xl font-bold tabular-nums tracking-tight">{s.sigla}</span>
          {rifCliente(s) && <span className="rounded-md border border-blue-300 bg-blue-50 px-1.5 py-0.5 text-xs font-medium text-blue-900 dark:bg-blue-950/30 dark:text-blue-100 max-sm:hidden" title="Riferimento del rivenditore / cliente">Vs. rif. {rifCliente(s)}</span>}
          <Button size="icon-xs" variant="outline" className="max-sm:hidden" disabled={!s.successiva} onClick={() => s.successiva && onApri(s.successiva.id)} title="Successiva (Alt+→)" aria-label="Scheda successiva"><ArrowRight /></Button>
          <Badge stato={st} rip={s.riparazione_stato} />
          {s.prova && s.origine === "prova" && <Pill tono="ambra">PROVA</Pill>}
          {s.sola_lettura && <Pill>storica FileMaker</Pill>}
          <span className="hidden min-w-0 truncate text-sm text-muted-foreground md:inline">{s.azienda || s.nominativo} · {s.modello || s.prodotto}</span>
          <div className="ml-auto flex flex-wrap items-center gap-1">
            <Button size="sm" variant="ghost" className="max-sm:hidden" onClick={ricaricaAMano} title="Ricarica" aria-label="Ricarica"><RefreshCw /></Button>
            {(!ro || soloIntest) && <Button size="sm" disabled={!sporca} onClick={() => salva()} title="Ctrl/Cmd+S"><Save />Salva{sporca ? " *" : ""}</Button>}
          </div>
        </div>
        {/* sul computer: operatore + pulsanti delle sezioni (clic = vai alla sezione) */}
        <div className="mt-2 hidden flex-wrap items-center gap-2 sm:flex">
          <SceltaOperatore value={operatore as Operatore} onChange={setOperatore} compatto />
          <div className="ml-auto flex flex-wrap items-center gap-1" aria-label="Vai alla sezione">
            {SEZ.filter((x) => x.id !== "ricambi" || !["consegnato", "annullata"].includes(st) || (s.ricambi_attesi || []).length > 0).filter((x) => x.id !== "intervento" || v("famiglia") !== "non_apple").map((x) => (
              <button key={x.id} type="button" onClick={() => vaiA(x.id)} title={`Vai a «${x.nome}»`}
                className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${TAB_DI[x.id] === tab ? "border-primary/40 bg-primary/10 text-primary" : "bg-background text-muted-foreground hover:bg-muted"}`}>
                {x.nome}{x.id === "preventivo" && bz.righe.length ? ` · ${eur(totaleConSpedizione(bz.righe, Number(bz.spedizione_tipo && bz.spedizione_tipo !== "nessuna" ? bz.spedizione_importo : 0) || 0))}` : ""}{x.id === "ricambi" && (s.ricambi_attesi || []).length ? ` · ${(s.ricambi_attesi || []).length}` : ""}</button>))}
          </div>
        </div>
      </div>
      {/* su iPhone l'operatore sta qui sotto (non fisso) con le frecce precedente/successiva */}
      <div className="flex items-end gap-2 sm:hidden">
        <Button size="icon-xs" variant="outline" disabled={!s.precedente} onClick={() => s.precedente && onApri(s.precedente.id)} aria-label="Scheda precedente"><ArrowLeft /></Button>
        <SceltaOperatore value={operatore as Operatore} onChange={setOperatore} compatto className="min-w-0 flex-1" />
        <Button size="icon-xs" variant="outline" disabled={!s.successiva} onClick={() => s.successiva && onApri(s.successiva.id)} aria-label="Scheda successiva"><ArrowRight /></Button>
      </div>

      {/* 15/11/2026 (piano 5.2): dopo «Ricarica» per il 409 di concorrenza, il testo che non era stato salvato */}
      <RiquadroNonSalvato testo={nonSalvato} onChiudi={chiudiNonSalvato} />
      {/* 13/11/2026: scheda consegnata = sola consultazione finché il titolare non la riapre esplicitamente */}
      {st === "consegnato" && (
        <div className={`flex flex-wrap items-center gap-2 rounded-xl border-2 px-3 py-2 text-sm ${riaperta
          ? "border-amber-400 bg-amber-50 text-amber-950 dark:bg-amber-950/30 dark:text-amber-100"
          : "border-slate-300 bg-slate-50 text-slate-900 dark:bg-slate-900/40 dark:text-slate-100"}`} data-testid="banner-consegnata">
          <b>{riaperta ? "✏️ Scheda consegnata riaperta per modifiche" : "📦 Scheda consegnata"}</b>
          <span className="text-xs opacity-80">{riaperta ? "Campi, «Cambia stato» e «Annulla» sono attivi: attenzione." : "Sola consultazione: fattura, pagamento, PDF e stampe restano disponibili."}</span>
          {admin && <Button size="sm" variant="outline" className="ml-auto" onClick={() => setRiaperta(!riaperta)}>{riaperta ? "Blocca di nuovo" : "Riapri per modificare"}</Button>}
          {!admin && <span className="ml-auto text-xs opacity-70">Solo il titolare può riaprirla.</span>}
        </div>)}
      {d7 && (
        <div className="rounded-xl border-2 border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100" data-testid="banner-d7">
          <b>🔒 {d7.motivo.charAt(0).toUpperCase() + d7.motivo.slice(1)}</b>
          <span className="ml-1 text-xs">· si correggono solo nome/azienda, referente, telefono, email, indirizzo, seriale/IMEI e note.
            Abbinamenti con fatture e scontrini, importi, stato e annullo sono bloccati. Per un lavoro nuovo usa «Duplica».</span>
        </div>)}
      {/* 30/11/2026 (Christian, 63543): «impacchettato» deve saltare all'occhio in cima alla scheda, così nessuno fa
          reimpacchettare un dispositivo che è già nel pacco */}
      {s.impacchettato && st !== "consegnato" && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border-2 border-red-600 bg-red-600 px-3 py-2 text-sm font-semibold text-white" data-testid="banner-impacchettato">
          <span className="text-base">📦 GIÀ IMPACCHETTATO: non va reimpacchettato</span>
          <span className="text-xs font-normal opacity-90">Segnato{s.impacchettato_da ? ` da ${s.impacchettato_da}` : ""}{s.impacchettato_il ? ` il ${dataOra(s.impacchettato_il)}` : ""}</span>
        </div>)}
      {/* 15/11/2026 (Christian): «DA GESTIRE» — la nota di gestione in cima, con chi e quando; «Gestita» con esito facoltativo */}
      {s.da_gestire && (
        <div className="flex flex-wrap items-start gap-2 rounded-xl border-2 border-red-500 bg-red-50 px-3 py-2 text-sm text-red-950 dark:bg-red-950/30 dark:text-red-100" data-testid="banner-da-gestire">
          <div className="min-w-0 flex-1">
            <b>📌 DA GESTIRE</b> <span className="whitespace-pre-line">{s.nota_gestione}</span>
            <div className="text-xs opacity-80">Segnata{s.da_gestire_da ? ` da ${s.da_gestire_da}` : ""}{s.da_gestire_il ? ` il ${dataOra(s.da_gestire_il)}` : ""}</div>
          </div>
          {st !== "annullata" && <div className="flex flex-wrap gap-1">
            <Button size="sm" variant="outline" disabled={!!busy} onClick={notaGestione}>Modifica nota</Button>
            {/* 25/11/2026 (Christian): «Gestita» la possono premere tutti, non solo il titolare */}
            <Button size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700" disabled={!!busy} onClick={async () => {
              const esito = await chiediTesto({ titolo: `Scheda ${s.sigla} gestita?`, testo: `Nota: «${s.nota_gestione || ""}»\n\nLa scheda esce da «Da gestire». Nota ed esito restano nel registro.`,
                etichetta: "Esito (facoltativo): cosa è stato fatto", segnaposto: "es. scritto al fornitore, reso autorizzato", ok: "✅ Gestita" });
              if (esito !== null) azione("da-gestire", { attivo: false, esito }, "Scheda gestita: tolta da «Da gestire»");
            }}>✅ Gestita</Button>
          </div>}
        </div>)}
      {/* 30/10/2026 (Christian): notifiche da gestire della scheda, in alto finché non sono chiuse con l'esito */}
      <NotificheScheda key={`ng-${s.id}`} schedaId={s.id} aperte={s.notifiche_gestire || []} operatore={operatore}
        onCambiata={async () => { window.dispatchEvent(new Event("gl-notifiche")); await ricarica(); onCambiata(); }} />
      {/* 30/10/2026 (Christian, Archimedia/Zanella): niente etichette adesive sul dispositivo, nastro carta col numero */}
      {s.cliente_no_etichette && (
        <div className="rounded-lg border-2 border-red-400 bg-red-50 px-3 py-2 text-sm font-semibold text-red-900 dark:bg-red-950/30 dark:text-red-100">
          🏷️🚫 {s.cliente_no_etichette}
        </div>)}
      {/* 03/11/2026 (Christian, 63285): Mac con OpenCore, il banco lo vede e lo dice al cliente alla consegna */}
      {s.opencore_avviso && (
        <div className="rounded-lg border-2 border-red-500 bg-red-50 px-3 py-3 text-center text-xl font-extrabold text-red-700 dark:bg-red-950/30 dark:text-red-200">
          ⚠️ {s.opencore_avviso}
        </div>)}
      {/* 15/11/2026 (piano 1.6): condizioni permanenti del cliente (dall'anagrafica) */}
      {(s.condizioni_cliente?.pagamento_mensile || s.condizioni_cliente?.no_etichette) && (
        <div className="flex flex-wrap gap-1.5">
          {s.condizioni_cliente?.pagamento_mensile && <span className="inline-flex items-center rounded-full border border-sky-400 bg-sky-50 px-2.5 py-0.5 text-xs font-bold text-sky-900 dark:bg-sky-950/40 dark:text-sky-100">💶 Pagamento a fine mese</span>}
          {s.condizioni_cliente?.no_etichette && <span title={s.condizioni_cliente.no_etichette_nota || undefined} className="inline-flex items-center rounded-full border border-red-400 bg-red-50 px-2.5 py-0.5 text-xs font-bold text-red-900 dark:bg-red-950/40 dark:text-red-100">🏷️🚫 Niente etichette{s.condizioni_cliente.no_etichette_nota ? ` · ${s.condizioni_cliente.no_etichette_nota}` : ""}</span>}
        </div>)}
      {/* 17/11/2026 (Christian): cliente straniero → mail, WhatsApp e PDF in italiano + inglese (vale anche per l'anagrafica) */}
      <label className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-1.5 text-sm ${s.lingua_doppia_effettiva
        ? "border-indigo-400 bg-indigo-50 font-semibold text-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-100"
        : s.lingua_doppia_suggerita ? "border-amber-400 bg-amber-50 text-amber-900 dark:bg-amber-950/30 dark:text-amber-100" : "border-border text-muted-foreground"}`}
        data-testid="lingua-doppia">
        <input type="checkbox" className="h-4 w-4" disabled={ro || !!busy} checked={!!s.lingua_doppia_effettiva}
          onChange={async (ev) => {
            const on = ev.target.checked;
            try {
              setS(await assModifica(s.id, { lingua_doppia: on, operatore: operatore || null }));
              toast.success(on ? "Comunicazioni in italiano + lingua del cliente (anche per le prossime schede)" : "Comunicazioni solo in italiano");
              onCambiata();
            } catch (e) { toastErrore(e); }
          }} />
        {/* 26/11/2026 (Christian): nazionalità dal prefisso internazionale del numero e lingua scelta in automatico */}
        🌍 Cliente straniero: comunicazioni IT + {s.lingua_doppia_effettiva ? (s.cliente_lingua || "en").toUpperCase() : "lingua del cliente"}
        {s.lingua_doppia_effettiva && s.cliente_lingua_nome && <span className="text-xs font-normal">(italiano + {s.cliente_lingua_nome})</span>}
        {s.cliente_paese && s.cliente_paese !== "IT" && <span className="rounded-full border border-current px-2 py-0.5 text-xs font-bold" data-testid="cliente-paese">Numero: {s.cliente_paese_nome || s.cliente_paese}</span>}
        {!s.lingua_doppia_effettiva && s.lingua_doppia_suggerita && <span className="text-xs">· numero o mail esteri: attivarla?</span>}
        {s.lingua_doppia_effettiva && s.lingua_automatica && <span className="text-xs font-normal opacity-80">· attivata da sola dal prefisso del numero</span>}
        {s.lingua_doppia_effettiva && s.lingua_doppia == null && !s.lingua_automatica && <span className="text-xs font-normal opacity-80">· dall&apos;anagrafica</span>}
        {!s.lingua_doppia_effettiva && s.lingua_doppia === false && s.cliente_paese && s.cliente_paese !== "IT" && <span className="text-xs">· spenta a mano su questa scheda</span>}
      </label>
      {/* 16/11/2026 (Christian): cliente, dispositivo e situazione SUBITO in vista, senza aprire Accettazione */}
      <RiepilogoScheda s={s} tecnici={tecnici} onVai={(d) => vaiA(d)} />
      {/* 11/11/2026 (Christian): DATI DEL CLIENTE in cima, molto evidenti (rosso = non formattare) */}
      <BannerDati s={s} ro={ro} onSalva={async (valore, nota) => {
        if (!operatore) { chiediOperatore(); return false; }
        try { setS(await assModifica(s.id, { dati_cliente: valore, dati_cliente_nota: nota || null, operatore }));
          toast.success(valore === "importanti" ? "Segnato: DATI IMPORTANTI, non formattare" : valore ? "Segnato: si può formattare" : "Dati: non indicato"); onCambiata(); return true; }
        catch (e) { toastErrore(e); return false; }
      }} onChiedi={async (c) => {
        // 02/12/2026 (Christian, 63603): domanda al cliente sul recupero dei dati, in qualsiasi fase
        if (!operatore) { chiediOperatore(); return false; }
        try {
          const r = await assAzione(s.id, "chiedi-dati", { ...c, operatore }) as { esito: Esito; scheda: Scheda };
          setS(r.scheda); onCambiata();
          if (esitoTuttoOk(r.esito)) toast.success("Domanda sui dati inviata al cliente");
          else toast.error(`Domanda sui dati: ${[r.esito.mail && `mail ${r.esito.mail}`, r.esito.whatsapp && `WhatsApp ${r.esito.whatsapp}`].filter(Boolean).join(" · ") || "non partita"}`);
          return true;
        } catch (e) { toastErrore(e); return false; }
      }} />
      {/* 10/12/2026 (Christian, 63631): su quale disco è stato messo il backup dei dati del cliente */}
      <BackupDisco s={s} ro={ro} onSalva={async (disco) => {
        if (!operatore) { chiediOperatore(); return false; }
        try { setS(await assModifica(s.id, { backup_disco: disco || null, operatore }));
          toast.success(disco ? `Backup segnato sul disco «${disco}»` : "Disco del backup tolto"); onCambiata(); return true; }
        catch (e) { toastErrore(e); return false; }
      }} />
      {/* 02/12/2026 (Christian): clienti a fine mese (Bagnetti, Flaminia) → «Riconsegno io» a riparazione finita */}
      <RiconsegnaFineMese s={s} operatore={operatore ?? null} ro={ro} onFatto={(n) => { setS(n); onCambiata(); }} />
      <ExSchede ex={s.collegamenti?.ex_schede} />
      <BannerScheda s={s} ro={ro} onTrova={trova} onIstruzioni={async () => { if (await confermaTrova()) setDlg({ k: "invio", tipo: "trova" }); }}
        onPreventivo={() => vaiA("preventivo")} />
      <Avanzamento av={s.avanzamento} trovaDopoFinita={trovaDopoFinita(s)} prontoProgrammato={s.pronto_prog_stato === "programmato" ? s.pronto_prog_il || null : null} onAzione={onAzione} disabilitato={!!busy || ro} chiusa={["consegnato", "annullata"].includes(st)} nome={(c) => nomeTecnico(c, tecnici)}
        rinvii={<>
          {!ro && st !== "in_arrivo" && st !== "annullata" && <>
            <span className="text-xs font-medium text-muted-foreground">📨 Rinvia al cliente:</span>
            <Button size="xs" variant="outline" disabled={!!busy} onClick={() => apriInvio("ricevuta")}>Ricevuta d&apos;ingresso</Button>
            {bz.righe.length > 0 && s.preventivo_stato && s.preventivo_stato !== "da_fare" && <>
              <Button size="xs" variant="outline" disabled={!!busy} onClick={() => apriInvio("preventivo")}
                title="Rimanda il preventivo (stesse voci): il cliente torna a dover accettare o rifiutare">Preventivo</Button>
              <Button size="xs" variant="outline" disabled={!!busy} onClick={() => apriInvio("aggiornamento")}
                title="Rimanda l'aggiornamento del preventivo (con il preventivo aggiuntivo, se c'è)">Aggiornamento preventivo</Button></>}
            {(st === "pronto" || (st === "accettato" && ["finita", "non_riparabile"].includes(s.riparazione_stato || "")) || (st === "rifiutato" && ["fatto", "non_serve"].includes(s.rimontaggio || ""))) && (
              <Button size="xs" variant="outline" disabled={!!busy} onClick={() => setDlg({ k: "pronto" })}
                title="Rimanda il pronto / consuntivo da pagare (mail + WhatsApp, con IBAN e PDF)">Pronto da pagare</Button>)}</>}
          {/* 28/10/2026 (Christian): preventivi e modifiche dettate anche da iPhone */}
          {!ro && <Assistente s={s} operatore={operatore} sporca={sporca} onEseguito={(n) => { setS(n); setB({}); onCambiata(); }} />}
          {(admin ? st !== "consegnato" || riaperta : !["consegnato", "annullata"].includes(st)) && (
            <Button size="xs" className="ml-auto bg-amber-400 text-amber-950 hover:bg-amber-500" onClick={() => setDlg({ k: "cambia_stato" })}
              title="Riporta la scheda a qualsiasi stato (anche indietro) o la chiude"><RotateCcw />Cambia stato</Button>)}
        </>}
        onGiaFatto={ro ? undefined : () => setDlg({ k: "chiudi_tutto" })} onRiconsegna={ro ? undefined : riconsegna} />
      {/* 17/11/2026 (Christian): la VERIFICA del tecnico subito sotto la barra di avanzamento, senza scorrere fino giù.
          Sola lettura: un clic porta alla sezione «Verifica e riparazione (tecnici)» per modificarla. */}
      {(s.note_verifica || "").trim() ? (
        <button type="button" onClick={() => vaiA("tecnici")} title="Vai alla sezione Verifica e riparazione per modificarla"
          className="block w-full rounded-lg border-2 border-sky-300 bg-sky-50 px-3 py-2 text-left text-sm text-sky-950 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/30 dark:text-sky-100 dark:hover:bg-sky-950/50"
          data-testid="verifica-in-alto">
          <span className="block text-xs font-semibold uppercase tracking-wide text-sky-800 dark:text-sky-300">
            🔎 Verifica{s.verifica_chiusa_da || s.tecnico_verifica ? ` · ${nomeTecnico(s.verifica_chiusa_da || s.tecnico_verifica, tecnici)}` : ""}{s.verifica_chiusa_il ? ` · ${dataOra(s.verifica_chiusa_il)}` : ""}</span>
          <span className="block whitespace-pre-wrap break-words font-medium">{s.note_verifica}</span>
        </button>
      ) : !["consegnato", "annullata"].includes(st) && (
        <button type="button" onClick={() => vaiA("tecnici")} title="Vai alla sezione Verifica e riparazione"
          className="block w-full rounded-lg border border-dashed px-3 py-1.5 text-left text-sm text-muted-foreground hover:bg-muted/50"
          data-testid="verifica-in-alto-vuota">
          🔎 <span className="text-xs font-semibold uppercase tracking-wide">Verifica</span>{s.tecnico_verifica ? ` · ${nomeTecnico(s.tecnico_verifica, tecnici)}` : ""} · non ancora scritta
        </button>
      )}
      {/* 27/10/2026 (Christian, 63228): messaggio di passaggio tra tecnici, in pop-up finché non lo si segna letto */}
      {s.passaggio && !s.passaggio.letto_il && !passaggioChiuso && (
        // 27/10/2026: la X lo chiude solo su questo computer (resta da leggere per il tecnico); «Ho letto» lo chiude per tutti
        <Modale bloccato={!!busy} titolo={`📨 Messaggio di ${s.passaggio.da} per ${s.passaggio.a} — scheda ${s.sigla}`} onClose={() => chiudiPassaggio()}
          piedi={<>
            <Button variant="outline" onClick={() => chiudiPassaggio()}>Chiudi (non sono {s.passaggio.a})</Button>
            <Button onClick={async () => {
              if (!s.passaggio || !(await conferma({ titolo: `Sei ${s.passaggio.a}?`, testo: "Il messaggio sparirà per tutti (resta nelle note di riparazione).", ok: "Ho letto" }))) return;
              try { setS(await fetchAPI(`/api/assistenza/schede/${s.id}/passaggio-letto`, { method: "POST", body: JSON.stringify({ operatore }) })); toast.success("Messaggio letto: resta nelle note di riparazione"); } catch (e) { toastErrore(e); }
            }}>Sono {s.passaggio.a}: ho letto</Button></>}>
          <p className="whitespace-pre-line text-base">{s.passaggio.testo}</p>
          <p className="mt-3 text-xs text-muted-foreground">Scritto il {new Date(s.passaggio.il).toLocaleString("it-IT", { timeZone: "Europe/Rome" })} · resta nella cronologia delle note di riparazione.</p>
        </Modale>
      )}
      <DaRicordare key={s.id} s={s} ro={ro} operatore={operatore} onSalvata={async () => { await ricarica(); onCambiata(); }} />
      {/* 16/11/2026 (Christian): riparazione ufficiale Apple → prima si apre in GSX, poi va al tecnico */}
      <GsxUfficiale s={s} ro={ro} operatore={operatore || ""} onScheda={(x) => { setS(x); onCambiata(); }} />
      {/* 20/11/2026 (G-14): apri e gestisci la riparazione Apple GSX dalla scheda (PROVA Apple / PRODUZIONE) */}
      <GsxRiparazioniScheda key={`gsxrip-${s.id}`} sid={s.id} seriale={s.seriale || s.imei} famiglia={s.famiglia} descrizione={`${s.prodotto || ""} ${s.modello || ""}`} ro={ro} operatore={operatore || ""} onCambiata={async () => { await ricarica(); onCambiata(); }} />
      {/* 30/10/2026: preventivo e pronto programmati (come le Tarature): Invia subito · Modifica orario · Annulla, poi l'esito */}
      <InviiProgrammati key={`prog-${s.id}-${s.preventivo_prog_il}-${s.pronto_prog_il}`} s={s} ro={ro} operatore={operatore || ""} onScheda={(x) => { setS(x); onCambiata(); }} />
      {/* 28/10/2026 (Christian, 63251): WhatsApp NON consegnati — di solito il cellulare in scheda è sbagliato */}
      {!!s.wa_falliti?.length && (
        <div className="rounded-xl border-2 border-red-500 bg-red-50 px-3 py-2 text-sm text-red-950 dark:bg-red-950/30 dark:text-red-100">
          <b>⚠️ {s.wa_falliti.length} WhatsApp NON {s.wa_falliti.length === 1 ? "inviato" : "inviati"}</b> al +{s.wa_falliti[0].numero}: {s.wa_falliti[0].errore || "errore"}.
          {" "}Il cellulare in scheda è <b>{s.telefono || "—"}</b>: correggilo (anche nella scheda cliente) e rimanda il messaggio.
          {/* 05/12/2026 (revisione Apple): anche gli ANNULLATI (coda scaduta, worker), non solo i non consegnati */}
          <ul className="mt-1 list-disc pl-5 text-xs">{s.wa_falliti.map((x, i) => <li key={i}>{dataOra(x.il)} · {x.stato || "non consegnato"} · {x.testo}…</li>)}</ul>
        </div>)}
      {/* 05/12/2026 (revisione Apple, 63180/63620/63575): mail RIMBALZATA → prima lo sapeva solo Telegram */}
      {!!s.mail_rimbalzate?.length && (
        <div className="rounded-xl border-2 border-red-500 bg-red-50 px-3 py-2 text-sm text-red-950 dark:bg-red-950/30 dark:text-red-100">
          <b>⚠️ {s.mail_rimbalzate.length === 1 ? "Mail RIMBALZATA" : `${s.mail_rimbalzate.length} mail RIMBALZATE`}</b>: il cliente non l&apos;ha ricevuta.
          {" "}L&apos;email in scheda è <b>{s.email || "—"}</b>: correggila (anche nella scheda cliente) e rimanda.
          <ul className="mt-1 list-disc pl-5 text-xs">{s.mail_rimbalzate.map((x, i) => <li key={i}>{dataOra(x.il)} · a {x.a || "—"} · «{x.oggetto || ""}» · {x.motivo || "non consegnata"}</li>)}</ul>
        </div>)}
      {s.pronto_non_comunicato && (
        <div role="alert" className="rounded-xl border-2 border-red-600 bg-red-100 px-3 py-2 text-sm font-semibold text-red-950 dark:bg-red-950/40 dark:text-red-100">
          ⛔ PRONTO NON COMUNICATO: la scheda è pronta ma né la mail né il WhatsApp del pronto sono arrivati al cliente.
          Correggi email o cellulare e usa «Rimanda» dalla scheda.
        </div>)}
      {/* 05/12/2026 (revisione Apple): contatti con un errore probabile — avviso, la scheda resta salvata */}
      {!!s.avvisi_contatti?.length && !ro && (
        <div className="rounded-xl border-2 border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
          <b>Controlla i contatti:</b>
          <ul className="mt-1 list-disc pl-5">{s.avvisi_contatti.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </div>)}
      {/* 28/10/2026 (Christian, 63130/63131): cliente con spedizioni a carico nostro ma la scheda non ha le spese */}
      {!ro && !["consegnato", "annullata"].includes(st) && !s.conto_vendita && s.anagrafica?.spedizione_tipo_default && (!s.spedizione_tipo || s.spedizione_tipo === "nessuna") && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border-2 border-red-400 bg-red-50 px-3 py-2 text-sm text-red-950 dark:bg-red-950/30 dark:text-red-100">
          <b>⚠️ Mancano le spese di spedizione:</b> questo cliente ha le spedizioni con il NOSTRO corriere
          ({s.anagrafica.spedizione_tipo_default === "ar" ? "A/R" : s.anagrafica.spedizione_tipo_default === "solo_ritorno" ? "solo ritorno" : "solo ritiro"} {euroFmt(Number(s.anagrafica.spedizione_importo_default || 0) || (s.anagrafica.spedizione_tipo_default === "ar" ? 28 : 14))}).
          <span className="text-xs">Se è una spedizione combinata già addebitata su un&apos;altra scheda, ignora.</span>
          <Button size="sm" className="ml-auto" disabled={!!busy} onClick={async () => {
            if (!operatore) { chiediOperatore(); return; }
            try {
              const a = s.anagrafica!;
              await assModifica(s.id, { spedizione_tipo: a.spedizione_tipo_default, spedizione_importo: Number(a.spedizione_importo_default || 0) || (a.spedizione_tipo_default === "ar" ? 28 : 14),
                consegna_modo: "spedizione", ...(a.spedizione_tipo_default !== "solo_ritiro" ? { consegna_corriere: "noi" } : {}), operatore });
              toast.success("Spese di spedizione aggiunte (preventivo e totale aggiornati)"); await ricarica(); onCambiata();
            } catch (e) { toastErrore(e); }
          }}>Aggiungi le spese</Button>
        </div>)}
      <BannerRecensione s={s} ro={ro} busy={!!busy} onScelta={(az) => recensione(az)} />

      {/* azioni e PDF */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border bg-card p-2 shadow-sm">
        {!ro && st === "in_arrivo" && <Button size="sm" disabled={!!busy} onClick={() => onAzione("arrivato")}><Package />Dispositivo arrivato</Button>}
        {!ro && <Button size="sm" variant="outline" disabled={!!busy || st === "in_arrivo"} onClick={() => setDlg({ k: "invio", tipo: "ricevuta" })}><Mail />Ricevuta</Button>}
        {!ro && (st === "preventivo_inviato" || (st === "da_preventivare" && bz.righe.length > 0)) && (
          <Button size="sm" variant="outline" disabled={!!busy} onClick={() => setDlg({ k: "esito" })}>Accettato / Rifiutato</Button>)}
        {/* 09/11/2026 (Christian, 63303): voci aggiunte a una scheda già accettata (preventivo aggiuntivo) che il cliente ha
            accettato al banco o al telefono → si segnano accettate SENZA mandargli l'aggiornamento */}
        {!ro && st === "accettato" && bz.righe.some((r) => (r.b ?? 0) > 0 && !r.acc && String(r.t || "").trim()) && (
          <Button size="sm" variant="outline" disabled={!!busy} onClick={() => setDlg({ k: "esito" })}
            title="Il cliente ha accettato le voci aggiunte (al banco o al telefono): si segnano accettate senza inviare l'aggiornamento">Aggiuntivo accettato / rifiutato</Button>)}
        {!ro && ["da_preventivare", "preventivo_inviato", "accettato"].includes(st) && !s.attesa_cliente_il && (
          <Button size="sm" variant="outline" disabled={!!busy} title="Abbiamo chiesto qualcosa al cliente: la scheda resta ferma nella sua sezione finché non risponde. Non manda nulla al cliente."
            onClick={async () => { if (await conferma({ titolo: "In attesa di risposta dal cliente?", testo: "La scheda resta ferma nella sua sezione finché il cliente non risponde. Al cliente non parte nulla.", ok: "Metti in attesa" })) azione("attesa-cliente", { azione: "metti" }, "Scheda in attesa di risposta dal cliente"); }}>💬 In attesa di risposta dal cliente</Button>)}
        {/* 15/11/2026 (piano 2.6): RICHIESTA DEL CLIENTE sul lavoro (es. «stress test prima della consegna») → note di riparazione + messaggio al tecnico */}
        {!ro && !["consegnato", "annullata"].includes(st) && !s.sola_lettura && (
          <Button size="sm" variant="outline" disabled={!!busy} onClick={() => setDlg({ k: "richiesta" })} title="Cosa chiede il cliente sul lavoro: arriva al tecnico e resta nelle note di riparazione"><NotebookPen />📝 Richiesta del cliente</Button>)}
        {/* 15/11/2026 (Christian): «Segna da gestire» con la nota (anche sulle consegnate: è un promemoria per il banco) */}
        {/* 16/11/2026 (Christian): per ora solo il titolare · 19/11/2026 (Christian): anche gli operatori */}
        {st !== "annullata" && !s.da_gestire && (
          <Button size="sm" variant="outline" className="border-red-300 text-red-800 hover:bg-red-50 dark:text-red-200 dark:hover:bg-red-950/40" disabled={!!busy} onClick={notaGestione}
            title="La scheda va nella voce «Da gestire» in cima al cruscotto, con la nota, finché qualcuno non la segna «Gestita». Al cliente non parte nulla."
            data-testid="segna-da-gestire">📌 Segna da gestire</Button>)}
        {!ro && st === "accettato" && <Button size="sm" variant="outline" disabled={!!busy} onClick={() => setDlg({ k: "invio", tipo: "aggiornamento_riparazione" })}><MessageSquareText />Aggiornamento riparazione</Button>}
        {/* 16/12/2026 (Christian, 63739): «aggiungi il pulsante non riparabile alla verifica direttamente» */}
        {!ro && ["da_preventivare", "preventivo_inviato"].includes(st) && (
          <Button size="sm" variant="outline" className="border-rose-300 text-rose-800" disabled={!!busy} onClick={() => setDlg({ k: "non_riparabile" })}
            title="Il tecnico ha stabilito che non si ripara: torna al cliente senza preventivo (esito NEGATIVO, € 0). Al cliente non parte nulla: dopo si manda il PRONTO negativo.">
            ⛔ Non riparabile alla verifica</Button>)}
        {/* 05/12/2026 (revisione Apple): da «da preventivare» / «preventivo inviato» si restituisce in un colpo solo:
            esito NEGATIVO, totale € 0, PRONTO con mail e WhatsApp di sempre (prima: rifiutato → non serve richiudere → pronto) */}
        {!ro && ["da_preventivare", "preventivo_inviato"].includes(st) && (
          <Button size="sm" variant="outline" className="border-red-300 text-red-800" disabled={!!busy}
            title="Il dispositivo torna al cliente senza riparazione: esito NEGATIVO, totale € 0, PRONTO al cliente per mail e WhatsApp"
            onClick={async () => {
              const motivo = await chiediTesto({ titolo: `Restituisci senza riparare · scheda ${s.sigla}`,
                testo: "Esito NEGATIVO, totale € 0. Al cliente parte il PRONTO (restituzione senza intervento) per mail e WhatsApp.",
                etichetta: "Motivo (resta nella scheda e nel registro)", obbligatorio: true, righe: 2,
                segnaposto: "es. il cliente non vuole procedere · ricambio non più disponibile", ok: "Restituisci senza riparare", pericolo: true });
              if (motivo && motivo.trim().length >= 5) azione("restituisci-senza-riparare", { motivo: motivo.trim() }, "Restituito senza riparare: PRONTO inviato (NEGATIVO, € 0)");
              else if (motivo !== null) toast.error("Scrivi il motivo (almeno qualche parola)");
            }}>Restituisci senza riparare</Button>)}
        {!ro && st !== "in_arrivo" && st !== "consegnato" && !(st === "rifiutato" && !["fatto", "non_serve"].includes(s.rimontaggio || "")) && <Button size="sm" variant={(st === "accettato" && ["finita", "non_riparabile"].includes(s.riparazione_stato || "")) || st === "rifiutato" ? "default" : "outline"} disabled={!!busy} onClick={() => setDlg({ k: "pronto" })}>{st === "rifiutato" && nonRiparabileVerifica(s) ? "Manda il PRONTO negativo" : "PRONTO"}</Button>}
        {!ro && st === "pronto" && <Button size="sm" variant={s.pagata || s.saldo <= 0 ? "default" : "outline"} disabled={!!busy} onClick={() => setDlg({ k: "consegna" })}>{s.pagata || s.saldo <= 0 || pagaFineMese(s) ? "CONSEGNA" : "💶 Incassa e consegna"}</Button>}
        {/* 14/12/2026 (Christian, 63599): su TUTTE le schede, anche chiuse o in sola lettura, si può chiedere al cliente di
            disattivare «Trova il mio» (la pratica Apple, es. Data Transfer, si chiude solo così). È solo un invio: non modifica la scheda */}
        <Button size="sm" variant="outline" disabled={!!busy} data-testid="disattiva-trova" onClick={() => setDlg({ k: "invio", tipo: "disattiva_trova" })}
          title="Manda al cliente (mail + WhatsApp) le istruzioni per disattivare «Trova il mio» da remoto e chiudere la pratica Apple. Vale anche sulle schede chiuse; la scheda non cambia.">🔓 Disattiva «Trova il mio»</Button>
        <span className="mx-0.5 hidden h-6 w-px bg-border sm:block" />
        <MenuPdf id={s.id} prima={() => salva(true)} />
        <Button size="sm" variant="outline" disabled={stampando} onClick={() => stampa("etichetta")} title="Etichetta Brother"><Tag />Etichetta</Button>
        {/* 26/10/2026 (63228): etichetta a parte per alimentatore e accessori (senza ristampare quella del dispositivo) */}
        {(v("con_alimentatore") || v("accessori")) && <Button size="sm" variant="outline" disabled={stampando} onClick={() => stampa("etichetta_accessori")}
          title="Un'etichetta per ogni accessorio consegnato"><Tag />Etichetta {v("con_alimentatore") && !v("accessori") ? "alimentatore" : "accessori"}</Button>}
        {/* 05/12/2026 (Christian): cartellino del prezzo per il prodotto in CONTO VENDITA in vetrina (nessun dato del cliente) */}
        {v("conto_vendita") && <Button size="sm" variant="outline" disabled={stampando} onClick={() => stampa("etichetta_conto_vendita")}
          title="Etichetta da attaccare al prodotto in vetrina: prodotto, numero di scheda e prezzo di vendita (senza dati del cliente)"><Tag />Etichetta conto vendita</Button>}
        <Button size="sm" variant="outline" disabled={stampando} onClick={() => stampa("accettazione")} title="Stampa A4 al banco"><Printer />A4</Button>
        {/* 10/12/2026 (Christian): tolto il pulsante «Foglio riconsegna» dei Mac OpenCore (14/11, 63414): il divieto di aggiornare sta nel PRONTO */}
        <span className="ml-auto" />
        <a className="inline-flex min-h-10 items-center text-xs text-muted-foreground underline sm:min-h-0" href={assTrackUrl(s.token_pubblico)} target="_blank" rel="noreferrer" title="Pagina pubblica per il cliente (senza dati personali)">pagina cliente</a>
        {/* 26/10/2026 (62245): DUPLICA anche dalle schede chiuse e storiche (la scheda originale non cambia) */}
        {/* 01/11/2026 (63257, 63267-63269): niente più confirm() con «Annulla» che creava comunque la scheda */}
        <Button size="sm" variant="outline" title="Nuova scheda dello stesso cliente: identica oppure per un altro dispositivo" onClick={() => {
          if (!operatore) { chiediOperatore(); return; }
          setDuplica(true);
        }}><Copy />Duplica</Button>
        {duplica && <DialogoDuplica id={s.id} sigla={s.sigla} prodotto={s.prodotto} operatore={operatore} onClose={() => setDuplica(false)}
          onApri={(id) => { setDuplica(false); onApri(id); }} onFatta={(n) => { setDuplica(false); onCambiata(); onApri(n.id); }} />}
        {/* 25/10/2026: la chat WhatsApp 334 di questo cliente (dati di fatturazione, foto, risposte) */}
        {s.telefono && <Button size="sm" variant="outline" title="Apri la chat WhatsApp staff 334 di questo numero"
          onClick={() => { window.location.href = `/chat-apple?tab=staff&tel=${encodeURIComponent(s.telefono || "")}`; }}><MessageSquareText />Chat WhatsApp</Button>}
        {/* 15/11/2026 (piano 2.5): «Annulla scheda» non sta più accanto a «Duplica»: è nel menu «Altro…», con motivo obbligatorio */}
        {!ro && !d7 && <MenuAltro>
          <button type="button" className="flex min-h-10 w-full items-center gap-2 rounded px-2 text-left text-sm text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/40" onClick={async () => {
            if (!admin && !operatore) { chiediOperatore(); return; }
            const m = await chiediTesto({ titolo: `Annullare la scheda ${s.sigla}?`, testo: "La scheda si chiude come ANNULLATA (il server la ferma se ha incassi o documenti). Si può riaprire solo dal titolare.",
              etichetta: "Motivo dell'annullamento", obbligatorio: true, ok: "Annulla la scheda", pericolo: true });
            if (m) azione("annulla", { motivo: m }, "Scheda annullata");
          }}><Trash2 className="size-4" />Annulla scheda…</button>
        </MenuAltro>}
      </div>

      {/* 15/11/2026 (piano 2.3): LE QUATTRO LINGUETTE */}
      <Linguette tab={tab} setTab={setTab} info={{
        preventivo: bz.righe.length ? eur(totaleConSpedizione(bz.righe, Number(bz.spedizione_tipo && bz.spedizione_tipo !== "nessuna" ? bz.spedizione_importo : 0) || 0)) : "",
        lavorazione: (s.ricambi_attesi || []).some((r) => r.stato !== "arrivato") ? `${(s.ricambi_attesi || []).filter((r) => r.stato !== "arrivato").length} ricambi attesi` : "",
        chiusura: st === "pronto" && !s.pagata && s.saldo > 0 ? `da pagare ${eur(s.saldo)}` : s.pagata ? "pagata" : "",
      }} fase={linguettaDellaFase(s)} />
      <div className="space-y-3">  {/* 16/11/2026 (Christian): niente colonna a destra, il contenuto usa tutta la larghezza */}
        <div className="min-w-0 space-y-3">
          <div hidden={tab !== "accettazione"} className="space-y-3" role="tabpanel" id="pannello-accettazione" aria-labelledby="linguetta-accettazione">
      {/* 15/11/2026 (piano 6.1): accettazione dei Mac OpenCore — password provata e dati sì/no (si salvano con «Salva») */}
      {/* sulle schede già in lavorazione o chiuse si vede solo se compilato (la regola vale per le accettazioni dal 15/11) */}
      {s.opencore_avviso && (["in_arrivo", "da_preventivare", "preventivo_inviato"].includes(st) || s.opencore_password_provata != null || s.opencore_dati_conservare != null) &&
        <CampiAccettazioneOpencore provata={v("opencore_password_provata")} dati={v("opencore_dati_conservare")} disabled={ro}
          onProvata={(x) => set("opencore_password_provata", x)} onDati={(x) => set("opencore_dati_conservare", x)} evidenzia={["in_arrivo", "da_preventivare"].includes(st)} />}
      <div className="grid gap-3">  {/* 16/11/2026 (Christian): a tutta larghezza, prima affiancati i dati GSX diventavano una lista di 2-3 pagine */}
        <Piega id="cliente" nome="Cliente" chiusa={!!chiuse.cliente} onApri={() => toggleSez("cliente")} riassunto={`${s.azienda || s.nominativo || "—"}${s.telefono ? ` · ${s.telefono}` : ""}`}>
        <Sezione titolo="Cliente" icona={<UserRound />}
          azioni={<Button size="sm" variant="outline" onClick={() => setDlg({ k: "cliente" })}>{s.anagrafica ? "Scheda cliente" : "Crea scheda cliente"}</Button>}>
          <div className="space-y-3">
            <RiepilogoCliente a={s.anagrafica} nome={String(v("azienda") || v("nominativo") || "")} telefono={v("telefono")} email={v("email")} />
            {!ro && !d7 && <CercaCliente placeholder="Cambia cliente: cerca in rubrica" onScelto={(a) => {
              set("anagrafica_id", a.id); set("azienda", a.denominazione);
              const tel = a.cellulare_whatsapp || a.cellulare || a.telefono; if (tel) set("telefono", tel); if (a.email) set("email", a.email);
              toast.info(`Cliente «${a.denominazione}»: salva la scheda per collegarlo`);
            }} />}
            <div className="grid gap-2 sm:grid-cols-2">
              <Campo label="Nome / azienda"><input className={campo} disabled={roIntest} value={(v("azienda") as string) || ""} onChange={(e) => set("azienda", e.target.value)} /></Campo>
              <Campo label="Cellulare (WhatsApp)"><input className={campo} disabled={roIntest} inputMode="tel" value={(v("telefono") as string) || ""} onChange={(e) => set("telefono", e.target.value)} /></Campo>
              <Campo label="Email"><input className={campo} disabled={roIntest} type="email" value={(v("email") as string) || ""} onChange={(e) => set("email", e.target.value)} /></Campo>
              <Campo label="Referente"><input className={campo} disabled={roIntest} value={(v("referente") as string) || ""} onChange={(e) => set("referente", e.target.value)} /></Campo>
              <Campo label="Indirizzo di spedizione" className="sm:col-span-2"><input className={campo} disabled={roIntest} value={(v("indirizzo_spedizione") as string) || ""} onChange={(e) => set("indirizzo_spedizione", e.target.value)} /></Campo>
              <Campo label="Note visibili al cliente" className="sm:col-span-2"><input className={campo} disabled={roIntest} value={(v("note") as string) || ""} onChange={(e) => set("note", e.target.value)} /></Campo>
            </div>
            {/* 24/10/2026 (Christian): rif. del cliente, pacco combinato, DDT, EX in una riga; si modificano a richiesta */}
            <RiferimentiScheda s={s} v={v} set={set} ro={ro} operatore={operatore} onApri={onApri} onCambiata={onCambiata} salva={salva} />
          </div>
        </Sezione>
        </Piega>

        <Piega id="apparecchio" nome="Apparecchio e GSX" chiusa={!!chiuse.apparecchio} onApri={() => toggleSez("apparecchio")} riassunto={`${v("prodotto") || "—"} · ${v("modello") || ""} · S/N ${v("seriale") || "—"}`}>
        <Sezione titolo="Apparecchio" icona={<FileText />} sottotitolo={`accettato ${dataOra(s.fasi?.accettazione?.il || s.created_at)}${s.operatore_accettazione ? ` · ${s.operatore_accettazione}` : ""}`}>
          <Apparecchio v={appV} set={(k, val) => set(k as keyof Scheda, val)} ro={ro} roSeriale={roIntest} famiglie={cfg?.famiglie} prodotti={cfg?.prodotti} idScheda={s.id} onApri={onApri}
            operatore={operatore} onSchedaAggiornata={(n) => { setS(n); onCambiata();
              // 23/11/2026 (Christian, 63500): Apple dice «Trova il mio» ATTIVO → si chiede SUBITO se è ostativo per questa riparazione
              if (n.gsx?.trova_verifica?.stato === "attivo" && !["non_necessario", "risolto"].includes(n.trova_il_mio || "") && !["consegnato", "annullata"].includes(n.stato)) setDlg({ k: "trova_ostativo" }); }} onInserisci={inserisciDaGsx}
            onTrova={() => trova("attivo")} trovaAttivo={s.trova_il_mio === "attivo" || s.riparazione_stato === "disabilitare_trova"} />
        </Sezione>
        </Piega>
      </div>

      {/* 12/11/2026 (Christian): INTERVENTO — difetto nei codici Apple, idoneità e copertura, riparazione tipo, chi paga */}
      {v("famiglia") !== "non_apple" && (
        <div ref={refInt} className="scroll-mt-24 sm:scroll-mt-44">
          <Piega id="intervento" nome="Intervento" chiusa={!!chiuse.intervento} onApri={() => toggleSez("intervento")}
            riassunto={`${((v("difetto_apple") as DifettoApple[] | null) || []).map((d) => d.issueDescription || d.issueCode).join(", ") || "difetto Apple da scegliere"}${(v("gsx") as Scheda["gsx"])?.idoneita ? ` · ${(v("gsx") as Scheda["gsx"])!.idoneita!.copertura || "idoneità letta"}` : ""}`}>
            <Intervento seriale={v("seriale")} gsx={v("gsx")} difetto={v("difetto_apple")} copertura={v("copertura")} ro={ro} operatore={operatore}
              onDifetto={(d) => set("difetto_apple", d)} onCopertura={(c) => set("copertura", c)} onIdoneita={verificaIdoneita} idoneitaBusy={busyIdon} onInserisci={inserisciDaGsx} />
          </Piega>
        </div>
      )}

      <Aggiuntivi s={s} ro={ro} busy={!!busy} azione={azione} stampa={stampaAggiuntivo} />

          </div>
          <div hidden={tab !== "preventivo"} className="space-y-3" role="tabpanel" id="pannello-preventivo" aria-labelledby="linguetta-preventivo">
      <div ref={refPrev} className="scroll-mt-24 sm:scroll-mt-44">
        <Piega id="preventivo" nome="Preventivo" chiusa={!!chiuse.preventivo} onApri={() => toggleSez("preventivo")} riassunto={`${bz.righe.length} voci · ${eur(totaleConSpedizione(bz.righe, Number(bz.spedizione_tipo && bz.spedizione_tipo !== "nessuna" ? bz.spedizione_importo : 0) || 0))} · ${s.preventivo_stato || "da fare"}`}>
        {!ro && bz.righe.length > 0 && ["da_preventivare", "preventivo_inviato", "accettato"].includes(st) && (
          <VerificaPreventivo s={s} admin={admin} busy={!!busy}
            onAzione={(az, nota) => azione("verifica-preventivo", { azione: az, nota },
              az === "richiedi" ? "Preventivo mandato in verifica a Christian" : az === "approva" ? "Preventivo approvato" : az === "correggi" ? "Preventivo rimandato al banco" : "Verifica tolta")}
            onInvia={() => apriInvio(s.preventivo_stato && s.preventivo_stato !== "da_fare" ? "aggiornamento" : "preventivo")} />)}
        <Preventivo s={s} attuale={{ modello: String(v("modello") || ""), prodotto: String(v("prodotto") || ""),
          famiglia: String(v("famiglia") || ""), anno: v("anno") == null ? "" : String(v("anno")) }} bz={bz} setBz={setBz} ro={ro || !!d7} spedDefault={cfg?.spedizione_default?.ar ?? 28}
          onInvia={() => apriInvio(s.preventivo_stato && s.preventivo_stato !== "da_fare" ? "aggiornamento" : "preventivo")}
          onNotaInterna={(t) => set("note_interne", ((v("note_interne") as string) ? `${v("note_interne")}\n` : "") + t)}
          onStessoModello={() => setDlg({ k: "stesso" })}
          onConcordato={async () => {
            if (!operatore) { chiediOperatore(); return; }
            if (!("preventivo_righe" in b)) { toast.error("Prima modifica le voci del preventivo (alternativa / upgrade), poi premi di nuovo"); return; }
            const nota = await chiediTesto({ titolo: "Concordato con il cliente", etichetta: "Come e quando l'ha concordato il cliente?", segnaposto: "es. WhatsApp 28/10: disco da 128 GB a € 179", ok: "Salva e accetta" });
            if (nota === null) return;
            const t = nota.toLowerCase();
            const canale = /whats|wa\b/.test(t) ? "whatsapp" : /mail/.test(t) ? "mail" : /online|link/.test(t) ? "online" : /negozio|banco|firmat/.test(t) ? "negozio" : undefined;
            try {
              const n = await assModifica(s.id, { ...b, concordato: { canale, nota: nota.trim() || null }, operatore });
              setS(n); setB({}); onCambiata();
              toast.success("Preventivo modificato e ACCETTATO (concordato col cliente): lavorazione e totale aggiornati");
            } catch (e) { erroreAccettazione(e); }
          }} />
        </Piega>
      </div>

          </div>
          <div hidden={tab !== "lavorazione"} className="space-y-3" role="tabpanel" id="pannello-lavorazione" aria-labelledby="linguetta-lavorazione">
      {/* 15/11/2026 (piano 6.1): riquadro OpenCore — modello confermato/proposto, versioni, ultimo annuncio, a che punto è */}
      {(s.opencore_avviso || s.hw_model_annunciato || s.lavorazione_stato) && <RiquadroOpencore s={s} ro={ro} operatore={operatore} onRicarica={async () => { await ricarica(); onCambiata(); }} />}
      <div ref={refTec} className="scroll-mt-24 sm:scroll-mt-44">
        <Piega id="tecnici" nome="Verifica e riparazione (tecnici)" chiusa={!!chiuse.tecnici} onApri={() => toggleSez("tecnici")} riassunto={`${s.tecnico_verifica ? `verifica ${nomeTecnico(s.tecnico_verifica)}` : "verifica da assegnare"}${s.tecnico_riparazione ? ` · riparazione ${nomeTecnico(s.tecnico_riparazione)}` : ""}`}>
        <PannelloTecnici s={s} tecnici={tecnici} ro={ro} busy={!!busy}
          onAssegnaVerifica={() => setDlg({ k: "assegna_verifica" })} onChiudiVerifica={() => setDlg({ k: "chiudi_verifica" })}
          onRiapriVerifica={() => azione("riapri-verifica", {}, "Verifica riaperta")}
          onAssegnaRiparazione={() => setDlg({ k: "assegna_riparazione" })} onStato={statoRiparazione}
          onNonRiparabile={() => setDlg({ k: "non_riparabile" })}
          onVai={(dove) => vaiA(dove === "preventivo" ? "preventivo" : "lavorazione")} />
        </Piega>
      </div>

      {/* 28/10/2026 (Christian): la sezione RICAMBI c'è in qualunque stato (anche prima dell'accettazione o dopo il pronto) */}
      {(!["consegnato", "annullata"].includes(st) || (s.ricambi_attesi || []).length > 0) && <div ref={refRic} className="scroll-mt-24 sm:scroll-mt-44"><Piega id="ricambi" nome="Ricambi" chiusa={!!chiuse.ricambi} onApri={() => toggleSez("ricambi")} riassunto={`${(s.ricambi_attesi || []).length} ricambi`}><RicambiAttesi key={`ric-${s.id}`} s={s} ro={ro} operatore={operatore}
        onSalvata={async () => { await ricarica(); onCambiata(); }} /></Piega></div>}
      {/* 04/11/2026 (Christian): la lavorazione a tutta larghezza, come il preventivo */}
      <div ref={refLav} className="scroll-mt-24 sm:scroll-mt-44"><Piega id="lavorazione" nome="Lavorazione" chiusa={!!chiuse.lavorazione} onApri={() => toggleSez("lavorazione")} riassunto={(s.lavorazione || "").split("\n")[0] || "—"}><Lavorazione s={s} v={v} set={set} ro={ro} roImporti={!!d7} tecnici={tecnici.map((t) => t.codice)} busy={!!busy}
        onNonFatta={(chiave, non_fatta) => azione("voce-non-fatta", { chiave, non_fatta }, non_fatta ? "Voce segnata NON FATTA: tolta da lavorazione e totale" : "Voce di nuovo da fare: rimessa in lavorazione e totale")}
        onPressoCliente={(a) => azione("presso-cliente", { azione: a }, { riconsegnato: "Segnato: riconsegnato al cliente in attesa del ricambio", annulla: "Riconsegna tolta", richiedi: "Chiesto al cliente di riportarlo", riportato: "Dispositivo riportato: torna in lavorazione" }[a])} /></Piega></div>
        <Sezione titolo="Nota interna" sottotitolo="mai al cliente">
          <textarea className={area} rows={3} disabled={ro} value={(v("note_interne") as string) || ""} onChange={(e) => set("note_interne", e.target.value)} />
        </Sezione>
          </div>
          <div hidden={tab !== "chiusura"} className="space-y-3" role="tabpanel" id="pannello-chiusura" aria-labelledby="linguetta-chiusura">
        <div ref={refDoc} className="scroll-mt-24 sm:scroll-mt-44">
          <Piega id="documenti" nome="Documenti e pagamento" chiusa={!!chiuse.documenti} onApri={() => toggleSez("documenti")} riassunto={`${s.pagamento_modo || "pagamento da definire"}${s.fattura_id ? " · fattura" : s.scontrino_id ? " · scontrino" : ""}`}>
          <Documenti s={s} ro={ro} busy={!!busy} onFatturaEliminata={async () => { await ricarica(); onCambiata(); }}
            onScontrino={async () => { if (sporca && !(await salva(true))) return; router.push(`/cassa?scheda=${s.id}`); }}
            onAcconto={() => setDlg({ k: "acconto", inizio: "incassa" })}
            onRichiediAcconto={() => setDlg({ k: "acconto", inizio: "invia" })}
            onPagamentoAnticipato={async (documento) => {
              if (sporca && !(await salva(true))) return;
              const cosa = documento === "proforma" ? "il PRO FORMA" : "la FATTURA (va allo SdI da incassare)";
              if (!(await conferma({ titolo: "Pagamento anticipato", testo: `Chiedere ORA il pagamento di ${eur(s.saldo)} con ${cosa}? Parte una mail con il documento, IBAN e causale, e un WhatsApp.`, ok: "Chiedi il pagamento" }))) return;
              await azione("pagamento-anticipato", { documento }, `Richiesta di pagamento anticipato di ${eur(s.saldo)} inviata`);
            }}
            onVendi={vendi} onPagato={() => setDlg({ k: "pagato" })} onCorriere={() => setDlg({ k: "corriere" })}
            onImpacchettato={cambiaImpacchettato} />
          </Piega>
        </div>
          </div>
        </div>
          {/* 16/11/2026 (Christian: «a destra Comunicazione con il cliente / Fasi occupa metà schermo ed è inutile»): sotto, tutto ripiegato */}
          <aside className="min-w-0 space-y-2" aria-label="Comunicazioni e registro">
            {!ro && s.stato !== "annullata" && <Apribile titolo="✍️ Scrivi al cliente" conteggio={s.comunicazione_cliente ? 1 : 0}><ComunicazioneCliente key={`com-${s.id}`} s={s} operatore={operatore} invia={(b) => azione("comunicazione", b, "Comunicazione inviata al cliente")}
        togli={async () => { if (!(await conferma({ titolo: "Togliere la comunicazione?", testo: "Non comparirà più nelle prossime mail, WhatsApp e PDF.", ok: "Togli" }))) return;
          try { await assModifica(s.id, { comunicazione_cliente: null, operatore }); await ricarica(); onCambiata(); toast.success("Comunicazione tolta"); } catch (e) { toastErrore(e); } }} /></Apribile>}
            <Apribile titolo="Comunicazioni al cliente" conteggio={(s.comunicazioni || []).length}><Comunicazioni s={s} /></Apribile>
            <Apribile titolo="Fasi e registro" conteggio={(s.eventi || []).length}><Registro s={s} /></Apribile>
          </aside>
      </div>

      {dlg?.k === "chiudi_tutto" && <DialogoChiudiTutto s={s} admin={admin} onClose={() => setDlg(null)} onChiudi={async (b) => !!(await azione("chiudi-tutto", b, "Scheda chiusa: già fatto tutto", (e) => codiceErrore(e) === "chiusura_bloccata" || eServeTitolare(e)))} />}
      {dlg?.k === "salta_preventivo" && <DialogoSaltaPreventivo s={s} admin={admin} onClose={() => setDlg(null)}
        onSalta={async (b) => !!(await azione("salta-passo", { passo: "preventivo", ...b }, "Preventivo saltato: si passa alla riparazione", ["ok_cliente_mancante"]))} />}
      {dlg?.k === "invio" && <DialogoInvio s={s} admin={admin} tipo={dlg.tipo} onClose={() => {
        // 03/11/2026 (Christian, 63299): preventivo partito con «Trova il mio» attivo → si offre l'invio separato delle istruzioni
        setDlg(trovaDopoInvio.current ? { k: "trova_dopo_preventivo" } : null);
        trovaDopoInvio.current = false;
      }} onInvia={async (body) => {
        const nome = dlg.tipo === "ricevuta" ? "ricevuta" : dlg.tipo === "aggiornamento_riparazione" ? "aggiornamento-riparazione" : dlg.tipo === "trova" ? "trova" : dlg.tipo === "disattiva_trova" ? "disattiva-trova" : "preventivo";
        const corpo = dlg.tipo === "preventivo" || dlg.tipo === "aggiornamento" ? { ...body, tipo: dlg.tipo } : dlg.tipo === "trova" ? { ...body, azione: "invia", forza: trovaForza.current } : body;
        const r = await azione(nome, corpo, dlg.tipo === "ricevuta" ? "Ricevuta" : dlg.tipo === "aggiornamento_riparazione" ? "Aggiornamento riparazione" : dlg.tipo === "trova" ? "Istruzioni «Trova il mio» inviate" : dlg.tipo === "disattiva_trova" ? "Chiesto al cliente di disattivare «Trova il mio»" : body.programma_il ? "Preventivo PROGRAMMATO" : "Preventivo inviato", ["preventivo_testi"]);
        if (r && (dlg.tipo === "preventivo" || dlg.tipo === "aggiornamento") && !body.programma_il && s.trova_il_mio === "attivo" && s.gsx?.trova_verifica?.stato === "attivo") trovaDopoInvio.current = true;   // 13/11: solo se lo conferma Apple
        return r ? (r.esito as Esito) : null;
      }} />}
      {dlg?.k === "trova_ostativo" && (
        <Modale bloccato={!!busy} titolo="🔒 «Trova il mio» è ATTIVO (verificato da Apple)" onClose={() => setDlg(null)} piedi={<>
          <Button variant="outline" onClick={() => setDlg(null)}>Decido dopo</Button>
          <Button variant="outline" disabled={!!busy} data-testid="trova-non-ostativo" onClick={async () => {
            if (await azione("trova", { azione: "non_necessario" }, "«Trova il mio» non ostativo: si procede")) setDlg(null);
          }}>No, non è ostativo: si procede</Button>
          <Button variant="destructive" disabled={!!busy} data-testid="trova-ostativo" onClick={async () => {
            if (await azione("trova", { azione: "invia" }, "«Trova il mio» ostativo: comunicazione inviata al cliente (mail + WhatsApp)")) setDlg(null);
          }}>{busy && <Loader2 className="animate-spin" />}Sì, è ostativo: avvisa subito il cliente</Button>
        </>}>
          <div className="space-y-2 text-sm">
            <p>Apple ha verificato adesso che su questo dispositivo <b>«Trova il mio» è attivo</b>{s.gsx?.trova_verifica?.messaggio ? <> («{s.gsx.trova_verifica.messaggio}»)</> : null}.</p>
            <p><b>È ostativo per questa riparazione?</b></p>
            <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
              <li><b className="text-foreground">Sì</b>: riparazioni che passano da Apple (sostituzione integrale, programma batteria, garanzia, ricambi ufficiali GSX). Parte subito al cliente, per mail e WhatsApp, la comunicazione con le istruzioni per disattivarlo, e la riparazione resta bloccata finché non lo fa.</li>
              <li><b className="text-foreground">No</b>: riparazioni fatte da noi senza Apple. La scheda prosegue e il cliente non riceve nulla.</li>
            </ul>
          </div>
        </Modale>
      )}
      {dlg?.k === "trova_dopo_preventivo" && (
        <Modale bloccato={!!busy} titolo="«Trova il mio» è attivo" onClose={() => setDlg(null)} piedi={<>
          <Button variant="outline" onClick={() => setDlg(null)}>Non ora</Button>
          <Button disabled={!!busy} onClick={async () => {
            if (await azione("trova", { azione: "invia" }, "Istruzioni «Trova il mio» inviate")) setDlg(null);   // qui Apple l'ha già verificato attivo
          }}>{busy && <Loader2 className="animate-spin" />}Invia le istruzioni al cliente</Button>
        </>}>
          <p className="text-sm">Il preventivo è partito. Su questa scheda hai segnato «Trova il mio» attivo: inviare anche al cliente, con un messaggio a parte (mail e WhatsApp), le istruzioni per disabilitarlo?</p>
        </Modale>
      )}
      {dlg?.k === "esito" && <DialogoEsito s={s} admin={admin} righe={bz.righe} onClose={() => setDlg(null)}
        onEsito={async (body) => !!(await azione("esito-preventivo", body, body.esito === "accettato" ? "ACCETTATO: in riparazione, lavorazione precompilata" : "Preventivo RIFIUTATO", ["ok_cliente_mancante", "accettazione_da_esito"]))} />}
      {dlg?.k === "stato_riparazione" && <DialogoStatoRiparazione stato={dlg.stato} totale={s.totale_lavorazione as number | null | undefined}
        serveRicambio={!(s.ricambi_attesi || []).some((r) => r.stato !== "arrivato")} onClose={() => setDlg(null)}
        notaClienteIniziale={s.nota_cliente_esito || ""} lavorazioneIniziale={String(v("lavorazione") || "")}
        onConferma={(nota, importo, notaCliente, lav) => salvaStatoRiparazione(dlg.stato, nota, importo, notaCliente, lav)} />}
      {dlg?.k === "pronto" && <DialogoPronto paypalFee={cfg?.paypal_fee} s={s} lavorazione={String(v("lavorazione") || "")} totale={(v("totale_lavorazione") as number | null) ?? null} onClose={() => setDlg(null)}
        onInvia={async (body) => { const r = await azione("pronto", body, body.programma_il ? "PRONTO programmato" : "PRONTO"); return r ? (r.esito as Esito) : null; }} />}
      {dlg?.k === "cambia_stato" && <DialogoCambiaStato s={s} onClose={() => setDlg(null)} onConferma={async (b) => !!(await azione("riapri", b, "Stato della scheda cambiato"))} />}
      {dlg?.k === "acconto" && <DialogoAcconto s={s} operatore={operatore} inizio={dlg.inizio} onClose={() => setDlg(null)}
        onRichiedi={async (body) => !!(await azione("richiesta-acconto", body, `Richiesta di acconto di ${eur(body.importo)} inviata`))}
        onScontrino={async (imp) => { if (sporca && !(await salva(true))) return; router.push(`/cassa?${new URLSearchParams({ scheda: s.id, acconto: imp.toFixed(2) })}`); }}
        onIncassato={async () => { setDlg(null); await ricarica(); onCambiata(); }} />}
      {/* 29/11/2026 (blocco 5 A2): contanti/POS → 409 «pagamento_dalla_cassa» gestito dal dialogo (pulsante «Vai alla cassa») */}
      {dlg?.k === "pagato" && <DialogoPagato s={s} admin={admin} onClose={() => setDlg(null)}
        onCassa={async () => { if (sporca && !(await salva(true))) return; router.push(`/cassa?scheda=${s.id}`); }}
        onPagato={async (body, h) => {
        const ok = !!(await azione("pagamento", body, "Pagamento registrato", ["pagamento_dalla_cassa"], h));
        if (ok) schedaPagata(s.id);   // 18/11/2026 (Christian, 63320/63200): il pop-up globale si ricarica subito (forzato)
        return ok;
      }} />}
      {/* 15/11/2026 (piano 2.4): INCASSA E CONSEGNA in un flusso — con un saldo aperto si consegna solo con la spunta «senza incasso» */}
      {dlg?.k === "consegna" && <DialogoConsegna s={s} admin={admin} onClose={() => setDlg(null)}
        onScontrino={async () => { if (sporca && !(await salva(true))) return; router.push(`/cassa?scheda=${s.id}`); }}
        onFattura={() => { setDlg(null); vendi("fattura"); }}
        onPagato={() => setDlg({ k: "pagato" })}
        onConsegna={async (modo, senzaIncasso, motivo) => {
          const daPagare = ["ritiro", "spedizione", "corriere_cliente"].includes(modo) && !s.pagata && s.saldo > 0 && !pagaFineMese(s);
          if (daPagare && !senzaIncasso) { toast.error(`Risulta ancora da pagare ${eur(s.saldo)}: incassa oppure spunta «Consegno senza incasso»`); return false; }
          // 15/11/2026 (piano 5.3): la consegna senza pagamento («forza») la conferma solo il titolare, con il motivo nel registro
          return !!(await azione("consegna", { modo, accessori_confermati: true, ...(motivo ? { forza: true, forza_motivo: motivo } : {}) }, "Consegnata: scheda chiusa", eServeTitolare));
        }} />}
      {dlg?.k === "richiesta" && <DialogoRichiesta sigla={s.sigla} onClose={() => setDlg(null)}
        onSalva={async (b) => !!(await azione("richiesta-cliente", b, "Richiesta del cliente registrata: arriva al tecnico"))} />}
      {dlg?.k === "corriere" && <DialogoCorriere s={s} operatore={operatore} onClose={() => setDlg(null)}
        onFatta={() => { setDlg(null); ricarica(); onCambiata(); }}
        onCorriereCliente={async () => {
          try { const n = await assModifica(s.id, { consegna_corriere: "cliente", consegna_modo: "spedizione", operatore }); setS(n); toast.success("Annotato: ritira il corriere del cliente"); setDlg(null); }
          catch (e) { toastErrore(e); }
        }} />}
      {dlg?.k === "assegna_verifica" && <DialogoAssegna titolo={`Assegna in verifica — scheda ${s.sigla}`} tecnici={tecnici} attuale={s.tecnico_verifica}
        testo="Chi fa la verifica (test in ingresso / diagnosi)? Il tecnico poi scrive la verifica e la chiude." onClose={() => setDlg(null)}
        onAssegna={async (t, m) => !!(await azione("assegna-verifica", { tecnico: t, messaggio: m }, `Verifica assegnata a ${t}${m ? " con messaggio" : ""}`))} />}
      {/* 16/12/2026 (Christian, 63739): non riparabile alla verifica → poi «Manda il pronto negativo» (prossimo passo) */}
      {dlg?.k === "non_riparabile" && <DialogoNonRiparabile s={s} tecnici={tecnici} onClose={() => setDlg(null)}
        onConferma={async (body) => !!(await azione("non-riparabile-verifica", body, body.smontato
          ? `Non riparabile alla verifica: da richiudere (${body.tecnico || "tecnico"}), poi manda il PRONTO negativo`
          : "Non riparabile alla verifica: ora manda il PRONTO negativo (€ 0)"))} />}
      {dlg?.k === "chiudi_verifica" && <DialogoChiudiVerifica s={s} tecnici={tecnici} onClose={() => setDlg(null)}
        onChiudi={async (body) => !!(await azione("chiudi-verifica", body, "Verifica chiusa: da preventivare"))} />}
      {dlg?.k === "assegna_riparazione" && <DialogoAssegna titolo={`Assegna in riparazione — scheda ${s.sigla}`} tecnici={tecnici} attuale={s.tecnico_riparazione}
        testo="Chi fa la riparazione? Poi si aggiorna lo stato: attesa ricambi, aggiornamento al cliente, serve più tempo, «Trova il mio dispositivo», finita."
        onClose={() => setDlg(null)} onAssegna={async (t, m) => !!(await azione("assegna-riparazione", { tecnico: t, messaggio: m }, `Riparazione assegnata a ${t}${m ? " con messaggio" : ""}`))} />}
      {dlg?.k === "assegna_rimontaggio" && <DialogoAssegna titolo={`Rifiutato da richiudere — scheda ${s.sigla}`} tecnici={tecnici} attuale={s.tecnico_riparazione}
        testo="Il preventivo è rifiutato: chi richiude il dispositivo? Quando l'ha richiuso il tecnico segna «Richiuso» e solo allora si invia il PRONTO negativo. Se non è stato smontato, chiudi questa finestra e premi «Non smontato: non richiudere»."
        onClose={() => setDlg(null)} onAssegna={async (t, m) => !!(await azione("rimontaggio", { azione: "serve", tecnico: t, messaggio: m }, `Da richiudere: assegnato a ${t} (avvisato nel gruppo)`))} />}
      {dlg?.k === "stesso" && <DialogoStessoModello s={s} ro={ro} onClose={() => setDlg(null)} onApri={onApri}
        onCopia={(r) => { setBz((x) => ({ ...x, righe: r })); setDlg(null); toast.success("Preventivo copiato: controlla i prezzi e salva"); }} />}
      {dlg?.k === "cliente" && <SchedaClienteModal id={s.anagrafica_id}
        iniziale={s.anagrafica_id ? undefined : { denominazione: s.azienda || s.nominativo || "", cellulare: s.telefono, email: s.email, referente: s.referente }}
        onClose={() => setDlg(null)} onApriScheda={(x) => { setDlg(null); onApri(x); }}
        onSalvato={async (a) => {
          setDlg(null);
          if (!s.anagrafica_id && !ro) { try { setS(await assModifica(s.id, { anagrafica_id: a.id, operatore })); } catch (e) { toastErrore(e); } }
          await ricarica(); onCambiata();
        }} />}
    </div>
  );
}

function MenuPdf({ id, prima }: { id: string; prima: () => Promise<boolean> }) {
  const [doc, setDoc] = useState<DocPdf>("auto");
  // la finestra si apre subito (niente blocco dei popup) e carica il PDF dopo il salvataggio della bozza
  async function apri(scarica: boolean) {
    const w = scarica ? null : window.open("about:blank", "_blank");
    if (!(await prima())) { w?.close(); return; }
    if (w) w.location.href = assDocUrl(id, doc); else window.location.href = assDocUrl(id, doc, true);
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md border p-0.5">
      <select className="h-7 rounded bg-transparent px-1 text-xs" value={doc} onChange={(e) => setDoc(e.target.value as DocPdf)} aria-label="Documento PDF">
        <option value="auto">PDF secondo lo stato</option>
        {DOCUMENTI_PDF.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      <button type="button" className="inline-flex h-7 items-center gap-1 rounded px-2 text-xs hover:bg-muted" onClick={() => apri(false)}><FileText className="size-3.5" />Apri</button>
      <button type="button" className="inline-flex h-7 items-center gap-1 rounded px-2 text-xs hover:bg-muted" onClick={() => apri(true)}><Download className="size-3.5" />Scarica</button>
    </span>
  );
}

/** 12/11/2026 (Christian): sezione chiudibile — chiusa = una riga con il riassunto e «apri»; aperta = il contenuto com'è. */
function Piega({ id, nome, chiusa, onApri, riassunto, children }: { id: string; nome: string; chiusa: boolean; onApri: () => void; riassunto?: string; children: React.ReactNode }) {
  // 15/11/2026 (piano 2.7): aperta, si richiude dalla freccia sul suo titolo (i pulsanti in alto ora PORTANO alla sezione)
  if (!chiusa) return (
    <div id={`sez-${id}`} className="min-w-0 scroll-mt-24 sm:scroll-mt-44">
      <button type="button" onClick={onApri} className="mb-1 flex min-h-8 items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground max-sm:min-h-10" aria-expanded>
        <ChevronDown className="size-3.5" />{nome} · chiudi</button>
      {children}
    </div>);
  return (
    <button id={`sez-${id}`} type="button" onClick={onApri} className="flex w-full min-w-0 items-center gap-2 rounded-xl border bg-card px-4 py-2.5 text-left text-sm shadow-sm hover:bg-muted/50">
      <ChevronRight className="size-4 shrink-0" /><span className="font-semibold">{nome}</span>
      {riassunto && <span className="min-w-0 truncate text-xs text-muted-foreground">{riassunto}</span>}
      <span className="ml-auto shrink-0 text-xs text-muted-foreground">apri</span>
    </button>
  );
}

function Apribile({ titolo, conteggio, children }: { titolo: string; conteggio: number; children: React.ReactNode }) {
  const [aperto, setAperto] = useState(false);
  return aperto ? (
    <div className="space-y-1">
      <button type="button" className="text-xs text-muted-foreground underline" onClick={() => setAperto(false)}>Chiudi «{titolo}»</button>
      {children}
    </div>
  ) : (
    <button type="button" onClick={() => setAperto(true)} className="flex w-full items-center gap-2 rounded-xl border bg-card px-4 py-3 text-left text-sm font-semibold shadow-sm hover:bg-muted/50">
      <ChevronRight className="size-4" />{titolo}<span className="font-normal text-muted-foreground">({conteggio})</span><span className="ml-auto text-xs font-normal text-muted-foreground">apri</span>
    </button>
  );
}

/** Riferimento del cliente, spedizione combinata, DDT, schede precedenti: riepilogo + modifica + «crea schede nello stesso pacco». */
function RiferimentiScheda({ s, v, set, ro, operatore, onApri, onCambiata, salva }: {
  s: Scheda; v: (k: keyof Scheda) => unknown; set: (k: keyof Scheda, val: unknown) => void; ro: boolean; operatore: string;
  onApri: (id: string) => void; onCambiata: () => void; salva: (silenziosa?: boolean) => Promise<boolean>;
}) {
  const [modifica, setModifica] = useState(false);
  // 01/11/2026: «altra nel pacco» una volta sola anche col doppio clic (blocco sincrono + chiave di idempotenza del pacco)
  const pacInvio = useRef(false);
  const comb = (v("spedizione_combinata") as string) || "";
  const voci = [["Rif. cliente", v("rif_cliente")], ["DDT", v("ddt_cliente")], ["Schede precedenti", v("schede_precedenti")]].filter(([, x]) => x) as [string, string][];
  async function creaCodice() {
    const nome = String(v("azienda") || v("nominativo") || "X").toUpperCase().replace(/[^A-Z]/g, "");
    const codice = `${nome.slice(0, 2) || "SC"}${s.sigla}`;
    set("spedizione_combinata", codice);
    try { await navigator.clipboard.writeText(codice); } catch { /* copia non disponibile */ }
    toast.success(`Spedizione combinata ${codice} (copiata): salva la scheda`);
  }
  async function altraNelPacco() {
    if (!operatore) { chiediOperatore(); return; }
    if (!comb) { toast.error("Prima crea il codice della spedizione combinata"); return; }
    // 26/10/2026 (Christian, 63228): quanti ALTRI dispositivi sono nel pacco → altrettante schede VUOTE (numeri progressivi),
    // stesso cliente e stesso pacco; modello, seriale e difetto si compilano dopo (la ricevuta si manda a scheda compilata)
    const x = await chiediTesto({ titolo: `Altre schede nel pacco ${comb}`, etichetta: "Quanti ALTRI dispositivi ci sono nel pacco (oltre a questo)?", iniziale: "1", righe: 1, ok: "Crea le schede" });
    if (x === null) return;
    const quante = Number(x.trim());
    if (!Number.isInteger(quante) || quante < 1 || quante > 20) { toast.error("Scrivi un numero da 1 a 20"); return; }
    if (pacInvio.current) return;
    pacInvio.current = true;
    try {
      if (!(await salva(true))) return;
      const r = await assAzione(s.id, "duplica", { operatore, combinata: true, quante, chiave_idempotenza: nuovaChiave() });
      const sigle = ((r.schede as { sigla: string }[]) || []).map((y) => y.sigla).join(", ");
      toast.success(`${quante === 1 ? "Creata la scheda" : `Create ${quante} schede`} ${sigle} nel pacco ${comb}: compila prodotto, seriale e difetto, poi manda la ricevuta`, { duration: 9000 });
      onCambiata(); onApri(r.id);
    } catch (e) { toastErrore(e); } finally { pacInvio.current = false; }
  }
  const pacco = s.collegamenti?.combinata || [];
  return (
    <div className="space-y-2 rounded-lg border p-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {comb ? <span className="inline-flex items-center gap-1 rounded-md bg-indigo-100 px-2 py-0.5 font-mono text-xs font-semibold text-indigo-900 dark:bg-indigo-900/40 dark:text-indigo-100">📦 {comb}
          <button type="button" title="Copia il codice" onClick={() => navigator.clipboard?.writeText(comb).then(() => toast.success("Codice copiato"))}><Copy className="size-3" /></button></span>
          : <span className="text-xs text-muted-foreground">Nessuna spedizione combinata</span>}
        {voci.map(([k, x]) => <span key={k} className="text-xs"><span className="text-muted-foreground">{k}:</span> <b>{x}</b></span>)}
        <span className="ml-auto flex gap-1">
          {!ro && !comb && <Button size="xs" variant="outline" onClick={creaCodice} title="Più dispositivi nello stesso pacco: crea il codice (iniziali + numero di questa scheda)">📦 Spedizione combinata</Button>}
          {!ro && comb && <Button size="xs" variant="outline" onClick={altraNelPacco}><Plus />Altre schede nello stesso pacco…</Button>}
          {!ro && <Button size="xs" variant="ghost" onClick={() => setModifica((x) => !x)}>{modifica ? "Chiudi" : "Modifica"}</Button>}
        </span>
      </div>
      {pacco.length > 0 && (
        <div className="text-xs"><span className="text-muted-foreground">Nello stesso pacco{s.arrivo_modo === "pony" ? " (pony)" : s.arrivo_modo === "corriere_cliente" ? " (corriere del cliente)" : ""}: </span>
          {pacco.map((c) => <button key={c.id} type="button" className="mr-2 text-blue-700 underline" onClick={() => onApri(c.id)}>{c.sigla}{c.rif_cliente ? ` (${c.rif_cliente})` : ""} · {String(c.stato || "").replace(/_/g, " ")}{c.impacchettato ? " 📦" : ""}</button>)}</div>
      )}
      {modifica && (
        <div className="grid gap-2 sm:grid-cols-2">
          <Campo label="Riferimento del cliente (rif.)"><input className={campo} disabled={ro} placeholder="es. M2479" value={(v("rif_cliente") as string) || ""} onChange={(e) => set("rif_cliente", e.target.value)} /></Campo>
          <Campo label="Spedizione combinata (stesso pacco)"><input className={campo} disabled={ro} placeholder="es. TA63110" value={comb} onChange={(e) => set("spedizione_combinata", e.target.value.toUpperCase())} /></Campo>
          <Campo label="DDT del cliente"><input className={campo} disabled={ro} value={(v("ddt_cliente") as string) || ""} onChange={(e) => set("ddt_cliente", e.target.value)} /></Campo>
          <Campo label="Schede precedenti (EX)"><input className={campo} disabled={ro} value={(v("schede_precedenti") as string) || ""} onChange={(e) => set("schede_precedenti", e.target.value)} /></Campo>
        </div>
      )}
    </div>
  );
}


/** 26/10/2026 (Christian): dopo la consegna (ritirato o spedito) si sceglie se chiedere la recensione su Google
 *  (mail + WhatsApp, come per le Tarature). Solo per le consegne degli ultimi 30 giorni, una volta per scheda. */
// 05/12/2026 (revisione Apple): pulsanti spenti durante l'invio — col doppio clic partivano 2 mail e 2 WhatsApp di recensione
function BannerRecensione({ s, ro, busy, onScelta }: { s: Scheda; ro: boolean; busy: boolean; onScelta: (a: "invia" | "no") => void }) {
  // 28/10/2026 (Christian, 63250): il pulsante compare su OGNI scheda chiusa (anche in sola lettura, anche vecchia):
  // se il cliente è soddisfatto si chiede la recensione. Prima spariva sulle schede chiuse (sola lettura) e dopo 30 giorni
  void ro;
  if (s.stato !== "consegnato") return null;
  if (s.recensione_stato === "inviata") return <div className="rounded-lg border px-3 py-1.5 text-xs text-muted-foreground">⭐ Recensione su Google chiesta{s.recensione_il ? ` il ${dataOra(s.recensione_il)}` : ""}</div>;
  if (s.recensione_stato === "non_inviare") return (
    <div className="flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs text-muted-foreground">⭐ Recensione: si era scelto di non chiederla
      <Button size="xs" variant="outline" className="ml-auto" disabled={busy} onClick={() => onScelta("invia")}>⭐ Chiedila adesso</Button></div>);
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border-2 border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
      <span className="font-semibold">⭐ {s.ritirato === "SPEDITO" ? "Spedito" : s.ritirato === "RITIRATO" ? "Ritirato" : "Consegnato"}: il cliente è soddisfatto? Chiediamo una recensione su Google</span>
      <span className="text-xs">mail{s.email ? ` a ${s.email}` : " (manca)"} + WhatsApp{s.telefono ? ` a ${s.telefono}` : " (manca)"}</span>
      <span className="ml-auto flex gap-1">
        <Button size="sm" disabled={busy} onClick={() => onScelta("invia")}>⭐ Richiedi la recensione</Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => onScelta("no")}>No</Button>
      </span>
    </div>
  );
}


/** 13/11/2026: riparazione già finita (o scheda pronta) con «Trova il mio» ancora attivo → solo avviso, non blocco */
function trovaDopoFinita(s: Scheda): boolean {
  const trovaAttivo = s.trova_il_mio === "attivo" || s.riparazione_stato === "disabilitare_trova";
  return trovaAttivo && (s.riparazione_stato === "finita" || s.stato === "pronto");
}

/** 26/10/2026 (Christian): in cima alla scheda, in chiaro: «Trova il mio» attivo (riparazione bloccata) e come è arrivato /
 *  come torna il dispositivo (corriere del cliente, nostro corriere, pony: NON si ritira a mano in negozio). */
function BannerScheda({ s, ro, onTrova, onIstruzioni, onPreventivo }: { s: Scheda; ro: boolean; onTrova: (a: "attivo" | "risolto" | "non_necessario") => void; onIstruzioni: () => void; onPreventivo: () => void }) {
  const chiusa = ["consegnato", "annullata"].includes(s.stato);
  const trovaAttivo = s.trova_il_mio === "attivo" || s.riparazione_stato === "disabilitare_trova";
  const bloccata = trovaAttivo && s.preventivo_stato === "accettato";   // prima si accetta il preventivo (63144)
  const finita = trovaDopoFinita(s);
  const arrivo = s.arrivo_modo || "";
  const sped = s.consegna_modo === "spedizione" || ["corriere_cliente", "pony", "corriere_nostro", "ritiro_nostro"].includes(arrivo);
  const delCliente = arrivo === "corriere_cliente" || (s.consegna_modo === "spedizione" && s.consegna_corriere === "cliente");
  const pony = arrivo === "pony";
  // 26/10/2026 (Christian, 63214): il nostro ritiro UPS/DHL collegato alla scheda dice da solo come è arrivato il dispositivo
  const ritiro = (s.spedizioni || []).find((x) => x.direction === "ritiro" && x.status !== "annullata" && !x.test_mode);
  return (
    <>
      {/* 13/11/2026 (revisione, 63395): riparazione finita → avviso informativo coerente, non «RIPARAZIONE BLOCCATA» */}
      {trovaAttivo && !chiusa && finita && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border-2 border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100" data-testid="trova-dopo-finita">
          <b>ℹ️ Riparazione finita · «Trova il mio» ancora attivo:</b>
          <span>il ripristino del software lo fa il cliente, oppure lo facciamo noi se lo disattiva.</span>
          {!ro && <span className="flex flex-wrap gap-1 sm:ml-auto">
            <Button size="xs" variant="outline" onClick={onIstruzioni}>Invia istruzioni (mail + WhatsApp)</Button>
            <Button size="xs" variant="outline" onClick={() => onTrova("risolto")}>Il cliente l&apos;ha fatto</Button>
          </span>}
        </div>
      )}
      {trovaAttivo && !chiusa && !finita && (
        <div className={`flex flex-wrap items-center gap-2 rounded-xl border-2 px-3 py-2 text-sm ${bloccata
          ? "border-red-400 bg-red-50 text-red-950 dark:bg-red-950/30 dark:text-red-100" : "border-amber-300 bg-amber-50 text-amber-950 dark:bg-amber-950/30 dark:text-amber-100"}`}>
          <b>{bloccata ? "🔒 «TROVA IL MIO» ATTIVO — RIPARAZIONE BLOCCATA." : "🔒 «TROVA IL MIO» ATTIVO — è ostativo per questa riparazione?"}</b>
          <span>Il cliente deve abilitare la riparazione (Dov&apos;è → Riparazione o permuta) oppure rimuovere il dispositivo dall&apos;account.</span>
          {!ro && <span className="flex flex-wrap gap-1 sm:ml-auto">
            {!bloccata && <Button size="xs" variant="outline" onClick={onPreventivo} title="Scrive l'avviso nelle note del preventivo (va nel PDF)">Inserisci nel preventivo</Button>}
            <Button size="xs" variant="destructive" onClick={onIstruzioni} title="Ostativo: parte al cliente la comunicazione con le istruzioni per disattivarlo">Sì, ostativo: avvisa il cliente (mail + WhatsApp)</Button>
            <Button size="xs" variant="outline" onClick={() => onTrova("non_necessario")} title="Riparazione che non passa da Apple: si sblocca senza far disattivare «Trova il mio»">No, non ostativo: sblocca</Button>
            <Button size="xs" variant="outline" onClick={() => onTrova("risolto")}>Il cliente l&apos;ha fatto: si procede</Button>
          </span>}
        </div>
      )}
      {!trovaAttivo && !chiusa && !ro && (
        <div className="-my-1 text-right"><button type="button" className="text-[11px] text-muted-foreground underline" onClick={() => onTrova("attivo")}>
          {s.trova_il_mio === "non_necessario" ? "ℹ️ «Trova il mio» attivo ma non necessario per questa riparazione · 🔒 Blocca di nuovo" : <>🔒 Segna «Trova il mio» attivo{s.trova_il_mio === "risolto" ? " (era stato risolto)" : ""}</>}</button></div>
      )}
      {ritiro && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-sm text-sky-950 dark:bg-sky-950/20 dark:text-sky-100">
          <b>🚚 ARRIVATO CON IL NOSTRO RITIRO {ritiro.carrier || "UPS"}</b>
          <span className="font-mono">{ritiro.tracking}</span>
          {ritiro.pickup_date && <span className="text-xs text-muted-foreground">ritiro del {new Date(`${String(ritiro.pickup_date).slice(0, 10)}T12:00:00`).toLocaleDateString("it-IT")}</span>}
        </div>
      )}
      {(sped || ritiro) && !chiusa && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border-2 border-sky-400 bg-sky-50 px-3 py-2 text-sm text-sky-950 dark:bg-sky-950/30 dark:text-sky-100">
          <b>{pony ? "🛵 ARRIVATO CON PONY / CORRIERE DEL CLIENTE" : delCliente ? "📦 SPEDITO DAL CLIENTE (suo corriere)" : "🚚 SPEDIZIONE ORGANIZZATA DA NOI"}</b>
          <span>— <b>non si ritira a mano in negozio</b>: {pony || delCliente
            ? "torna con la spedizione organizzata dal cliente (aspettiamo la sua etichetta o il suo pony). Se il cliente ci chiede il ritorno, si crea la spedizione di ritorno qui sotto."
            : "torna con il nostro corriere (spedizione di ritorno dalla sezione spedizioni)."}</span>
        </div>
      )}
    </>
  );
}


/** 26/10/2026 (Christian, 63217): nota grande «da ricordare» — cosa va fatto (es. mettere nel pacco la scatola della Pencil). */
/** 26/10/2026 (Christian, 63201): COMUNICAZIONE CON IL CLIENTE — testo libero (es. «ci serve l'alimentatore originale»)
 *  per mail e WhatsApp, in qualsiasi stato della scheda, senza cambiare lo stato e senza rimandare la scheda. */
function ComunicazioneCliente({ s, operatore, invia, togli }: { s: Scheda; operatore: string; invia: (b: Record<string, unknown>) => Promise<unknown>; togli: () => void }) {
  const [testo, setTesto] = useState("");
  // 17/11/2026 (Christian): cliente straniero → testo in inglese facoltativo (vuoto = traduzione automatica)
  const [testoEn, setTestoEn] = useState("");
  const [ricorda, setRicorda] = useState(true);
  // 26/10/2026 (Christian): insieme al testo si può mandare anche la scheda (preventivo, pronto, consuntivo…)
  const [documento, setDocumento] = useState("auto");
  const DOC: [string, string][] = [["auto", "la scheda dello stato attuale"],
    ["", "solo il testo, senza scheda"], ["ricevuta", "ricevuta d'ingresso"], ["preventivo", "preventivo"], ["pronto", "pronto per il ritiro"], ["consuntivo", "consuntivo con bonifico"]];
  const [mail, setMail] = useState(!!s.email);
  const [wa, setWa] = useState(!!s.telefono && !s.cliente_no_whatsapp);
  const [busy, setBusy] = useState(false);
  const [inviata, setInviata] = useState<string | null>(null);
  async function manda() {
    if (!operatore) { chiediOperatore(); return; }
    if (testo.trim().length < 3) { toast.error("Scrivi la comunicazione"); return; }
    const allegato = DOC.find(([k]) => k === documento)?.[1] || "";
    if (!(await conferma({ titolo: "Inviare al cliente?", testo: `${mail ? "Per mail" : ""}${mail && wa ? " e " : ""}${wa ? "su WhatsApp" : ""}:\n\n«${testo.trim()}»\n\n${s.lingua_doppia_effettiva ? (testoEn.trim() ? `\n\nIn inglese: «${testoEn.trim()}»` : "\n\nIn inglese: traduzione automatica") : ""}\n\n${documento ? `Insieme a: ${allegato}` : "Solo il testo, senza scheda"}`, ok: "Invia al cliente" }))) return;
    setBusy(true);
    try { if (await invia({ testo: testo.trim(), ...(s.lingua_doppia_effettiva && testoEn.trim() ? { testo_en: testoEn.trim() } : {}), invia_mail: mail, invia_wa: wa, ricorda, documento: documento || null })) { setInviata(testo.trim()); setTesto(""); setTestoEn(""); } } finally { setBusy(false); }
  }
  return (
    <div className="space-y-1.5 rounded-xl border-2 border-blue-200 bg-blue-50/60 p-2.5 dark:border-blue-900 dark:bg-blue-950/20">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold text-blue-950 dark:text-blue-100">💬 Comunicazione con il cliente</span>
        <span className="text-xs text-muted-foreground">arriva per mail e WhatsApp con il numero della scheda, in qualsiasi stato (non cambia lo stato)</span>
      </div>
      {s.comunicazione_cliente && (
        <div className="flex flex-wrap items-start gap-2 rounded-lg border border-blue-300 bg-white px-2.5 py-1.5 text-sm dark:bg-blue-950/40">
          <span className="font-semibold">📌 In evidenza in ogni mail, WhatsApp e PDF:</span><span className="flex-1 whitespace-pre-line">{s.comunicazione_cliente}</span>
          <Button size="xs" variant="ghost" className="text-red-700" onClick={togli}>Togli</Button>
        </div>
      )}
      <textarea className={`${campo} min-h-[64px]`} placeholder="Es. Per procedere occorre che ci consegni l'alimentatore originale." value={testo} onChange={(e) => setTesto(e.target.value)} />
      {s.lingua_doppia_effettiva && (
        <textarea className={`${campo} min-h-[52px]`} data-testid="comunicazione-testo-en"
          placeholder="🇬🇧 Testo in inglese (facoltativo): se resta vuoto si traduce in automatico" value={testoEn} onChange={(e) => setTestoEn(e.target.value)} />)}
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={mail} disabled={!s.email} onChange={(e) => setMail(e.target.checked)} />mail{s.email ? ` (${s.email})` : " — manca"}</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={wa} disabled={!s.telefono} onChange={(e) => setWa(e.target.checked)} />WhatsApp{s.telefono ? ` (${s.telefono})` : " — manca"}</label>
        <label className="flex items-center gap-1.5">insieme a
          <select className={`${campo} h-8 w-auto py-0`} value={documento} onChange={(e) => setDocumento(e.target.value)}>
            {DOC.map(([k, l]) => <option key={k || "nessuno"} value={k}>{l}</option>)}</select></label>
        <label className="flex items-center gap-1.5" title="Resta sulla scheda: compare in evidenza in tutte le prossime mail, WhatsApp e PDF (preventivo, pronto, consuntivo…)"><input type="checkbox" checked={ricorda} onChange={(e) => setRicorda(e.target.checked)} />resta in tutti i documenti</label>
        <Button size="sm" className="ml-auto" disabled={busy || testo.trim().length < 3 || !(mail || wa)} onClick={manda}>{busy ? <Loader2 className="animate-spin" /> : <Send />}Invia al cliente</Button>
      </div>
      {inviata && <div className="text-xs text-emerald-800">✔ Inviata: «{inviata}» (è anche nel registro della scheda)</div>}
    </div>
  );
}


/** 26/10/2026 (Christian): RICAMBI IN ATTESA, chiari: cosa, link del prodotto ordinato, ordine/fornitore, arrivo previsto.
 *  Salvando, con il preventivo accettato la riparazione va da sola in «attesa ricambi» (o «ricambio arrivato» quando sono tutti arrivati). */
function RicambiAttesi({ s, ro, operatore, onSalvata }: { s: Scheda; ro: boolean; operatore: string; onSalvata: () => Promise<void> }) {
  const vuoto: RicambioAtteso = { cosa: "", link: "", ordine: "", fornitore: "", arrivo_previsto: "", stato: "da_ordinare" };
  // 28/10/2026 (Christian): da chi si ordina — Bagnetti (ordine di Christian), Amazon / eBay / AliExpress (col link)
  const FORNITORI = ["Bagnetti", "Amazon", "eBay", "AliExpress", "Altro"];
  const [righe, setRighe] = useState<RicambioAtteso[]>(() => (s.ricambi_attesi || []).map((r) => ({ ...r })));
  const [busy, setBusy] = useState(false);
  const cambiate = JSON.stringify(righe) !== JSON.stringify(s.ricambi_attesi || []);
  const setR = (i: number, k: keyof RicambioAtteso, v: string) => setRighe((x) => x.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  async function salva() {
    if (!operatore) { chiediOperatore(); return; }
    setBusy(true);
    try {
      await assModifica(s.id, { ricambi_attesi: righe.filter((r) => (r.cosa || "").trim() || (r.link || "").trim()), operatore });
      toast.success("Ricambi salvati"); await onSalvata();
    } catch (e) { toastErrore(e); } finally { setBusy(false); }
  }
  const mancano = righe.filter((r) => r.stato !== "arrivato").length;
  return (
    <div className="space-y-1.5 rounded-xl border-2 border-amber-200 bg-amber-50/50 p-2.5 dark:border-amber-900 dark:bg-amber-950/20">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold text-amber-950 dark:text-amber-100">📦 Ricambi</span>
        <span className="text-xs text-muted-foreground">{righe.length ? `${mancano} da arrivare su ${righe.length}` : "nessun ricambio segnato"} · una riga per ricambio: cosa, da chi (Bagnetti / Amazon / eBay…) e il link, salva, poi «🛒 Ordina»</span>
        {!ro && <Button size="xs" variant="outline" className="ml-auto" onClick={() => setRighe((x) => [...x, { ...vuoto }])}><Plus />Aggiungi ricambio</Button>}
      </div>
      {righe.map((r, i) => (
        <div key={i} className={`grid gap-1.5 rounded-lg border bg-background p-2 sm:grid-cols-6 ${r.stato === "arrivato" ? "opacity-60" : ""}`}>
          <input className={`${campo} font-semibold sm:col-span-2`} disabled={ro} placeholder="Cosa (es. Tastiera Lenovo V15 G2)" value={r.cosa || ""} onChange={(e) => setR(i, "cosa", e.target.value)} />
          <select className={campo} disabled={ro} value={FORNITORI.find((f) => (r.fornitore || "").toLowerCase().startsWith(f.toLowerCase())) || (r.fornitore ? "Altro" : "")}
            onChange={(e) => setR(i, "fornitore", e.target.value)} aria-label="Da chi si ordina">
            <option value="">Da chi…</option>{FORNITORI.map((f) => <option key={f} value={f}>{f}</option>)}</select>
          <div className="flex gap-1 sm:col-span-3 sm:row-start-2">
            <input className={campo} disabled={ro} placeholder={/^bagnetti/i.test(r.fornitore || "") ? "(Bagnetti: non serve il link)" : "Link del prodotto da ordinare"} value={r.link || ""} onChange={(e) => setR(i, "link", e.target.value)} />
            {r.link && /^https?:\/\//.test(r.link) && <a className="inline-flex shrink-0 items-center whitespace-nowrap rounded-md bg-blue-700 px-2.5 text-xs font-medium text-white" href={r.link} target="_blank" rel="noreferrer">Apri il link</a>}
          </div>
          <input className={`${campo} sm:row-start-2`} disabled={ro} placeholder="N. ordine / fornitore" value={r.ordine || ""} onChange={(e) => setR(i, "ordine", e.target.value)} />
          <input className={`${campo} sm:row-start-2`} type="date" disabled={ro} title="Arrivo previsto" value={(r.arrivo_previsto || "").slice(0, 10)} onChange={(e) => setR(i, "arrivo_previsto", e.target.value)} />
          <select className={`${campo} font-semibold ${(r.stato || "da_ordinare") === "da_ordinare" ? "border-rose-400 text-rose-800" : r.stato === "arrivato" ? "text-emerald-700" : "text-blue-800"}`} disabled={ro} value={r.stato || "da_ordinare"} onChange={(e) => setR(i, "stato", e.target.value)}>
            <option value="da_ordinare">Da ordinare</option><option value="richiesto">🛒 Ordine richiesto</option><option value="ordinato">Ordinato</option><option value="arrivato">✔ Arrivato</option></select>
          <span className="flex gap-1 sm:col-span-2 sm:justify-end">
            {/* 27/10/2026 (Christian): ordine automatico del ricambio (eBay/AliExpress, fattura Genius, PayPal, riferimento alla scheda) */}
            {!ro && r.stato === "da_ordinare" && !cambiate && (s.ricambi_attesi || [])[i] && (
              <Button size="xs" title="Mette il ricambio in coda per l'acquisto: si ordina con fattura Genius e PayPal, col riferimento a questa scheda"
                onClick={async () => {
                  if (!operatore) { chiediOperatore(); return; }
                  if (!(await conferma({ titolo: `Ordinare il ricambio per la ${s.sigla}?`, testo: `${r.cosa || ""}\n${r.link || ""}\n\nVa in coda per l'acquisto (fattura Genius, PayPal): il pagamento chiede l'impronta di Christian.`, ok: "🛒 Ordina" }))) return;
                  try { await fetchAPI(`/api/assistenza/schede/${s.id}/ricambi/ordina`, { method: "POST", body: JSON.stringify({ indice: i, operatore }) }); toast.success("Ordine richiesto: è in coda per l'acquisto"); await onSalvata(); }
                  catch (e) { toastErrore(e); }
                }}>🛒 Ordina</Button>)}
            {!ro && <Button size="xs" variant="ghost" className="text-red-700" onClick={() => setRighe((x) => x.filter((_, j) => j !== i))}><Trash2 /></Button>}
          </span>
          {r.stato === "richiesto" && <div className="text-xs font-medium text-blue-800 sm:col-span-6">🛒 Ordine richiesto{r.richiesto_il ? ` il ${r.richiesto_il.slice(8, 10)}/${r.richiesto_il.slice(5, 7)}` : ""}{r.richiesto_da ? ` da ${r.richiesto_da}` : ""}: in coda per l&apos;acquisto</div>}
          {r.nota && <div className="text-xs text-muted-foreground sm:col-span-6">{r.nota}</div>}
        </div>
      ))}
      {!ro && cambiate && <div className="flex justify-end"><Button size="sm" disabled={busy} onClick={salva}>{busy ? <Loader2 className="animate-spin" /> : <Save />}Salva ricambi</Button></div>}
    </div>
  );
}


function DaRicordare({ s, ro, operatore, onSalvata }: { s: Scheda; ro: boolean; operatore: string; onSalvata: () => Promise<void> }) {
  const [testo, setTesto] = useState(s.promemoria || "");
  const [apri, setApri] = useState(!!s.promemoria);
  const [busy, setBusy] = useState(false);
  const cambiata = (testo.trim() || null) !== (s.promemoria || null);
  async function salva() {
    if (!operatore) { chiediOperatore(); return; }
    setBusy(true);
    try { await assModifica(s.id, { promemoria: testo.trim() || null, operatore }); toast.success(testo.trim() ? "Nota da ricordare salvata" : "Nota tolta"); await onSalvata(); }
    catch (e) { toastErrore(e); } finally { setBusy(false); }
  }
  if (!apri && !ro) return <div className="-mt-1 text-right"><button type="button" className="text-xs font-medium text-orange-700 underline" onClick={() => setApri(true)}>📌 Aggiungi una nota da ricordare</button></div>;
  if (!apri) return null;
  return (
    <div className="space-y-1.5 rounded-xl border-2 border-orange-400 bg-orange-50 p-3 dark:bg-orange-950/30">
      <div className="text-sm font-bold text-orange-900 dark:text-orange-200">📌 DA RICORDARE</div>
      <textarea className={`${area} min-h-[72px] border-orange-300 bg-white text-[15px] font-semibold dark:bg-background`} disabled={ro} value={testo}
        onChange={(e) => setTesto(e.target.value)} placeholder="es. Mettere nel pacco anche la scatola della Pencil già spedita (richiesta Medianet su WhatsApp)"
        rows={Math.max(2, testo.split("\n").length)} />
      {!ro && cambiata && <div className="text-right"><Button size="sm" disabled={busy} onClick={salva}>{busy && <Loader2 className="animate-spin" />}Salva la nota</Button></div>}
    </div>
  );
}


/** 27/10/2026 (Christian): il banco prepara il preventivo e lo manda in VERIFICA al titolare; il titolare lo approva e lo
 *  invia, lo corregge e lo invia, oppure lo rimanda al banco scrivendo cosa sistemare. */
function VerificaPreventivo({ s, admin, busy, onAzione, onInvia }: {
  s: Scheda; admin: boolean; busy: boolean; onAzione: (az: string, nota?: string) => Promise<unknown>; onInvia: () => void;
}) {
  const v = s.preventivo_verifica;
  const quando = (x?: string) => x ? new Date(x).toLocaleString("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
  const richiedi = async () => { const n = await chiediTesto({ titolo: "👑 Verifica del preventivo", etichetta: "Nota per Christian (facoltativa): cosa deve guardare?", ok: "Richiedi la verifica" }); if (n !== null) onAzione("richiedi", n); };
  if (!v) return (
    <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-dashed px-3 py-2 text-sm">
      <span className="text-muted-foreground">Preventivo preparato dal banco? Prima dell&apos;invio fallo verificare.</span>
      <Button size="sm" variant="outline" className="ml-auto border-violet-400 text-violet-800" disabled={busy} onClick={richiedi}>👑 Richiedi verifica a Christian</Button>
    </div>);
  const colori = v.stato === "richiesta" ? "border-violet-400 bg-violet-50 text-violet-950 dark:bg-violet-950/30 dark:text-violet-100"
    : v.stato === "approvato" ? "border-emerald-400 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-100"
    : "border-red-400 bg-red-50 text-red-950 dark:bg-red-950/30 dark:text-red-100";
  return (
    <div className={`mb-2 space-y-1.5 rounded-xl border-2 px-3 py-2 text-sm ${colori}`}>
      <div className="flex flex-wrap items-center gap-2">
        <b>{v.stato === "richiesta" ? "👑 IN VERIFICA DA CHRISTIAN" : v.stato === "approvato" ? "✅ APPROVATO DA CHRISTIAN: si può inviare" : "✏️ DA SISTEMARE (Christian)"}</b>
        <span className="text-xs opacity-80">chiesto da {v.richiesta_da} {quando(v.richiesta_il)}{v.risposta_il ? ` · risposta ${quando(v.risposta_il)}` : ""}</span>
      </div>
      {v.nota && <div><span className="font-medium">Nota del banco:</span> {v.nota}</div>}
      {v.risposta && <div className="font-medium">Christian: {v.risposta}</div>}
      <div className="flex flex-wrap gap-1.5">
        {admin && v.stato === "richiesta" && <>
          <Button size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700" disabled={busy}
            onClick={async () => { if (await onAzione("approva")) onInvia(); }}>✔ Approva e invia</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => onAzione("approva")}
            title="Approva senza inviare ora (lo invia il banco)">Approva (invia il banco)</Button>
          <Button size="sm" variant="outline" className="border-red-300 text-red-700" disabled={busy}
            onClick={async () => { const n = await chiediTesto({ titolo: "Rimanda al banco", etichetta: "Cosa devono sistemare nel preventivo?", obbligatorio: true, ok: "Rimanda al banco" }); if (n) onAzione("correggi", n); }}>✏️ Rimanda al banco con una nota</Button>
          <span className="self-center text-xs opacity-80">Per modificarlo: correggi le voci qui sotto, poi «Approva e invia».</span></>}
        {v.stato !== "richiesta" && <Button size="sm" variant="outline" disabled={busy} onClick={richiedi}>👑 Richiedi di nuovo la verifica</Button>}
        {v.stato === "approvato" && <Button size="sm" disabled={busy} onClick={onInvia}>Invia il preventivo</Button>}
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => onAzione("annulla")}>Togli la verifica</Button>
      </div>
    </div>);
}
