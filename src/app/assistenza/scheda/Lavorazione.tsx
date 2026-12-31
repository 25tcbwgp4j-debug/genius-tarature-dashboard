"use client";

// LAVORAZIONE (05/10/2026, specifica §2-3): ricambi (disponibile / in attesa con data d'arrivo e dove è stato ordinato:
// NOTA INTERNA), tecnico della verifica e sue note, tecnico della riparazione e sue note, LAVORAZIONE EFFETTUATA
// (precompilata dall'ipotesi accettata), totale, esito. Tutto ciò che è interno non va mai sui PDF del cliente.
import { dec0, parseDec, pulisciImporto } from "@/lib/importi";
import { chiediTesto, conferma } from "@/components/Conferma";
import { Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { eur, KIT_ADESIVI, type Scheda, type VoceLavorazione, type VoceSoloFattura } from "@/lib/assistenza";
import { cn } from "@/lib/utils";
import { Campo, Pill, Scelta, Sezione, area, campo } from "./ui";
import { rifMargine } from "@/app/fatturazione/util";
import { oggiRoma } from "@/lib/date";

type V = <K extends keyof Scheda>(k: K) => Scheda[K] | undefined;

// 14/12/2026 (D7, lotto 3 punto 6): `roImporti` = scheda pagata/fatturata per l'operatore → testo della lavorazione, totale e voci
// in sola lettura (il server li rifiuta comunque, 409); il resto (tecnici, note interne, presso il cliente) resta com'era.
export function Lavorazione({ s, v, set, ro, roImporti = false, tecnici, busy, onNonFatta, onPressoCliente }: { s: Scheda; v: V; set: (k: keyof Scheda, val: unknown) => void; ro: boolean; roImporti?: boolean; tecnici: string[]; busy: boolean;
  onNonFatta: (chiave: string, nonFatta: boolean) => void;
  onPressoCliente: (azione: "riconsegnato" | "annulla" | "richiedi" | "riportato") => void;
}) {
  const tl = v("totale_lavorazione");
  // 27/10/2026 (63182): con i totali vuoti vale il totale ricavato dal backend (voci accettate + spedizione)
  // 18/12/2026 (Christian): + le voci SOLO IN FATTURA (kit adesivi), che non stanno nel totale della lavorazione né nel preventivo
  const vsf = (v("voci_solo_fattura") as VoceSoloFattura[] | null | undefined) || [];
  const extra = soloFatturaValide(s, String(v("esito") || "")) ? vsf.reduce((n, r) => n + (Number(r.p) || 0), 0) : 0;
  const base = tl !== null && tl !== undefined && String(tl) !== "" ? Number(tl)
    : (s.preventivo_totale ?? (Number(s.totale_dovuto || 0) - Number(s.totale_solo_fattura || 0)));
  const tot = Math.round((Number(base || 0) + extra) * 100) / 100;
  const acc = Number(v("acconto") || 0);
  const saldo = Number(tot || 0) - acc;
  const T = (k: keyof Scheda, l: string, extra: React.ComponentProps<"input"> = {}) => (
    <Campo label={l}><input className={campo} disabled={ro} value={(v(k) as string) ?? ""} onChange={(e) => set(k, e.target.value)} {...extra} /></Campo>
  );
  const Tec = (k: "tecnico_verifica" | "tecnico_riparazione", l: string) => (
    <Campo label={l}>
      <input className={campo} disabled={ro} list="tecnici-assistenza" value={(v(k) as string) || ""} placeholder="sigla" onChange={(e) => set(k, e.target.value.toUpperCase())} />
    </Campo>
  );
  return (
    <Sezione titolo="Lavorazione" icona={<Wrench />} sottotitolo={s.preventivo_stato === "accettato" ? <Pill tono="verde">in riparazione</Pill> : null}>
      <datalist id="tecnici-assistenza">{tecnici.map((t) => <option key={t} value={t} />)}</datalist>
      <div className="space-y-3">
        <VociLavorazione voci={s.voci_lavorazione || []} modificabile={!ro && !roImporti && s.stato === "accettato" && s.riparazione_stato !== "non_riparabile"} busy={busy} onNonFatta={onNonFatta} />
        {/* 26/10/2026 (Christian): la lavorazione a tutta larghezza (prima stava accanto alla colonna stretta) */}
        <div className="grid gap-3">
          <div className="space-y-2">
          <Campo label="Lavorazione effettuata (va al cliente)" aiuto={s.preventivo_stato === "accettato" ? "Precompilata con l'ipotesi accettata e il suo importo: correggi se serve." : undefined}>
            {/* 26/10/2026 (Christian, 63079): riquadro grande, si legge tutto il testo (anche le righe lunghe) */}
            <textarea className={`${area} min-h-[160px] resize-y text-[14px] leading-relaxed`} disabled={ro || roImporti} value={(v("lavorazione") as string) || ""} onChange={(e) => set("lavorazione", e.target.value)}
              rows={Math.min(40, Math.max(6, String(v("lavorazione") || "").split("\n").reduce((n, r) => n + Math.max(1, Math.ceil(r.length / 120)), 0) + 1))} />
          </Campo>
          {/* 26/10/2026 (Christian, 63123): AirPods con cuffia o custodia sostituita → il cliente deve disassociarle e riassociarle */}
          {!ro && avvisoAirpods(s, String(v("lavorazione") || "")) && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
              <span>🎧 AirPods con un componente sostituito: aggiungo alla lavorazione l&apos;avviso per il cliente (disassociare e riassociare)?</span>
              <Button size="xs" className="ml-auto" onClick={() => set("lavorazione", `${String(v("lavorazione") || "").trimEnd()}\n${NOTA_AIRPODS}`.trim())}>Aggiungi l&apos;avviso</Button>
            </div>
          )}
          </div>
          {/* 04/11/2026 (Christian): totali su una riga, non uno sopra l'altro */}
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Campo label="Totale lavorazione € (IVA compresa)">
              <input className={`${campo} text-right font-semibold`} inputMode="decimal" disabled={ro || roImporti} value={v("totale_lavorazione") ?? ""} onChange={(e) => set("totale_lavorazione", pulisciImporto(e.target.value))} />
            </Campo>
            {/* 15/11/2026 (piano 5.3, backend 16f64e1): l'acconto non si cambia più dal salvataggio della scheda (400): si registra con «Acconto» */}
            <Campo label="Acconto €">
              <input className={`${campo} text-right`} inputMode="decimal" disabled readOnly value={v("acconto") ?? ""} title="L'acconto si registra con il pulsante «Acconto» (resta nel registro)" />
            </Campo>
            <Campo label="Esito">
              <select className={campo} disabled={ro} value={(v("esito") as string) || ""} onChange={(e) => set("esito", e.target.value)}>
                <option value="">—</option><option value="EFFETTUATO">Effettuato</option><option value="NEGATIVO">Negativo</option><option value="DA ULTIMARE">Da ultimare</option></select>
            </Campo>
            {/* 24/10/2026: se la scheda risulta pagata (scontrino, fattura, bonifico) il saldo non si mostra come «da pagare» */}
            {s.pagata ? (
              <div className="rounded-md bg-emerald-50 px-2.5 py-2 text-sm text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100">Totale <b>{eur(tot)}</b> · <b>PAGATA</b><br /><span className="text-xs">vedi «Documenti, pagamento e spedizioni»</span></div>
            ) : (
              <div className={`rounded-md px-2.5 py-2 text-sm ${saldo > 0 ? "bg-amber-50 text-amber-950 dark:bg-amber-950/30 dark:text-amber-100" : "bg-muted/50"}`}>Totale <b>{eur(tot)}</b> · acconto {eur(acc)}<br />{saldo > 0 ? "DA PAGARE" : "SALDO"} <b className="text-base">{eur(saldo)}</b></div>
            )}
          </div>
          <VociSoloFattura voci={vsf} valide={soloFatturaValide(s, String(v("esito") || ""))} ro={ro || roImporti} onCambia={(x) => set("voci_solo_fattura", x)} />
        </div>
        {/* 27/10/2026 (Christian, 63121): dispositivo SOSTITUITO (iPhone, iPad, Pencil…) → nuovo seriale/IMEI, comunicato al cliente
            in evidenza in pronto, consuntivo, spedizione (mail, WhatsApp e PDF) */}
        <div className="rounded-lg border border-sky-300 bg-sky-50/60 p-3 dark:border-sky-900 dark:bg-sky-950/20">
          <div className="mb-1 text-sm font-semibold">🔁 Dispositivo sostituito: nuovo numero di serie</div>
          <div className="grid gap-2 sm:grid-cols-2">
            {T("seriale_nuovo", "Nuovo seriale", { placeholder: s.seriale ? `sostituisce ${s.seriale}` : "es. F4GXK2LMN0D2" })}
            {T("imei_nuovo", "Nuovo IMEI (iPhone / iPad cellular)", { inputMode: "numeric", placeholder: s.imei ? `sostituisce ${s.imei}` : "" })}
          </div>
          {(v("seriale_nuovo") || v("imei_nuovo")) && <p className="mt-1 text-xs text-muted-foreground">Il cliente lo riceve in evidenza nel pronto / consuntivo / spedizione (mail, WhatsApp e PDF).</p>}
        </div>
        {/* 24/10/2026: dispositivo lasciato in CONTO VENDITA (sezione del cruscotto) */}
        <div className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
          <label className="flex items-center gap-1.5 text-sm font-medium">
            <input type="checkbox" className="size-4" disabled={ro} checked={!!v("conto_vendita")} onChange={(e) => set("conto_vendita", e.target.checked)} />
            In conto vendita
          </label>
          {!!v("conto_vendita") && (() => {
            // 27/10/2026 (Christian, 63247): vendita − CARICO (al proprietario) − lavorazioni = MARGINE Genius.
            // Alla vendita: regime del margine (N5) → IVA 22% compresa sulla differenza vendita − carico
            const n = (k: keyof Scheda) => dec0(v(k));
            const prezzo = n("conto_vendita_prezzo"), carico = n("conto_vendita_carico"), lav = Number(s.totale_dovuto || 0);
            const marg = Math.round((prezzo - carico - lav) * 100) / 100, diff = Math.round((prezzo - carico) * 100) / 100;
            const iva = Math.round(Math.max(diff, 0) * 22 / 122 * 100) / 100;
            return (<>
              <div className="w-36">{T("conto_vendita_prezzo", "Prezzo di vendita €", { type: "number", min: 0, step: 1 })}</div>
              <div className="w-40">{T("conto_vendita_carico", "Prezzo di carico € (al proprietario)", { type: "number", min: 0, step: 1 })}</div>
              {s.conto_vendita_valutazione != null && <div className="text-sm"><div className="text-xs text-muted-foreground">Valutazione concordata</div>{eur(Number(s.conto_vendita_valutazione))}</div>}
              {prezzo > 0 && <div className="basis-full rounded-md bg-muted/50 px-3 py-2 text-sm">
                <div className="grid max-w-md grid-cols-[1fr_auto] gap-x-4 gap-y-0.5">
                  <span>Prezzo di vendita</span><span className="text-right tabular-nums">{eur(prezzo)}</span>
                  <span>− Prezzo di carico (va al proprietario)</span><span className="text-right tabular-nums">{carico > 0 ? eur(carico) : <i className="font-semibold text-red-700">da scrivere</i>}</span>
                  <span>− Lavorazioni della scheda</span><span className="text-right tabular-nums">{eur(lav)}</span>
                  <b>= Margine Genius</b><b className={`text-right tabular-nums ${marg < 0 ? "text-red-700" : "text-emerald-700"}`}>{eur(marg)}</b>
                </div>
                <div className="mt-1 text-xs text-muted-foreground">Alla vendita (scontrino o fattura): regime del margine {rifMargine(oggiRoma())} — al proprietario {eur(carico)}, sulla differenza {eur(diff)} (lavorazioni + margine) IVA 22% compresa {eur(iva)}, non esposta.</div>
              </div>}
              {s.conto_vendita_sito && <a className="basis-full text-xs text-blue-700 underline" href={s.conto_vendita_sito.url} target="_blank" rel="noreferrer">
                Sul sito: {s.conto_vendita_sito.descrizione} · {eur(s.conto_vendita_sito.prezzo)}{s.conto_vendita_sito.codice ? ` · Cod. ${s.conto_vendita_sito.codice}` : ""} (agg. {s.conto_vendita_sito.aggiornato.split("-").reverse().join("/")})</a>}
            </>);
          })()}
        </div>
        <PressoCliente s={s} ro={ro} busy={busy} onAzione={onPressoCliente} />
        <div className="space-y-2 rounded-lg border p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">Ricambi</span>
            <Scelta piccolo disabled={ro} valore={(v("ricambi_stato") as string) || "non_servono"}
              opzioni={[["non_servono", "Non servono"], ["disponibile", "Disponibile"], ["in_attesa", "In attesa"]]} onChange={(x) => set("ricambi_stato", x)} />
          </div>
          {v("ricambi_stato") === "in_attesa" && (
            <div className="grid gap-2 sm:grid-cols-[150px_1fr]">
              {T("ricambi_arrivo_previsto", "Arrivo previsto", { type: "date" })}
              {T("ricambi_fornitore", "Ordinato da (interno)", { placeholder: "es. eBay, Mobilax, Bagnetti…" })}
            </div>
          )}
          {v("ricambi_stato") && v("ricambi_stato") !== "non_servono" && T("ricambi_nota", "Nota ricambi (interna)")}
        </div>
        {/* 24/10/2026 (Christian): tecnici e note tecniche interne a richiesta (sono anche in «Verifica e riparazione») */}
        <details className="rounded-lg border px-3 py-2">
          <summary className="cursor-pointer text-sm font-medium">Dettagli tecnici <span className="font-normal text-muted-foreground">
            — {[v("tecnico_verifica") && `verifica ${v("tecnico_verifica")}`, v("tecnico_riparazione") && `riparazione ${v("tecnico_riparazione")}`,
              (v("note_verifica") || v("note_riparazione")) && "con note"].filter(Boolean).join(" · ") || "nessun dato"}</span></summary>
        <div className="mt-2 grid gap-3 md:grid-cols-2">
          <div className="space-y-2">
            {Tec("tecnico_verifica", "Tecnico della verifica")}
            <Campo label="Note di verifica (interne)"><textarea className={area} rows={2} disabled={ro} value={(v("note_verifica") as string) || ""} onChange={(e) => set("note_verifica", e.target.value)} /></Campo>
          </div>
          <div className="space-y-2">
            {Tec("tecnico_riparazione", "Tecnico della riparazione")}
            <Campo label="Note di riparazione (interne)"><textarea className={area} rows={2} disabled={ro} value={(v("note_riparazione") as string) || ""} onChange={(e) => set("note_riparazione", e.target.value)} /></Campo>
          </div>
        </div>
        </details>
      </div>
    </Sezione>
  );
}


const STILE_VOCE: Record<VoceLavorazione["stato"], { riga: string; etichetta: string; tono: "verde" | "rosso" | "ambra" | undefined }> = {
  accettata: { riga: "border-emerald-400 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/30", etichetta: "ACCETTATA", tono: "verde" },
  non_accettata: { riga: "border-red-400 bg-red-50/70 dark:border-red-900 dark:bg-red-950/30", etichetta: "NON ACCETTATA", tono: "rosso" },
  non_fatta: { riga: "border-orange-400 bg-orange-50/80 dark:border-orange-800 dark:bg-orange-950/30", etichetta: "NON FATTA", tono: "ambra" },
  attesa: { riga: "border-slate-200 bg-slate-50/50 dark:border-slate-700 dark:bg-slate-900/30", etichetta: "IN ATTESA DI RISPOSTA", tono: undefined },
};

/** 04/11/2026 (Christian): copia del preventivo mandato, riga intera per riga intera, con il colore di come è andata. */
/** 05/11/2026 (Christian, 63331): dispositivo riconsegnato al cliente finché non arriva il ricambio, poi si chiede di riportarlo. */
function PressoCliente({ s, ro, busy, onAzione }: { s: Scheda; ro: boolean; busy: boolean; onAzione: (azione: "riconsegnato" | "annulla" | "richiedi" | "riportato") => void }) {
  const p = (s.fasi as Record<string, { il?: string; richiesto_il?: string; riportato_il?: string } | undefined> | undefined)?.presso_cliente;
  const attivo = !!p?.il && !p.riportato_il;
  if (s.stato !== "accettato" && !attivo) return null;
  const quando = (d?: string) => (d ? new Date(d).toLocaleDateString("it-IT", { timeZone: "Europe/Rome" }) : "");
  const ricambi = (s.ricambi_attesi || []).filter((r) => r && typeof r === "object");
  const arrivati = (ricambi.length > 0 && ricambi.every((r) => r.stato === "arrivato")) || s.riparazione_stato === "ricambio_arrivato";
  const ordinati = ricambi.length > 0 && ricambi.every((r) => r.stato === "ordinato" || r.stato === "arrivato");
  return (
    <div className={cn("space-y-2 rounded-lg border p-3", attivo && arrivati && !p?.richiesto_il && "border-2 border-amber-500 bg-amber-50 dark:bg-amber-950/30")}>
      <label className="flex items-center gap-1.5 text-sm font-medium">
        <input type="checkbox" className="size-4" disabled={ro || busy} checked={attivo}
          onChange={(e) => { if (e.target.checked) onAzione("riconsegnato"); else conferma({ titolo: "Togliere la riconsegna?", testo: "Il dispositivo non è dal cliente? Tolgo la riconsegna.", ok: "Togli" }).then((ok) => { if (ok) onAzione("annulla"); }); }} />
        Riconsegnato al cliente in attesa del ricambio
      </label>
      {p?.riportato_il && <p className="text-xs text-muted-foreground">Riportato dal cliente il {quando(p.riportato_il)}.</p>}
      {attivo && (
        <div className="space-y-1.5 text-sm">
          <div>✅ Riconsegnato al cliente il {quando(p?.il)}</div>
          <div>{arrivati ? "✅ Ricambio arrivato" : ordinati ? "⏳ Ricambio ordinato, in arrivo" : "⚠️ Ricambio da ordinare: scrivilo nei ricambi della scheda"}</div>
          <div>{p?.richiesto_il ? `✅ Chiesto al cliente di riportarlo il ${quando(p.richiesto_il)}` : arrivati ? "👉 Da chiedere al cliente di riportarlo" : "⏳ Quando arriva il ricambio si chiede al cliente di riportarlo"}</div>
          {!ro && (
            <div className="flex flex-wrap gap-2 pt-1">
              {!p?.richiesto_il && <Button size="sm" variant={arrivati ? "default" : "outline"} disabled={busy || !arrivati}
                title={arrivati ? "Parte una mail e un WhatsApp" : "Si attiva quando il ricambio risulta arrivato"}
                onClick={async () => { if (await conferma({ titolo: "Chiedere di riportarlo?", testo: "Mando al cliente mail e WhatsApp: ricambio arrivato, può riportare il dispositivo?", ok: "Invia al cliente" })) onAzione("richiedi"); }}>Chiedi al cliente di riportarlo</Button>}
              <Button size="sm" variant={p?.richiesto_il ? "default" : "outline"} disabled={busy} onClick={() => onAzione("riportato")}>Il cliente lo ha riportato</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function VociLavorazione({ voci, modificabile, busy, onNonFatta }: { voci: VoceLavorazione[]; modificabile: boolean; busy: boolean; onNonFatta: (chiave: string, nonFatta: boolean) => void }) {
  if (!voci.length) return null;
  return (
    <div className="space-y-1.5" data-testid="voci-lavorazione">
      <div className="text-xs font-medium text-muted-foreground">Voci del preventivo mandato</div>
      {voci.map((x) => {
        const st = STILE_VOCE[x.stato];
        const segnabile = modificabile && x.chiave !== "spedizione" && (x.stato === "accettata" || x.stato === "non_fatta");
        return (
          <div key={x.chiave} className={cn("flex flex-wrap items-start gap-2 rounded-xl border-2 p-2.5", st.riga)}>
            <div className="min-w-[240px] flex-1">
              <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground"><Pill tono={st.tono}>{st.etichetta}</Pill>{x.tipo}{x.aggiuntivo && x.tipo !== "preventivo aggiuntivo" ? " · preventivo aggiuntivo" : ""}</div>
              <div className={cn("text-[14px] leading-snug", x.stato === "non_accettata" && "line-through decoration-red-500/60")}>{x.testo}</div>
            </div>
            <span className="ml-auto flex items-center gap-2">
              {segnabile && <Button size="xs" variant="outline" disabled={busy} onClick={() => onNonFatta(x.chiave, x.stato === "accettata")}
                title="Toglie la voce dalla lavorazione che va al cliente e il suo importo dal totale">{x.stato === "accettata" ? "Non fatta" : "Rimetti"}</Button>}
              <b className="w-20 text-right text-base tabular-nums">{x.importo != null ? eur(x.importo) : "—"}</b>
            </span>
          </div>
        );
      })}
    </div>
  );
}


// 26/10/2026 (Christian): AirPods — sostituita una cuffia o la custodia → il cliente lo deve sapere quando chiediamo il pagamento
export const NOTA_AIRPODS = "SUL TELEFONO DEVE DISASSOCIARE LE AIRPODS E POI NUOVAMENTE RIASSOCIARLE, ALTRIMENTI LA CUFFIA NUOVA NON VERRA' MAI RICONOSCIUTA.";
function avvisoAirpods(s: Scheda, lav: string): boolean {
  const airpods = /airpods/i.test(`${s.famiglia || ""} ${s.prodotto || ""} ${s.modello || ""}`);
  const sostituzione = /sostitu|cambio|nuov[ao]/i.test(lav) && /cuffi|auricolar|custodia|case|ricarica/i.test(lav);
  return airpods && sostituzione && !/DISASSOCIARE/i.test(lav);
}


/** 18/12/2026: come il backend (assistenza_preventivo.solo_fattura_valide): niente voci solo in fattura con esito NEGATIVO,
 *  dispositivo non riparabile o preventivo rifiutato (il kit si usa solo riassemblando dopo la riparazione). */
function soloFatturaValide(s: Scheda, esito: string): boolean {
  return !esito.toUpperCase().startsWith("NEGAT") && s.riparazione_stato !== "non_riparabile" && s.preventivo_esito !== "rifiutato";
}

/** 18/12/2026 (Christian): VOCI SOLO IN FATTURA — es. il KIT ADESIVI (biadesivo degli iMac dal 2012, € 16). Non compaiono MAI nel
 *  preventivo (PDF, mail, WhatsApp, pagina di accettazione): entrano nel totale da pagare, nel PRONTO, nello scontrino e nella fattura.
 *  Si salvano con «Salva» come gli altri campi della scheda. */
function VociSoloFattura({ voci, valide, ro, onCambia }: { voci: VoceSoloFattura[]; valide: boolean; ro: boolean; onCambia: (v: VoceSoloFattura[]) => void }) {
  const ha = (t: string) => voci.some((r) => r.t === t);
  async function aggiungi() {
    const t = (await chiediTesto({ titolo: "Voce solo in fattura", testo: "Va in fattura e nello scontrino, mai nel preventivo.", etichetta: "Descrizione", obbligatorio: true, ok: "Avanti" }) || "").trim().toUpperCase();
    if (!t) return;
    const p = parseDec(await chiediTesto({ titolo: t, etichetta: "Prezzo € IVA compresa", segnaposto: "16,00", obbligatorio: true, ok: "Aggiungi" }));
    if (p === null || !(p > 0)) return;
    onCambia([...voci, { t, p: Math.round(p * 100) / 100 }]);
  }
  return (
    <div className="rounded-lg border border-violet-300 bg-violet-50/60 p-3 dark:border-violet-900 dark:bg-violet-950/20" data-testid="voci-solo-fattura">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">🧾 Voci solo in fattura (non compaiono nel preventivo)</span>
        {!ro && <>
          <Button size="xs" variant="outline" className="ml-auto" disabled={ha(KIT_ADESIVI.t)} onClick={() => onCambia([...voci, KIT_ADESIVI])}>+ KIT ADESIVI REINSTALLAZIONE DISPLAY E RIASSEMBLAGGIO € 16</Button>
          <Button size="xs" variant="outline" onClick={aggiungi}>+ Altra voce</Button>
        </>}
      </div>
      {voci.length === 0 ? <p className="text-xs text-muted-foreground">Nessuna. Si aggiungono al totale da pagare, al PRONTO, allo scontrino e alla fattura, mai al preventivo.</p> : (
        <ul className="space-y-1 text-sm">
          {voci.map((r, i) => (
            <li key={`${r.t}-${i}`} className={cn("flex items-center gap-2", !valide && "text-muted-foreground line-through")}>
              <span className="flex-1">{r.t}</span><b className="tabular-nums">{eur(r.p)}</b>
              {!ro && <Button size="xs" variant="ghost" title="Togli la voce" onClick={() => onCambia(voci.filter((_, j) => j !== i))}>✕</Button>}
            </li>
          ))}
        </ul>
      )}
      {voci.length > 0 && !valide && <p className="mt-1 text-xs text-amber-800">Esito negativo / non riparabile / preventivo rifiutato: queste voci NON si fanno pagare.</p>}
    </div>
  );
}
