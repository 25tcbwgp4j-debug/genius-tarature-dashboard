"use client";

// PREVENTIVO della scheda (05/10/2026, specifica §4 e §8.7-8.8):
// · scelto l'intervento, si propongono le VOCI DEL MODELLO della scheda (assistenza_voci, ripiego sulla famiglia) con i
//   prezzi: 1ª ipotesi = assistenza, 2ª = assistenza ufficiale, 3ª eventuale AGGIUNGIBILE (es. recupero backup);
// · prezzi IVA COMPRESA («Imponibile + IVA» scelta esplicita della riga; SEMPRE per i clienti a imponibile come Bagnetti), «probabile recupero dati»;
// · spedizione a flag (A/R · solo ritiro · solo ritorno, 28 € modificabile), testi standard che si AGGIUNGONO;
// · preventivo AGGIUNTIVO dopo l'accettazione (nuovo blocco con le sue ipotesi);
// · pulsante chiaro «INVIA PREVENTIVO» → mail + WhatsApp.
import { aMeta, dec0, parseDec, pulisciImporto } from "@/lib/importi";
import { chiediTesto, conferma } from "@/components/Conferma";
import { useState } from "react";
import { toast } from "sonner";
import { BookText, ChevronDown, ChevronRight, Copy, ListPlus, Package, Plus, Search, Send, Sparkles, Trash2, Truck, X } from "lucide-react";
import { CercaArticolo, type ArticoloScelto } from "@/components/CercaArticolo";
import { Button } from "@/components/ui/button";
import { toastErrore } from "@/lib/errori";
import {
  assPreventivi, assTesti, dataOra, eur, SPEDIZIONI, type Combo, type Scheda, type SchedaBreve, type TestoStandard, type VoceProposta, type ApparecchioAttuale } from "@/lib/assistenza";
import {
  blocchi, blocco, conQuantita, eArticolo, ipotesiDelBlocco, leggiImporto, NOTE_RECUPERO, nuovoOpt, parseEstimate, rowTotal, scegliIpotesi, totaleConSpedizione, type EstimateLine,
} from "@/lib/assistenza-preventivo";
import { Campo, Pill, Scelta, Sezione, area, campo } from "./ui";
import { VociPreventivo } from "./VociPreventivo";

export type BozzaPreventivo = { righe: EstimateLine[]; diagnosi: string; note: string; spedizione_tipo: string; spedizione_importo: number | string; imponibile?: boolean | null };

export function Preventivo({ s, attuale, bz, setBz, ro, onInvia, onNotaInterna, onStessoModello, spedDefault, onConcordato }: {
  s: Scheda; attuale: ApparecchioAttuale; bz: BozzaPreventivo; setBz: (f: (b: BozzaPreventivo) => BozzaPreventivo) => void; ro: boolean;
  onInvia: () => void; onNotaInterna: (t: string) => void; onStessoModello: () => void; spedDefault: number;
  /** 28/10/2026 (Christian, 63246): voci cambiate dopo l'accettazione e concordate col cliente (anche a voce) → resta accettato */
  onConcordato?: () => void;
}) {
  const righe = bz.righe;
  // 09/12/2026 (Christian, 63677 Bagnetti): cliente che lavora con gli IMPONIBILI (anagrafica «preventivo_imponibile») →
  // ogni voce nuova nasce «IMPONIBILE + IVA» (iva: true). Gli articoli di magazzino restano col prezzo IVA compresa.
  const soloImponibile = !!s.collegamenti?.preventivo_imponibile_cliente;
  const setRighe = (f: (r: EstimateLine[]) => EstimateLine[]) => setBz((b) => {
    let nuove = f(b.righe);
    if (soloImponibile) nuove = nuove.map((x, j) => (j >= b.righe.length && x.iva === undefined && !eArticolo(x) ? { ...x, iva: true } : x));
    return { ...b, righe: nuove };
  });
  const vociIvaCompresa = soloImponibile ? righe.filter((x) => !x.iva && !eArticolo(x) && x.p !== "" && x.p != null).length : 0;
  const accettato = s.preventivo_stato === "accettato" || s.preventivo_esito === "accettato";
  const inviato = s.preventivo_stato === "inviato";
  const bb = blocchi(righe);
  const [bloccoAttivo, setBloccoAttivo] = useState<number>(Math.max(...bb));
  const [testi, setTesti] = useState<TestoStandard[] | null>(null);
  const [cerca, setCerca] = useState("");
  // 24/10/2026 (Christian): il catalogo delle voci si apre a richiesta (aperto da solo solo se il preventivo è vuoto)
  const [listino, setListino] = useState<boolean>(righe.length === 0);
  const [trovati, setTrovati] = useState<{ preventivi: (SchedaBreve & { preventivo_testo: string | null })[]; sintesi: { n: number; min: number; max: number; mediana: number } | null } | null>(null);


  const spedImp = bz.spedizione_tipo && bz.spedizione_tipo !== "nessuna" ? dec0(bz.spedizione_importo) : 0;
  const tot = totaleConSpedizione(righe, spedImp);

  // ---- operazioni sulle righe
  const upd = (i: number, k: keyof EstimateLine, val: unknown) => setRighe((r) => r.map((x, j) => (j === i ? { ...x, [k]: val } : x)));
  const togli = (i: number) => setRighe((r) => r.filter((_, j) => j !== i));
  // 05/10/2026 (§10.2): la COMBO «1ª + 2ª (+ 3ª aggiungibile)» sostituisce le ipotesi del blocco attivo (le voci fisse
  // restano). Prima il clic sulla stessa voce la ripeteva come voce fissa in 1ª/2ª/3ª: ora una voce già presente nel
  // blocco non si aggiunge due volte.
  const rigaDa = (v: VoceProposta, b: number): EstimateLine => ({ t: v.descrizione, p: v.prezzo ?? "", listino: v.scontato_da || null, nota: null, b, voce_id: v.id, opt: null, on: false });
  async function inserisciCombo(c: Combo) {
    const b = bloccoAttivo;
    // 04/11/2026 (Christian): aggiornamento OpenCore = voce fissa + eventuale extra (conservazione di dati e programmi)
    // 09/11/2026 (Christian, 63351): tutta la parte software è UNA voce fissa, backup compreso (niente ipotesi aggiungibile):
    // si usa la voce unica del listino (installazione + dati); se il modello non l'ha, installazione e backup come voci fisse
    if (c.fissa) {
      const { fissa, tre, unica } = c;
      setRighe((r) => {
        const presente = (id: string) => r.some((x) => blocco(x) === b && x.voce_id === id);
        const nuove: EstimateLine[] = [];
        if (unica) { if (!presente(unica.id)) nuove.push(rigaDa(unica, b)); }
        else {
          if (!presente(fissa.id)) nuove.push(rigaDa(fissa, b));
          if (tre && !presente(tre.id)) nuove.push(rigaDa(tre, b));
        }
        return [...r, ...nuove];
      });
      toast.success(unica ? "Inserita la voce fissa unica (aggiornamento + dati e programmi): controlla il prezzo"
        : `Inserita la voce fissa${tre ? " con il backup, anch'esso voce fissa" : ""}: controlla i prezzi`);
      return;
    }
    const esistenti = ipotesiDelBlocco(righe, b);
    if (esistenti.length && !(await conferma({ titolo: "Sostituire le ipotesi?", testo: `Sostituire le ${esistenti.length} ipotesi già scritte con la combinazione «${c.etichetta}»? (le voci fisse restano)`, ok: "Sostituisci" }))) return;
    setRighe((r) => {
      const resto = r.filter((x) => !(blocco(x) === b && x.opt != null));
      const nuove: EstimateLine[] = [];
      if (c.uno) nuove.push({ ...rigaDa(c.uno, b), opt: 0, on: true, agg: false });
      if (c.due) nuove.push({ ...rigaDa(c.due, b), opt: 1, on: !c.uno, agg: false });
      // 26/10/2026: nella 2ª ipotesi (scheda logica ufficiale) anche il Touch ID, sui modelli che lo hanno
      if (c.due && c.due_touch_id) nuove.push({ ...rigaDa(c.due_touch_id, b), opt: 1, on: !c.uno, agg: false });
      if (c.tre) nuove.push({ ...rigaDa(c.tre, b), opt: 2, on: false, agg: true });
      return [...resto, ...nuove];
    });
    toast.success(`Inserita la combinazione «${c.etichetta}»${c.modello ? ` (${c.modello})` : ""}${c.due && c.due_touch_id ? " · nella 2ª ipotesi anche il Touch ID" : ""}: controlla i prezzi`);
  }
  function aggiungiVoce(v: VoceProposta, come: "ipotesi" | "aggiungibile" | "fissa") {
    const b = bloccoAttivo;
    if (righe.some((x) => blocco(x) === b && x.voce_id === v.id)) { toast.info("Questa voce è già nel preventivo"); return; }
    setRighe((r) => {
      const riga = rigaDa(v, b);
      if (come === "fissa") return [...r, riga];
      if (come === "aggiungibile") return [...r, { ...riga, opt: nuovoOpt(r, b), agg: true, on: false }];
      const alt = ipotesiDelBlocco(r, b).filter((x) => !x.agg);
      return [...r, { ...riga, opt: nuovoOpt(r, b), on: alt.length === 0, agg: false }];
    });
  }
  // 01/12/2026 (Christian): ARTICOLO DI MAGAZZINO (mouse, tastiera, cavo, alimentatore) scansionato come allo scontrino →
  // voce fissa del blocco attivo con prezzo di vendita IVA compresa e pezzi. Lo stesso articolo letto di nuovo = un pezzo in più.
  // Accettato il preventivo esce dalla giacenza; rifiutato, annullato o tolto rientra (una volta sola, lo fa il server).
  function aggiungiArticolo(a: ArticoloScelto) {
    if (!a.prodotto_id) { toast.error("Non è un articolo del magazzino: usa «Voce fissa» per scriverlo a mano"); return; }
    // 01/12/2026 (Christian, mouse Logitech M185 bloccato): come in Cassa, anche gli articoli col seriale (mouse, cuffie,
    // custodie…) si aggiungono a quantità; restano alla Cassa solo usati e ricondizionati in regime del margine.
    if (a.margine) { toast.error(`«${a.descrizione}» è un usato/ricondizionato in regime del margine: si vende dalla Cassa, non dal preventivo`); return; }
    const b = bloccoAttivo;
    const i = righe.findIndex((x) => blocco(x) === b && x.prodotto_id === a.prodotto_id && x.opt == null);
    if (i >= 0) {
      setRighe((r) => r.map((x, j) => (j === i ? conQuantita(x, (x.qta ?? 1) + 1) : x)));
      toast.success(`${a.descrizione}: un pezzo in più (${(righe[i].qta ?? 1) + 1})`);
      return;
    }
    const pu = a.prezzo_ivato != null && Number.isFinite(a.prezzo_ivato) ? Math.round(a.prezzo_ivato * 100) / 100 : null;
    setRighe((r) => [...r, { t: a.descrizione.toUpperCase(), p: pu ?? "", pu, qta: 1, prodotto_id: a.prodotto_id, codice: a.barcode || a.codice || null,
      opt: null, on: false, b }]);
    const giac = a.gestisce_giacenza && a.giacenza != null ? ` · in magazzino ${a.giacenza}` : "";
    if (a.gestisce_giacenza && a.giacenza != null && a.giacenza <= 0) toast.warning(`«${a.descrizione}» risulta esaurito in magazzino (giacenza ${a.giacenza})`);
    else toast.success(`Aggiunto «${a.descrizione}» ${pu != null ? eur(pu) : "(scrivi il prezzo)"}${giac}`);
  }
  function nuovoBlocco() {
    const b = Math.max(...bb) + 1;
    setBloccoAttivo(b);
    setRighe((r) => [...r, { t: "", p: "", opt: 0, on: true, b }]);
  }
  function aggiungiTesto(t: TestoStandard) {
    if (t.uso === "interno") { onNotaInterna(t.testo); toast.success(`«${t.titolo}» aggiunto alla nota interna`); return; }
    setBz((b) => ({ ...b, note: (b.note ? b.note.trimEnd() + "\n" : "") + t.testo }));
    toast.success(`«${t.titolo}» aggiunto alle note del preventivo${t.prezzi_da_verificare ? " (verifica i prezzi)" : ""}`);
  }
  async function apriTesti() {
    if (testi) { setTesti(null); return; }
    try { setTesti((await assTesti(s.famiglia || "", "")).testi); } catch (e) { toastErrore(e); }
  }
  async function cercaPrev() {
    if (cerca.trim().length < 2) return;
    try { setTrovati(await assPreventivi(cerca)); } catch (e) { toastErrore(e); }
  }


  // 16/12/2026 (63739): non riparabile alla verifica → il preventivo non c'è, non è «rifiutato»
  const statoPrev = accettato ? <Pill tono="verde">accettato</Pill> : s.preventivo_stato === "rifiutato" ? <Pill tono="rosso">{s.riparazione_stato === "non_riparabile" ? "non riparabile alla verifica: nessun preventivo" : "rifiutato"}</Pill>
    : inviato ? <Pill tono="blu">inviato {dataOra(s.preventivo_inviato_il)}{s.preventivo_inviato_da ? ` · ${s.preventivo_inviato_da}` : ""}</Pill>
      : righe.length ? <Pill tono="ambra">da inviare</Pill> : <Pill>da fare</Pill>;

  return (
    <Sezione titolo="Preventivo" icona={<Sparkles />} sottotitolo={statoPrev}
      azioni={<span className="text-sm">Totale proposto <b className="text-base">{eur(tot)}</b> <span className="text-xs text-muted-foreground">IVA compresa</span>
        {soloImponibile && tot > 0 && <> · <b className="text-base text-amber-800 dark:text-amber-300">{eur(Math.round(tot / 1.22 * 100) / 100)} + IVA</b></>}</span>}>
      <div className="space-y-4">
        {/* 12/11/2026 (Christian, 63395): la VERIFICA del tecnico si legge SUBITO qui, senza scendere a fondo pagina */}
        {!!(s.note_verifica || "").trim() && (
          <div className="rounded-lg border-2 border-sky-300 bg-sky-50 px-3 py-2 text-sm text-sky-950 dark:border-sky-800 dark:bg-sky-950/30 dark:text-sky-100" data-testid="verifica-in-preventivo">
            <div className="text-xs font-semibold uppercase tracking-wide text-sky-800 dark:text-sky-300">
              🔎 Verifica del tecnico{s.verifica_chiusa_da || s.tecnico_verifica ? ` · ${s.verifica_chiusa_da || s.tecnico_verifica}` : ""}{s.verifica_chiusa_il ? ` · ${dataOra(s.verifica_chiusa_il)}` : ""}</div>
            <div className="whitespace-pre-wrap font-medium">{s.note_verifica}</div>
          </div>
        )}
        <Campo label="Test in ingresso (diagnosi)">
          {/* 09/11/2026 (Christian, 63352): il test in ingresso lungo si legge tutto: il campo cresce con il testo */}
          <textarea className={`${area} min-h-9 resize-y [field-sizing:content]`} rows={Math.max(1, Math.ceil((bz.diagnosi || "").length / 90))} disabled={ro}
            placeholder="es. SCHEDA LOGICA IN CORTO" value={bz.diagnosi} onChange={(e) => setBz((b) => ({ ...b, diagnosi: e.target.value }))} />
        </Campo>

        {/* 13/11/2026 (Christian, Bagnetti): «lavorano con gli imponibili» → accanto all'importo IVA inclusa anche
            «(€ X + IVA)» in mail, WhatsApp, PDF e pagina del cliente. Default dall'anagrafica (impostazione perenne). */}
        <label className="flex items-center gap-2 text-sm" data-testid="preventivo-imponibile">
          <input type="checkbox" disabled={ro}
            checked={bz.imponibile ?? s.collegamenti?.preventivo_imponibile_cliente ?? false}
            onChange={(e) => setBz((b) => ({ ...b, imponibile: e.target.checked }))} />
          Mostra anche l&apos;importo imponibile + IVA (es. € 368 → € 301,64 + IVA)
          {s.collegamenti?.preventivo_imponibile_cliente && <span className="rounded bg-amber-100 px-1.5 text-xs text-amber-900 dark:bg-amber-900/40 dark:text-amber-100">sempre attivo per questo cliente</span>}
        </label>

        {/* 09/12/2026 (Christian, 63677): per i clienti a imponibile (Bagnetti) deve essere chiarissimo che i prezzi sono + IVA */}
        {soloImponibile && (
          <div className="rounded-lg border-2 border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100" data-testid="avviso-imponibile">
            <div className="font-bold">💼 CLIENTE A IMPONIBILE: ogni prezzo si scrive IMPONIBILE e al cliente si aggiunge l&apos;IVA (es. € 269 + IVA = € 328,18)</div>
            <div className="text-xs">Le voci nuove sono già impostate su «Imponibile + IVA». Per Bagnetti: una sola voce, niente ipotesi in assistenza ufficiale né Touch ID.</div>
            {vociIvaCompresa > 0 && (
              <div className="mt-1 flex flex-wrap items-center gap-2 font-semibold text-red-700 dark:text-red-400">
                ⚠️ {vociIvaCompresa === 1 ? "1 voce è" : `${vociIvaCompresa} voci sono`} ancora IVA COMPRESA
                {!ro && <Button size="xs" variant="outline" onClick={() => setBz((b) => ({ ...b, righe: b.righe.map((x) => (eArticolo(x) ? x : { ...x, iva: true })) }))}>Metti tutte «Imponibile + IVA»</Button>}
              </div>
            )}
          </div>
        )}

        {bb.map((b) => (
          <Blocco key={b} b={b} righe={righe} ro={ro} attivo={b === bloccoAttivo} onAttiva={() => setBloccoAttivo(b)} soloImponibile={soloImponibile}
            accettato={accettato || (b < Math.max(...bb) && s.preventivo_stato !== "da_fare")}
            upd={upd} togli={togli} setRighe={setRighe} />
        ))}
        {!ro && (
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="outline" onClick={() => setRighe((r) => [...r, { t: "", p: "", opt: nuovoOpt(r, bloccoAttivo), on: ipotesiDelBlocco(r, bloccoAttivo).filter((x) => !x.agg).length === 0, b: bloccoAttivo }])}><Plus />Ipotesi</Button>
            <Button size="sm" variant="outline" onClick={() => setRighe((r) => [...r, { t: "", p: "", opt: nuovoOpt(r, bloccoAttivo), agg: true, on: false, b: bloccoAttivo }])}><Plus />Ipotesi aggiungibile</Button>
            <Button size="sm" variant="outline" onClick={() => setRighe((r) => [...r, { t: "", p: "", opt: null, on: false, b: bloccoAttivo }])}><Plus />Voce fissa</Button>
            {/* 29/10/2026 (Christian): SCONTO / ASSISTENZA DI CORTESIA = riga con importo negativo (anche tutto il totale → € 0) */}
            <Button size="sm" variant="outline" className="border-rose-300 text-rose-800" title="Riga con importo NEGATIVO: sconto oppure assistenza di cortesia (per azzerare il totale metti tutto l'importo)"
              onClick={async () => {
                const tipo = await chiediTesto({ titolo: "Sconto / assistenza di cortesia", etichetta: "Descrizione della riga (es. SCONTO, ASSISTENZA DI CORTESIA)", iniziale: "ASSISTENZA DI CORTESIA", righe: 1, ok: "Avanti" });
                if (tipo === null) return;
                const imp = await chiediTesto({ titolo: "Importo dello sconto", etichetta: "Euro (positivo: verrà messo in negativo). Per azzerare scrivi il totale", righe: 1, ok: "Aggiungi la riga" });
                // 05/12/2026 (revisione Apple): «1.200,00» non diventa più «nessun numero» (riga non aggiunta in silenzio)
                const n = leggiImporto(imp || "");
                if (n == null || !Number.isFinite(n) || n <= 0) { if (imp?.trim()) toast.error(`Importo non leggibile: «${imp}» (scrivi ad esempio 1200,50)`); return; }
                setRighe((r) => [...r, { t: (tipo.trim() || "SCONTO").toUpperCase(), p: -Math.abs(n), opt: null, on: false, b: bloccoAttivo }]);
              }}><Plus />Sconto / cortesia</Button>
            {accettato && <Button size="sm" variant="outline" onClick={nuovoBlocco} title="Dopo l'accettazione: es. riparata la logica, trovata la batteria da sostituire"><Plus />Preventivo aggiuntivo</Button>}
            {!ro && onConcordato && <Button size="sm" variant="outline" className="border-emerald-400 text-emerald-800" onClick={onConcordato}
              title="Hai cambiato le voci (alternativa, upgrade, prezzo diverso) e il cliente le ha già approvate, anche a voce o su WhatsApp: si salva e il preventivo resta/diventa ACCETTATO">✏️ Alternativa / upgrade concordato col cliente</Button>}
          </div>
        )}

        {/* 01/12/2026 (Christian): articolo che abbiamo in vendita, col lettore dei codici a barre come allo scontrino */}
        {!ro && (
          <div className="rounded-xl border-2 border-dashed border-teal-300 p-3 dark:border-teal-800" data-testid="preventivo-articolo-magazzino">
            <div className="mb-1.5 flex flex-wrap items-center gap-2 text-sm font-semibold"><Package className="size-5 text-teal-600" />Aggiungi articolo di magazzino
              <span className="text-xs font-normal text-muted-foreground">mouse, tastiera, cavo, alimentatore… — se il preventivo viene accettato si scarica dal magazzino</span></div>
            <CercaArticolo onScelto={aggiungiArticolo} placeholder="Spara il codice a barre o cerca l'articolo (nome, codice)…" />
          </div>
        )}

        {/* 24/10/2026 (Christian): la spedizione è una voce del preventivo ben visibile, non un selettore grigio */}
        {(() => {
          const attiva = !!bz.spedizione_tipo && bz.spedizione_tipo !== "nessuna";
          return (
            <div className={`rounded-xl border-2 p-3 ${attiva ? "border-indigo-300 bg-indigo-50/70 dark:border-indigo-800 dark:bg-indigo-950/30" : "border-dashed"}`}>
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-2 text-sm font-semibold"><Truck className="size-5 text-indigo-600" />Spedizione con il nostro corriere</span>
                <Scelta disabled={ro} valore={bz.spedizione_tipo || "nessuna"} opzioni={SPEDIZIONI.map(([k, l]) => [k, l])}
                  onChange={(v) => setBz((x) => ({ ...x, spedizione_tipo: v, spedizione_importo: v === "nessuna" ? x.spedizione_importo : (x.spedizione_importo || spedDefault) }))} />
                {attiva && (
                  <span className="ml-auto inline-flex items-center gap-1.5 text-sm font-semibold">€
                    <input className={`${campo} h-9 w-24 text-right text-base font-bold`} disabled={ro} inputMode="decimal" value={bz.spedizione_importo ?? ""} onChange={(e) => setBz((x) => ({ ...x, spedizione_importo: pulisciImporto(e.target.value) }))} />
                    <span className="text-xs font-normal text-muted-foreground">nel totale</span></span>
                )}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">{attiva ? "Va nel preventivo come voce a parte (di solito 28 € A/R; cambia con dimensioni e peso)." : "Nessuna spedizione: il cliente porta e ritira in negozio, o usa il suo corriere."}</div>
            </div>
          );
        })()}

        {/* totale ben in vista */}
        <div className="flex flex-wrap items-center justify-end gap-3 rounded-xl bg-foreground px-4 py-2.5 text-background">
          <span className="text-sm opacity-80">{accettato ? "Totale accettato" : "Totale con l'ipotesi proposta"}{bz.spedizione_tipo && bz.spedizione_tipo !== "nessuna" ? " (spedizione compresa)" : ""}</span>
          <span className="text-2xl font-bold tabular-nums">{eur(tot)}</span>
          <span className="text-xs opacity-70">IVA compresa</span>
        </div>

        {!ro && (
          <div className="rounded-xl border">
            <button type="button" onClick={() => setListino((x) => !x)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium hover:bg-muted/50">
              {listino ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}<ListPlus className="size-4" />Aggiungi voci dal listino
              <span className="text-xs font-normal text-muted-foreground">(voci del modello, combinazioni 1ª + 2ª ipotesi)</span></button>
            {listino && (
              <div className="border-t p-3">
                <VociPreventivo idScheda={s.id} modelloScheda={attuale.modello || attuale.prodotto || ""} attuale={attuale}
                  chiave={`${attuale.modello}|${attuale.prodotto}|${attuale.famiglia}|${attuale.anno}`}
                  accettato={accettato} bloccoAggiuntivo={bloccoAttivo > 0} onCombo={inserisciCombo} onVoce={aggiungiVoce} />
              </div>
            )}
          </div>
        )}

        {/* 26/10/2026 (Christian): «Trova il mio» attivo → si scrive nel preventivo, così chi accetta sa già che dovrà disattivarlo */}
        {/* 12/11/2026 (Christian, 63395): vale anche quando lo scrive il tecnico nella verifica («FMM da disabilitare»), e
            l'avviso si può sempre aggiungere: serve per QUALSIASI riparazione, non solo per l'assistenza ufficiale */}
        {!ro && !/TROVA IL MIO/i.test(bz.note || "") && (
          (s.trova_il_mio === "attivo" || s.riparazione_stato === "disabilitare_trova" || /\bFMM\b|TROVA IL MIO|DOV'?È|FIND MY/i.test(s.note_verifica || "")) ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
            <span>🔒 «Trova il mio» è attivo: scrivilo nel preventivo, così accettando il cliente sa già che dovrà disattivarlo (per qualsiasi riparazione).</span>
            <Button size="xs" className="ml-auto" onClick={() => { setBz((b) => ({ ...b, note: (b.note ? b.note.trimEnd() + "\n" : "") + AVVISO_TROVA })); toast.success("Avviso «Trova il mio» inserito nelle note del preventivo: salva la scheda"); }}>
              Inserisci nel preventivo l&apos;avviso «Trova il mio»</Button>
          </div>
          ) : (
            <Button size="xs" variant="outline" className="border-amber-300 text-amber-800"
              onClick={() => { setBz((b) => ({ ...b, note: (b.note ? b.note.trimEnd() + "\n" : "") + AVVISO_TROVA })); toast.success("Avviso «Trova il mio» inserito nelle note del preventivo: salva la scheda"); }}>
              🔒 Aggiungi l&apos;avviso «Trova il mio» da disattivare</Button>
          )
        )}
        <Campo label="Note per il cliente (testi standard)">
          <textarea className={area} rows={bz.note ? Math.min(10, bz.note.split("\n").length + 1) : 2} disabled={ro} value={bz.note} onChange={(e) => setBz((b) => ({ ...b, note: e.target.value }))}
            placeholder="Si aggiungono con «Testi standard» (non sostituiscono quello che c'è)" />
        </Campo>

        {!ro && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button size="sm" variant="outline" onClick={apriTesti}><BookText />Testi standard</Button>
            <Button size="sm" variant="outline" onClick={onStessoModello}><Copy />Stesso modello</Button>
            <div className="flex items-center gap-1">
              <input className={`${campo} h-8 w-56`} placeholder="Cerca nello storico: «air 2020 logica»" value={cerca} onChange={(e) => setCerca(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") cercaPrev(); }} />
              <Button size="sm" variant="outline" onClick={cercaPrev}><Search /></Button>
            </div>
            <Button className="ml-auto h-10 px-4 text-sm font-semibold" disabled={!righe.length} onClick={onInvia}>
              <Send />{inviato || accettato || s.preventivo_stato === "rifiutato" ? "INVIA AGGIORNAMENTO" : "INVIA PREVENTIVO"}</Button>
          </div>
        )}
        {!ro && <div className="text-right text-[11px] text-muted-foreground">Invio sempre per mail (con il PDF) e WhatsApp. Prezzi IVA compresa.</div>}

        {testi && (
          <div className="max-h-80 overflow-y-auto rounded-lg border">
            <div className="sticky top-0 flex items-center justify-between border-b bg-background px-3 py-1.5 text-xs font-semibold">Testi standard — clic per aggiungere
              <button onClick={() => setTesti(null)}><X className="size-3.5" /></button></div>
            {testi.map((t) => (
              <button key={t.id} type="button" onClick={() => aggiungiTesto(t)} className="block w-full border-b px-3 py-2 text-left text-sm last:border-0 hover:bg-muted">
                <span className="flex items-center gap-2"><b>{t.titolo}</b>{t.uso === "interno" && <Pill>nota interna</Pill>}{t.prezzi_da_verificare && <Pill tono="ambra">prezzi da verificare</Pill>}</span>
                <span className="line-clamp-2 whitespace-pre-line text-xs text-muted-foreground">{t.testo}</span>
              </button>
            ))}
          </div>
        )}
        {trovati && (
          <div className="max-h-72 overflow-y-auto rounded-lg border p-2 text-xs">
            <div className="mb-1 flex items-center gap-2">{trovati.sintesi ? <>Trovati {trovati.sintesi.n}: min {eur(trovati.sintesi.min)} · mediana <b>{eur(trovati.sintesi.mediana)}</b> · max {eur(trovati.sintesi.max)} — verificare su GSX</> : "Nessun preventivo"}
              <button className="ml-auto" onClick={() => setTrovati(null)}><X className="size-3.5" /></button></div>
            {trovati.preventivi.map((p) => (
              <div key={p.id} className="flex gap-2 border-t py-1">
                <span className="w-14 shrink-0 tabular-nums">{p.sigla}</span>
                <span className="flex-1"><b>{p.modello || p.prodotto}</b> — {p.preventivo_testo}</span>
                <span className="shrink-0">{eur(p.totale_lavorazione ?? p.preventivo_totale)}</span>
                {!ro && <button className="shrink-0 underline" onClick={() => { setRighe((r) => [...r.filter((x) => blocco(x) !== bloccoAttivo), ...parseEstimate(p.preventivo_testo || "").map((x) => ({ ...x, b: bloccoAttivo }))]); toast.success("Preventivo copiato: controlla i prezzi"); }}>usa</button>}
              </div>
            ))}
          </div>
        )}
      </div>
    </Sezione>
  );
}

function Blocco({ b, righe, ro, attivo, onAttiva, upd, togli, setRighe, accettato, soloImponibile }: {
  b: number; righe: EstimateLine[]; ro: boolean; attivo: boolean; onAttiva: () => void; accettato: boolean; soloImponibile: boolean;
  upd: (i: number, k: keyof EstimateLine, v: unknown) => void; togli: (i: number) => void; setRighe: (f: (r: EstimateLine[]) => EstimateLine[]) => void;
}) {
  const fisse = righe.map((r, i) => ({ r, i })).filter((x) => blocco(x.r) === b && x.r.opt == null);
  const ips = ipotesiDelBlocco(righe, b);
  if (!fisse.length && !ips.length && b === 0) {
    return <div className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">Nessuna voce: scegli l&apos;intervento qui sopra e «Proponi 1ª + 2ª ipotesi», oppure aggiungi le voci a mano.</div>;
  }
  return (
    <div className={`space-y-2 ${b > 0 ? "rounded-lg border-2 border-dashed border-amber-300 p-2" : ""}`} onClick={onAttiva}>
      {b > 0 && <div className="flex items-center gap-2 text-sm font-semibold">Preventivo aggiuntivo {b > 1 ? b : ""}{attivo && !ro && <Pill tono="ambra">le voci nuove vanno qui</Pill>}</div>}
      {/* 28/10/2026 (63224): voce nuova su un preventivo accettato → il backend la mette da sola nel preventivo aggiuntivo */}
      {accettato && !ro && b === Math.max(...blocchi(righe)) && <div className="rounded-md bg-emerald-50 px-2 py-1 text-xs text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">✓ Già accettato dal cliente: una voce NUOVA scritta qui va da sola nel <b>preventivo aggiuntivo</b> (il cliente accetta o rifiuta solo quella). Per un&apos;alternativa già approvata usa «Alternativa / upgrade concordato».</div>}
      {fisse.length > 0 && (
        <div className="space-y-1.5 rounded-xl border-2 border-amber-300 bg-amber-50/60 p-2.5 dark:border-amber-800 dark:bg-amber-950/20">
          <div className="text-xs font-semibold">Voci fisse <span className="font-normal text-muted-foreground">— si sommano sempre</span></div>
          {fisse.map(({ r, i }) => <Riga key={i} r={r} i={i} ro={ro} upd={upd} togli={togli} soloImponibile={soloImponibile} />)}
        </div>
      )}
      {ips.map((ip) => (
        <div key={ip.opt} className={`rounded-xl border-2 p-2.5 ${ip.scelta
          ? (ip.agg ? "border-violet-300 bg-violet-50/60 dark:bg-violet-950/20" : accettato ? "border-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/30" : "border-blue-400 bg-blue-50/60 dark:bg-blue-950/30")
          : "border-slate-200 bg-slate-50/50 opacity-90 dark:border-slate-700 dark:bg-slate-900/30"}`}>
          <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs">
            {ip.agg ? (
              <label className="flex items-center gap-1.5 font-semibold"><input type="checkbox" disabled={ro} checked={ip.scelta} onChange={(e) => setRighe((rr) => rr.map((x) => (blocco(x) === b && x.opt === ip.opt ? { ...x, on: e.target.checked } : x)))} />
                {ip.n}ª IPOTESI — aggiungibile</label>
            ) : (
              <label className="flex items-center gap-1.5 font-semibold"><input type="radio" disabled={ro} checked={ip.scelta} onChange={() => setRighe((rr) => scegliIpotesi(rr, b, ip.opt))} />
                {ip.n}ª IPOTESI</label>
            )}
            <span className="text-muted-foreground">{accettato && ip.scelta ? <Pill tono="verde">ACCETTATA</Pill> : ip.agg ? "si somma all'ipotesi scelta" : ip.scelta ? "quella proposta (nel totale)" : "alternativa"}</span>
            <span className={`ml-auto font-bold tabular-nums ${ip.scelta ? "text-lg" : "text-sm text-muted-foreground"}`}>{eur(ip.totale)}</span>
            {!ro && <Button size="xs" variant="ghost" onClick={() => setRighe((rr) => [...rr, { t: "", p: "", opt: ip.opt, on: ip.scelta, agg: ip.agg, b }])} title="Altra voce nella stessa ipotesi"><Plus />voce</Button>}
            {/* 09/11/2026 (Christian, 63351): un'ipotesi (anche aggiungibile) diventa voce fissa, sempre nel totale */}
            {!ro && <Button size="xs" variant="ghost" title="Trasforma questa ipotesi in voce fissa (sempre nel totale)"
              onClick={() => setRighe((rr) => rr.map((x) => (blocco(x) === b && x.opt === ip.opt ? { ...x, opt: null, agg: false, on: false } : x)))}>→ voce fissa</Button>}
          </div>
          <div className="space-y-1.5">{ip.righe.map(({ r, i }) => <Riga key={i} r={r} i={i} ro={ro} upd={upd} togli={togli} soloImponibile={soloImponibile} />)}</div>
        </div>
      ))}
    </div>
  );
}

function Riga({ r, i, ro, upd, togli, etichetta, soloImponibile }: { r: EstimateLine; i: number; ro: boolean; upd: (i: number, k: keyof EstimateLine, v: unknown) => void; togli: (i: number) => void; etichetta?: string; soloImponibile?: boolean }) {
  const conPrezzo = r.p !== "" && r.p != null;
  // 14/12/2026 (lotto 3 punto 5): il prezzo resta com'è scritto («1.234,50»); lo leggono parseDec qui e leggi_importo nel
  // server con la stessa regola. Prima la virgola diventava punto mentre si scriveva e «1.234,5» finiva in «1.234.5» = 0.
  const prezzoErrato = conPrezzo && typeof r.p === "string" && Number.isNaN(parseDec(r.p)) && !aMeta(r.p);
  const sbagliata = !!soloImponibile && !r.iva && !eArticolo(r) && conPrezzo;
  return (
    <div className="space-y-1">
      <div className="flex items-start gap-1.5">
        {etichetta && <span className="mt-2.5 w-16 shrink-0 text-[11px] text-muted-foreground">{etichetta}</span>}
        <textarea className={`${area} min-h-9 flex-1 resize-y [field-sizing:content]`} rows={Math.max(1, Math.ceil(r.t.length / 70))} disabled={ro} value={r.t} placeholder="Descrizione della voce" onChange={(e) => upd(i, "t", e.target.value)} />
        {/* 01/12/2026: articolo di magazzino → pezzi (il prezzo della riga = prezzo del pezzo × pezzi) */}
        {eArticolo(r) && (
          <label className="flex w-16 shrink-0 flex-col text-[10px] text-muted-foreground" title="Pezzi">pz
            <input className={`${campo} h-8 text-center font-semibold tabular-nums`} disabled={ro} type="number" min={1} max={99} value={r.qta ?? 1}
              onChange={(e) => { const n = conQuantita(r, Number(e.target.value)); upd(i, "qta", n.qta); upd(i, "p", n.p); }} /></label>
        )}
        {/* 09/12/2026 (Christian, 63677): sopra il prezzo si legge SEMPRE cosa è: IVA COMPRESA oppure IMPONIBILE (+ IVA) */}
        <div className="flex w-28 shrink-0 flex-col items-end">
          <span className={`text-[10px] font-bold uppercase tracking-wide ${r.iva ? "text-amber-700 dark:text-amber-400" : sbagliata ? "text-red-600" : "text-muted-foreground"}`} data-testid="tipo-prezzo">
            {r.iva ? "imponibile + IVA" : "IVA compresa"}</span>
          <div className="relative w-full">
            <span className="pointer-events-none absolute left-2 top-2 text-sm text-muted-foreground">€</span>
            <input className={`${campo} pl-5 text-right font-semibold tabular-nums ${prezzoErrato ? "border-2 border-red-600 bg-red-50" : r.iva ? "border-2 border-amber-500" : sbagliata ? "border-2 border-red-500" : ""}`} disabled={ro} inputMode="decimal" value={r.p ?? ""} aria-invalid={prezzoErrato || undefined} onChange={(e) => upd(i, "p", pulisciImporto(e.target.value))} />
          </div>
        </div>
        {!ro && <button type="button" title="Togli la voce" className="mt-1.5 rounded p-1 text-muted-foreground hover:bg-muted hover:text-red-600" onClick={() => togli(i)}><Trash2 className="size-4" /></button>}
      </div>
      <div className={`flex flex-wrap items-center justify-end gap-2 text-xs text-muted-foreground ${etichetta ? "pl-[70px]" : ""}`}>
        {eArticolo(r) && (
          <span className="mr-auto rounded bg-teal-100 px-1.5 py-0.5 font-medium text-teal-900 dark:bg-teal-900/40 dark:text-teal-100" data-testid="riga-articolo">
            📦 Articolo di magazzino{r.codice ? ` · ${r.codice}` : ""}{r.pu != null ? ` · ${eur(r.pu)} al pezzo` : ""} · si scarica se accettato</span>
        )}
        <select className="h-7 rounded border bg-background px-1" disabled={ro} value={r.nota || ""} onChange={(e) => upd(i, "nota", e.target.value || null)}>
          <option value="">recupero dati: —</option>{NOTE_RECUPERO.map((n) => <option key={n} value={n}>{n}</option>)}</select>
        <label className="flex items-center gap-1" title="Prezzo barrato: «scontato da € …» (non si somma)">scontato da €
          <input className="h-7 w-16 rounded border bg-background px-1 text-right" disabled={ro} inputMode="decimal" value={r.listino ?? ""} onChange={(e) => { const n = parseDec(e.target.value); if (n !== null && Number.isNaN(n)) return; upd(i, "listino", n); }} /></label>
        {/* 09/12/2026 (Christian, 63677): prima era un piccolo «+IVA» che non si notava → scelta a due pulsanti ben visibile */}
        <div className="flex overflow-hidden rounded-md border text-xs font-semibold" role="group" aria-label="Tipo di prezzo" data-testid="scelta-iva">
          <button type="button" disabled={ro} onClick={() => upd(i, "iva", false)}
            className={`px-2 py-1 ${!r.iva ? "bg-slate-700 text-white dark:bg-slate-300 dark:text-slate-900" : "bg-background text-muted-foreground hover:bg-muted"}`}>IVA compresa</button>
          <button type="button" disabled={ro} onClick={() => upd(i, "iva", true)}
            className={`border-l px-2 py-1 ${r.iva ? "bg-amber-500 text-white" : "bg-background text-muted-foreground hover:bg-muted"}`}>Imponibile + IVA</button>
        </div>
        {r.iva && conPrezzo && <span className="rounded bg-amber-100 px-2 py-0.5 text-sm font-bold text-amber-900 dark:bg-amber-900/40 dark:text-amber-100">{eur(Number(r.p))} + IVA = {eur(rowTotal(r))}</span>}
        {sbagliata && <span className="rounded bg-red-100 px-2 py-0.5 text-sm font-bold text-red-800 dark:bg-red-950/40 dark:text-red-300">⚠️ cliente a imponibile: questa voce va «Imponibile + IVA»</span>}
      </div>
    </div>
  );
}


// 26/10/2026 (Christian): avviso da mettere nel preventivo quando «Trova il mio» è attivo (va nel PDF del cliente)
export const AVVISO_TROVA = "IMPORTANTE: SUL DISPOSITIVO È ATTIVO «TROVA IL MIO» (DOV'È). ACCETTANDO IL PREVENTIVO, PER PROCEDERE CON LA RIPARAZIONE DOVRÀ "
  + "ABILITARE LA RIPARAZIONE DA DOV'È (RIPARAZIONE O PERMUTA) OPPURE RIMUOVERE IL DISPOSITIVO DAL SUO ACCOUNT: LE INVIEREMO LE ISTRUZIONI. "
  + "FINCHÉ NON È FATTO NON SI PUÒ PROCEDERE.";
