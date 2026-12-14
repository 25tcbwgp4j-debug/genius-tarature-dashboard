"use client";

// BANCO ASSISTENZA — elenco delle schede a sinistra (richiudibile, per dare spazio alla scheda), la scheda a destra.
// 05/10/2026: la scheda è divisa in componenti in ./scheda/* (stile moderno, barra di avanzamento, preventivo dalle voci
// del modello, cliente dalla rubrica, documenti, comunicazioni). Su iPhone/iPad l'elenco lascia il posto alla scheda.
// Tastiera: F2 o Alt+N nuova scheda · «/» cerca · Alt+← / Alt+→ scheda precedente/successiva · Ctrl/Cmd+S salva · Esc chiude.

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Loader2, PanelLeftClose, PanelLeftOpen, Plus, RotateCcw, Search, Users, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useOperatore } from "@/components/Operatore";
import { scegli } from "@/components/Conferma";
import { puoLasciareLaScheda } from "@/lib/bozzaScheda";
import { toastErrore } from "@/lib/errori";
import { assRichiestaCollega, type Richiesta, STATI_RIPARAZIONE, assConfig, assCruscotto, assElenco, assElencoFase, assPerNumero, nomeTecnico, type AvvisoDashboard, type NotificaGestire, type ConfigAssistenza, type FaseCruscotto, type GruppoCruscotto, type SchedaBreve, type CaricoTecnico } from "@/lib/assistenza";
import { Cruscotto, nomeFase, vociInEvidenza } from "./Cruscotto";
import { DatiBadge } from "./scheda/DatiCliente";
import { AvvisoRichieste } from "./Richieste";
import { PerCliente } from "./PerCliente";
import { DaGestire, type Novita } from "./DaGestire";
import { SollecitiDaApprovare } from "./SollecitiDaApprovare";
import { AvvisiAutomatici } from "./AvvisiAutomatici";
import { NotificheBanco } from "./NotificheGestire";
import { MessaggiTecnico } from "./MessaggiTecnico";
import { NuovaScheda } from "./scheda/NuovaScheda";
import { SchedaView } from "./scheda/SchedaView";
import { Badge } from "./scheda/ui";
import { useAggiornaDaSolo } from "@/lib/polling";   // 17/11/2026 DIGITALE-61: niente polling a scheda nascosta o di notte senza attività

const STILE_RIP: Record<string, string> = {
  // 11/11/2026: stati nuovi — verde al lavoro, ambra in attesa
  su_banco: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100", test_in_corso: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100",
  copia_dati: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100", da_richiudere: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100",
  test_finale: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100",
  attesa_cliente: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100", attesa_partner: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100",
  attesa_ricambi: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100",
  ricambio_arrivato: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100",
  finita: "bg-emerald-600 text-white",
  aggiornamento_cliente: "bg-violet-100 text-violet-900 dark:bg-violet-900/40 dark:text-violet-100",
  disabilitare_trova: "bg-red-100 text-red-900 dark:bg-red-900/40 dark:text-red-100",
  piu_tempo: "bg-sky-100 text-sky-900 dark:bg-sky-900/40 dark:text-sky-100",
  ritirato_temporaneo: "bg-orange-100 text-orange-900 dark:bg-orange-900/40 dark:text-orange-100",
};

// Tutte le schede che rispondono a ricerca/filtro, a blocchi da 500 (il massimo del backend), 4 richieste per volta.
async function tutteLeSchede(q: string, stato: string): Promise<{ schede: SchedaBreve[]; totale: number; ricerca?: string }> {
  const primo = await assElenco(q, stato, "", 500, 0);
  const pagine: number[] = [];
  for (let off = 500; off < primo.totale; off += 500) pagine.push(off);
  const resto: SchedaBreve[][] = [];
  for (let i = 0; i < pagine.length; i += 4) {
    const blocco = await Promise.all(pagine.slice(i, i + 4).map((off) => assElenco(q, stato, "", 500, off).then((r) => r.schede)));
    resto.push(...blocco);
  }
  const visti = new Set<string>();
  const schede = [primo.schede, ...resto].flat().filter((x) => (visti.has(x.id) ? false : (visti.add(x.id), true)));
  return { schede, totale: primo.totale, ricerca: primo.ricerca };
}

// ---------------------------------------------------------------------------
export function Banco() {
  const router = useRouter();
  const sp = useSearchParams();
  const [cfg, setCfg] = useState<ConfigAssistenza | null>(null);
  const [operatore, setOperatore] = useOperatore();
  const [q, setQ] = useState("");
  // 04/10/2026: filtro e nuova accettazione apribili da link (riquadri della Panoramica Apple, segnalibri):
  // /assistenza?stato=pronto · /assistenza?nuova=1
  const FILTRI_VALIDI = ["aperte", "da_preventivare", "preventivo_inviato", "accettato", "rifiutato", "pronto", "da_pagare", "in_arrivo", "consegnato", "tutte"];
  const statoLink = sp.get("stato");
  const [filtro, setFiltro] = useState(statoLink && FILTRI_VALIDI.includes(statoLink) ? statoLink : "aperte");
  const [elenco, setElenco] = useState<SchedaBreve[] | null>(null);
  const [totale, setTotale] = useState(0);
  const [esatta, setEsatta] = useState(false);   // 13/11/2026: risultati a parola intera
  // 05/10/2026 (§10.6): cruscotto per fase (e tecnico) al posto dei chip filtro
  const [cruscotto, setCruscotto] = useState<FaseCruscotto[] | null>(null);
  // 15/11/2026 (Christian): gruppi del cruscotto compatto e sotto-filtri in riga (dal backend)
  const [gruppiCr, setGruppiCr] = useState<GruppoCruscotto[] | null>(null);
  const [sottoInRiga, setSottoInRiga] = useState<Record<string, string[]> | null>(null);
  // 13/11/2026 (revisione Mac): cruscotto RIPIEGABILE. Con una ricerca in corso o una scheda aperta parte ridotto a una
  // riga (prima i suoi ~840px spingevano i risultati sotto la piega); senza ricerca vale la scelta ricordata su questo
  // dispositivo (localStorage «gl_cruscotto_ridotto»).
  const [crRidottoPref, setCrRidottoPref] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- preferenza del dispositivo letta dopo l'idratazione
    try { setCrRidottoPref(localStorage.getItem("gl_cruscotto_ridotto") === "1"); } catch { /* storage non disponibile */ }
  }, []);
  const cambiaCrPref = (ridotto: boolean) => {
    setCrRidottoPref(ridotto);
    try { localStorage.setItem("gl_cruscotto_ridotto", ridotto ? "1" : "0"); } catch { /* storage non disponibile */ }
  };
  // 16/11/2026 sera (Christian: «il cruscotto è diventato immenso»): con una SCHEDA APERTA il cruscotto è una riga di
  // contatori (clic = intero finché la scheda resta aperta); senza scheda aperta è intero, salvo «riduci il cruscotto»
  const [crEspanso, setCrEspanso] = useState(false);
  const [tecniciCr, setTecniciCr] = useState<{ codice: string; nome: string }[]>([]);
  const [carichi, setCarichi] = useState<CaricoTecnico[]>([]);
  const faseLink = sp.get("fase");
  const [fase, setFase] = useState<{ fase: string; tecnico: string } | null>(faseLink ? { fase: faseLink, tecnico: sp.get("tecnico") || "" } : null);
  const [salto, setSalto] = useState("");
  // 15/11/2026 (piano 2.1): con una scheda aperta i riquadri generali sono una riga di contatori (si riaprono con «mostra»)
  const [mostraGenerali, setMostraGenerali] = useState(false);
  const [nuova, setNuova] = useState(false);
  const [perCliente, setPerCliente] = useState(false);
  const [novita, setNovita] = useState<Novita[]>([]);
  const [avvisi, setAvvisi] = useState<AvvisoDashboard[]>([]);
  const [notifiche, setNotifiche] = useState<NotificaGestire[]>([]);
  // 24/10/2026: richieste provvisorie da WhatsApp (chatbot / chat staff) e quella da cui si sta aprendo la scheda
  const [nRichieste, setNRichieste] = useState(0);
  const [daRichiesta, setDaRichiesta] = useState<Richiesta | null>(null);
  const cerca = useRef<HTMLInputElement>(null);
  const idLink = sp.get("id");
  const [apertaLocale, setAperta] = useState<string | null>(null);
  const aperta = apertaLocale ?? idLink;
  // elenco richiudibile per dare più spazio alla scheda (desktop); su telefono/iPad la scheda prende tutto lo schermo
  // 11/11/2026 (Christian: «l'elenco prende una bella fetta di pagina»): con una scheda aperta l'elenco è NASCOSTO di
  // default e la scheda prende tutta la larghezza; il pulsante «Elenco» lo riapre. La scelta resta su questo dispositivo.
  const [elencoChiuso, setElencoChiuso] = useState(true);
  useEffect(() => {
    try { const v = localStorage.getItem("gl_elenco_chiuso"); if (v !== null) setElencoChiuso(v === "1"); } catch { /* storage non disponibile */ }
  }, []);
  const cambiaElenco = (v: boolean) => {
    setElencoChiuso(v);
    try { localStorage.setItem("gl_elenco_chiuso", v ? "1" : "0"); } catch { /* storage non disponibile */ }
  };
  const nascondiElenco = elencoChiuso && !!aperta;

  useEffect(() => { assConfig().then(setCfg).catch(() => undefined); }, []);
  // 04/10/2026 (Christian): come in FileMaker la ricerca vale su TUTTE le schede (non solo sul filtro scelto)
  // e porta TUTTI i risultati: così si vedono tutte le schede di un cliente, anche le storiche.
  const inRicerca = q.trim().length > 0;
  // finita la ricerca, la prossima ricerca riparte col cruscotto ridotto
  // 24/10/2026: ogni ricerca ha un numero; arriva in elenco SOLO la risposta dell'ultima. Prima una ricerca lenta
  // fatta a metà parola («B», «Bal»: migliaia di schede) arrivava dopo quella giusta («Baldi») e la sovrascriveva.
  const ultimaRicerca = useRef(0);
  const carica = useCallback(() => {
    const mia = ++ultimaRicerca.current;
    const st = q.trim() ? "tutte" : filtro;
    // con 1-2 lettere si mostrano le prime 500 (il resto con «Mostra tutte»); da 3 lettere tutti i risultati.
    // Una fase del cruscotto scelta (senza ricerca) mostra solo quelle schede (e del tecnico, se scelto).
    const p = !q.trim() && fase ? assElencoFase(fase.fase, fase.tecnico)
      : q.trim().length >= 3 ? tutteLeSchede(q, st) : assElenco(q, st, "", q.trim() ? 500 : 150);
    p.then((r) => { if (mia !== ultimaRicerca.current) return; setElenco(r.schede); setTotale(r.totale); setEsatta((r as { ricerca?: string }).ricerca === "esatta"); })
      .catch((e) => { if (mia !== ultimaRicerca.current) return; toastErrore(e); setElenco([]); });
    assCruscotto().then((r) => { setCruscotto(r.fasi); setGruppiCr(r.gruppi || null); setSottoInRiga(r.sotto_in_riga || null); setTecniciCr(r.tecnici); setCarichi(r.per_tecnico || []); setNRichieste(r.richieste_nuove || 0); setNovita(r.novita || []); setAvvisi(r.avvisi || []); setNotifiche(r.notifiche || []); }).catch(() => undefined);
  }, [q, filtro, fase]);
  useEffect(() => { const t = setTimeout(carica, 250); return () => clearTimeout(t); }, [carica]);
  // 26/10/2026: il cruscotto (e il banner «Da gestire adesso») si aggiorna da solo ogni minuto.
  // 14/12/2026 (punto D): con l'elenco a video si rilegge anche l'elenco delle schede; mai mentre si scrive o con un
  // dialogo aperto (useAggiornaDaSolo). Con una scheda aperta solo il cruscotto: la scheda si aggiorna da sé.
  const soloCruscotto = useCallback(() => assCruscotto().then((r) => { setCruscotto(r.fasi); setGruppiCr(r.gruppi || null); setSottoInRiga(r.sotto_in_riga || null); setCarichi(r.per_tecnico || []); setNRichieste(r.richieste_nuove || 0); setNovita(r.novita || []); setAvvisi(r.avvisi || []); setNotifiche(r.notifiche || []); }).catch(() => undefined), []);
  useAggiornaDaSolo(() => (aperta ? soloCruscotto() : carica()), 60_000);
  // 13/11/2026: l'indirizzo comanda. Su /assistenza senza ?id (clic su «Schede assistenza» nel menu, oppure «Indietro»
  // dalla scheda) si vede l'elenco: prima restava aperta l'ultima scheda vista, perché lo stato locale non si azzerava.
  useEffect(() => {
    if (!sp.get("id") && !sp.get("n")) setAperta(null);
  }, [sp]);
  useEffect(() => {
    const n = sp.get("n");
    if (n) assPerNumero(n).then((r) => setAperta(r.id)).catch(toastErrore);
    const st = sp.get("stato");
    if (st && FILTRI_VALIDI.includes(st)) { setFiltro(st); setFase(null); setElenco(null); }
    const fl = sp.get("fase");
    if (fl) { setFase({ fase: fl, tecnico: sp.get("tecnico") || "" }); setElenco(null); }
    if (sp.get("nuova") === "1") setNuova(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp]);

  // 15/11/2026 (Christian): RESET DEI FILTRI — c'è almeno un filtro? (voce o sotto-filtro del cruscotto, ricerca, stato, numero)
  const filtriAttivi = !!fase || inRicerca || filtro !== "aperte" || !!salto.trim();
  const azzeraFiltri = () => {
    setFase(null); setQ(""); setFiltro("aperte"); setSalto(""); setElenco(null);
    // l'indirizzo non deve rimettere il filtro (es. /assistenza?fase=da_pagare dalla Panoramica)
    if (!aperta && (sp.get("fase") || sp.get("stato"))) router.replace("/assistenza");
  };
  const [altreInCarico, setAltreInCarico] = useState(false);
  async function caricaAltre() {
    if (!elenco || altreInCarico) return;
    setAltreInCarico(true);
    try {
      const mia = ultimaRicerca.current;
      const r = !q.trim() && fase ? await assElencoFase(fase.fase, fase.tecnico) : await tutteLeSchede(q, q.trim() ? "tutte" : filtro);
      if (mia !== ultimaRicerca.current) return;
      setElenco(r.schede); setTotale(r.totale);
    } catch (e) { toastErrore(e); } finally { setAltreInCarico(false); }
  }

  // 13/11/2026 (revisione navigazione): aprire una scheda DALL'ELENCO aggiunge un passo alla cronologia, così «Indietro»
  // torna all'elenco con la stessa ricerca (lo stato della pagina resta: il componente non si smonta). Passare da una
  // scheda all'altra (precedente/successiva, schede collegate) invece SOSTITUISCE il passo: niente catena di schede
  // vecchie da ripercorrere con «Indietro».
  const apertaRef = useRef<string | null>(null);
  apertaRef.current = aperta;
  // 14/12/2026 (lotto 3 punto 1): con modifiche non salvate nella scheda aperta si chiede prima «Salva e continua /
  // Esci senza salvare / Resta sulla scheda» (prima la bozza si perdeva senza avviso)
  const apri = useCallback(async (id: string) => {
    if (!(await puoLasciareLaScheda(scegli, id))) return;
    const url = `/assistenza?id=${id}`;
    if (apertaRef.current) router.replace(url); else router.push(url);
    // 15/11/2026 (piano 2.2): scorre <main> (la pagina ha altezza fissa), non più la finestra
    setAperta(id); document.getElementById("contenuto")?.scrollTo({ top: 0 });
  }, [router]);
  const chiudi = useCallback(async () => { if (!(await puoLasciareLaScheda(scegli))) return; setAperta(null); router.replace("/assistenza"); }, [router]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const scrivendo = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      if (e.key === "F2" || (e.altKey && (e.key === "n" || e.key === "N" || e.code === "KeyN"))) { e.preventDefault(); setNuova(true); }
      else if (e.key === "/" && !scrivendo) { e.preventDefault(); cerca.current?.focus(); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  async function salta() {
    if (!salto.trim()) return;
    try {
      const r = await assPerNumero(salto.trim());
      if (!r.esatta) toast.info(`La scheda ${salto} non c'è: aperta la più vicina (${r.sigla})`);
      apri(r.id); setSalto("");
    } catch (e) { toastErrore(e); }
  }

  if (cfg && !cfg.visibile) {
    return <div className="p-6 text-muted-foreground">Le schede di assistenza sono in prova: per ora le vede solo il titolare.</div>;
  }

  return (
    <div className="space-y-2 p-0 sm:p-1">
      <div className="flex flex-wrap items-center gap-2">
        {aperta && (
          <Button size="sm" variant="outline" className="hidden lg:inline-flex" onClick={() => cambiaElenco(!nascondiElenco)} title={nascondiElenco ? "Mostra l'elenco delle schede" : "Nascondi l'elenco (la scheda a pagina piena)"}>
            {nascondiElenco ? <PanelLeftOpen /> : <PanelLeftClose />}{nascondiElenco ? "Elenco" : "Nascondi elenco"}</Button>
        )}
        <Wrench className={`size-5 ${aperta ? "max-lg:hidden" : ""}`} />
        <h1 className={`mr-2 text-xl font-semibold tracking-tight ${aperta ? "max-lg:sr-only" : ""}`}>Schede di assistenza</h1>
        {cfg && !cfg.numerazione_live && (
          <span className="rounded border border-amber-400 bg-amber-50 px-2 py-0.5 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-100"
            title="FileMaker è ancora in uso: le schede nuove hanno numeri da 900001, le mail vanno solo all'indirizzo di prova e i WhatsApp non partono">
            PROVA · numeri da 900001 · mail solo a {cfg.email_test} · WhatsApp da mandare a mano
          </span>
        )}
        {/* 15/11/2026 (piano 2.13): la spunta «Visibile agli operatori» è in Impostazioni (qui salvava al primo clic, accanto a NUOVA SCHEDA) */}
        <Button variant="outline" className={`ml-auto ${aperta ? "max-sm:hidden" : ""}`} onClick={() => setPerCliente(true)} title="Tutte le schede aperte di un cliente, per fase, e riepilogo in blocco"><Users />Per cliente</Button>
        <Button onClick={() => setNuova(true)} title="F2 o Alt+N"><Plus />NUOVA SCHEDA</Button>
        {perCliente && <PerCliente operatore={operatore} onClose={() => setPerCliente(false)} onApri={(id) => { setPerCliente(false); apri(id); }} />}
      </div>

      {/* 15/11/2026 (piano 2.1): con una SCHEDA APERTA su iPhone/iPad la pagina inizia dalla scheda: i riquadri generali
          (notifiche, avvisi, da gestire, richieste, cruscotto) diventano una riga di contatori; anche sul computer, così la
          scheda parte in cima alla pagina e non a metà */}
      {aperta && !mostraGenerali && (
        <button type="button" onClick={() => setMostraGenerali(true)} aria-expanded={false} className="flex w-full min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 rounded-xl border bg-card px-3 py-2 text-left text-xs text-muted-foreground shadow-sm max-sm:min-h-10 hover:bg-muted/50">
          {notifiche.length > 0 && <span className="font-semibold text-red-700 dark:text-red-300">🔔 {notifiche.length} da gestire</span>}
          {avvisi.length > 0 && <span>⚠️ {avvisi.length} avvisi</span>}
          {novita.length > 0 && <span>🆕 {novita.length} risposte dei clienti</span>}
          {nRichieste > 0 && <span>💬 {nRichieste} richieste</span>}
          {vociInEvidenza(cruscotto, gruppiCr).slice(0, 4).map((f) => <span key={f.codice} className={f.codice === "da_gestire" ? "font-semibold text-red-700 dark:text-red-300" : "max-sm:hidden"}>{f.etichetta} <b className="text-foreground">{f.n}</b></span>)}
          <span className="ml-auto underline">mostra</span>
        </button>
      )}
      <div className={`space-y-2 ${aperta && !mostraGenerali ? "hidden" : ""}`}>
      {aperta && <div className="text-right"><button type="button" className="min-h-8 text-xs text-muted-foreground underline" onClick={() => setMostraGenerali(false)}>riduci a una riga</button></div>}
      {fase?.tecnico && <MessaggiTecnico tecnico={fase.tecnico} schede={elenco} operatore={operatore} onApri={apri} onLetto={carica} />}
      {/* 30/10/2026: notifiche da gestire — restano finché non sono chiuse con l'esito */}
      <NotificheBanco notifiche={notifiche} operatore={operatore} onScheda={apri}
        onCambiata={() => { window.dispatchEvent(new Event("gl-notifiche")); assCruscotto().then((r) => setNotifiche(r.notifiche || [])).catch(() => undefined); }} />
      <AvvisiAutomatici avvisi={avvisi} operatore={operatore} onScheda={apri}
        onVisto={() => assCruscotto().then((r) => setAvvisi(r.avvisi || [])).catch(() => undefined)} />
      {/* 03/11/2026 (Christian, 63281): i ricambi delle schede in un solo elenco */}
      <div className="text-right"><a className="inline-flex min-h-10 items-center text-sm font-medium text-blue-700 underline dark:text-blue-300 sm:min-h-0" href="/assistenza/ricambi-da-ordinare">🛒 Ricambi da ordinare</a></div>
      <DaGestire fasi={cruscotto} novita={novita} onScheda={apri} onApri={(f) => { setFase({ fase: f, tecnico: "" }); setElenco(null); setQ(""); }} />
      {/* 16/11/2026 (Christian): solleciti solo su sua decisione, riga per riga */}
      {cfg?.admin && <SollecitiDaApprovare onScheda={apri} />}
      <AvvisoRichieste n={nRichieste} operatore={operatore} onCambiate={carica}
        onApriScheda={(r) => { setDaRichiesta(r); setNuova(true); }} />
      </div>
      {/* 16/11/2026 (Christian: «ora devo fare mostra, poi mostra tutte le righe… come era prima era decisamente meglio»):
          il cruscotto resta SEMPRE intero, anche con una scheda aperta o una ricerca; si riduce solo se lo sceglie chi lo usa
          («riduci il cruscotto», ricordato su questo dispositivo) */}
      {crRidottoPref || (aperta && !crEspanso) ? (
        <button type="button" onClick={() => (aperta && !crRidottoPref ? setCrEspanso(true) : cambiaCrPref(false))} aria-expanded={false} className="flex w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 rounded-xl border bg-card px-3 py-1.5 text-left text-xs text-muted-foreground shadow-sm hover:bg-muted/50">
          <span className="font-semibold text-foreground">Cruscotto</span>
          {vociInEvidenza(cruscotto, gruppiCr).slice(0, 8).map((f) => <span key={f.codice} className={f.codice === "da_gestire" ? "font-semibold text-red-700 dark:text-red-300" : ""}>{f.etichetta} <b className="text-foreground">{f.n}</b></span>)}
          <span className="ml-auto underline">mostra</span>
        </button>
      ) : (
      <>
      <div className="flex justify-end"><button type="button" aria-expanded className="min-h-8 text-xs text-muted-foreground underline"
        onClick={() => (aperta ? setCrEspanso(false) : cambiaCrPref(true))}>riduci il cruscotto</button></div>
      <Cruscotto fasi={cruscotto} gruppi={gruppiCr} sottoInRiga={sottoInRiga} tecnici={tecniciCr} scelta={fase} carichi={carichi}
        onScegli={(x) => {
          setFase(x); setElenco(null); setQ("");
          if (x) setElencoChiuso(false);
          // su iPhone/iPad in verticale la scheda aperta copre l'elenco: si torna all'elenco della fase
          if (x && aperta && typeof window !== "undefined" && window.innerWidth < 1024) chiudi();
        }} />
      </>
      )}

      <div className={`grid grid-cols-1 gap-3 [&>*]:min-w-0 ${nascondiElenco ? "" : "lg:grid-cols-[300px_minmax(0,1fr)]"}`}>  {/* 11/11/2026: grid-cols-1 + min-w-0 = niente sbordi su iPhone (la pagina non si rimpicciolisce più) */}
        {/* elenco */}
        <div className={`flex max-h-[calc(100vh-7rem)] flex-col gap-2 rounded-xl border bg-card p-2 shadow-sm lg:sticky lg:top-2 ${nascondiElenco ? "hidden" : aperta ? "hidden lg:flex" : ""}`}>
          <div className="flex gap-1">
            <div className="relative flex-1">
              <Search className="absolute left-2 top-2 size-4 text-muted-foreground max-sm:top-3" />
              <Input ref={cerca} className="h-8 pl-7 max-sm:h-10" placeholder="Cerca: cliente, seriale, «air 2020 logica»…  ( / )" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <Input className="h-8 w-24 max-sm:h-10" placeholder="N. scheda" value={salto} onChange={(e) => setSalto(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") salta(); }} inputMode="numeric" />
          </div>
          <div className="flex flex-wrap items-center gap-1 text-xs">
            {([["aperte", "Aperte"], ["consegnato", "Consegnate"], ["tutte", "Tutte"]] as const).map(([k, l]) => (
              <button key={k} onClick={() => { setFiltro(k); setFase(null); setElenco(null); }}
                className={`rounded-full border px-2 py-0.5 max-sm:min-h-10 max-sm:px-3 ${!fase && filtro === k ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}>{l}</button>
            ))}
            {/* 15/11/2026 (Christian): «Azzera filtri» = Aperte, nessuna voce del cruscotto, ricerca vuota */}
            {filtriAttivi && (
              <button type="button" onClick={azzeraFiltri} data-testid="azzera-filtri" title="Torna all'elenco iniziale: schede aperte, nessun filtro, ricerca vuota"
                className="ml-auto inline-flex items-center gap-1 rounded-full border border-red-300 bg-red-50 px-2 py-0.5 font-medium text-red-800 hover:bg-red-100 max-sm:min-h-10 max-sm:px-3 dark:border-red-800 dark:bg-red-950/30 dark:text-red-200">
                <RotateCcw className="size-3" />Azzera filtri</button>)}
          </div>
          {fase && (
            <div className="flex items-center gap-1 rounded-md border border-primary bg-primary/10 px-2 py-1 text-xs" data-testid="filtro-attivo">
              <span className="min-w-0 flex-1 truncate"><span className="text-muted-foreground">Filtro:</span> <b>{fase.fase.startsWith("tec_") ? `I miei lavori${fase.fase === "tec_tutto" ? "" : " · " + (carichi[0]?.sotto.find((x) => x.codice === fase.fase)?.etichetta || fase.fase)}` : nomeFase(fase.fase, cruscotto, gruppiCr)}{fase.tecnico ? ` · ${nomeTecnico(fase.tecnico, tecniciCr)}` : ""}</b>{inRicerca ? <span className="text-muted-foreground"> (la ricerca vale su tutte le schede)</span> : null}</span>
              <button type="button" onClick={() => { setFase(null); setElenco(null); }} aria-label="Togli il filtro" title="Togli il filtro" className="shrink-0 rounded px-1.5 text-base leading-none hover:bg-primary/20 max-sm:min-h-10 max-sm:px-3">×</button>
            </div>
          )}
          {/* 13/11/2026: «1 scheda trovata» (non «1 schede trovate»); con un tetto: «prime N di M» + come vedere le altre */}
          <div className="text-xs text-muted-foreground" aria-live="polite">{elenco ? <>
            {totale.toLocaleString("it-IT")} {totale === 1 ? (inRicerca ? "scheda trovata" : "scheda") : (inRicerca ? "schede trovate" : "schede")}{inRicerca ? " su tutte le schede" : ""}{inRicerca && esatta ? " (parola intera: scrivi meno lettere per trovare anche le parole che iniziano così)" : ""}
            {totale > elenco.length && <span className="block font-medium text-amber-800 dark:text-amber-300">
              Mostrate le prime {elenco.length.toLocaleString("it-IT")} di {totale.toLocaleString("it-IT")} (le più recenti): affina la ricerca o premi «Mostra tutte» in fondo</span>}
          </> : "…"}</div>
          <div className="-mx-2 flex-1 overflow-y-auto">
            {elenco === null && <div className="p-4 text-center"><Loader2 className="inline size-4 animate-spin" /></div>}
            {elenco?.map((s) => (
              <button key={s.id} onClick={() => apri(s.id)}
                style={{ contentVisibility: "auto", containIntrinsicSize: "auto 68px" }}
                className={`block w-full border-t px-3 py-1.5 text-left text-sm hover:bg-muted/60 ${aperta === s.id ? "bg-primary/10" : ""}`}>
                {/* 12/11/2026 (Christian): badge lunghi (RIFIUTATO · DA RICHIUDERE, preventivo inviato, 📨 per…, FORMATTABILE)
                    coprivano il nome del cliente → riga 1 solo numero + nome (sempre leggibile), riga 2 i badge (vanno a capo),
                    riga 3 dispositivo e difetto */}
                <div className="flex min-w-0 items-baseline gap-2">
                  <b className="shrink-0 tabular-nums">{s.sigla}</b>
                  <span className="min-w-0 flex-1 truncate font-medium" title={s.azienda || s.nominativo || ""}>{s.azienda || s.nominativo}</span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1">
                  <Badge stato={s.stato} rip={s.riparazione_stato} rim={s.rimontaggio ?? null} />
                  {s.passaggio && !s.passaggio.letto_il && <span className="shrink-0 rounded bg-blue-600 px-1.5 text-[10px] font-bold text-white" title={`Messaggio di ${s.passaggio.da} per ${s.passaggio.a}`}>📨 per {s.passaggio.a}</span>}
                  <DatiBadge dati={s.dati_cliente} nota={s.dati_cliente_nota} />
                </div>
                <div className="truncate text-xs text-muted-foreground">{s.prodotto}{s.anno ? ` ${s.anno}` : ""}{s.difetto ? ` · ${s.difetto}` : ""}</div>
                {/* 15/11/2026 (Christian): «DA GESTIRE» con la nota di gestione, accanto alla scheda */}
                {s.da_gestire && (
                  <div className="mt-0.5 line-clamp-2 rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold text-red-800 dark:bg-red-950/40 dark:text-red-200" title={s.nota_gestione || ""} data-testid="nota-gestione">
                    📌 Da gestire: <span className="font-normal">{s.nota_gestione}</span>{s.da_gestire_da ? <span className="font-normal opacity-70"> · {s.da_gestire_da}</span> : null}</div>)}
                {/* 11/11/2026 (Christian): rifiutato da richiudere → a chi è assegnato, finché non lo richiude */}
                {s.stato === "rifiutato" && s.rimontaggio === "da_fare" && (
                  <div className="truncate text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">🔩 Da richiudere — {nomeTecnico(s.tecnico_riparazione, tecniciCr) || "da assegnare"}</div>)}
                {(s.stato === "da_preventivare" && s.tecnico_verifica) || (s.stato === "accettato" && s.tecnico_riparazione) ? (
                  <div className="truncate text-[11px] font-medium text-sky-800 dark:text-sky-300">
                    {s.stato === "accettato" ? `Riparazione: ${nomeTecnico(s.tecnico_riparazione, tecniciCr)}` : `Verifica: ${nomeTecnico(s.tecnico_verifica, tecniciCr)}${s.verifica_stato === "chiusa" ? " (chiusa)" : ""}`}
                    {/* 26/10/2026 (Christian): in riparazione si vede anche A CHE PUNTO è (attesa ricambi, ricambio arrivato, finita…) */}
                    {s.stato === "accettato" && s.riparazione_stato && s.riparazione_stato !== "in_corso" && (
                      <span className={`ml-1.5 rounded px-1.5 py-px font-semibold ${STILE_RIP[s.riparazione_stato] || "bg-muted text-foreground"}`}>
                        {STATI_RIPARAZIONE.find(([k]) => k === s.riparazione_stato)?.[1] || s.riparazione_stato}</span>)}
                  </div>) : null}
                {/* 26/10/2026: che ricambio si aspetta e quando arriva */}
                {(s.ricambi_attesi || []).filter((r) => r.stato !== "arrivato").map((r, i) => (
                  <div key={i} className="truncate text-[11px] text-amber-800 dark:text-amber-300">
                    📦 {r.cosa || "ricambio"}{r.stato === "da_ordinare" ? " · DA ORDINARE" : r.stato === "richiesto" ? " · 🛒 ORDINE RICHIESTO" : r.arrivo_previsto ? ` · arrivo ${new Date(`${r.arrivo_previsto}T12:00:00`).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit" })}` : " · ordinato"}
                  </div>))}
                {/* 27/10/2026 (63201): in attesa ricambi ma senza dire quale → si vede subito che manca */}
                {s.stato === "accettato" && s.riparazione_stato === "attesa_ricambi" && !(s.ricambi_attesi || []).some((r) => r.stato !== "arrivato") && (
                  <div className="truncate text-[11px] font-semibold text-red-700 dark:text-red-300">⚠️ Ricambio non indicato: scrivere quale</div>)}
              </button>
            ))}
            {/* 04/10/2026: si aprono le più recenti; «Mostra tutte» porta l'elenco completo (scorrevole) */}
            {elenco && totale > elenco.length && (
              <button disabled={altreInCarico} onClick={caricaAltre}
                className="block w-full border-t px-3 py-2 text-center text-sm text-blue-700 hover:bg-muted/60 disabled:opacity-60 dark:text-blue-300">
                {altreInCarico ? <><Loader2 className="inline size-4 animate-spin" /> carico tutte le {totale.toLocaleString("it-IT")} schede…</> : `Mostra tutte (${totale.toLocaleString("it-IT")})`}
              </button>
            )}
          </div>
        </div>

        {/* scheda */}
        <div className={`min-w-0 ${aperta ? "" : "hidden lg:block"}`}>
          {aperta ? <SchedaView key={aperta} id={aperta} cfg={cfg} operatore={operatore} setOperatore={setOperatore}
            onApri={apri} onCambiata={carica} onChiudi={chiudi} />
            : <div className="rounded-xl border bg-card p-8 text-center text-muted-foreground">Scegli una scheda dall&apos;elenco, scrivi il numero, oppure <b>NUOVA SCHEDA</b> (F2).</div>}
        </div>
      </div>
      {nuova && <NuovaScheda cfg={cfg} operatore={operatore} setOperatore={setOperatore} onClose={() => { setNuova(false); setDaRichiesta(null); }}
        iniziale={daRichiesta ? { azienda: daRichiesta.cliente?.denominazione || daRichiesta.nome || "", telefono: daRichiesta.telefono || "",
          email: daRichiesta.email || "", difetto: daRichiesta.problema || "", prodotto: daRichiesta.dispositivo || "", seriale: daRichiesta.seriale || "" } : undefined}
        onApriEsistente={(id) => { setDaRichiesta(null); setNuova(false); apri(id); }}
        onCreata={async (s) => {
          if (daRichiesta) {
            try { await assRichiestaCollega(daRichiesta.id, { scheda_id: s.id, operatore }); toast.success(`Richiesta R-${daRichiesta.id.slice(0, 6).toUpperCase()} → scheda ${s.sigla}`); }
            catch (e) { toastErrore(e); }
          }
          setDaRichiesta(null); setNuova(false); carica(); apri(s.id);
        }} />}
    </div>
  );
}

